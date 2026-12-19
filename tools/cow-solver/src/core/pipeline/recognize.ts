import type { Board, PixelBuffer, RecognitionResult, Rect, RGB } from '../../types';
import { detectBoard, type DetectOptions, type DetectionResult } from '../detection/boardDetector';
import { buildCellRects, sampleCells } from '../recognition/sampler';
import { clusterCells } from '../clustering/colorClustering';
import { recognitionParams } from '../recognition/params';
import { hasBlockingIssue, validateBoard } from '../validation/board';
import { clampRect } from '../image/pixels';

export interface RecognizeOptions {
  readonly detect?: DetectOptions;
  /** 传入已知检测结果时复用其置信度。 */
  readonly detection?: DetectionResult;
}

const MIN_SIZE = 6;
const MAX_SIZE = 15;

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/**
 * 按首次出现顺序重编号区域，并同步重排代表色。
 * 区域编号本身无业务含义，重编号后便于与验收矩阵比较。
 */
function renumberRegions(
  regions: readonly (readonly number[])[],
  colors: readonly RGB[],
): { regions: number[][]; colors: RGB[] } {
  const mapping = new Map<number, number>();
  const next = regions.map((line) =>
    line.map((cluster) => {
      let mapped = mapping.get(cluster);
      if (mapped === undefined) {
        mapped = mapping.size;
        mapping.set(cluster, mapped);
      }
      return mapped;
    }),
  );
  const remappedColors: RGB[] = Array.from({ length: mapping.size }, (): RGB => ({
    r: 128,
    g: 128,
    b: 128,
  }));
  for (const [oldId, newId] of mapping) {
    remappedColors[newId] = colors[oldId] ?? { r: 128, g: 128, b: 128 };
  }
  return { regions: next, colors: remappedColors };
}

const DEFAULT_DETECTION_CONFIDENCE = 0.62;

function buildRecognition(
  bounds: Rect,
  size: number,
  detectionConfidence: number,
  image: PixelBuffer,
): RecognitionResult {
  const samples = sampleCells(image, bounds, size);
  const clustered = clusterCells(samples, size);
  const { regions, colors } = renumberRegions(clustered.regions, clustered.colors);

  const cellBounds = buildCellRects(bounds, size);
  const board: Board = { size, regions, colors };

  const warnings: string[] = [];
  if (clustered.meanDispersion > recognitionParams.dispersionWarn) {
    warnings.push('部分格子颜色不均匀，分区结果可能需要核对。');
  }
  if (clustered.separation < recognitionParams.colorSimilarityWarn) {
    warnings.push('存在颜色非常接近的区域，建议放大检查分区是否正确。');
  }
  if (clustered.connectivityFixes > 0) {
    warnings.push(`自动合并了 ${clustered.connectivityFixes} 处不连通的颜色碎片。`);
  }
  const issues = validateBoard(board);
  if (hasBlockingIssue(issues)) {
    warnings.push(
      ...issues.filter((item) => item.severity === 'error').map((item) => item.message),
    );
  }

  const colorScore = clamp01(1 - clustered.meanDispersion / (recognitionParams.dispersionWarn * 2));
  const sepScore = clamp01((clustered.separation - 6) / 24);
  const fixRatio = clustered.connectivityFixes / Math.max(1, size * 2);
  const connScore = clamp01(1 - fixRatio);
  const errorPenalty = hasBlockingIssue(issues) ? 0.35 : 0;
  const confidence = clamp01(
    0.32 * detectionConfidence +
      0.3 * colorScore +
      0.22 * sepScore +
      0.16 * connScore -
      errorPenalty,
  );

  if (confidence < recognitionParams.confidenceWarn) {
    warnings.push('识别置信度较低，建议手动校正棋盘边界或规格。');
  }

  return {
    board,
    bounds,
    cellBounds,
    confidence,
    warnings,
  };
}

/**
 * 自动识别：检测棋盘边界与规格，再采样、聚类。
 * 检测失败返回 null，由界面引导用户手动框选。
 */
export function recognizeBoard(
  image: PixelBuffer,
  options: RecognizeOptions = {},
): RecognitionResult | null {
  const detection = detectBoard(image, options.detect);
  if (!detection) return null;
  const bounds = clampRect(detection.bounds, image.width, image.height);
  if (bounds.width < 16 || bounds.height < 16) return null;
  return buildRecognition(bounds, detection.size, detection.confidence, image);
}

/** 手动框选或调整规格后重新识别，与自动识别共用后续流程。 */
export function recognizeWithBounds(
  image: PixelBuffer,
  rawBounds: Rect,
  rawSize: number,
  options: RecognizeOptions = {},
): RecognitionResult {
  const bounds = clampRect(rawBounds, image.width, image.height);
  const size = Math.min(MAX_SIZE, Math.max(MIN_SIZE, Math.round(rawSize)));
  return buildRecognition(
    bounds,
    size,
    options.detection?.confidence ?? DEFAULT_DETECTION_CONFIDENCE,
    image,
  );
}
