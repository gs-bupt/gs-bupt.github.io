import type { Board, Position, SolveOptions, SolveResult, SolveStatus } from '../../types';
import { hasBlockingIssue, validateBoard } from '../validation/board';

const DEFAULT_TIMEOUT_MS = 5000;
/** 每处理多少节点检查一次时钟与取消信号，避免高频调用 performance.now。 */
const NODE_CHECK_INTERVAL = 1024;

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function positionsFromColumns(columns: ArrayLike<number>): Position[] {
  // 注意：不能直接对 Int16Array 调用 map——类型化数组的 map 返回类型化数组，
  // 会把 {row, col} 对象截断为数字。这里显式构造普通数组。
  const positions: Position[] = [];
  for (let row = 0; row < columns.length; row += 1) {
    positions.push({ row, col: columns[row] ?? 0 });
  }
  return positions;
}

function makeResult(
  status: SolveStatus,
  positions: readonly Position[],
  started: number,
  stats: { nodesVisited: number; solutionsFound: number },
  stopReason: SolveResult['stopReason'],
  issues?: readonly string[],
): SolveResult {
  return {
    status,
    positions,
    elapsedMs: Math.round((now() - started) * 100) / 100,
    stopReason,
    stats,
    ...(issues ? { issues } : {}),
  };
}

interface InternalStats {
  nodesVisited: number;
  solutionsFound: number;
}

type StopReason = 'none' | 'timeout' | 'cancelled' | 'second';

/**
 * 求解「每行/每列/每颜色区域恰好一头牛，且任意两头不得相邻」的棋盘。
 *
 * 搜索策略：逐行 DFS + 位掩码。行内尝试列时一次性排除：
 * 1. 该列已被占用；2. 该颜色区域已被占用；3. 与上一行小牛列差为 1（斜向相邻）。
 * 由于逐行放置，水平相邻不可能出现，垂直相邻被“列已占用”覆盖。
 *
 * 前向检查：剩余行必须能覆盖每个尚未使用的区域与每一列，否则剪枝。
 * 该检查只使用列/区域匹配这一必要条件，保守但有效。
 */
export function solveBoard(board: Board, options: SolveOptions = {}): SolveResult {
  const started = now();
  const stats: InternalStats = { nodesVisited: 0, solutionsFound: 0 };

  const issues = validateBoard(board);
  if (hasBlockingIssue(issues)) {
    return makeResult(
      'INVALID',
      [],
      started,
      stats,
      'EXHAUSTED',
      issues.filter((item) => item.severity === 'error').map((item) => item.message),
    );
  }

  const size = board.size;
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  if (options.signal?.aborted) {
    return makeResult('CANCELLED', [], started, stats, 'CANCELLED');
  }
  if (timeoutMs <= 0) {
    return makeResult('TIMEOUT', [], started, stats, 'TIMEOUT');
  }

  const deadline = started + timeoutMs;
  const maxNodes = options.maxNodes ?? Number.POSITIVE_INFINITY;

  const excluded = new Uint8Array(size * size);
  for (const cell of board.excludedCells ?? []) {
    excluded[cell.row * size + cell.col] = 1;
  }
  const fixedCol = new Int16Array(size).fill(-1);
  for (const cow of board.fixedCows ?? []) {
    fixedCol[cow.row] = cow.col;
  }

  const regions = board.regions;
  const chosen = new Int16Array(size).fill(-1);
  const solutions: Position[][] = [];
  // 用对象承载停止状态：闭包内赋值时 TypeScript 的控制流分析不会误窄化为初始字面量。
  const state: { stop: StopReason } = { stop: 'none' };

  const forwardCheck = (row: number, usedCols: number, usedRegions: number): boolean => {
    const regionAvail = new Uint8Array(size);
    const colAvail = new Uint8Array(size);
    for (let r = row + 1; r < size; r += 1) {
      const line = regions[r];
      if (!line) return false;
      const mustCol = fixedCol[r] ?? -1;
      for (let c = 0; c < size; c += 1) {
        if (usedCols & (1 << c)) continue;
        if (mustCol >= 0 && mustCol !== c) continue;
        if (excluded[r * size + c] === 1) continue;
        const region = line[c];
        if (region === undefined || usedRegions & (1 << region)) continue;
        regionAvail[region] = (regionAvail[region] ?? 0) + 1;
        colAvail[c] = (colAvail[c] ?? 0) + 1;
      }
    }
    for (let region = 0; region < size; region += 1) {
      if (usedRegions & (1 << region)) continue;
      if (regionAvail[region] === 0) return false;
    }
    for (let c = 0; c < size; c += 1) {
      if (usedCols & (1 << c)) continue;
      if (colAvail[c] === 0) return false;
    }
    return true;
  };

  const dfs = (row: number, usedCols: number, usedRegions: number, prevCol: number): void => {
    if (state.stop !== 'none') return;

    stats.nodesVisited += 1;
    if (stats.nodesVisited % NODE_CHECK_INTERVAL === 0) {
      if (options.signal?.aborted) {
        state.stop = 'cancelled';
        return;
      }
      if (now() > deadline || stats.nodesVisited >= maxNodes) {
        state.stop = 'timeout';
        return;
      }
    }

    if (row === size) {
      stats.solutionsFound += 1;
      solutions.push(positionsFromColumns(chosen));
      // 搜到第二组解即可确认多解，无需继续。
      if (solutions.length >= 2) state.stop = 'second';
      return;
    }

    const line = regions[row];
    if (!line) return;
    const mustCol = fixedCol[row] ?? -1;

    for (let col = 0; col < size; col += 1) {
      if (state.stop !== 'none') return;
      if (usedCols & (1 << col)) continue;
      if (mustCol >= 0 && mustCol !== col) continue;
      if (excluded[row * size + col] === 1) continue;
      if (row > 0 && Math.abs(col - prevCol) === 1) continue;
      const region = line[col];
      if (region === undefined) continue;
      if (usedRegions & (1 << region)) continue;

      const nextCols = usedCols | (1 << col);
      const nextRegions = usedRegions | (1 << region);
      chosen[row] = col;

      if (forwardCheck(row, nextCols, nextRegions)) {
        dfs(row + 1, nextCols, nextRegions, col);
      }
      chosen[row] = -1;
    }
  };

  dfs(0, 0, 0, -1);

  if (state.stop === 'cancelled') {
    return makeResult('CANCELLED', [], started, stats, 'CANCELLED');
  }
  if (state.stop === 'timeout') {
    // 超时前即使找到一组解，也不能据此认定唯一解。
    return makeResult('TIMEOUT', [], started, stats, 'TIMEOUT');
  }
  if (solutions.length >= 2) {
    return makeResult('MULTIPLE', solutions[0] ?? [], started, stats, 'SECOND_SOLUTION');
  }
  if (solutions.length === 1) {
    return makeResult('UNIQUE', solutions[0] ?? [], started, stats, 'EXHAUSTED');
  }
  return makeResult('NO_SOLUTION', [], started, stats, 'EXHAUSTED');
}
