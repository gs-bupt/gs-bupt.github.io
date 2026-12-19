/**
 * 浏览器端图片解码。负责方向校正、尺寸限制与像素提取。
 * 识别核心不依赖这里的 API，但像素数据必须与绘制使用同一坐标系。
 */

export interface DecodedImage {
  readonly bitmap: ImageBitmap;
  readonly width: number;
  readonly height: number;
  readonly imageData: ImageData;
  /** 是否因像素过多而被降采样。 */
  readonly downscaled: boolean;
}

export const MAX_FILE_BYTES = 30 * 1024 * 1024;
export const MAX_PIXELS = 16_000_000;

export function isSupportedImage(file: File): boolean {
  if (file.type.startsWith('image/')) return true;
  return /\.(png|jpe?g|webp|avif|heic|heif)$/i.test(file.name);
}

async function decodeBitmap(file: File): Promise<ImageBitmap> {
  try {
    // 现代浏览器默认按 EXIF 方向解码；显式声明一次以消除歧义。
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    try {
      return await createImageBitmap(file);
    } catch {
      // Safari 的 createImageBitmap 对某些格式支持有限，回退到 <img>。
      return await decodeViaImageElement(file);
    }
  }
}

async function decodeViaImageElement(file: File): Promise<ImageBitmap> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.decoding = 'async';
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('图片解码失败'));
      image.src = url;
    });
    return await createImageBitmap(image);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function createCanvas(
  width: number,
  height: number,
): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('当前浏览器不支持 Canvas 2D');
  return { canvas, ctx };
}

export async function decodeImageFile(file: File): Promise<DecodedImage> {
  if (!isSupportedImage(file)) {
    throw new Error('请选择 PNG、JPEG 或 WebP 格式的图片。');
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error('图片文件过大（超过 30MB），请选择较小的截图。');
  }

  const bitmap = await decodeBitmap(file);
  let width = bitmap.width;
  let height = bitmap.height;
  let downscaled = false;

  if (width * height > MAX_PIXELS) {
    const ratio = Math.sqrt(MAX_PIXELS / (width * height));
    width = Math.max(1, Math.floor(width * ratio));
    height = Math.max(1, Math.floor(height * ratio));
    downscaled = true;
  }

  const { canvas, ctx } = createCanvas(width, height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, width, height);
  const imageData = ctx.getImageData(0, 0, width, height);
  canvas.width = 0;
  canvas.height = 0;

  return { bitmap, width, height, imageData, downscaled };
}

/** 复制一份可转移的像素数据，保留主线程副本供重新识别使用。 */
export function copyForWorker(imageData: ImageData): ArrayBuffer {
  return imageData.data.slice().buffer;
}
