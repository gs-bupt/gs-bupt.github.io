import type { RGB } from '../../types';

/** CIELAB 颜色，用于感知均匀的颜色比较与聚类。 */
export interface Lab {
  readonly l: number;
  readonly a: number;
  readonly b: number;
}

const D65_WHITE = { x: 0.95047, y: 1.0, z: 1.08883 };

function srgbToLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function labF(t: number): number {
  return t > 0.008856451679 ? Math.cbrt(t) : 7.787037037 * t + 16 / 116;
}

/** sRGB → CIELAB（D65）。结果缓存由调用方负责。 */
export function rgbToLab(rgb: RGB): Lab {
  const r = srgbToLinear(rgb.r);
  const g = srgbToLinear(rgb.g);
  const b = srgbToLinear(rgb.b);

  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / D65_WHITE.x;
  const y = (0.2126729 * r + 0.7151522 * g + 0.072175 * b) / D65_WHITE.y;
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / D65_WHITE.z;

  const fx = labF(x);
  const fy = labF(y);
  const fz = labF(z);

  return {
    l: 116 * fy - 16,
    a: 500 * (fx - fy),
    b: 200 * (fy - fz),
  };
}

/** CIE76 色差（ΔE*ab），在 0–100 量级上足够区分区域颜色。 */
export function deltaE(a: Lab, b: Lab): number {
  const dl = a.l - b.l;
  const da = a.a - b.a;
  const db = a.b - b.b;
  return Math.sqrt(dl * dl + da * da + db * db);
}

export function deltaESq(a: Lab, b: Lab): number {
  const dl = a.l - b.l;
  const da = a.a - b.a;
  const db = a.b - b.b;
  return dl * dl + da * da + db * db;
}

export function rgbDistance(a: RGB, b: RGB): number {
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

export function labToRgb(lab: Lab): RGB {
  const fy = (lab.l + 16) / 116;
  const fx = fy + lab.a / 500;
  const fz = fy - lab.b / 200;

  const fInv = (t: number): number =>
    t ** 3 > 0.008856451679 ? t ** 3 : (t - 16 / 116) / 7.787037037;

  const x = D65_WHITE.x * fInv(fx);
  const y = D65_WHITE.y * fInv(fy);
  const z = D65_WHITE.z * fInv(fz);

  const linearR = 3.2404542 * x - 1.5371385 * y - 0.4985314 * z;
  const linearG = -0.969266 * x + 1.8760108 * y + 0.041556 * z;
  const linearB = 0.0556434 * x - 0.2040259 * y + 1.0572252 * z;

  const encode = (c: number): number => {
    const clamped = Math.min(1, Math.max(0, c));
    return clamped <= 0.0031308 ? clamped * 12.92 : 1.055 * clamped ** (1 / 2.4) - 0.055;
  };

  return {
    r: Math.round(encode(linearR) * 255),
    g: Math.round(encode(linearG) * 255),
    b: Math.round(encode(linearB) * 255),
  };
}
