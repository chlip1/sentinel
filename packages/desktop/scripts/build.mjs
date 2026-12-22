// Bundles the app into packages/desktop/dist: main.js (ESM) and preload.cjs (a sandboxed preload must be CommonJS). On a
// Mac also native/Sentinel, the Touch ID helper; its file name is what macOS shows in the prompt.
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';

const PACKAGE = fileURLToPath(new URL('..', import.meta.url));
const shared = {
  absWorkingDir: PACKAGE,
  bundle: true,
  platform: 'node',
  target: 'node24',
  external: ['electron'],
  logLevel: 'warning',
};

/** Compiling takes seconds, so only after a change. `xcode-select` first: without the tools `swiftc` offers to install them. */
function buildTouchId() {
  const source = join(PACKAGE, 'native/touch-id.swift');
  const helper = join(PACKAGE, 'dist/native/Sentinel');
  const made = statSync(helper, { throwIfNoEntry: false });
  if (made && made.mtimeMs > statSync(source).mtimeMs) return;
  mkdirSync(join(helper, '..'), { recursive: true });
  try {
    execFileSync('xcode-select', ['-p'], { stdio: 'ignore' });
    execFileSync('swiftc', ['-O', source, '-o', helper], { stdio: 'inherit' });
  } catch {
    rmSync(helper, { force: true });
    console.warn('No Touch ID in the app: it needs the Xcode command line tools (xcode-select --install).');
  }
}

for (const file of ['main.js', 'preload.cjs']) rmSync(join(PACKAGE, 'dist', file), { force: true });
await build({ ...shared, entryPoints: ['src/main.ts'], outfile: 'dist/main.js', format: 'esm' });
await build({ ...shared, entryPoints: ['src/preload.ts'], outfile: 'dist/preload.cjs', format: 'cjs' });
if (process.platform === 'darwin') buildTouchId();
