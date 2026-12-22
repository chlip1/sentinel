// Packs the app for this computer into packages/desktop/release. It installs nothing.
//
// The microphone prompt is part of the app's Info.plist, so it stays in the language Sentinel has now.
//
// The app remembers the Sentinel folder it was packed from and starts the server there, so pack it from the checkout
// you use every day. On a Mac it is signed ad hoc: fine for your own computer, not for giving it to others.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { flipFuses, FuseV1Options, FuseVersion } from '@electron/fuses';
import { packager } from '@electron/packager';
import { build } from 'esbuild';

import { readLanguage } from '../../../scripts/language.mjs';

const PACKAGE = fileURLToPath(new URL('..', import.meta.url));
const ROOT = fileURLToPath(new URL('../../..', import.meta.url)).replace(/[\\/]$/, '');
const MAC = process.platform === 'darwin';
const json = path => JSON.parse(readFileSync(path, 'utf8'));

async function locale() {
  const { outputFiles } = await build({
    entryPoints: [join(ROOT, 'shared/locales/src/index.ts')],
    bundle: true,
    write: false,
    format: 'esm',
  });
  return import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`);
}

/** The sizes macOS wants, from the 1024 px icon. */
function icns(work) {
  const set = join(work, 'icon.iconset');
  mkdirSync(set);
  for (const size of [16, 32, 128, 256, 512]) {
    for (const scale of [1, 2]) {
      execFileSync('sips', [
        ...['-z', String(size * scale), String(size * scale), join(PACKAGE, 'assets/icon.png')],
        ...['--out', join(set, `icon_${size}x${size}${scale === 2 ? '@2x' : ''}.png`)],
      ]);
    }
  }
  execFileSync('iconutil', ['-c', 'icns', set, '-o', join(work, 'icon.icns')]);
  return join(work, 'icon.icns');
}

const work = mkdtempSync(join(tmpdir(), 'sentinel-desktop-'));
try {
  const { DEFAULT_LANGUAGE, isLanguage, LOCALES } = await locale();
  const code = readLanguage();
  const { desktopText } = LOCALES[isLanguage(code) ? code : DEFAULT_LANGUAGE];
  const { name, productName, type, main } = json(join(PACKAGE, 'package.json'));
  const { version } = json(join(ROOT, 'package.json'));
  const staged = join(work, 'app');
  for (const dir of ['dist', 'assets']) cpSync(join(PACKAGE, dir), join(staged, dir), { recursive: true });
  writeFileSync(join(staged, 'package.json'), JSON.stringify({ name, productName, version, type, main }));
  writeFileSync(join(staged, 'sentinel-root.json'), JSON.stringify({ root: ROOT }));

  const [out] = await packager({
    dir: staged,
    out: join(PACKAGE, 'release'),
    overwrite: true,
    asar: { unpackDir: 'dist/native' },
    prune: false,
    electronVersion: json(join(ROOT, 'node_modules/electron/package.json')).version,
    appBundleId: 'local.sentinel.desktop',
    ...(MAC && { icon: icns(work) }),
    ...(process.platform === 'win32' && { icon: join(PACKAGE, 'assets/icon.ico') }),
    extendInfo: { NSMicrophoneUsageDescription: desktopText.microphoneReason },
  });
  const bundle = MAC ? join(out, `${productName}.app`) : join(out, `${productName}.exe`);
  await flipFuses(bundle, {
    version: FuseVersion.V1,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
  });
  if (MAC) execFileSync('codesign', ['--force', '--deep', '--sign', '-', bundle], { stdio: 'inherit' });
  console.log(`Packed: ${bundle}\nIt uses the Sentinel in: ${ROOT}`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
