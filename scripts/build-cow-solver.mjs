import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOOL_DIR = path.join(ROOT, 'tools', 'cow-solver');
const DIST_DIR = path.join(TOOL_DIR, 'dist');
const OUT_DIR = path.join(ROOT, 'source', 'cow-solver');
const ENV = { ...process.env, COREPACK_ENABLE_DOWNLOAD_PROMPT: '0' };

function runPnpm(args) {
  const candidates = [
    ['pnpm', args],
    ['corepack', ['pnpm', ...args]],
    ['npx', ['--yes', 'pnpm@9.15.9', ...args]]
  ];
  for (const [command, commandArgs] of candidates) {
    const result = spawnSync(command, commandArgs, { cwd: TOOL_DIR, stdio: 'inherit', env: ENV });
    if (result.error?.code === 'ENOENT') continue;
    if (result.error) throw result.error;
    if (result.status !== 0) {
      console.error(`cow-solver: ${command} ${commandArgs.join(' ')} failed (exit ${result.status})`);
      process.exit(result.status ?? 1);
    }
    return;
  }
  console.error('cow-solver: pnpm is required (run `corepack enable pnpm`)');
  process.exit(1);
}

runPnpm(['install', '--frozen-lockfile', '--prefer-offline']);
runPnpm(['build']);

if (!fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
  console.error('cow-solver: build did not produce dist/index.html');
  process.exit(1);
}

// Only replace the tool's own output directory; never touch other source/ files.
fs.rmSync(OUT_DIR, { recursive: true, force: true });
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.cpSync(DIST_DIR, OUT_DIR, { recursive: true });
console.log('cow-solver: synced dist -> source/cow-solver');
