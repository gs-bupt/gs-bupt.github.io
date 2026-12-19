#!/usr/bin/env node
/**
 * 构建后启动 vite preview，用 Playwright 截取页面预览图到 docs/preview/。
 * 所有截图使用自绘示例棋盘，不包含用户的真实截图。
 *
 * 用法：pnpm build && node tools/capture-previews.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'docs', 'preview');
const PORT = 5182;
const URL = `http://127.0.0.1:${PORT}/cow-solver/`;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForServer(timeoutMs = 20_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(URL);
      if (response.ok) return;
    } catch {
      // 尚未就绪
    }
    await sleep(200);
  }
  throw new Error('预览服务器启动超时');
}

const DELAY_WORKER = () => {
  const post = Worker.prototype.postMessage;
  Worker.prototype.postMessage = function (message, transfer) {
    window.setTimeout(() => post.call(this, message, transfer), 1200);
  };
};

async function waitForResult(page) {
  await page.waitForSelector('.result');
  await page.waitForFunction(() => {
    const canvas = document.querySelector('.frame canvas');
    return canvas instanceof HTMLCanvasElement && canvas.width > 300;
  });
  await sleep(350);
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  if (!fs.existsSync(path.join(ROOT, 'dist', 'index.html'))) {
    throw new Error('缺少 dist/，请先运行 pnpm build');
  }

  const server = spawn(
    'pnpm',
    ['exec', 'vite', 'preview', '--host', '127.0.0.1', '--port', String(PORT), '--strictPort'],
    { cwd: ROOT, stdio: 'ignore' },
  );

  try {
    await waitForServer();
    const browser = await chromium.launch();
    const shot = (name) => ({ path: path.join(OUT_DIR, name) });

    const mobileLight = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      colorScheme: 'light',
    });

    // 01 首页
    const home = await mobileLight.newPage();
    await home.goto(URL);
    await home.waitForSelector('.dropzone');
    await sleep(300);
    await home.screenshot({ ...shot('01-home-mobile.png'), fullPage: true });
    await home.close();

    // 02 处理中 + 03 结果 + 04 校正
    const flow = await mobileLight.newPage();
    await flow.addInitScript(DELAY_WORKER);
    await flow.goto(URL);
    await flow.click('.example');
    await flow.waitForSelector('.processing');
    await sleep(150);
    await flow.screenshot(shot('02-processing-mobile.png'));
    await waitForResult(flow);
    await flow.screenshot({ ...shot('03-result-mobile.png'), fullPage: true });
    await flow.click('text=校正棋盘');
    await flow.waitForSelector('.crop-overlay');
    await sleep(300);
    await flow.screenshot({ ...shot('04-crop-mobile.png') });
    await flow.close();

    // 05 取消状态
    const cancelPage = await mobileLight.newPage();
    await cancelPage.addInitScript(DELAY_WORKER);
    await cancelPage.goto(URL);
    await cancelPage.click('.example');
    await cancelPage.waitForSelector('.processing');
    await cancelPage.click('button:has-text("取消")');
    await cancelPage.waitForSelector('.notice');
    await sleep(300);
    await cancelPage.screenshot(shot('05-cancelled-mobile.png'));
    await cancelPage.close();
    await mobileLight.close();

    // 06 桌面端结果
    const desktop = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      deviceScaleFactor: 1,
      colorScheme: 'light',
    });
    const desktopPage = await desktop.newPage();
    await desktopPage.goto(URL);
    await desktopPage.waitForSelector('.example');
    await desktopPage.click('.example');
    await waitForResult(desktopPage);
    await desktopPage.screenshot(shot('06-result-desktop.png'));
    await desktop.close();

    // 07 深色模式结果
    const dark = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      colorScheme: 'dark',
    });
    const darkPage = await dark.newPage();
    await darkPage.goto(URL);
    await darkPage.waitForSelector('.example');
    await darkPage.screenshot({ ...shot('07-home-dark-mobile.png'), fullPage: true });
    await darkPage.click('.example');
    await waitForResult(darkPage);
    await darkPage.screenshot({ ...shot('08-result-dark-mobile.png'), fullPage: true });
    await dark.close();

    await browser.close();
    console.log('预览图已输出到', path.relative(ROOT, OUT_DIR));
  } finally {
    server.kill('SIGTERM');
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
