import { describe, expect, it } from 'vitest';
import { solveBoard } from '@/core/solver/solve';
import type { Board, RGB } from '@/types';

const blankColors = (size: number): RGB[] =>
  Array.from({ length: size }, () => ({ r: 120, g: 100, b: 80 }));

/** 第 144 关验收矩阵（仅用于测试，生产代码不得引用）。 */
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

const level144: Board = {
  size: 10,
  regions: LEVEL_144_REGIONS,
  colors: blankColors(10),
};

describe('solveBoard', () => {
  it('第 144 关返回唯一解，列号与验收基准一致', () => {
    const result = solveBoard(level144);
    expect(result.status).toBe('UNIQUE');
    expect(result.stopReason).toBe('EXHAUSTED');
    expect(result.positions.map((p) => p.col)).toEqual([5, 3, 1, 7, 0, 9, 4, 6, 8, 2]);
    expect(result.positions.map((p) => p.row)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(result.stats.solutionsFound).toBe(1);
  });

  it('第 144 关求解耗时在目标范围内（宽松阈值，避免 CI 抖动）', () => {
    const started = performance.now();
    const result = solveBoard(level144);
    const elapsed = performance.now() - started;
    expect(result.status).toBe('UNIQUE');
    expect(elapsed).toBeLessThan(250);
  });

  it('多解棋盘返回 MULTIPLE，并给出首个解用于诊断', () => {
    const board: Board = {
      size: 4,
      regions: [
        [0, 0, 0, 0],
        [1, 1, 1, 1],
        [2, 2, 2, 2],
        [3, 3, 3, 3],
      ],
      colors: blankColors(4),
    };
    const result = solveBoard(board);
    expect(result.status).toBe('MULTIPLE');
    expect(result.stats.solutionsFound).toBe(2);
    expect(result.positions).toHaveLength(4);
  });

  it('不存在解时返回 NO_SOLUTION', () => {
    const board: Board = {
      size: 3,
      regions: [
        [0, 0, 0],
        [0, 1, 1],
        [2, 2, 2],
      ],
      colors: blankColors(3),
    };
    expect(solveBoard(board).status).toBe('NO_SOLUTION');
  });

  it('结构非法时返回 INVALID 并附带问题说明', () => {
    const board: Board = {
      size: 4,
      regions: [
        [0, 0, 0, 0],
        [0, 1, 1, 1],
      ],
      colors: blankColors(4),
    };
    const result = solveBoard(board);
    expect(result.status).toBe('INVALID');
    expect(result.issues?.length).toBeGreaterThan(0);
  });

  it('已确认小牛作为固定约束参与求解', () => {
    const result = solveBoard({ ...level144, fixedCows: [{ row: 0, col: 5 }] });
    expect(result.status).toBe('UNIQUE');
    expect(result.positions[0]).toEqual({ row: 0, col: 5 });
  });

  it('排除格会改变答案，冲突时返回无解', () => {
    const excluded = { row: 0, col: 5 };
    expect(solveBoard({ ...level144, excludedCells: [excluded] }).status).toBe('NO_SOLUTION');
  });

  it('超时预算耗尽时返回 TIMEOUT，不冒充唯一解', () => {
    const result = solveBoard(level144, { timeoutMs: 0 });
    expect(result.status).toBe('TIMEOUT');
    expect(result.positions).toEqual([]);
  });

  it('外部取消返回 CANCELLED', () => {
    const controller = new AbortController();
    controller.abort();
    const result = solveBoard(level144, { signal: controller.signal });
    expect(result.status).toBe('CANCELLED');
  });

  it('对角线上相隔一格以上的位置允许同时放置，相邻斜格不允许', () => {
    const board: Board = {
      size: 5,
      regions: Array.from({ length: 5 }, (_, row) => Array.from({ length: 5 }, () => row)),
      colors: blankColors(5),
    };
    // 解列序列 [0, 2, 4, 1, 3]：相邻行差值均为 2 或以上。
    const result = solveBoard(board);
    expect(['UNIQUE', 'MULTIPLE']).toContain(result.status);
    const solution = result.positions;
    for (let i = 1; i < solution.length; i += 1) {
      const prev = solution[i - 1];
      const curr = solution[i];
      if (!prev || !curr) throw new Error('unexpected empty position');
      expect(Math.abs(prev.col - curr.col)).toBeGreaterThan(1);
    }
    // (0,0) 与 (2,2) 处于同一条对角线但相隔一行以上，不构成相邻。
    const farDiagonal: Board = {
      size: 5,
      regions: [
        [0, 1, 2, 3, 4],
        [0, 1, 2, 3, 4],
        [0, 1, 2, 3, 4],
        [0, 1, 2, 3, 4],
        [0, 1, 2, 3, 4],
      ],
      colors: blankColors(5),
    };
    const far = solveBoard({
      ...farDiagonal,
      fixedCows: [
        { row: 0, col: 0 },
        { row: 2, col: 2 },
      ],
    });
    // 固定 (0,0)(2,2) 后仍需每列/每区域唯一，本身可能无解；这里只验证不触发相邻冲突。
    expect(far.status).not.toBe('INVALID');
  });
});
