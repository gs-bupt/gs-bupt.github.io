import type { Board, Position } from '../../types';

export type ValidationSeverity = 'error' | 'warning';

export interface ValidationIssue {
  readonly code: string;
  readonly message: string;
  readonly severity: ValidationSeverity;
}

const MIN_SIZE = 2;
const MAX_SIZE = 30;

function issue(
  code: string,
  message: string,
  severity: ValidationSeverity = 'error',
): ValidationIssue {
  return { code, message, severity };
}

function cellKey(row: number, col: number, size: number): number {
  return row * size + col;
}

export function isInsideBoard(size: number, row: number, col: number): boolean {
  return row >= 0 && row < size && col >= 0 && col < size;
}

/** 两头牛是否处于“相邻”关系：同行/同列（由调用方另行检查）或八邻域斜向。 */
export function isDiagonallyAdjacent(a: Position, b: Position): boolean {
  return Math.abs(a.row - b.row) === 1 && Math.abs(a.col - b.col) === 1;
}

/**
 * 校验棋盘定义本身是否可用于求解。
 * 只检查结构性问题；是否存在解由求解器负责。
 */
export function validateBoard(board: Board): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const { size } = board;

  if (!Number.isInteger(size) || size < MIN_SIZE || size > MAX_SIZE) {
    issues.push(issue('SIZE_RANGE', `棋盘规格必须在 ${MIN_SIZE}–${MAX_SIZE} 之间。`));
    return issues;
  }

  if (!Array.isArray(board.regions) || board.regions.length !== size) {
    issues.push(issue('REGION_ROW_COUNT', `分区矩阵应有 ${size} 行。`));
    return issues;
  }

  for (let row = 0; row < size; row += 1) {
    const line = board.regions[row];
    if (!Array.isArray(line) || line.length !== size) {
      issues.push(issue('REGION_COL_COUNT', `第 ${row + 1} 行分区长度应为 ${size}。`));
      return issues;
    }
    for (let col = 0; col < size; col += 1) {
      const region = line[col];
      if (typeof region !== 'number' || !Number.isInteger(region) || region < 0) {
        issues.push(issue('REGION_VALUE', `第 ${row + 1} 行第 ${col + 1} 列的区域编号无效。`));
        return issues;
      }
    }
  }

  // 区域编号应连续（0..k-1）。编号大小无业务含义，但必须可枚举。
  const regionIds = new Set<number>();
  for (const line of board.regions) {
    for (const region of line) regionIds.add(region);
  }
  for (let id = 0; id < regionIds.size; id += 1) {
    if (!regionIds.has(id)) {
      issues.push(issue('REGION_GAP', '区域编号不连续，请检查分区编辑结果。'));
      break;
    }
  }
  if (regionIds.size !== size) {
    // 规则要求恰好 size 个区域；区域数不符时任何答案都无法同时满足行列与区域约束。
    issues.push(
      issue('REGION_TOTAL', `颜色区域数量为 ${regionIds.size}，与棋盘规格 ${size} 不一致。`),
    );
  }

  if (board.colors && board.colors.length < regionIds.size) {
    issues.push(issue('COLOR_COUNT', '区域代表色数量少于区域数量。', 'warning'));
  }

  const fixedCows = board.fixedCows ?? [];
  const excluded = board.excludedCells ?? [];
  const fixedCells = new Set<number>();
  const fixedCols = new Map<number, number>();
  const fixedRegions = new Set<number>();

  for (const cow of fixedCows) {
    if (!isInsideBoard(size, cow.row, cow.col)) {
      issues.push(issue('FIXED_RANGE', '已确认的小牛位置超出棋盘范围。'));
      continue;
    }
    const key = cellKey(cow.row, cow.col, size);
    if (fixedCells.has(key)) continue;
    fixedCells.add(key);
    if (fixedCols.has(cow.row)) {
      issues.push(issue('FIXED_DUPLICATE_ROW', `第 ${cow.row + 1} 行出现了多头小牛。`));
    } else {
      fixedCols.set(cow.row, cow.col);
    }
    const region = board.regions[cow.row]?.[cow.col] ?? -1;
    if (fixedRegions.has(region)) {
      issues.push(issue('FIXED_DUPLICATE_REGION', '已确认的小牛占用了重复的颜色区域。'));
    }
    fixedRegions.add(region);
  }

  // 已确认小牛的列唯一与相邻关系
  const seenCols = new Set<number>();
  for (const cow of fixedCows) {
    if (!isInsideBoard(size, cow.row, cow.col)) continue;
    if (seenCols.has(cow.col)) {
      issues.push(issue('FIXED_DUPLICATE_COL', `第 ${cow.col + 1} 列出现了多头小牛。`));
    }
    seenCols.add(cow.col);
  }
  for (let i = 0; i < fixedCows.length; i += 1) {
    for (let j = i + 1; j < fixedCows.length; j += 1) {
      const a = fixedCows[i];
      const b = fixedCows[j];
      if (!a || !b) continue;
      if (isDiagonallyAdjacent(a, b)) {
        issues.push(issue('FIXED_ADJACENT', '已确认的小牛之间存在斜向相邻冲突。'));
      }
    }
  }
  for (const cell of excluded) {
    if (!isInsideBoard(size, cell.row, cell.col)) {
      issues.push(issue('EXCLUDED_RANGE', '排除格超出棋盘范围。'));
    } else if (fixedCells.has(cellKey(cell.row, cell.col, size))) {
      issues.push(issue('EXCLUDED_CONFLICT', '某个格子同时被标记为小牛与叉号。'));
    }
  }

  return issues;
}

export function hasBlockingIssue(issues: readonly ValidationIssue[]): boolean {
  return issues.some((item) => item.severity === 'error');
}

/**
 * 独立复核一个候选答案。与求解算法实现无关，用于防止搜索逻辑自身出错。
 * 返回空数组表示通过。
 */
export function validateSolution(board: Board, positions: readonly Position[]): string[] {
  const { size } = board;
  const errors: string[] = [];

  if (positions.length !== size) {
    errors.push(`答案应包含 ${size} 头小牛，实际 ${positions.length} 头。`);
    return errors;
  }

  const rows = new Set<number>();
  const cols = new Set<number>();
  const regions = new Set<number>();
  const cells = new Set<number>();

  for (const pos of positions) {
    if (!isInsideBoard(size, pos.row, pos.col)) {
      errors.push(`坐标 (${pos.row}, ${pos.col}) 超出棋盘范围。`);
      continue;
    }
    const region = board.regions[pos.row]?.[pos.col];
    if (region === undefined) {
      errors.push(`坐标 (${pos.row}, ${pos.col}) 无区域编号。`);
      continue;
    }
    if (cells.has(cellKey(pos.row, pos.col, size))) errors.push('存在重复的格子。');
    cells.add(cellKey(pos.row, pos.col, size));
    if (rows.has(pos.row)) errors.push(`第 ${pos.row + 1} 行有多头小牛。`);
    if (cols.has(pos.col)) errors.push(`第 ${pos.col + 1} 列有多头小牛。`);
    if (regions.has(region)) errors.push(`颜色区域 ${region} 内有多头小牛。`);
    rows.add(pos.row);
    cols.add(pos.col);
    regions.add(region);
  }

  for (let i = 0; i < positions.length; i += 1) {
    for (let j = i + 1; j < positions.length; j += 1) {
      const a = positions[i];
      const b = positions[j];
      if (!a || !b) continue;
      if (isDiagonallyAdjacent(a, b)) {
        errors.push(`(${a.row + 1}, ${a.col + 1}) 与 (${b.row + 1}, ${b.col + 1}) 斜向相邻。`);
      }
    }
  }

  const fixed = board.fixedCows ?? [];
  for (const cow of fixed) {
    if (!positions.some((pos) => pos.row === cow.row && pos.col === cow.col)) {
      errors.push(`已确认的小牛 (${cow.row + 1}, ${cow.col + 1}) 不在答案中。`);
    }
  }
  for (const cell of board.excludedCells ?? []) {
    if (positions.some((pos) => pos.row === cell.row && pos.col === cell.col)) {
      errors.push(`答案占用了排除格 (${cell.row + 1}, ${cell.col + 1})。`);
    }
  }

  return errors;
}

/**
 * 按首次出现顺序重编号区域。求解前与识别结果比较时都可使用，
 * 等价区域的编号置换不影响谜题本身。
 */
export function renumberByFirstAppearance(regions: readonly (readonly number[])[]): number[][] {
  const mapping = new Map<number, number>();
  let next = 0;
  return regions.map((line) =>
    line.map((region) => {
      let mapped = mapping.get(region);
      if (mapped === undefined) {
        mapped = next;
        next += 1;
        mapping.set(region, mapped);
      }
      return mapped;
    }),
  );
}
