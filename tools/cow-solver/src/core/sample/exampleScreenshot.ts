/**
 * 首页示例入口：在浏览器内绘制一张示意棋盘截图，再交给真实识别流程。
 * 这里只生成“截图”，求解仍然走通用的检测、识别与求解代码，不做特殊分支。
 */

/** 演示用棋盘分区（10×10）。区域编号仅表示分组。 */
const EXAMPLE_REGIONS = [
  [1, 1, 2, 2, 2, 3, 4, 4, 4, 4],
  [1, 2, 2, 2, 2, 4, 4, 4, 4, 4],
  [1, 1, 2, 2, 4, 4, 4, 4, 4, 4],
  [1, 1, 5, 6, 6, 6, 6, 4, 7, 7],
  [8, 5, 5, 6, 6, 6, 9, 9, 9, 7],
  [5, 5, 5, 5, 6, 6, 9, 9, 7, 7],
  [0, 0, 5, 5, 5, 6, 9, 9, 7, 7],
  [0, 0, 5, 5, 5, 6, 6, 9, 9, 7],
  [0, 0, 0, 6, 6, 6, 9, 9, 9, 7],
  [0, 0, 0, 6, 6, 6, 9, 9, 7, 7],
];

const REGION_COLORS = [
  '#aebfd9',
  '#f7a25c',
  '#4f6f9e',
  '#f1c1c8',
  '#a8d5a2',
  '#4dbfaf',
  '#9b85d8',
  '#6fc6e7',
  '#d97b8c',
  '#e8c344',
];

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

export async function createExampleFile(): Promise<File> {
  const width = 760;
  const height = 1400;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('当前浏览器不支持 Canvas 2D');

  // 背景
  const background = ctx.createLinearGradient(0, 0, 0, height);
  background.addColorStop(0, '#fdfbf7');
  background.addColorStop(1, '#f4ede1');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);

  // 顶部标题
  ctx.fillStyle = '#3a342d';
  ctx.font = '600 34px -apple-system, "PingFang SC", "Noto Sans SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('第 144 关', width / 2, 96);

  ctx.fillStyle = '#e9e3d8';
  roundedRect(ctx, width / 2 - 170, 122, 340, 46, 23);
  ctx.fill();
  ctx.fillStyle = '#c4653c';
  ctx.font = '600 22px -apple-system, "PingFang SC", "Noto Sans SC", sans-serif';
  ctx.fillText('每行 · 每列 · 每色 各一头', width / 2, 153);

  // 棋盘
  const boardX = 40;
  const boardY = 300;
  const boardSize = 680;
  const cell = boardSize / EXAMPLE_REGIONS.length;

  ctx.save();
  roundedRect(ctx, boardX - 22, boardY - 22, boardSize + 44, boardSize + 44, 30);
  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(70, 52, 30, 0.16)';
  ctx.shadowBlur = 26;
  ctx.shadowOffsetY = 10;
  ctx.fill();
  ctx.restore();

  for (let row = 0; row < EXAMPLE_REGIONS.length; row += 1) {
    const line = EXAMPLE_REGIONS[row];
    if (!line) continue;
    for (let col = 0; col < line.length; col += 1) {
      const region = line[col] ?? 0;
      const color = REGION_COLORS[region] ?? '#cccccc';
      ctx.fillStyle = color;
      ctx.fillRect(boardX + col * cell + 1, boardY + row * cell + 1, cell - 2, cell - 2);
      // 轻微高光，模拟截图中的渐变与压缩噪声。
      const highlight = ctx.createLinearGradient(
        0,
        boardY + row * cell,
        0,
        boardY + (row + 1) * cell,
      );
      highlight.addColorStop(0, 'rgba(255,255,255,0.16)');
      highlight.addColorStop(0.5, 'rgba(255,255,255,0)');
      highlight.addColorStop(1, 'rgba(0,0,0,0.05)');
      ctx.fillStyle = highlight;
      ctx.fillRect(boardX + col * cell + 1, boardY + row * cell + 1, cell - 2, cell - 2);
    }
  }

  // 底部按钮装饰
  ctx.fillStyle = '#ffffff';
  roundedRect(ctx, 60, 1090, 180, 74, 26);
  ctx.fill();
  roundedRect(ctx, 290, 1090, 180, 74, 26);
  ctx.fill();
  roundedRect(ctx, 520, 1090, 180, 74, 26);
  ctx.fill();
  ctx.fillStyle = '#d9d2c6';
  ctx.font = '500 20px -apple-system, "PingFang SC", "Noto Sans SC", sans-serif';
  ctx.fillText('清除', 150, 1136);
  ctx.fillText('提示', 380, 1136);
  ctx.fillText('色盲', 610, 1136);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((value) => {
      if (value) resolve(value);
      else reject(new Error('示例棋盘生成失败'));
    }, 'image/png');
  });
  canvas.width = 0;
  canvas.height = 0;
  return new File([blob], '示例棋盘.png', { type: 'image/png' });
}
