import { describe, expect, it } from 'vitest';
import {
  hasBlockingIssue,
  renumberByFirstAppearance,
  validateBoard,
  validateSolution,
} from '@/core/validation/board';
import type { Board, RGB } from '@/types';

const colors = (n: number): RGB[] => Array.from({ length: n }, () => ({ r: 0, g: 0, b: 0 }));
const valid4: Board = {
  size: 4,
  regions: [
    [0, 0, 1, 1],
    [0, 0, 1, 1],
    [2, 2, 3, 3],
    [2, 2, 3, 3],
  ],
  colors: colors(4),
};

describe('validateBoard', () => {
  it('合法棋盘没有阻断性问题', () => {
    expect(hasBlockingIssue(validateBoard(valid4))).toBe(false);
  });

  it('行数不符', () => {
    const issues = validateBoard({ ...valid4, regions: [[0, 0, 1, 1]] });
    expect(issues.map((i) => i.code)).toContain('REGION_ROW_COUNT');
  });

  it('区域数量不等于规格', () => {
    const issues = validateBoard({
      size: 4,
      regions: [
        [0, 0, 0, 0],
        [0, 0, 0, 0],
        [1, 1, 1, 1],
        [1, 1, 1, 1],
      ],
      colors: colors(2),
    });
    expect(issues.map((i) => i.code)).toContain('REGION_TOTAL');
  });

  it('区域编号不连续', () => {
    const issues = validateBoard({
      size: 4,
      regions: [
        [0, 0, 1, 1],
        [0, 0, 1, 1],
        [2, 2, 4, 4],
        [2, 2, 4, 4],
      ],
      colors: colors(4),
    });
    expect(issues.map((i) => i.code)).toContain('REGION_GAP');
  });

  it('固定小牛冲突与越界', () => {
    const issues = validateBoard({
      ...valid4,
      fixedCows: [
        { row: 0, col: 0 },
        { row: 0, col: 1 },
        { row: 9, col: 9 },
      ],
      excludedCells: [{ row: 0, col: 0 }],
    });
    const codes = issues.map((i) => i.code);
    expect(codes).toContain('FIXED_DUPLICATE_ROW');
    expect(codes).toContain('FIXED_RANGE');
    expect(codes).toContain('EXCLUDED_CONFLICT');
  });
});

describe('validateSolution', () => {
  it('正确解通过独立复核', () => {
    const positions = [
      { row: 0, col: 2 },
      { row: 1, col: 0 },
      { row: 2, col: 3 },
      { row: 3, col: 1 },
    ];
    expect(validateSolution(valid4, positions)).toEqual([]);
  });

  it('行重复被拒绝', () => {
    const positions = [
      { row: 0, col: 2 },
      { row: 0, col: 0 },
      { row: 2, col: 3 },
      { row: 3, col: 1 },
    ];
    expect(validateSolution(valid4, positions).length).toBeGreaterThan(0);
  });

  it('斜向相邻被拒绝', () => {
    const positions = [
      { row: 0, col: 0 },
      { row: 1, col: 1 },
      { row: 2, col: 3 },
      { row: 3, col: 2 },
    ];
    expect(validateSolution(valid4, positions)).toContain('(1, 1) 与 (2, 2) 斜向相邻。');
  });
});

describe('renumberByFirstAppearance', () => {
  it('按首次出现顺序重编号', () => {
    expect(
      renumberByFirstAppearance([
        [5, 5, 9],
        [7, 5, 9],
      ]),
    ).toEqual([
      [0, 0, 1],
      [2, 0, 1],
    ]);
  });
});
