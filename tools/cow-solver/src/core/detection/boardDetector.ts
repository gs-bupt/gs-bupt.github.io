import type { DetectionDiagnostics, PixelBuffer, Rect, RGB } from '../../types';
import { deltaE, rgbDistance, rgbToLab } from '../image/lab';
import { downscale, pixelAt } from '../image/pixels';

export interface DetectionResult {
  readonly bounds: Rect;
  readonly size: number;
  readonly confidence: number;
  readonly diagnostics: DetectionDiagnostics;
}

export interface DetectOptions {
  readonly minSize?: number;
  readonly maxSize?: number;
  /** 分析副本长边上限，越小越快。 */
  readonly analysisMaxSide?: number;
  /** 背景色的 RGB 距离阈值。 */
  readonly foregroundThreshold?: number;
  /** 诊断输出（仅开发/测试使用）。 */
  readonly onDebug?: (message: string, data?: unknown) => void;
}

const DEFAULT_MIN_SIZE = 6;
const DEFAULT_MAX_SIZE = 15;
const DEFAULT_ANALYSIS_SIDE = 1000;
const DEFAULT_FOREGROUND_THRESHOLD = 34;
/** 唯一颜色聚类阈值（ΔE），低于它的两色视为同一区域。 */
const COLOR_MERGE_THRESHOLD = 10;

interface Component {
  readonly area: number;
  readonly bounds: Rect;
}

interface GridCandidate {
  readonly size: number;
  readonly score: number;
}

interface ScoredGrid {
  readonly size: number;
  readonly score: number;
  readonly gridRatio: number;
  readonly colorFit: number;
  readonly colorCount: number;
}

function quantizeKey(rgb: RGB): number {
  return ((rgb.r >> 4) << 8) | ((rgb.g >> 4) << 4) | (rgb.b >> 4);
}

/**
 * 用图像外框像素估计背景色：取量化直方图的众数。
 * 棋盘通常位于画面中部，四周以界面背景为主。
 */
function estimateBackground(image: PixelBuffer): RGB {
  const marginX = Math.max(4, Math.round(image.width * 0.06));
  const marginY = Math.max(4, Math.round(image.height * 0.04));
  const histogram = new Map<number, { count: number; r: number; g: number; b: number }>();

  const visit = (x: number, y: number): void => {
    const color = pixelAt(image, x, y);
    const key = quantizeKey(color);
    const entry = histogram.get(key) ?? { count: 0, r: 0, g: 0, b: 0 };
    entry.count += 1;
    entry.r += color.r;
    entry.g += color.g;
    entry.b += color.b;
    histogram.set(key, entry);
  };

  for (let y = 0; y < image.height; y += 3) {
    for (let x = 0; x < marginX; x += 3) visit(x, y);
    for (let x = image.width - marginX; x < image.width; x += 3) visit(x, y);
  }
  for (let y = 0; y < marginY; y += 3) {
    for (let x = 0; x < image.width; x += 3) visit(x, y);
  }
  for (let y = image.height - marginY; y < image.height; y += 3) {
    for (let x = 0; x < image.width; x += 3) visit(x, y);
  }

  let best: { count: number; r: number; g: number; b: number } | undefined;
  for (const entry of histogram.values()) {
    if (!best || entry.count > best.count) best = entry;
  }
  if (!best) return { r: 255, g: 255, b: 255 };
  return {
    r: Math.round(best.r / best.count),
    g: Math.round(best.g / best.count),
    b: Math.round(best.b / best.count),
  };
}

function buildForegroundMask(image: PixelBuffer, background: RGB, threshold: number): Uint8Array {
  const mask = new Uint8Array(image.width * image.height);
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      const offset = (y * image.width + x) * 4;
      const alpha = image.data[offset + 3] ?? 255;
      if (alpha < 32) continue;
      const pixel = {
        r: image.data[offset] ?? 0,
        g: image.data[offset + 1] ?? 0,
        b: image.data[offset + 2] ?? 0,
      };
      if (rgbDistance(pixel, background) > threshold) mask[y * image.width + x] = 1;
    }
  }
  return mask;
}

/** 4-连通域标记，返回面积最大的若干连通块。 */
function findComponents(mask: Uint8Array, width: number, height: number, limit = 6): Component[] {
  const labels = new Int32Array(width * height).fill(-1);
  const stack = new Int32Array(width * height);
  const components: Component[] = [];
  let label = 0;

  for (let start = 0; start < mask.length; start += 1) {
    if (mask[start] !== 1 || labels[start] !== -1) continue;
    let top = 0;
    stack[top] = start;
    top += 1;
    labels[start] = label;
    let area = 0;
    let minX = width;
    let minY = height;
    let maxX = 0;
    let maxY = 0;

    while (top > 0) {
      top -= 1;
      const index = stack[top] ?? 0;
      area += 1;
      const x = index % width;
      const y = (index - x) / width;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;

      const neighbours = [index - 1, index + 1, index - width, index + width];
      for (let n = 0; n < neighbours.length; n += 1) {
        const next = neighbours[n] ?? -1;
        if (next < 0 || next >= mask.length) continue;
        if (n === 0 && x === 0) continue;
        if (n === 1 && x === width - 1) continue;
        if (mask[next] !== 1 || labels[next] !== -1) continue;
        labels[next] = label;
        stack[top] = next;
        top += 1;
      }
    }

    components.push({
      area,
      bounds: { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 },
    });
    label += 1;
  }

  components.sort((a, b) => b.area - a.area);
  return components.slice(0, limit);
}

/** 形态学膨胀（方形邻域），用于把被浅色缝隙分开的格子合并成一个棋盘连通块。 */
function dilateMask(mask: Uint8Array, width: number, height: number, radius: number): Uint8Array {
  let current = mask;
  for (let pass = 0; pass < radius; pass += 1) {
    const next = new Uint8Array(width * height);
    for (let y = 0; y < height; y += 1) {
      const rowOffset = y * width;
      for (let x = 0; x < width; x += 1) {
        const index = rowOffset + x;
        if (current[index] !== 1) continue;
        const left = Math.max(0, x - 1);
        const right = Math.min(width - 1, x + 1);
        const top = Math.max(0, y - 1);
        const bottom = Math.min(height - 1, y + 1);
        for (let ny = top; ny <= bottom; ny += 1) {
          const base = ny * width;
          for (let nx = left; nx <= right; nx += 1) next[base + nx] = 1;
        }
      }
    }
    current = next;
  }
  return current;
}

/** 在候选框内用前景行/列投影收紧边界，去掉零散边缘。 */
function refineBounds(mask: Uint8Array, width: number, bounds: Rect): Rect | null {
  const rowCount = new Float32Array(bounds.height);
  const colCount = new Float32Array(bounds.width);
  for (let y = 0; y < bounds.height; y += 1) {
    const rowOffset = (bounds.y + y) * width + bounds.x;
    for (let x = 0; x < bounds.width; x += 1) {
      if (mask[rowOffset + x] === 1) {
        rowCount[y] = (rowCount[y] ?? 0) + 1;
        colCount[x] = (colCount[x] ?? 0) + 1;
      }
    }
  }

  const trim = (counts: Float32Array, limit: number): [number, number] | null => {
    const threshold = limit * 0.35;
    // 用 3 像素滑动窗口平滑，容忍棋盘内的个别低覆盖行（例如浅色格）。
    const smoothed = new Float32Array(counts.length);
    for (let i = 0; i < counts.length; i += 1) {
      let sum = 0;
      let n = 0;
      for (let d = -1; d <= 1; d += 1) {
        const value = counts[i + d];
        if (value !== undefined) {
          sum += value;
          n += 1;
        }
      }
      smoothed[i] = sum / Math.max(1, n);
    }
    let first = -1;
    let last = -1;
    for (let i = 0; i < smoothed.length; i += 1) {
      if ((smoothed[i] ?? 0) >= threshold) {
        if (first === -1) first = i;
        last = i;
      }
    }
    return first === -1 || last <= first ? null : [first, last];
  };

  const vertical = trim(rowCount, bounds.width);
  const horizontal = trim(colCount, bounds.height);
  if (!vertical || !horizontal) return null;
  return {
    x: bounds.x + horizontal[0],
    y: bounds.y + vertical[0],
    width: horizontal[1] - horizontal[0] + 1,
    height: vertical[1] - vertical[0] + 1,
  };
}

/** 水平/垂直相邻像素的颜色差，用于检测网格线。 */
function buildGradients(image: PixelBuffer): { horizontal: Float32Array; vertical: Float32Array } {
  const { width, height, data } = image;
  const horizontal = new Float32Array(width * height);
  const vertical = new Float32Array(width * height);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x;
      const offset = index * 4;
      if (x + 1 < width) {
        const next = offset + 4;
        horizontal[index] =
          Math.abs((data[offset] ?? 0) - (data[next] ?? 0)) +
          Math.abs((data[offset + 1] ?? 0) - (data[next + 1] ?? 0)) +
          Math.abs((data[offset + 2] ?? 0) - (data[next + 2] ?? 0));
      }
      if (y + 1 < height) {
        const below = offset + width * 4;
        vertical[index] =
          Math.abs((data[offset] ?? 0) - (data[below] ?? 0)) +
          Math.abs((data[offset + 1] ?? 0) - (data[below + 1] ?? 0)) +
          Math.abs((data[offset + 2] ?? 0) - (data[below + 2] ?? 0));
      }
    }
  }
  return { horizontal, vertical };
}

function cellMedianColor(image: PixelBuffer, rect: Rect): RGB {
  // 向内收缩 24% 后取 5×5 点并取中位色：避开边框、圆角与格内图标，
  // 也能削弱错误规格被选中时格子横跨两个真实区域所产生的过渡色。
  const inset = 0.24;
  const insetX = rect.width * inset;
  const insetY = rect.height * inset;
  const left = rect.x + insetX;
  const top = rect.y + insetY;
  const usableW = Math.max(1, rect.width - insetX * 2);
  const usableH = Math.max(1, rect.height - insetY * 2);
  const grid = 5;
  const samples: RGB[] = [];
  for (let sy = 0; sy < grid; sy += 1) {
    for (let sx = 0; sx < grid; sx += 1) {
      samples.push(
        pixelAt(image, left + (usableW * (sx + 0.5)) / grid, top + (usableH * (sy + 0.5)) / grid),
      );
    }
  }
  const sortedR = samples.map((c) => c.r).sort((a, b) => a - b);
  const sortedG = samples.map((c) => c.g).sort((a, b) => a - b);
  const sortedB = samples.map((c) => c.b).sort((a, b) => a - b);
  const middle = Math.floor(samples.length / 2);
  return {
    r: sortedR[middle] ?? 0,
    g: sortedG[middle] ?? 0,
    b: sortedB[middle] ?? 0,
  };
}

function countDistinctColors(colors: readonly RGB[], threshold: number): number {
  const centers: { l: number; a: number; b: number }[] = [];
  for (const color of colors) {
    const lab = rgbToLab(color);
    let found = false;
    for (const center of centers) {
      if (deltaE(lab, { l: center.l, a: center.a, b: center.b }) <= threshold) {
        found = true;
        break;
      }
    }
    if (!found) centers.push({ l: lab.l, a: lab.a, b: lab.b });
  }
  return centers.length;
}

/**
 * 对候选框尝试每种规格，结合网格线响应与颜色多样性评分。
 * 颜色多样性是强信号：区域数量恰好等于规格时，格子中心的不同颜色数接近 N。
 */
function scoreGrid(
  image: PixelBuffer,
  gradients: { horizontal: Float32Array; vertical: Float32Array },
  bounds: Rect,
  size: number,
): ScoredGrid {
  const width = image.width;
  const cellW = bounds.width / size;
  const cellH = bounds.height / size;
  const colors: RGB[] = [];
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      colors.push(
        cellMedianColor(image, {
          x: bounds.x + col * cellW,
          y: bounds.y + row * cellH,
          width: cellW,
          height: cellH,
        }),
      );
    }
  }

  let lineSum = 0;
  let lineCount = 0;
  for (let k = 1; k < size; k += 1) {
    const x = Math.round(bounds.x + k * cellW);
    const y = Math.round(bounds.y + k * cellH);
    for (let offset = -1; offset <= 1; offset += 1) {
      const sampleX = Math.min(image.width - 2, Math.max(0, x + offset));
      if (sampleX > bounds.x && sampleX < bounds.x + bounds.width - 1) {
        for (let i = 0; i < bounds.height; i += 2) {
          const index = (bounds.y + i) * width + sampleX;
          lineSum += gradients.horizontal[index] ?? 0;
          lineCount += 1;
        }
      }
      const sampleY = Math.min(image.height - 2, Math.max(0, y + offset));
      if (sampleY > bounds.y && sampleY < bounds.y + bounds.height - 1) {
        for (let i = 0; i < bounds.width; i += 2) {
          const index = sampleY * width + bounds.x + i;
          lineSum += gradients.vertical[index] ?? 0;
          lineCount += 1;
        }
      }
    }
  }

  let baseSum = 0;
  let baseCount = 0;
  for (let row = 1; row < size; row += 1) {
    for (let col = 1; col < size; col += 1) {
      // 取格子内部（非网格线）的梯度作为基准。
      const x = Math.round(bounds.x + (col + 0.5) * cellW);
      const y = Math.round(bounds.y + (row + 0.5) * cellH);
      const index = y * width + x;
      baseSum += (gradients.horizontal[index] ?? 0) + (gradients.vertical[index] ?? 0);
      baseCount += 2;
    }
  }

  const lineMean = lineCount > 0 ? lineSum / lineCount : 0;
  const baseMean = baseCount > 0 ? baseSum / baseCount : 1;
  const gridRatio = lineMean / Math.max(1, baseMean);

  const colorCount = countDistinctColors(colors, COLOR_MERGE_THRESHOLD);
  const colorFit = 1 - Math.min(1, Math.abs(colorCount - size) / size);

  // 网格线响应是最强的规格证据：真实规格下所有内部格线都落在颜色边界上。
  // 用对数压缩，避免一条特别清晰的线把其它规格的优势完全掩盖。
  const ratioScore = Math.min(1, Math.max(0, Math.log2(Math.max(1, gridRatio)) / 6));
  // 颜色数在错误规格下会因跨格过渡色而虚高，因此只作为辅助证据。
  const score = ratioScore * 0.6 + colorFit * 0.3 + 0.1;
  return { size, score, gridRatio, colorFit, colorCount };
}

function squarenessScore(bounds: Rect): number {
  const ratio = bounds.width / Math.max(1, bounds.height);
  return Math.min(1, Math.max(0, 1 - Math.abs(ratio - 1) * 1.6));
}

/** 找最大连通块的候选棋盘框（分析图像素坐标）。 */
export function detectBoard(
  image: PixelBuffer,
  options: DetectOptions = {},
): DetectionResult | null {
  const minSize = options.minSize ?? DEFAULT_MIN_SIZE;
  const maxSize = options.maxSize ?? DEFAULT_MAX_SIZE;
  const analysisMaxSide = options.analysisMaxSide ?? DEFAULT_ANALYSIS_SIDE;
  const foregroundThreshold = options.foregroundThreshold ?? DEFAULT_FOREGROUND_THRESHOLD;

  if (image.width < 64 || image.height < 64) return null;

  const scaled = downscale(image, analysisMaxSide);
  const small = scaled.image;
  const background = estimateBackground(small);
  const mask = buildForegroundMask(small, background, foregroundThreshold);
  // 格子之间常有 1–3px 浅色缝隙；不膨胀会把每个格子当成独立连通块。
  const merged = dilateMask(mask, small.width, small.height, 3);
  const components = findComponents(merged, small.width, small.height);
  const gradients = buildGradients(small);
  options.onDebug?.('detect', {
    analysisSize: { width: small.width, height: small.height },
    background,
    components: components.map((c) => ({ ...c })),
  });

  const imageArea = small.width * small.height;
  let best: {
    bounds: Rect;
    size: number;
    score: number;
    coverage: number;
    squareness: number;
    candidates: GridCandidate[];
  } | null = null;

  for (const component of components) {
    if (component.area < imageArea * 0.04) continue;
    const refined = refineBounds(mask, small.width, component.bounds);
    if (!refined) continue;
    const squareness = squarenessScore(refined);
    if (squareness < 0.35) continue;
    if (refined.width < 80 || refined.height < 80) continue;

    // 覆盖率：棋盘内部应被前景填满（允许浅色格造成的空洞）。
    let covered = 0;
    for (let y = refined.y; y < refined.y + refined.height; y += 2) {
      for (let x = refined.x; x < refined.x + refined.width; x += 2) {
        covered += mask[y * small.width + x] ?? 0;
      }
    }
    const coverage = covered / Math.max(1, (refined.width / 2) * (refined.height / 2));
    if (coverage < 0.25) continue;

    const candidates: ScoredGrid[] = [];
    for (let size = minSize; size <= maxSize; size += 1) {
      candidates.push(scoreGrid(small, gradients, refined, size));
    }
    candidates.sort((a, b) => b.score - a.score);
    const top = candidates[0];
    if (!top) continue;
    // 拒绝弱证据候选：没有明显网格线且颜色种类也凑不齐时，
    // 多半是渐变背景或文字块，而不是棋盘。
    if (top.score < 0.5 || (top.gridRatio < 3 && top.colorFit < 0.6)) continue;

    const combined = top.score * 0.72 + squareness * 0.18 + Math.min(1, coverage) * 0.1;
    options.onDebug?.(`candidate ${top.size}`, {
      refined,
      coverage,
      squareness,
      scores: candidates.slice(0, 4),
      combined,
    });
    if (!best || combined > best.score) {
      best = {
        bounds: refined,
        size: top.size,
        score: combined,
        coverage,
        squareness,
        candidates: candidates.map((c) => ({ size: c.size, score: c.score })),
      };
    }
  }

  if (!best || best.score < 0.3) return null;

  const inverse = 1 / scaled.scale;
  const bounds: Rect = {
    x: Math.round(best.bounds.x * inverse),
    y: Math.round(best.bounds.y * inverse),
    width: Math.round(best.bounds.width * inverse),
    height: Math.round(best.bounds.height * inverse),
  };

  return {
    bounds,
    size: best.size,
    confidence: Math.min(1, Math.max(0, best.score)),
    diagnostics: {
      gridSize: best.size,
      cellSizePx: Math.round(Math.min(bounds.width, bounds.height) / best.size),
      coverage: best.coverage,
      squareness: best.squareness,
      candidateScores: best.candidates,
    },
  };
}
