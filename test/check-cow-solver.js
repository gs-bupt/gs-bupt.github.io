const fs = require('node:fs');
const path = require('node:path');

const publicDir = path.join(process.cwd(), 'public', 'cow-solver');
const htmlPath = path.join(publicDir, 'index.html');
const failures = [];

function fail(message) {
  failures.push(message);
}

if (!fs.existsSync(htmlPath)) {
  console.error('FAIL: public/cow-solver/index.html is missing; run `npm run build` first');
  process.exit(1);
}

const html = fs.readFileSync(htmlPath, 'utf8');

if (!/<title>[^<]*找小牛/u.test(html)) fail('page title should mention 找小牛');
if (/=("|')(?:https?:)?\/\//iu.test(html)) fail('page must not load external resources');

const assetPattern = /(?:src|href)="(\/cow-solver\/assets\/[^"]+)"/gu;
const assets = [...html.matchAll(assetPattern)].map((match) => match[1]);
if (!assets.some((asset) => asset.endsWith('.js'))) fail('page should load a JS bundle under /cow-solver/assets/');
if (!assets.some((asset) => asset.endsWith('.css'))) fail('page should load a CSS bundle under /cow-solver/assets/');

for (const asset of assets) {
  const filePath = path.join(publicDir, asset.slice('/cow-solver/'.length));
  if (!fs.existsSync(filePath)) fail(`referenced asset is missing: ${asset}`);
}

const assetsDir = path.join(publicDir, 'assets');
const files = fs.existsSync(assetsDir) ? fs.readdirSync(assetsDir) : [];
const workerFile = files.find((file) => /^pipeline\.worker-.+\.js$/u.test(file));
if (!workerFile) fail('worker bundle pipeline.worker-*.js is missing');
else {
  const mainJs = files.find((file) => /^index-.+\.js$/u.test(file));
  if (!mainJs) fail('main bundle index-*.js is missing');
  else if (!fs.readFileSync(path.join(assetsDir, mainJs), 'utf8').includes(workerFile)) {
    fail(`main bundle does not reference ${workerFile}`);
  }
}

if (failures.length) {
  console.error(`FAIL: cow-solver static build\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
console.log(`PASS: cow-solver static build (${assets.length} entry assets, ${files.length} files)`);
