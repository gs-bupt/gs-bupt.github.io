import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { PNG } from 'pngjs';
import { beforeAll, describe, expect, it } from 'vitest';
import { solveBoard } from '@/core/solver/solve';
import { detectBoard } from '@/core/detection/boardDetector';
import { recognizeBoard, recognizeWithBounds } from '@/core/pipeline/recognize';
import { renumberByFirstAppearance, validateBoard } from '@/core/validation/board';
import type { PixelBuffer } from '@/types';

/** 第 144 关验收矩阵（仅测试使用）。 */
const LEVEL_144_REGIONS = [
  [1, 1, 2, 2, 2, 3, 4, 4, 4, 4],
  [1, 2, 2, 2, 2, 4, 4, 4, 4, 4],
  [1, 1, 2, 2, 4, 4, 4, 4, 4, 4],
  [1, 1, 5, 6, 6, 6, 6, 4, 7, 7],
  [8, 5, 5, 6, 6, 6, 9, 9, 9, 7],
  [5, 5, 5, 5, 6, 6, 9, 9, 7, 7],
  [0, 0, 5, 5, 5, 6, 9, 9, 7, 7],
  [0, 0, 5, 5, 5, 6, 6, 9, 9, 7],
  [0, 0, 0, 6, 6, 6, 9, 9, 9, 7],
  [0, 0, 0, 6, 6, 6, 9, 9, 7, 7],
];

const SAMPLE_PATH = resolve(process.cwd(), '示例图像.png');
const hasSample = existsSync(SAMPLE_PATH);

function loadPng(path: string): PixelBuffer {
  const png = PNG.sync.read(readFileSync(path));
  return {
    width: png.width,
    height: png.height,
    data: new Uint8ClampedArray(png.data.buffer, png.data.byteOffset, png.data.byteLength),
  };
}

function firstAppearance(regions: readonly (readonly number[])[]): number[][] {
  return renumberByFirstAppearance(regions);
}

describe.skipIf(!hasSample)('真实截图 · 第 144 关', () => {
  let image: PixelBuffer;

  beforeAll(() => {
    image = loadPng(SAMPLE_PATH);
  });

  it('自动定位 10×10 棋盘', () => {
    const started = performance.now();
    const detection = detectBoard(image);
    const elapsed = performance.now() - started;
    console.log('检测耗时', Math.round(elapsed), 'ms', detection);
    expect(detection).not.toBeNull();
    expect(detection?.size).toBe(10);
    expect(detection?.diagnostics.cellSizePx).toBeGreaterThan(50);
  });

  it('100 格分区与标准矩阵一致', () => {
    const result = recognizeBoard(image);
    expect(result).not.toBeNull();
    if (!result) return;
    expect(result.board.size).toBe(10);
    expect(firstAppearance(result.board.regions)).toEqual(firstAppearance(LEVEL_144_REGIONS));
    console.log('置信度', result.confidence, '警告', result.warnings);
  });

  it('识别结果求解得到验收答案', () => {
    const result = recognizeBoard(image);
    expect(result).not.toBeNull();
    if (!result) return;
    expect(validateBoard(result.board).filter((i) => i.severity === 'error')).toEqual([]);
    const solved = solveBoard(result.board);
    expect(solved.status).toBe('UNIQUE');
    expect(solved.positions.map((p) => p.col)).toEqual([5, 3, 1, 7, 0, 9, 4, 6, 8, 2]);
  });

  it('手动框选重新识别与自动识别一致', () => {
    const auto = recognizeBoard(image);
    expect(auto).not.toBeNull();
    if (!auto) return;
    const manual = recognizeWithBounds(image, auto.bounds, 10);
    expect(firstAppearance(manual.board.regions)).toEqual(firstAppearance(LEVEL_144_REGIONS));
  });
});
