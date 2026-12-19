import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import jpeg from 'jpeg-js';
import { PNG } from 'pngjs';
import { beforeAll, describe, expect, it } from 'vitest';
import { detectBoard } from '@/core/detection/boardDetector';
import { recognizeBoard } from '@/core/pipeline/recognize';
import { solveBoard } from '@/core/solver/solve';
import { renumberByFirstAppearance } from '@/core/validation/board';
import type { PixelBuffer } from '@/types';

const GENERATED_DIR = resolve(process.cwd(), 'tests/fixtures/generated');
const MANIFEST_PATH = resolve(GENERATED_DIR, 'manifest.json');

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
const EXPECTED_COLUMNS = [5, 3, 1, 7, 0, 9, 4, 6, 8, 2];

interface Manifest {
  variants: { file: string; label: string; width: number; height: number }[];
  synthetic: { file: string; size: number; regions: number[][] }[];
  negative: { file: string; label: string }[];
}

function loadImage(file: string): PixelBuffer {
  const full = resolve(GENERATED_DIR, file);
  if (file.endsWith('.jpg') || file.endsWith('.jpeg')) {
    const decoded = jpeg.decode(readFileSync(full), { useTArray: true, formatAsRGBA: true });
    return {
      width: decoded.width,
      height: decoded.height,
      data: new Uint8ClampedArray(
        decoded.data.buffer,
        decoded.data.byteOffset,
        decoded.data.byteLength,
      ),
    };
  }
  const png = PNG.sync.read(readFileSync(full));
  return {
    width: png.width,
    height: png.height,
    data: new Uint8ClampedArray(png.data.buffer, png.data.byteOffset, png.data.byteLength),
  };
}

let manifest: Manifest;

beforeAll(() => {
  if (!existsSync(MANIFEST_PATH)) {
    execFileSync(process.execPath, ['tools/gen-fixtures.mjs'], { stdio: 'ignore' });
  }
  manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) as Manifest;
}, 120_000);

describe('识别鲁棒性回归（合成样本与真实截图变体）', () => {
  it('真实截图变体：规格、分区与答案全部正确', () => {
    if (manifest.variants.length === 0) return;
    for (const variant of manifest.variants) {
      const image = loadImage(variant.file);
      const started = performance.now();
      const detection = detectBoard(image);
      const result = recognizeBoard(image);
      const elapsed = Math.round(performance.now() - started);
      expect(detection, variant.file).not.toBeNull();
      expect(detection?.size, variant.file).toBe(10);
      expect(result, variant.file).not.toBeNull();
      if (!result) continue;
      expect(renumberByFirstAppearance(result.board.regions), variant.file).toEqual(
        renumberByFirstAppearance(LEVEL_144_REGIONS),
      );
      const solved = solveBoard(result.board);
      expect(solved.status, variant.file).toBe('UNIQUE');
      expect(
        solved.positions.map((p) => p.col),
        variant.file,
      ).toEqual(EXPECTED_COLUMNS);
      console.log(
        `[variant] ${variant.label} (${variant.file}) → ${elapsed}ms, 置信度 ${result.confidence.toFixed(3)}`,
      );
    }
  });

  it('合成棋盘：6×6 / 8×8 / 15×15 规格与分区正确', () => {
    for (const sample of manifest.synthetic) {
      const image = loadImage(sample.file);
      const started = performance.now();
      const detection = detectBoard(image);
      const result = recognizeBoard(image);
      const elapsed = Math.round(performance.now() - started);
      expect(detection?.size, sample.file).toBe(sample.size);
      expect(result, sample.file).not.toBeNull();
      if (!result) continue;
      expect(renumberByFirstAppearance(result.board.regions), sample.file).toEqual(
        renumberByFirstAppearance(sample.regions),
      );
      console.log(
        `[synthetic] ${sample.size}×${sample.size} → ${elapsed}ms, 置信度 ${result.confidence.toFixed(3)}`,
      );
    }
  });

  it('非棋盘图片不会被误判为棋盘', () => {
    for (const sample of manifest.negative) {
      const image = loadImage(sample.file);
      expect(detectBoard(image), sample.file).toBeNull();
    }
  });
});
