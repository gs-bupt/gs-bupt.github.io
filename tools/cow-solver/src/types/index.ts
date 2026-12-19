/**
 * 全项目共享的数据模型。
 *
 * 约定：
 * - 所有索引从 0 开始；界面展示时行列 +1。
 * - `Rect` 的坐标系由使用方注明，禁止混用分析像素坐标、原图像素坐标与页面坐标。
 * - 核心算法只依赖本文件中的普通数据结构，不依赖 Vue / DOM / Canvas，便于移植。
 */

/** 棋盘坐标（0 起）。row 自上而下，col 自左向右。 */
export interface Position {
  readonly row: number;
  readonly col: number;
}

/** 轴对齐矩形，单位为像素。 */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** 0–255 的 RGB 三元组。 */
export interface RGB {
  readonly r: number;
  readonly g: number;
  readonly b: number;
}

/** 与 Canvas ImageData 兼容的最小接口，避免核心算法绑定 DOM 类型。 */
export interface PixelBuffer {
  readonly width: number;
  readonly height: number;
  /** RGBA，逐行排列，长度 = width * height * 4。 */
  readonly data: Uint8ClampedArray;
}

/**
 * 识别出的棋盘。
 *
 * `regions[row][col]` 为区域编号（0 起，仅表示分组，编号大小无业务含义）。
 * `colors` 与区域编号一一对应，是该区域的代表色。
 */
export interface Board {
  readonly size: number;
  readonly regions: readonly (readonly number[])[];
  readonly colors: readonly RGB[];
  /** 已确认的小牛位置（P1：来自用户确认的标记识别）。 */
  readonly fixedCows?: readonly Position[];
  /** 已确认排除的格子（P1：叉号）。 */
  readonly excludedCells?: readonly Position[];
}

/** 棋盘识别结果。bounds/cellBounds 均为方向校正后的原图像素坐标。 */
export interface RecognitionResult {
  readonly board: Board;
  readonly bounds: Rect;
  readonly cellBounds: readonly (readonly Rect[])[];
  /** 0–1 的启发式综合评分。 */
  readonly confidence: number;
  readonly warnings: readonly string[];
}

export type SolveStatus =
  'UNIQUE' | 'MULTIPLE' | 'NO_SOLUTION' | 'TIMEOUT' | 'CANCELLED' | 'INVALID';

export type SolveStopReason =
  'FIRST_SOLUTION' | 'SECOND_SOLUTION' | 'EXHAUSTED' | 'TIMEOUT' | 'CANCELLED';

export interface SolveResult {
  readonly status: SolveStatus;
  /** 首期仅 `UNIQUE` 时返回可绘制的答案；多解时为首个解，仅用于诊断。 */
  readonly positions: readonly Position[];
  readonly elapsedMs: number;
  readonly stopReason: SolveStopReason;
  /** 搜索统计，供性能评估与调试使用。 */
  readonly stats: {
    readonly nodesVisited: number;
    readonly solutionsFound: number;
  };
  /** 结构性错误描述（仅 INVALID 时非空）。 */
  readonly issues?: readonly string[];
}

export interface SolveOptions {
  /** 毫秒。默认 5000。 */
  readonly timeoutMs?: number;
  /** 外部取消信号。 */
  readonly signal?: AbortSignal;
  /** 搜索上限（防止极端棋盘长时间占用 Worker）。默认不限，由 timeout 兜底。 */
  readonly maxNodes?: number;
}

/** 单格采样的诊断信息，用于置信度计算与调试。 */
export interface CellSample {
  readonly row: number;
  readonly col: number;
  readonly rgb: RGB;
  /** 该格内多个采样点之间的离散程度（0 起，越大越不可信）。 */
  readonly dispersion: number;
}

/** 棋盘定位的诊断信息。 */
export interface DetectionDiagnostics {
  readonly gridSize: number;
  readonly cellSizePx: number;
  readonly coverage: number;
  readonly squareness: number;
  readonly candidateScores: readonly { size: number; score: number }[];
}
