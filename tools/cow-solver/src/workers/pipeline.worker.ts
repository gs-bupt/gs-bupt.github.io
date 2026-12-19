import type { PixelBuffer } from '../types';
import { detectBoard } from '../core/detection/boardDetector';
import { recognizeWithBounds } from '../core/pipeline/recognize';
import { solveBoard } from '../core/solver/solve';
import type { WorkerRequest, WorkerResponse } from './protocol';

/**
 * 识别与求解在 Worker 中执行，主线程只负责解码、绘制与交互。
 * 取消通过 terminate() 实现：识别是不可中断的纯计算，直接终止并按需重建最可靠。
 */

interface WorkerScope {
  postMessage: (message: WorkerResponse) => void;
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
}

const scope = self as unknown as WorkerScope;

const SOLVE_TIMEOUT_MS = 4000;

scope.onmessage = (event: MessageEvent<WorkerRequest>): void => {
  const request = event.data;
  try {
    const image: PixelBuffer = {
      width: request.width,
      height: request.height,
      data: new Uint8ClampedArray(request.buffer),
    };

    let recognition;
    if (request.type === 'analyze') {
      scope.postMessage({ type: 'progress', id: request.id, stage: 'detecting' });
      const detection = detectBoard(image);
      if (!detection) {
        scope.postMessage({
          type: 'error',
          id: request.id,
          code: 'NO_BOARD',
          message: '没有找到棋盘，请手动框选棋盘范围。',
        });
        return;
      }
      scope.postMessage({ type: 'progress', id: request.id, stage: 'recognizing' });
      recognition = recognizeWithBounds(image, detection.bounds, detection.size, { detection });
    } else {
      scope.postMessage({ type: 'progress', id: request.id, stage: 'recognizing' });
      recognition = recognizeWithBounds(image, request.bounds, request.size);
    }

    scope.postMessage({ type: 'progress', id: request.id, stage: 'solving' });
    const solve = solveBoard(recognition.board, { timeoutMs: SOLVE_TIMEOUT_MS });

    scope.postMessage({ type: 'done', id: request.id, recognition, solve });
  } catch (error) {
    scope.postMessage({
      type: 'error',
      id: request.id,
      code: 'INTERNAL',
      message: error instanceof Error ? error.message : '识别过程出现未知错误。',
    });
  }
};
