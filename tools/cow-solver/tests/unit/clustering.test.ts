import { describe, expect, it } from 'vitest';
import { clusterCells } from '@/core/clustering/colorClustering';
import { renumberByFirstAppearance } from '@/core/validation/board';
import type { CellSample, RGB } from '@/types';

const RED: RGB = { r: 205, g: 70, b: 58 };
const GREEN: RGB = { r: 62, g: 158, b: 84 };
const BLUE: RGB = { r: 58, g: 92, b: 192 };
const YELLOW: RGB = { r: 222, g: 190, b: 62 };

function makeSamples(regions: number[][], colors: RGB[]): CellSample[] {
  const samples: CellSample[] = [];
  regions.forEach((line, row) => {
    line.forEach((region, col) => {
      samples.push({
        row,
        col,
        rgb: colors[region] ?? { r: 0, g: 0, b: 0 },
        dispersion: 0.4,
      });
    });
  });
  return samples;
}

function isConnected(regions: number[][], cluster: number): boolean {
  const size = regions.length;
  const cells: { row: number; col: number }[] = [];
  for (let row = 0; row < size; row += 1) {
    for (let col = 0; col < size; col += 1) {
      if (regions[row]?.[col] === cluster) cells.push({ row, col });
    }
  }
  if (cells.length === 0) return false;
  const first = cells[0];
  if (!first) return false;
  const seen = new Set<string>();
  const stack = [first];
  seen.add(`${first.row},${first.col}`);
  while (stack.length > 0) {
    const current = stack.pop();
    if (!current) break;
    for (const [dr, dc] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ]) {
      const row = current.row + (dr ?? 0);
      const col = current.col + (dc ?? 0);
      const key = `${row},${col}`;
      if (row < 0 || col < 0 || row >= size || col >= size) continue;
      if (seen.has(key) || regions[row]?.[col] !== cluster) continue;
      seen.add(key);
      stack.push({ row, col });
    }
  }
  return seen.size === cells.length;
}

function clusterCounts(regions: number[][], size: number): number[] {
  const counts = new Array<number>(size).fill(0);
  for (const line of regions) {
    for (const cluster of line) counts[cluster] = (counts[cluster] ?? 0) + 1;
  }
  return counts;
}

describe('clusterCells', () => {
  it('四种明显不同的颜色被正确分成四个区域', () => {
    const regions = [
      [0, 0, 1, 1],
      [0, 0, 1, 1],
      [2, 2, 3, 3],
      [2, 2, 3, 3],
    ];
    const result = clusterCells(makeSamples(regions, [RED, GREEN, BLUE, YELLOW]), 4);
    expect(renumberByFirstAppearance(result.regions)).toEqual(renumberByFirstAppearance(regions));
    expect(result.colors).toHaveLength(4);
    expect(result.separation).toBeGreaterThan(20);
    expect(result.connectivityFixes).toBe(0);
  });

  it('不连通的同色碎片会被并入相邻区域，并保持每个区域连通', () => {
    const regions = [
      [0, 0, 0, 3],
      [0, 1, 1, 1],
      [0, 1, 0, 1],
      [2, 1, 1, 1],
    ];
    const result = clusterCells(makeSamples(regions, [RED, GREEN, BLUE, YELLOW]), 4);
    expect(result.connectivityFixes).toBeGreaterThan(0);
    // 孤立的 (2,2) 被并入包围它的区域，而不是保留为同色碎片。
    const counts = clusterCounts(result.regions, 4);
    expect(counts.every((count) => count > 0)).toBe(true);
    for (let cluster = 0; cluster < 4; cluster += 1) {
      expect(isConnected(result.regions, cluster)).toBe(true);
    }
    expect(result.regions[2]?.[2]).toBe(result.regions[1]?.[2]);
  });

  it('颜色种类少于规格时仍输出恰好 size 个非空区域', () => {
    const regions = Array.from({ length: 4 }, () => [0, 0, 1, 1]);
    const result = clusterCells(makeSamples(regions, [RED, GREEN, BLUE, YELLOW]), 4);
    const counts = clusterCounts(result.regions, 4);
    expect(counts.every((count) => count > 0)).toBe(true);
    expect(counts.reduce((sum, count) => sum + count, 0)).toBe(16);
  });

  it('颜色较接近的两个区域仍会分开', () => {
    const closeA: RGB = { r: 196, g: 150, b: 132 };
    const closeB: RGB = { r: 212, g: 158, b: 140 };
    const regions = [
      [0, 0],
      [1, 1],
    ];
    const result = clusterCells(makeSamples(regions, [closeA, closeB]), 2);
    const counts = clusterCounts(result.regions, 2);
    expect(counts.every((count) => count > 0)).toBe(true);
    expect(result.regions[0]?.[0]).toBe(result.regions[0]?.[1]);
    expect(result.regions[1]?.[0]).toBe(result.regions[1]?.[1]);
    expect(result.regions[0]?.[0]).not.toBe(result.regions[1]?.[0]);
  });

  it('汇总采样离散度用于置信度评估', () => {
    const regions = [
      [0, 1],
      [2, 3],
    ];
    const samples = makeSamples(regions, [RED, GREEN, BLUE, YELLOW]);
    const result = clusterCells(samples, 4);
    expect(result.meanDispersion).toBeCloseTo(0.4, 5);
  });
});
