import type { RecognitionResult, Rect, SolveResult } from '../types';

export type WorkerStage = 'detecting' | 'recognizing' | 'solving';

export interface AnalyzeRequest {
  readonly type: 'analyze';
  readonly id: number;
  readonly buffer: ArrayBuffer;
  readonly width: number;
  readonly height: number;
}

export interface RecognizeRequest {
  readonly type: 'recognize';
  readonly id: number;
  readonly buffer: ArrayBuffer;
  readonly width: number;
  readonly height: number;
  readonly bounds: Rect;
  readonly size: number;
}

export type WorkerRequest = AnalyzeRequest | RecognizeRequest;

/** 交给 Worker 客户端时尚未分配请求 id 的形式。 */
export type WorkerRequestPayload = Omit<AnalyzeRequest, 'id'> | Omit<RecognizeRequest, 'id'>;

export interface WorkerProgress {
  readonly type: 'progress';
  readonly id: number;
  readonly stage: WorkerStage;
}

export interface WorkerDone {
  readonly type: 'done';
  readonly id: number;
  readonly recognition: RecognitionResult;
  readonly solve: SolveResult;
}

export interface WorkerError {
  readonly type: 'error';
  readonly id: number;
  readonly code: 'NO_BOARD' | 'INTERNAL';
  readonly message: string;
}

export type WorkerResponse = WorkerProgress | WorkerDone | WorkerError;

export interface AnalyzeOutcome {
  readonly recognition: RecognitionResult;
  readonly solve: SolveResult;
}
