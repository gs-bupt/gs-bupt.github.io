import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const BASE = '/cow-solver/';
const REAL_SAMPLE = resolve(process.cwd(), '示例图像.png');

async function canvasSize(page: Page): Promise<[number, number] | null> {
  return page
    .locator('.frame canvas')
    .evaluate((element: HTMLCanvasElement) => [element.width, element.height] as [number, number]);
}

test.describe('找小牛 · 页面流程', () => {
  test('子路径首页可访问，刷新后仍正常', async ({ page }) => {
    await page.goto(BASE);
    await expect(page.getByRole('heading', { name: /截图一放/ })).toBeVisible();
    await expect(page.getByRole('button', { name: '选择游戏截图' })).toBeVisible();
    await expect(page.getByText('图片只在浏览器内处理')).toBeVisible();
    await page.reload();
    await expect(page.getByRole('button', { name: '选择游戏截图' })).toBeVisible();
  });

  test('示例棋盘：真实识别、求解并绘制标记', async ({ page }) => {
    await page.goto(BASE);
    await page.getByRole('button', { name: /先用示例棋盘试试/ }).click();
    await expect(page.locator('.result')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('.chip')).toHaveText('唯一解');
    await expect(page.locator('.statusbar')).toContainText('10 × 10');
    expect(await canvasSize(page)).toEqual([760, 1400]);

    await page.getByRole('button', { name: '原图', exact: true }).click();
    await expect(page.locator('.segmented button.active')).toHaveText('原图');
    await page.getByRole('button', { name: '答案', exact: true }).click();
    await expect(page.locator('.segmented button.active')).toHaveText('答案');

    // 放大层可开可关，且展示的是带答案标记的画布内容（回归：曾误用原图 objectUrl）
    await page.locator('.frame').click();
    const zoomImage = page.locator('.zoom-body img');
    await expect(zoomImage).toBeVisible();
    const zoomSrc = await zoomImage.getAttribute('src');
    expect(zoomSrc?.startsWith('data:image/png')).toBe(true);
    // 逐像素比对：放大图必须与画布（含答案标记）完全一致，不能是原始截图。
    const pixelDiff = await page.evaluate(async () => {
      const canvas = document.querySelector<HTMLCanvasElement>('.frame canvas');
      const img = document.querySelector<HTMLImageElement>('.zoom-body img');
      if (!canvas || !img) return -1;
      await img.decode();
      const temp = document.createElement('canvas');
      temp.width = canvas.width;
      temp.height = canvas.height;
      const ctx = temp.getContext('2d');
      if (!ctx) return -1;
      ctx.drawImage(img, 0, 0);
      const a = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height).data;
      const b = ctx.getImageData(0, 0, temp.width, temp.height).data;
      if (!a || !b || a.length !== b.length) return -1;
      let diff = 0;
      for (let i = 0; i < a.length; i += 4) {
        if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2]) diff += 1;
      }
      return diff;
    });
    expect(pixelDiff).toBe(0);
    await page.getByRole('button', { name: '关闭放大预览' }).click();
    await expect(page.locator('.zoom-body')).toBeHidden();

    // 换一张后回到首页，无残留结果
    await page.getByRole('button', { name: '换一张截图' }).click();
    await expect(page.getByRole('button', { name: '选择游戏截图' })).toBeVisible();
    await expect(page.locator('.result')).toHaveCount(0);
  });

  test('真实截图：自动识别第 144 关、求解、保存与校正', async ({ page }) => {
    test.skip(!existsSync(REAL_SAMPLE), '本地没有真实截图，跳过真实样本验收');
    const requests: string[] = [];
    const consoleErrors: string[] = [];
    page.on('request', (request) => requests.push(request.url()));
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });

    await page.goto(BASE);
    await expect(page.getByRole('button', { name: '选择游戏截图' })).toBeVisible();
    const requestsBeforeProcessing = requests.length;

    await page.locator('input[type=file]').setInputFiles(REAL_SAMPLE);
    await expect(page.locator('.result')).toBeVisible({ timeout: 25_000 });
    await expect(page.locator('.chip')).toHaveText('唯一解');
    await expect(page.locator('.statusbar')).toContainText('10 × 10');
    // 导出/绘制保持原始分辨率
    expect(await canvasSize(page)).toEqual([1206, 2622]);

    // 隐私：识别与求解阶段不产生任何新的网络请求
    expect(requests.length).toBe(requestsBeforeProcessing);
    for (const url of requests) {
      expect(
        url.startsWith('http://127.0.0.1:') || url.startsWith('blob:') || url.startsWith('data:'),
      ).toBe(true);
    }

    // 保存答案图会触发下载并展示长按保存浮层
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: /保存图片/ }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toContain('答案');
    await expect(page.locator('.sheet')).toBeVisible();
    await page.getByRole('button', { name: '完成' }).click();
    await expect(page.locator('.sheet')).toBeHidden();

    // 校正棋盘：调整规格后重新识别仍得到唯一解
    await page.getByRole('button', { name: /校正棋盘/ }).click();
    await expect(page.locator('.crop-overlay')).toBeVisible();
    await page.getByRole('button', { name: '10', exact: true }).click();
    await page.getByRole('button', { name: '重新识别' }).click();
    await expect(page.locator('.crop-overlay')).toBeHidden();
    await expect(page.locator('.chip')).toHaveText('唯一解');
    expect(consoleErrors).toEqual([]);
  });

  test('取消识别后保留截图，可继续识别', async ({ page }) => {
    test.skip(!existsSync(REAL_SAMPLE), '本地没有真实截图，跳过取消流程');
    await page.addInitScript(() => {
      // 人为延迟发往 Worker 的消息，制造稳定的“处理中”窗口来验证取消。
      const post = Worker.prototype.postMessage as (
        this: Worker,
        message: unknown,
        transfer?: Transferable[],
      ) => void;
      Worker.prototype.postMessage = function (
        this: Worker,
        message: unknown,
        transfer?: Transferable[],
      ): void {
        window.setTimeout(() => post.call(this, message, transfer), 700);
      } as typeof Worker.prototype.postMessage;
    });

    await page.goto(BASE);
    await page.locator('input[type=file]').setInputFiles(REAL_SAMPLE);
    await page.getByRole('button', { name: '取消' }).click();
    await expect(page.locator('.notice')).toBeVisible();
    await expect(page.locator('.notice')).toContainText('已取消');

    await page.getByRole('button', { name: '继续识别' }).click();
    await expect(page.locator('.result')).toBeVisible({ timeout: 25_000 });
    await expect(page.locator('.chip')).toHaveText('唯一解');
  });

  test('无棋盘图片进入手动校正流程', async ({ page }) => {
    await page.goto(BASE);
    // 生成一张纯色渐变图片：没有棋盘结构。
    const blankPath = await page.evaluate(async () => {
      const canvas = document.createElement('canvas');
      canvas.width = 600;
      canvas.height = 900;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('no ctx');
      const gradient = ctx.createLinearGradient(0, 0, 0, 900);
      gradient.addColorStop(0, '#ffffff');
      gradient.addColorStop(1, '#ece6dc');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 600, 900);
      ctx.fillStyle = '#333333';
      ctx.font = '32px sans-serif';
      ctx.fillText('这不是棋盘', 180, 460);
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('no blob');
      const buffer = new Uint8Array(await blob.arrayBuffer());
      let binary = '';
      for (const byte of buffer) binary += String.fromCharCode(byte);
      return btoa(binary);
    });
    const buffer = Buffer.from(blankPath, 'base64');
    await page.locator('input[type=file]').setInputFiles({
      name: 'blank.png',
      mimeType: 'image/png',
      buffer,
    });
    await expect(page.locator('.crop-overlay')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.crop-overlay')).toContainText('校正棋盘');
    await page.getByRole('button', { name: '取消校正' }).click();
    await expect(page.locator('.crop-overlay')).toBeHidden();
    await expect(page.getByRole('button', { name: '选择游戏截图' })).toBeVisible();
  });
});
