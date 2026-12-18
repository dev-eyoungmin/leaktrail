// Before `npm pack` / `npm publish`: copy the files the CLI needs from the rest of the
// repository into assets/, so the package works on its own (see src/lib/assets.ts).
// The runtime is rebuilt; the iOS dylib must already be built (native-ios/build.sh needs Xcode).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('..', import.meta.url));
const repo = path.join(cli, '..', '..');
// progress goes to stderr, so `npm pack --json` prints only JSON on stdout
execFileSync(process.execPath, [path.join(repo, 'packages/runtime/scripts/build.mjs')], { stdio: ['ignore', 2, 2] });
const files = [
  ['packages/runtime/dist/inject.js', 'inject.js'],
  ['packages/native-ios/dist/leaktrail-native.dylib', 'leaktrail-native.dylib'],
  ['skills/leaktrail/SKILL.md', 'SKILL.md'],
];
fs.mkdirSync(path.join(cli, 'assets'), { recursive: true });
for (const [from, to] of files) {
  const src = path.join(repo, from);
  if (!fs.existsSync(src)) throw new Error(`missing ${from}${to.endsWith('.dylib') ? ' (run packages/native-ios/build.sh)' : ''}`);
  fs.copyFileSync(src, path.join(cli, 'assets', to));
  console.error(`assets/${to}  ${(fs.statSync(src).size / 1024).toFixed(0)} KB`);
}
