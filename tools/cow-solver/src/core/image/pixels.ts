import type { PixelBuffer, RGB, Rect } from '../../types';
import { deltaE, rgbToLab } from './lab';

export function pixelAt(image: PixelBuffer, x: number, y: number): RGB {
  const cx = Math.min(image.width - 1, Math.max(0, Math.round(x)));
  const cy = Math.min(image.height - 1, Math.max(0, Math.round(y)));
  const offset = (cy * image.width + cx) * 4;
  return {
    r: image.data[offset] ?? 0,
    g: image.data[offset + 1] ?? 0,
    b: image.data[offset + 2] ?? 0,
  };
}

export function clampRect(rect: Rect, width: number, height: number): Rect {
  const x = Math.max(0, Math.min(width, Math.round(rect.x)));
  const y = Math.max(0, Math.min(height, Math.round(rect.y)));
  const right = Math.max(x, Math.min(width, Math.round(rect.x + rect.width)));
  const bottom = Math.max(y, Math.min(height, Math.round(rect.y + rect.height)));
  return { x, y, width: right - x, height: bottom - y };
}

export interface ScaledImage {
  readonly image: PixelBuffer;
  /** 分析图像素 × scale = 原图像素（同一坐标轴）。 */
  readonly scale: number;
}

/**
 * 面积平均降采样。用于把整张截图缩到可快速扫描的尺寸，
 * 同时避免最近邻采样跳过细小网格线。
 */
export function downscale(image: PixelBuffer, maxSide: number): ScaledImage {
  const longest = Math.max(image.width, image.height);
  if (longest <= maxSide) {
    return { image, scale: 1 };
  }
  const scale = maxSide / longest;
  const targetWidth = Math.max(1, Math.round(image.width * scale));
  const targetHeight = Math.max(1, Math.round(image.height * scale));
  const out = new Uint8ClampedArray(targetWidth * targetHeight * 4);

  for (let ty = 0; ty < targetHeight; ty += 1) {
    const sy0 = (ty * image.height) / targetHeight;
    const sy1 = ((ty + 1) * image.height) / targetHeight;
    for (let tx = 0; tx < targetWidth; tx += 1) {
      const sx0 = (tx * image.width) / targetWidth;
      const sx1 = ((tx + 1) * image.width) / targetWidth;
      let r = 0;
      let g = 0;
      let b = 0;
      let count = 0;
      const step = Math.max(1, Math.floor((sx1 - sx0) / 2));
      for (
        let y = Math.floor(sy0);
        y < Math.ceil(sy1);
        y += Math.max(1, Math.floor((sy1 - sy0) / 2))
      ) {
        for (let x = Math.floor(sx0); x < Math.ceil(sx1); x += step) {
          const offset = (y * image.width + x) * 4;
          r += image.data[offset] ?? 0;
          g += image.data[offset + 1] ?? 0;
          b += image.data[offset + 2] ?? 0;
          count += 1;
        }
      }
      const target = (ty * targetWidth + tx) * 4;
      out[target] = Math.round(r / Math.max(1, count));
      out[target + 1] = Math.round(g / Math.max(1, count));
      out[target + 2] = Math.round(b / Math.max(1, count));
      out[target + 3] = 255;
    }
  }

  return { image: { width: targetWidth, height: targetHeight, data: out }, scale };
}

/** 每通道取中位数，降低压缩噪声与局部高光的影响。 */
export function medianColor(samples: readonly RGB[]): RGB {
  if (samples.length === 0) return { r: 0, g: 0, b: 0 };
  const channels = [
    samples.map((c) => c.r).sort((a, b) => a - b),
    samples.map((c) => c.g).sort((a, b) => a - b),
    samples.map((c) => c.b).sort((a, b) => a - b),
  ];
  const middle = Math.floor(samples.length / 2);
  return {
    r: channels[0]?.[middle] ?? 0,
    g: channels[1]?.[middle] ?? 0,
    b: channels[2]?.[middle] ?? 0,
  };
}

/** 采样点与中位色的平均 ΔE，反映该格颜色是否稳定。 */
export function colorDispersion(samples: readonly RGB[]): number {
  if (samples.length === 0) return 0;
  const median = medianColor(samples);
  const medianLab = rgbToLab(median);
  let sum = 0;
  for (const sample of samples) sum += deltaE(medianLab, rgbToLab(sample));
  return sum / samples.length;
}
