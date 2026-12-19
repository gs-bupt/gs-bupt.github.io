import { computed, ref, shallowRef } from 'vue';
import type { RecognitionResult, Rect, SolveResult } from '@/types';
import { copyForWorker, decodeImageFile, type DecodedImage } from '@/core/image/decode';
import type {
  AnalyzeOutcome,
  WorkerRequestPayload,
  WorkerResponse,
  WorkerStage,
} from '@/workers/protocol';

export type FlowPhase =
  'idle' | 'decoding' | 'processing' | 'ready' | 'needs-crop' | 'cancelled' | 'error';

export type WorkerErrorCode = 'NO_BOARD' | 'INTERNAL' | 'CANCELLED' | 'DECODE';

export class PipelineError extends Error {
  readonly code: WorkerErrorCode;

  constructor(code: WorkerErrorCode, message: string) {
    super(message);
    this.name = 'PipelineError';
    this.code = code;
  }
}

interface PendingRun {
  readonly id: number;
  readonly resolve: (outcome: AnalyzeOutcome) => void;
  readonly reject: (error: Error) => void;
  readonly onStage: (stage: WorkerStage) => void;
}

/**
 * Worker 客户端：一次只跑一个任务；取消采用 terminate，
 * 因为识别是不可中断的纯计算，终止并按需重建比轮询信号更可靠。
 */
function createWorkerClient(): {
  run: (
    request: WorkerRequestPayload,
    onStage: (stage: WorkerStage) => void,
  ) => Promise<AnalyzeOutcome>;
  cancel: () => void;
  dispose: () => void;
  warmup: () => void;
} {
  let worker: Worker | null = null;
  let pending: PendingRun | null = null;
  let counter = 0;

  const fail = (error: Error): void => {
    const current = pending;
    pending = null;
    current?.reject(error);
  };

  const ensureWorker = (): Worker => {
    if (worker) return worker;
    const created = new Worker(new URL('../workers/pipeline.worker.ts', import.meta.url), {
      type: 'module',
    });
    created.onmessage = (event: MessageEvent<WorkerResponse>) => {
      const message = event.data;
      if (!pending || message.id !== pending.id) return;
      if (message.type === 'progress') {
        pending.onStage(message.stage);
        return;
      }
      if (message.type === 'done') {
        const current = pending;
        pending = null;
        current.resolve({ recognition: message.recognition, solve: message.solve });
        return;
      }
      fail(new PipelineError(message.code, message.message));
    };
    created.onerror = () => {
      fail(new PipelineError('INTERNAL', '后台识别线程异常，请重试。'));
    };
    worker = created;
    return created;
  };

  const terminate = (): void => {
    worker?.terminate();
    worker = null;
  };

  return {
    run(request, onStage) {
      const active = ensureWorker();
      counter += 1;
      const id = counter;
      return new Promise<AnalyzeOutcome>((resolve, reject) => {
        pending = { id, resolve, reject, onStage };
        active.postMessage({ ...request, id });
      });
    },
    cancel() {
      terminate();
      fail(new PipelineError('CANCELLED', '已取消本次识别。'));
    },
    dispose() {
      terminate();
      fail(new PipelineError('CANCELLED', '已取消本次识别。'));
    },
    warmup() {
      // 页面加载后立即预创建 Worker，让处理图片阶段完全不需要再拉取任何资源。
      try {
        ensureWorker();
      } catch {
        // 预创建失败不影响后续流程，首次识别时会再次尝试。
      }
    },
  };
}

export function useCowSolver() {
  const phase = ref<FlowPhase>('idle');
  const stage = ref<WorkerStage | null>(null);
  const image = shallowRef<DecodedImage | null>(null);
  const recognition = shallowRef<RecognitionResult | null>(null);
  const solve = shallowRef<SolveResult | null>(null);
  const fileName = ref('');
  const objectUrl = ref('');
  const errorMessage = ref('');
  const cropReason = ref('');
  const showMarkers = ref(true);
  const warnings = ref<string[]>([]);
  const totalElapsedMs = ref(0);
  const startedAt = ref(0);

  const client = createWorkerClient();
  client.warmup();

  const isBusy = computed(() => phase.value === 'decoding' || phase.value === 'processing');
  const isReady = computed(() => phase.value === 'ready' && recognition.value !== null);
  const canShowAnswer = computed(
    () => solve.value?.status === 'UNIQUE' && (solve.value.positions.length ?? 0) > 0,
  );

  const statusText = computed(() => {
    const result = solve.value;
    if (!result) return '';
    switch (result.status) {
      case 'UNIQUE':
        return '唯一解';
      case 'MULTIPLE':
        return '存在多个解';
      case 'NO_SOLUTION':
        return '没有找到解';
      case 'TIMEOUT':
        return '求解超时';
      case 'CANCELLED':
        return '已取消';
      case 'INVALID':
        return '棋盘数据有误';
      default:
        return '';
    }
  });

  const statusTone = computed(() => {
    const status = solve.value?.status;
    if (status === 'UNIQUE') return 'good';
    if (status === 'MULTIPLE' || status === 'NO_SOLUTION') return 'warn';
    if (status === 'INVALID' || status === 'TIMEOUT') return 'danger';
    return 'neutral';
  });

  const reset = (): void => {
    client.dispose();
    if (objectUrl.value) URL.revokeObjectURL(objectUrl.value);
    objectUrl.value = '';
    fileName.value = '';
    image.value = null;
    recognition.value = null;
    solve.value = null;
    warnings.value = [];
    errorMessage.value = '';
    cropReason.value = '';
    stage.value = null;
    phase.value = 'idle';
    showMarkers.value = true;
    totalElapsedMs.value = 0;
  };

  const applyOutcome = (outcome: AnalyzeOutcome): void => {
    recognition.value = outcome.recognition;
    solve.value = outcome.solve;
    warnings.value = [...outcome.recognition.warnings];
    if (outcome.solve.status === 'MULTIPLE') {
      warnings.value.push('存在多个答案，当前标记仅作参考，不会标为唯一解。');
    }
    if (outcome.solve.status === 'NO_SOLUTION') {
      warnings.value.push('该棋盘没有解，请检查分区或相邻约束。');
    }
    if (outcome.solve.status === 'INVALID' && outcome.solve.issues) {
      warnings.value.push(...outcome.solve.issues);
    }
    showMarkers.value = outcome.solve.status === 'UNIQUE';
    phase.value = 'ready';
    totalElapsedMs.value = Math.round(performance.now() - startedAt.value);
  };

  const handleFailure = (error: unknown): void => {
    if (error instanceof PipelineError) {
      if (error.code === 'CANCELLED') {
        phase.value = 'cancelled';
        return;
      }
      if (error.code === 'NO_BOARD') {
        cropReason.value = error.message;
        phase.value = 'needs-crop';
        return;
      }
      errorMessage.value = error.message;
      phase.value = 'error';
      return;
    }
    errorMessage.value = error instanceof Error ? error.message : '处理图片时出现未知错误。';
    phase.value = 'error';
  };

  const runAnalyze = async (): Promise<void> => {
    const current = image.value;
    if (!current) return;
    phase.value = 'processing';
    stage.value = 'detecting';
    try {
      const outcome = await client.run(
        {
          type: 'analyze',
          buffer: copyForWorker(current.imageData),
          width: current.width,
          height: current.height,
        },
        (nextStage) => {
          stage.value = nextStage;
        },
      );
      applyOutcome(outcome);
    } catch (error) {
      handleFailure(error);
    }
  };

  const loadFile = async (file: File): Promise<void> => {
    if (objectUrl.value) URL.revokeObjectURL(objectUrl.value);
    recognition.value = null;
    solve.value = null;
    warnings.value = [];
    errorMessage.value = '';
    cropReason.value = '';
    phase.value = 'decoding';
    startedAt.value = performance.now();

    try {
      const decoded = await decodeImageFile(file);
      image.value = decoded;
      fileName.value = file.name;
      objectUrl.value = URL.createObjectURL(file);
      if (decoded.downscaled) {
        warnings.value.push('图片像素过多，已按比例缩小后分析，导出分辨率会随之降低。');
      }
      await runAnalyze();
    } catch (error) {
      handleFailure(
        error instanceof PipelineError
          ? error
          : new PipelineError('DECODE', error instanceof Error ? error.message : '图片解码失败。'),
      );
    }
  };

  const retry = async (): Promise<void> => {
    if (!image.value) {
      phase.value = 'idle';
      return;
    }
    startedAt.value = performance.now();
    await runAnalyze();
  };

  const recognize = async (bounds: Rect, size: number): Promise<void> => {
    const current = image.value;
    if (!current) return;
    phase.value = 'processing';
    stage.value = 'recognizing';
    startedAt.value = performance.now();
    try {
      const outcome = await client.run(
        {
          type: 'recognize',
          buffer: copyForWorker(current.imageData),
          width: current.width,
          height: current.height,
          bounds,
          size,
        },
        (nextStage) => {
          stage.value = nextStage;
        },
      );
      applyOutcome(outcome);
    } catch (error) {
      handleFailure(error);
    }
  };

  const cancel = (): void => {
    client.cancel();
    stage.value = null;
    phase.value = image.value ? 'cancelled' : 'idle';
  };

  const openCrop = (reason = '请调整棋盘边界或规格后重新识别。'): void => {
    cropReason.value = reason;
    phase.value = 'needs-crop';
  };

  const closeCrop = (): void => {
    phase.value = recognition.value ? 'ready' : 'idle';
  };

  return {
    phase,
    stage,
    image,
    recognition,
    solve,
    fileName,
    objectUrl,
    errorMessage,
    cropReason,
    showMarkers,
    warnings,
    totalElapsedMs,
    isBusy,
    isReady,
    canShowAnswer,
    statusText,
    statusTone,
    reset,
    loadFile,
    retry,
    recognize,
    cancel,
    openCrop,
    closeCrop,
  };
}
