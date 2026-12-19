import type { CellSample, PixelBuffer, Rect, RGB } from '../../types';
import { colorDispersion, medianColor, pixelAt } from '../image/pixels';
import { recognitionParams } from './params';

/** 把棋盘框均分为 size×size 的格子矩形（与 bounds 同一坐标系）。 */
export function buildCellRects(bounds: Rect, size: number): Rect[][] {
  const cellW = bounds.width / size;
  const cellH = bounds.height / size;
  const rects: Rect[][] = [];
  for (let row = 0; row < size; row += 1) {
    const line: Rect[] = [];
    for (let col = 0; col < size; col += 1) {
      line.push({
        x: bounds.x + col * cellW,
        y: bounds.y + row * cellH,
        width: cellW,
        height: cellH,
      });
    }
    rects.push(line);
  }
  return rects;
}

function collectSamples(image: PixelBuffer, rect: Rect): RGB[] {
  const insetX = Math.min(
    rect.width * 0.4,
    Math.max(0, rect.width * recognitionParams.cellInsetRatio),
  );
  const insetY = Math.min(
    rect.height * 0.4,
    Math.max(0, rect.height * recognitionParams.cellInsetRatio),
  );
  const left = rect.x + insetX;
  const top = rect.y + insetY;
  const width = Math.max(1, rect.width - insetX * 2);
  const height = Math.max(1, rect.height - insetY * 2);
  const grid = recognitionParams.sampleGrid;
  const samples: RGB[] = [];
  for (let row = 0; row < grid; row += 1) {
    for (let col = 0; col < grid; col += 1) {
      samples.push(
        pixelAt(image, left + (width * (col + 0.5)) / grid, top + (height * (row + 0.5)) / grid),
      );
    }
  }
  return samples;
}

/** 逐格采样，用中位色抵抗噪声与局部高光。 */
export function sampleCells(image: PixelBuffer, bounds: Rect, size: number): CellSample[] {
  const rects = buildCellRects(bounds, size);
  const samples: CellSample[] = [];
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      const rect = rects[row]?.[col];
      if (!rect) continue;
      const points = collectSamples(image, rect);
      samples.push({
        row,
        col,
        rgb: medianColor(points),
        dispersion: colorDispersion(points),
      });
    }
  }
  return samples;
}
