import type { Position, RecognitionResult } from '../types';
import { drawCowMarker } from './cowMarker';

export interface RenderInput {
  readonly source: CanvasImageSource;
  readonly width: number;
  readonly height: number;
  readonly recognition: RecognitionResult | null;
  readonly positions: readonly Position[];
  readonly showMarkers: boolean;
}

/**
 * 把原图与答案绘制到同一 canvas。canvas 始终使用原图分辨率，
 * 这样导出、切换与显示坐标完全一致，不会出现标记偏移。
 */
export function paintResult(canvas: HTMLCanvasElement, input: RenderInput): void {
  const { source, width, height, recognition, positions, showMarkers } = input;
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.clearRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);

  if (!showMarkers || !recognition || positions.length === 0) return;

  for (const position of positions) {
    const rect = recognition.cellBounds[position.row]?.[position.col];
    if (!rect) continue;
    const radius = Math.min(rect.width, rect.height) * 0.34;
    drawCowMarker(ctx, {
      cx: rect.x + rect.width / 2,
      cy: rect.y + rect.height / 2,
      radius,
    });
  }
}

export function canvasToBlob(canvas: HTMLCanvasElement, type = 'image/png'): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('图片导出失败，请长按图片保存。'));
    }, type);
  });
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  // 延迟释放，避免部分浏览器在下载开始前撤销 URL。
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function sanitizeFilename(name: string): string {
  const base = name
    .replace(/\.[^.]+$/, '')
    .replace(/[\\/:*?"<>|]+/g, '-')
    .trim();
  return base.length > 0 ? base.slice(0, 60) : '找小牛-答案';
}
