import type { CellSample, RGB } from '../../types';
import { deltaE, deltaESq, labToRgb, rgbToLab, type Lab } from '../image/lab';
import { recognitionParams } from '../recognition/params';

export interface ClusterResult {
  readonly regions: number[][];
  readonly colors: RGB[];
  /** 聚类中心之间的最小 ΔE，用于判断颜色是否容易混淆。 */
  readonly separation: number;
  readonly meanDispersion: number;
  /** 因不连通而迁移的碎片数量。 */
  readonly connectivityFixes: number;
}

interface ComponentOfCells {
  readonly cells: { row: number; col: number }[];
  readonly size: number;
}

function meanLab(labs: readonly Lab[]): Lab {
  let l = 0;
  let a = 0;
  let b = 0;
  for (const lab of labs) {
    l += lab.l;
    a += lab.a;
    b += lab.b;
  }
  const n = Math.max(1, labs.length);
  return { l: l / n, a: a / n, b: b / n };
}

/** 确定性 farthest-first 初始化：第一个中心取最接近均值的样本，之后取离已选中心最远的样本。 */
function initCenters(labs: readonly Lab[], k: number): Lab[] {
  const mean = meanLab(labs);
  let firstIndex = 0;
  let firstDist = Number.POSITIVE_INFINITY;
  labs.forEach((lab, index) => {
    const dist = deltaESq(lab, mean);
    if (dist < firstDist) {
      firstDist = dist;
      firstIndex = index;
    }
  });

  const centers: Lab[] = [labs[firstIndex] ?? mean];
  while (centers.length < k) {
    let farIndex = 0;
    let farDist = -1;
    labs.forEach((lab, index) => {
      let nearest = Number.POSITIVE_INFINITY;
      for (const center of centers) {
        nearest = Math.min(nearest, deltaESq(lab, center));
      }
      if (nearest > farDist) {
        farDist = nearest;
        farIndex = index;
      }
    });
    centers.push(labs[farIndex] ?? mean);
  }
  return centers;
}

function assignToCenters(labs: readonly Lab[], centers: readonly Lab[]): Int32Array {
  const assignments = new Int32Array(labs.length);
  for (let i = 0; i < labs.length; i += 1) {
    const lab = labs[i];
    if (!lab) continue;
    let best = 0;
    let bestDist = Number.POSITIVE_INFINITY;
    for (let c = 0; c < centers.length; c += 1) {
      const center = centers[c];
      if (!center) continue;
      const dist = deltaESq(lab, center);
      if (dist < bestDist) {
        bestDist = dist;
        best = c;
      }
    }
    assignments[i] = best;
  }
  return assignments;
}

function updateCenters(
  labs: readonly Lab[],
  assignments: Int32Array,
  centers: Lab[],
  k: number,
): Lab[] {
  const next: Lab[] = [];
  for (let c = 0; c < k; c += 1) {
    let l = 0;
    let a = 0;
    let b = 0;
    let count = 0;
    for (let i = 0; i < labs.length; i += 1) {
      if (assignments[i] !== c) continue;
      const lab = labs[i];
      if (!lab) continue;
      l += lab.l;
      a += lab.a;
      b += lab.b;
      count += 1;
    }
    next.push(
      count > 0 ? { l: l / count, a: a / count, b: b / count } : (centers[c] ?? centers[0]!),
    );
  }

  // 空簇修复：把离自身中心最远的样本迁入空簇，保证恰好 k 个非空区域。
  for (let c = 0; c < k; c += 1) {
    let empty = true;
    for (let i = 0; i < labs.length; i += 1) {
      if (assignments[i] === c) {
        empty = false;
        break;
      }
    }
    if (!empty) continue;
    let worstIndex = -1;
    let worstDist = -1;
    for (let i = 0; i < labs.length; i += 1) {
      const assigned = assignments[i] ?? 0;
      const lab = labs[i];
      const center = next[assigned];
      if (!lab || !center) continue;
      const dist = deltaESq(lab, center);
      if (dist > worstDist) {
        worstDist = dist;
        worstIndex = i;
      }
    }
    if (worstIndex >= 0) {
      assignments[worstIndex] = c;
      const moved = labs[worstIndex];
      if (moved) next[c] = { ...moved };
    }
  }
  return next;
}

function componentCells(
  regions: readonly (readonly number[])[],
  cluster: number,
): ComponentOfCells[] {
  const size = regions.length;
  const visited = new Uint8Array(size * size);
  const components: ComponentOfCells[] = [];

  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      if ((regions[row]?.[col] ?? -1) !== cluster) continue;
      if (visited[row * size + col] === 1) continue;
      const cells: { row: number; col: number }[] = [];
      const stack: { row: number; col: number }[] = [{ row, col }];
      visited[row * size + col] = 1;
      while (stack.length > 0) {
        const current = stack.pop();
        if (!current) break;
        cells.push(current);
        const neighbours = [
          { row: current.row - 1, col: current.col },
          { row: current.row + 1, col: current.col },
          { row: current.row, col: current.col - 1 },
          { row: current.row, col: current.col + 1 },
        ];
        for (const next of neighbours) {
          if (next.row < 0 || next.col < 0 || next.row >= size || next.col >= size) continue;
          if ((regions[next.row]?.[next.col] ?? -1) !== cluster) continue;
          if (visited[next.row * size + next.col] === 1) continue;
          visited[next.row * size + next.col] = 1;
          stack.push(next);
        }
      }
      components.push({ cells, size: cells.length });
    }
  }
  return components;
}

/**
 * 连通性修正：同一颜色区域应当 4-连通。保留每个簇的最大连通块，
 * 把零星小块并入“相邻次数最多且颜色最接近”的邻居簇。
 * 只迁移小块，避免把真实的细长区域强行合并。
 */
function repairConnectivity(regions: number[][], colors: readonly RGB[], size: number): number {
  let fixes = 0;
  for (let round = 0; round < recognitionParams.connectivityRounds; round += 1) {
    let changed = false;
    for (let cluster = 0; cluster < size; cluster += 1) {
      const components = componentCells(regions, cluster);
      if (components.length <= 1) continue;
      components.sort((a, b) => b.size - a.size);
      for (let index = 1; index < components.length; index += 1) {
        const component = components[index];
        if (!component || component.size > recognitionParams.maxOrphanBlock) continue;

        const neighbourStats = new Map<number, { count: number; distance: number }>();
        for (const cell of component.cells) {
          const neighbours = [
            { row: cell.row - 1, col: cell.col },
            { row: cell.row + 1, col: cell.col },
            { row: cell.row, col: cell.col - 1 },
            { row: cell.row, col: cell.col + 1 },
          ];
          for (const next of neighbours) {
            if (next.row < 0 || next.col < 0 || next.row >= size || next.col >= size) continue;
            const target = regions[next.row]?.[next.col];
            if (target === undefined || target === cluster) continue;
            const entry = neighbourStats.get(target) ?? { count: 0, distance: 0 };
            entry.count += 1;
            const sourceColor = colors[cluster];
            const targetColor = colors[target];
            entry.distance =
              sourceColor && targetColor
                ? deltaE(rgbToLab(sourceColor), rgbToLab(targetColor))
                : 100;
            neighbourStats.set(target, entry);
          }
        }

        let bestTarget = -1;
        let bestScore = Number.NEGATIVE_INFINITY;
        for (const [target, stats] of neighbourStats) {
          const score = stats.count * 10 - stats.distance;
          if (score > bestScore) {
            bestScore = score;
            bestTarget = target;
          }
        }
        if (bestTarget < 0) continue;

        for (const cell of component.cells) {
          const line = regions[cell.row];
          if (line) line[cell.col] = bestTarget;
        }
        fixes += 1;
        changed = true;
      }
    }
    if (!changed) break;
  }
  return fixes;
}

/**
 * 确保恰好 size 个非空簇。K-Means 在两种颜色几乎相同、或颜色种类少于规格时
 * 仍可能留下空簇；此时从最大簇迁移离其质心最远的样本，直到没有空簇。
 */
function ensureNonEmptyClusters(assignments: Int32Array, labs: readonly Lab[], k: number): void {
  const counts = new Int32Array(k);
  for (let i = 0; i < assignments.length; i += 1) {
    const cluster = assignments[i] ?? 0;
    if (cluster >= 0 && cluster < k) counts[cluster] = (counts[cluster] ?? 0) + 1;
  }

  for (let cluster = 0; cluster < k; cluster += 1) {
    if ((counts[cluster] ?? 0) > 0) continue;
    let biggest = 0;
    for (let candidate = 1; candidate < k; candidate += 1) {
      if ((counts[candidate] ?? 0) > (counts[biggest] ?? 0)) biggest = candidate;
    }
    if ((counts[biggest] ?? 0) <= 1) break;

    let l = 0;
    let a = 0;
    let b = 0;
    let n = 0;
    for (let i = 0; i < assignments.length; i += 1) {
      if (assignments[i] !== biggest) continue;
      const lab = labs[i];
      if (!lab) continue;
      l += lab.l;
      a += lab.a;
      b += lab.b;
      n += 1;
    }
    const centroid: Lab = { l: l / Math.max(1, n), a: a / Math.max(1, n), b: b / Math.max(1, n) };

    let worstIndex = -1;
    let worstDist = -1;
    for (let i = 0; i < assignments.length; i += 1) {
      if (assignments[i] !== biggest) continue;
      const lab = labs[i];
      if (!lab) continue;
      const dist = deltaESq(lab, centroid);
      if (dist > worstDist) {
        worstDist = dist;
        worstIndex = i;
      }
    }
    if (worstIndex < 0) break;
    assignments[worstIndex] = cluster;
    counts[biggest] = (counts[biggest] ?? 0) - 1;
    counts[cluster] = 1;
  }
}

/** 把样本聚类为恰好 `size` 个颜色区域（区域数量等于规格是游戏规则给出的先验）。 */
export function clusterCells(samples: readonly CellSample[], size: number): ClusterResult {
  const labs = samples.map((sample) => rgbToLab(sample.rgb));
  let centers = initCenters(labs, size);
  let assignments = assignToCenters(labs, centers);

  for (let iteration = 0; iteration < recognitionParams.kmeansMaxIterations; iteration += 1) {
    centers = updateCenters(labs, assignments, centers, size);
    assignments = assignToCenters(labs, centers);
  }
  ensureNonEmptyClusters(assignments, labs, size);

  const regions: number[][] = Array.from({ length: size }, () => Array<number>(size).fill(0));
  for (let index = 0; index < samples.length; index += 1) {
    const sample = samples[index];
    if (!sample) continue;
    const line = regions[sample.row];
    if (line) line[sample.col] = assignments[index] ?? 0;
  }

  let colors = centers.map((center) => labToRgb(center));
  const connectivityFixes = repairConnectivity(regions, colors, size);

  // 连通性迁移可能让颜色统计偏移；用各区域当前格子的中位色重新取代表色更稳定。
  colors = recomputeColors(samples, regions, colors, size);

  let separation = Number.POSITIVE_INFINITY;
  for (let i = 0; i < size; i += 1) {
    for (let j = i + 1; j < size; j += 1) {
      const a = colors[i];
      const b = colors[j];
      if (!a || !b) continue;
      separation = Math.min(separation, deltaE(rgbToLab(a), rgbToLab(b)));
    }
  }
  if (!Number.isFinite(separation)) separation = 0;

  const dispersionSum = samples.reduce((sum, sample) => sum + sample.dispersion, 0);
  const meanDispersion = samples.length > 0 ? dispersionSum / samples.length : 0;

  return {
    regions,
    colors,
    separation,
    meanDispersion,
    connectivityFixes,
  };
}

function recomputeColors(
  samples: readonly CellSample[],
  regions: readonly (readonly number[])[],
  fallback: readonly RGB[],
  size: number,
): RGB[] {
  const buckets: RGB[][] = Array.from({ length: size }, () => []);
  for (const sample of samples) {
    const cluster = regions[sample.row]?.[sample.col];
    if (cluster === undefined || !buckets[cluster]) continue;
    buckets[cluster].push(sample.rgb);
  }
  return buckets.map((bucket, index) => {
    if (bucket.length === 0) return fallback[index] ?? { r: 0, g: 0, b: 0 };
    const labs = bucket.map((rgb) => rgbToLab(rgb));
    const mean = meanLab(labs);
    return labToRgb(mean);
  });
}
