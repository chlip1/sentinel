// Makes sure dist/ is built from the current sources, where scripts/ensure-build.sh (zsh) does not run.
// Installs dependencies when package-lock.json changed, rebuilds when a source is newer than dist/BUILD.
//
// Exit codes: 0 = dist/ is current, 2 = the build failed but the previous dist/ is still there, 1 = nothing to run.
import { execFileSync, execSync } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { messages } from './messages.mjs';

export const BUILD = { current: 0, nothing: 1, previousKept: 2 };

const SOURCES = ['packages', 'shared', 'scripts', 'package.json', 'package-lock.json', 'tsconfig.base.json'];
const SKIPPED = /^(node_modules|tests)$/;

const changedAt = path => (existsSync(path) ? statSync(path).mtimeMs : 0);

function newerThan(time, path, root) {
  if (!existsSync(path)) return false;
  if (!statSync(path).isDirectory()) return changedAt(path) > time;
  if (relative(root, path) === join('packages', 'desktop')) return false;
  return readdirSync(path).some(name => !SKIPPED.test(name) && newerThan(time, join(path, name), root));
}

export const needsInstall = root =>
  changedAt(join(root, 'package-lock.json')) > changedAt(join(root, 'node_modules', '.package-lock.json'));

export function needsBuild(root) {
  const built = changedAt(join(root, 'dist', 'BUILD'));
  return !built || SOURCES.some(source => newerThan(built, join(root, source), root));
}

const INSTALL = 'npm install --no-audit --no-fund --loglevel=error';
const steps = {
  install: root => execSync(INSTALL, { cwd: root, stdio: 'inherit', windowsHide: true }),
  build: root =>
    execFileSync(process.execPath, [join(root, 'scripts', 'build.mjs')], {
      cwd: root,
      stdio: 'inherit',
      windowsHide: true,
    }),
};

export function ensureBuild(root, say = console.log, { install, build } = steps) {
  const text = messages(root);
  if (needsInstall(root)) {
    say(text.INSTALLING);
    try {
      install(root);
    } catch {
      say(text.INSTALL_FAILED);
    }
  }
  if (!needsBuild(root)) return BUILD.current;
  say(text.BUILDING);
  try {
    build(root);
    return BUILD.current;
  } catch {
    const kept = existsSync(join(root, 'dist', 'server', 'index.js'));
    say(kept ? text.BUILD_FAILED_OLD_KEPT : text.BUILD_FAILED_NOTHING_LEFT);
    return kept ? BUILD.previousKept : BUILD.nothing;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  process.exitCode = ensureBuild(fileURLToPath(new URL('..', import.meta.url)));
