import { chromium, devices } from '@playwright/test';

const browser = await chromium.launch();
const results = {};

// Live tool on the custom domain
const ctx = await browser.newContext({ ...devices['Pixel 7'] });
const page = await ctx.newPage();
const errors = [];
const requests = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text());
});
page.on('request', (r) => requests.push(r.url()));

const resp = await page.goto('http://www.hahahaha.space/cow-solver/', {
  waitUntil: 'load',
  timeout: 60000,
});
await page.waitForSelector('text=找小牛', { timeout: 30000 });
results.toolStatus = resp.status();
results.toolTitle = await page.title();

// reload to confirm the subpath survives refresh
const reload = await page.reload({ waitUntil: 'load' });
results.reloadStatus = reload.status();

// run the example board end to end
await page.click('text=先用示例棋盘试试');
await page.waitForSelector('canvas', { timeout: 30000 });
await page.waitForTimeout(1500);
results.exampleSolved = (await page.locator('text=唯一解').count()) > 0;
await page.screenshot({ path: 'docs/preview/11-live-site-result.png', fullPage: false });

const toolRequests = requests.length;
const external = requests.filter(
  (u) => !/^http:\/\/www\.hahahaha\.space\//.test(u) && !/^(blob:|data:)/.test(u),
);
results.requestsTotal = toolRequests;
results.externalRequests = external.slice(0, 10);
results.errors = errors;

// Blog home + nav entry on desktop
const blogCtx = await browser.newContext();
const blog = await blogCtx.newPage();
const blogResp = await blog.goto('http://www.hahahaha.space/', {
  waitUntil: 'load',
  timeout: 60000,
});
results.blogStatus = blogResp.status();
results.blogTitle = await blog.title();
results.navLinks = await blog.$$eval('a[href="/cow-solver/"]', (nodes) =>
  nodes.map((a) => a.textContent?.trim()),
);
await blog.screenshot({ path: 'docs/preview/12-live-blog-nav.png' });

console.log(JSON.stringify(results, null, 2));
await browser.close();
