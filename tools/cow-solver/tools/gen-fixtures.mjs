#!/usr/bin/env node
/**
 * 生成图像识别回归测试样本。
 *
 * - 若本地存在真实截图 `示例图像.png`，生成同一截图的分辨率、压缩、裁剪、噪声、
 *   含标记等变体（只写入 tests/fixtures/generated/，该目录已被 Git 忽略）。
 * - 另外生成 6×6 / 8×8 / 15×15 的合成棋盘截图与一张非棋盘图片。
 *
 * 用法：node tools/gen-fixtures.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'tests', 'fixtures', 'generated');
const REAL_SAMPLE = path.join(ROOT, '示例图像.png');

function readPng(file) {
  const png = PNG.sync.read(fs.readFileSync(file));
  return { width: png.width, height: png.height, data: png.data };
}

function writePng(image, name) {
  const png = new PNG({ width: image.width, height: image.height });
  png.data.set(image.data);
  fs.writeFileSync(path.join(OUT_DIR, name), PNG.sync.write(png));
}

function writeJpeg(image, name, quality) {
  const encoded = jpeg.encode(
    {
      data: Buffer.from(image.data.buffer, image.data.byteOffset, image.data.byteLength),
      width: image.width,
      height: image.height,
    },
    quality,
  );
  fs.writeFileSync(path.join(OUT_DIR, name), encoded.data);
}

function createCanvas(width, height, fill = [255, 255, 255, 255]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i += 1) {
    data[i * 4] = fill[0];
    data[i * 4 + 1] = fill[1];
    data[i * 4 + 2] = fill[2];
    data[i * 4 + 3] = fill[3];
  }
  return { width, height, data };
}

function setPixel(image, x, y, r, g, b, a = 255) {
  if (x < 0 || y < 0 || x >= image.width || y >= image.height) return;
  const offset = (Math.floor(y) * image.width + Math.floor(x)) * 4;
  image.data[offset] = r;
  image.data[offset + 1] = g;
  image.data[offset + 2] = b;
  image.data[offset + 3] = a;
}

function fillRect(image, x, y, w, h, r, g, b) {
  for (
    let yy = Math.max(0, Math.floor(y));
    yy < Math.min(image.height, Math.floor(y + h));
    yy += 1
  ) {
    for (
      let xx = Math.max(0, Math.floor(x));
      xx < Math.min(image.width, Math.floor(x + w));
      xx += 1
    ) {
      setPixel(image, xx, yy, r, g, b);
    }
  }
}

function roundedRect(image, x, y, w, h, radius, r, g, b) {
  for (let yy = Math.floor(y); yy < Math.ceil(y + h); yy += 1) {
    for (let xx = Math.floor(x); xx < Math.ceil(x + w); xx += 1) {
      const dx = Math.max(x + radius - xx, 0, xx - (x + w - radius));
      const dy = Math.max(y + radius - yy, 0, yy - (y + h - radius));
      if (dx * dx + dy * dy <= radius * radius) setPixel(image, xx, yy, r, g, b);
    }
  }
}

function scaleBilinear(src, factor) {
  const width = Math.max(1, Math.round(src.width * factor));
  const height = Math.max(1, Math.round(src.height * factor));
  const dst = createCanvas(width, height);
  for (let y = 0; y < height; y += 1) {
    const sy = Math.min(src.height - 1, Math.max(0, (y + 0.5) / factor - 0.5));
    const y0 = Math.floor(sy);
    const y1 = Math.min(src.height - 1, y0 + 1);
    const fy = sy - y0;
    for (let x = 0; x < width; x += 1) {
      const sx = Math.min(src.width - 1, Math.max(0, (x + 0.5) / factor - 0.5));
      const x0 = Math.floor(sx);
      const x1 = Math.min(src.width - 1, x0 + 1);
      const fx = sx - x0;
      const out = (y * width + x) * 4;
      for (let c = 0; c < 3; c += 1) {
        const p00 = src.data[(y0 * src.width + x0) * 4 + c];
        const p10 = src.data[(y0 * src.width + x1) * 4 + c];
        const p01 = src.data[(y1 * src.width + x0) * 4 + c];
        const p11 = src.data[(y1 * src.width + x1) * 4 + c];
        dst.data[out + c] = Math.round(
          p00 * (1 - fx) * (1 - fy) + p10 * fx * (1 - fy) + p01 * (1 - fx) * fy + p11 * fx * fy,
        );
      }
      dst.data[out + 3] = 255;
    }
  }
  return dst;
}

function crop(src, x, y, w, h) {
  const dst = createCanvas(w, h);
  for (let yy = 0; yy < h; yy += 1) {
    for (let xx = 0; xx < w; xx += 1) {
      const srcOffset = ((y + yy) * src.width + (x + xx)) * 4;
      const outOffset = (yy * w + xx) * 4;
      dst.data.set(src.data.subarray(srcOffset, srcOffset + 4), outOffset);
    }
  }
  return dst;
}

function addNoise(src, amplitude, seed) {
  const dst = { width: src.width, height: src.height, data: new Uint8ClampedArray(src.data) };
  let state = seed >>> 0;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
  for (let i = 0; i < dst.data.length; i += 4) {
    const delta = Math.round((next() * 2 - 1) * amplitude);
    dst.data[i] = Math.max(0, Math.min(255, dst.data[i] + delta));
    dst.data[i + 1] = Math.max(0, Math.min(255, dst.data[i + 1] + delta));
    dst.data[i + 2] = Math.max(0, Math.min(255, dst.data[i + 2] + delta));
  }
  return dst;
}

function drawCross(image, cx, cy, radius) {
  for (let d = -radius; d <= radius; d += 1) {
    for (let thick = -2; thick <= 2; thick += 1) {
      setPixel(image, cx + d, cy + d + thick, 120, 120, 120);
      setPixel(image, cx + d, cy - d + thick, 120, 120, 120);
    }
  }
}

function drawMiniCow(image, cx, cy, radius) {
  for (let y = -radius; y <= radius; y += 1) {
    for (let x = -radius; x <= radius; x += 1) {
      if (x * x + y * y <= radius * radius) setPixel(image, cx + x, cy + y, 250, 240, 226);
    }
  }
  for (let y = -Math.floor(radius * 0.5); y <= Math.floor(radius * 0.5); y += 1) {
    for (let x = -Math.floor(radius * 0.55); x <= Math.floor(radius * 0.55); x += 1) {
      if (x * x + y * y <= (radius * 0.55) ** 2) setPixel(image, cx + x, cy + y, 141, 76, 44);
    }
  }
  for (let d = -3; d <= 3; d += 1) {
    setPixel(image, cx - radius * 0.2 + d, cy - radius * 0.15, 40, 28, 18);
    setPixel(image, cx + radius * 0.2 + d, cy - radius * 0.15, 40, 28, 18);
  }
}

function hslToRgb(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r = 0;
  let g = 0;
  let b = 0;
  if (hp < 1) [r, g, b] = [c, x, 0];
  else if (hp < 2) [r, g, b] = [x, c, 0];
  else if (hp < 3) [r, g, b] = [0, c, x];
  else if (hp < 4) [r, g, b] = [0, x, c];
  else if (hp < 5) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const m = l - c / 2;
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

function makeRng(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0xffffffff;
  };
}

/** 多源随机生长，生成 size 个 4-连通区域。 */
function generateRegions(size, rng) {
  const total = size * size;
  const grid = new Int16Array(total).fill(-1);
  const frontier = [];
  const seeds = [];
  let attempts = 0;
  while (seeds.length < size && attempts < 4000) {
    attempts += 1;
    const index = Math.floor(rng() * total);
    if (grid[index] !== -1) continue;
    const row = Math.floor(index / size);
    const col = index % size;
    const tooClose = seeds.some((s) => {
      const sr = Math.floor(s / size);
      const sc = s % size;
      return Math.abs(sr - row) + Math.abs(sc - col) < 2;
    });
    if (tooClose && attempts < 3000) continue;
    grid[index] = seeds.length;
    seeds.push(index);
    frontier.push([index]);
  }
  // 极端情况（尺寸太小或随机失败）补足种子。
  while (seeds.length < size) {
    for (let i = 0; i < total && seeds.length < size; i += 1) {
      if (grid[i] !== -1) continue;
      grid[i] = seeds.length;
      seeds.push(i);
      frontier.push([i]);
    }
  }

  const neighbours = (index) => {
    const row = Math.floor(index / size);
    const col = index % size;
    const list = [];
    if (row > 0) list.push(index - size);
    if (row < size - 1) list.push(index + size);
    if (col > 0) list.push(index - 1);
    if (col < size - 1) list.push(index + 1);
    return list;
  };

  let remaining = total - seeds.length;
  let guard = 0;
  while (remaining > 0 && guard < total * 40) {
    guard += 1;
    const active = [];
    for (let r = 0; r < size; r += 1) if (frontier[r].length > 0) active.push(r);
    if (active.length === 0) break;
    const region = active[Math.floor(rng() * active.length)];
    const list = frontier[region];
    let extended = false;
    let tries = 0;
    while (list.length > 0 && !extended && tries < 6) {
      tries += 1;
      const pick = Math.floor(rng() * list.length);
      const cell = list[pick];
      const options = neighbours(cell).filter((nb) => grid[nb] === -1);
      if (options.length === 0) {
        list.splice(pick, 1);
        continue;
      }
      const chosen = options[Math.floor(rng() * options.length)];
      grid[chosen] = region;
      list.push(chosen);
      remaining -= 1;
      extended = true;
    }
    if (!extended && list.length === 0) continue;
  }

  // 兜底：把剩余未分配格并入任意有邻接的区域。
  for (let i = 0; i < total; i += 1) {
    if (grid[i] !== -1) continue;
    for (const nb of neighbours(i)) {
      if (grid[nb] !== -1) {
        grid[i] = grid[nb];
        break;
      }
    }
    if (grid[i] === -1) grid[i] = 0;
  }

  const regions = [];
  for (let row = 0; row < size; row += 1) {
    regions.push(Array.from(grid.subarray(row * size, (row + 1) * size)));
  }
  return regions;
}

function drawSyntheticScreenshot({ size, seed, width = 900, height = 1560 }) {
  const rng = makeRng(seed);
  const regions = generateRegions(size, rng);
  const image = createCanvas(width, height, [246, 242, 236, 255]);
  const boardSize = Math.min(width - 120, height - 560);
  const boardX = Math.round((width - boardSize) / 2);
  const boardY = Math.round((height - boardSize) / 2);

  // 顶部装饰文字条
  fillRect(image, width / 2 - 110, 120, 220, 34, 70, 64, 56);
  fillRect(image, width / 2 - 150, 176, 300, 40, 228, 222, 212);
  // 底部按钮装饰
  for (let i = 0; i < 3; i += 1) {
    roundedRect(image, 70 + i * 270, height - 190, 200, 66, 24, 232, 226, 216);
  }

  // 棋盘外框
  roundedRect(image, boardX - 18, boardY - 18, boardSize + 36, boardSize + 36, 26, 255, 253, 250);

  const cell = boardSize / size;
  const palette = Array.from({ length: size }, (_, index) => {
    const hue = (index * 360) / size + 12;
    return hslToRgb(hue, 0.48, 0.66 - (index % 2) * 0.05);
  });

  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      const region = regions[row][col];
      const [r, g, b] = palette[region];
      const x0 = boardX + col * cell;
      const y0 = boardY + row * cell;
      // 留出 2px 浅色缝隙模拟格线
      fillRect(image, x0 + 1, y0 + 1, cell - 2, cell - 2, r, g, b);
      // 轻微高光
      for (let yy = 0; yy < cell * 0.35; yy += 1) {
        for (let xx = 1; xx < cell - 1; xx += 1) {
          const offset = (Math.floor(y0 + 1 + yy) * width + Math.floor(x0 + 1 + xx)) * 4;
          if (offset > 0 && offset + 2 < image.data.length) {
            image.data[offset] = Math.min(255, image.data[offset] + 4);
            image.data[offset + 1] = Math.min(255, image.data[offset + 1] + 4);
            image.data[offset + 2] = Math.min(255, image.data[offset + 2] + 4);
          }
        }
      }
    }
  }
  return { image, regions };
}

function createBlankScreenshot() {
  const image = createCanvas(720, 1280, [250, 247, 241, 255]);
  const gradientStep = 6;
  for (let y = 0; y < image.height; y += 1) {
    const shade = 250 - Math.floor(y / 40) * 2;
    for (let x = 0; x < image.width; x += gradientStep) {
      fillRect(image, x, y, gradientStep, 1, shade, shade - 2, shade - 6);
    }
  }
  fillRect(image, 220, 420, 280, 40, 60, 56, 50);
  fillRect(image, 180, 500, 360, 22, 160, 152, 140);
  fillRect(image, 250, 560, 220, 22, 160, 152, 140);
  return image;
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const manifest = { variants: [], synthetic: [], negative: [] };

  if (fs.existsSync(REAL_SAMPLE)) {
    const real = readPng(REAL_SAMPLE);
    console.log('生成真实截图变体…', real.width, '×', real.height);

    writePng(scaleBilinear(real, 0.5), 'real-half.png');
    manifest.variants.push({
      file: 'real-half.png',
      label: '0.5× 缩放',
      width: Math.round(real.width * 0.5),
      height: Math.round(real.height * 0.5),
    });

    writePng(scaleBilinear(real, 0.75), 'real-075.png');
    manifest.variants.push({
      file: 'real-075.png',
      label: '0.75× 缩放',
      width: Math.round(real.width * 0.75),
      height: Math.round(real.height * 0.75),
    });

    writeJpeg(real, 'real-jpeg-q70.jpg', 70);
    manifest.variants.push({
      file: 'real-jpeg-q70.jpg',
      label: 'JPEG 质量 70',
      width: real.width,
      height: real.height,
    });

    writePng(crop(real, 0, 560, real.width, 1800), 'real-crop.png');
    manifest.variants.push({
      file: 'real-crop.png',
      label: '裁剪（仅保留棋盘周边）',
      width: real.width,
      height: 1800,
    });

    writePng(addNoise(real, 6, 20261220), 'real-noisy.png');
    manifest.variants.push({
      file: 'real-noisy.png',
      label: '加入压缩噪声',
      width: real.width,
      height: real.height,
    });

    const marked = {
      width: real.width,
      height: real.height,
      data: new Uint8ClampedArray(real.data),
    };
    // 棋盘 bounds 约 (45, 826, 1117, 1117)；按 10×10 计算每格中心。
    const cellSize = 1117 / 10;
    for (const [row, col] of [
      [1, 1],
      [2, 4],
      [5, 2],
      [6, 8],
      [8, 5],
    ]) {
      drawCross(marked, 45 + (col + 0.5) * cellSize, 826 + (row + 0.5) * cellSize, 16);
    }
    for (const [row, col] of [
      [0, 5],
      [4, 0],
      [9, 2],
    ]) {
      drawMiniCow(marked, 45 + (col + 0.5) * cellSize, 826 + (row + 0.5) * cellSize, 20);
    }
    writePng(marked, 'real-marked.png');
    manifest.variants.push({
      file: 'real-marked.png',
      label: '含叉号与小牛标记',
      width: real.width,
      height: real.height,
    });
  } else {
    console.log('未找到真实截图，跳过真实变体。');
  }

  for (const [size, seed] of [
    [6, 6106],
    [8, 8208],
    [15, 15015],
  ]) {
    const { image, regions } = drawSyntheticScreenshot({ size, seed });
    const file = `synth-${size}x${size}.png`;
    writePng(image, file);
    manifest.synthetic.push({ file, size, regions });
    console.log('生成合成棋盘', file);
  }

  writePng(createBlankScreenshot(), 'blank.png');
  manifest.negative.push({ file: 'blank.png', label: '非棋盘图片' });

  fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));
  console.log('样本已写入', path.relative(ROOT, OUT_DIR));
}

main();
