/**
 * 在 Canvas 上绘制原创小牛标识。标识按格子尺寸缩放，
 * 采用奶白圆底 + 深棕描边，保证在不同底色、不同分辨率下清晰可辨。
 */

export interface MarkerGeometry {
  readonly cx: number;
  readonly cy: number;
  readonly radius: number;
}

export function drawCowMarker(ctx: CanvasRenderingContext2D, geometry: MarkerGeometry): void {
  const { cx, cy, radius } = geometry;
  const r = Math.max(8, radius);

  ctx.save();
  ctx.translate(cx, cy);

  // 柔和投影，帮助标识从复杂背景中浮出。
  ctx.shadowColor = 'rgba(40, 28, 15, 0.32)';
  ctx.shadowBlur = r * 0.35;
  ctx.shadowOffsetY = r * 0.08;

  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = '#fffdf7';
  ctx.fill();
  ctx.shadowColor = 'transparent';

  ctx.lineWidth = Math.max(1.2, r * 0.06);
  ctx.strokeStyle = '#a9542e';
  ctx.stroke();
  ctx.restore();

  // 以下图形以圆心为原点绘制，尺寸均为半径比例。
  ctx.save();
  ctx.translate(cx, cy);
  const unit = r;

  // 耳朵
  ctx.fillStyle = '#f7e3cb';
  ctx.strokeStyle = '#8d4c2c';
  ctx.lineWidth = Math.max(1, unit * 0.045);
  const ear = (sign: number): void => {
    ctx.beginPath();
    ctx.ellipse(
      sign * unit * 0.62,
      -unit * 0.55,
      unit * 0.2,
      unit * 0.13,
      sign * -0.6,
      0,
      Math.PI * 2,
    );
    ctx.fill();
    ctx.stroke();
  };
  ear(-1);
  ear(1);

  // 脸
  ctx.beginPath();
  ctx.ellipse(0, unit * 0.06, unit * 0.56, unit * 0.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#fdf1e2';
  ctx.fill();
  ctx.strokeStyle = '#8d4c2c';
  ctx.lineWidth = Math.max(1, unit * 0.045);
  ctx.stroke();

  // 棕色斑块
  ctx.fillStyle = '#8d4c2c';
  ctx.beginPath();
  ctx.ellipse(-unit * 0.3, -unit * 0.24, unit * 0.17, unit * 0.13, -0.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(unit * 0.32, unit * 0.1, unit * 0.13, unit * 0.1, 0.4, 0, Math.PI * 2);
  ctx.fill();

  // 眼睛
  ctx.fillStyle = '#3a2416';
  const eye = (sign: number): void => {
    ctx.beginPath();
    ctx.arc(sign * unit * 0.22, unit * 0.02, unit * 0.06, 0, Math.PI * 2);
    ctx.fill();
  };
  eye(-1);
  eye(1);

  // 口鼻
  ctx.beginPath();
  ctx.ellipse(0, unit * 0.3, unit * 0.24, unit * 0.17, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#f2b7a4';
  ctx.fill();
  ctx.fillStyle = '#8d4c2c';
  ctx.beginPath();
  ctx.arc(-unit * 0.09, unit * 0.3, unit * 0.035, 0, Math.PI * 2);
  ctx.arc(unit * 0.09, unit * 0.3, unit * 0.035, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}
