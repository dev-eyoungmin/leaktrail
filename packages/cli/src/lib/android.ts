// Android heap dump over adb. Only debuggable builds allow `am dumpheap`
// (Expo Go and store builds answer with a SecurityException).
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ExecFileOptionsWithStringEncoding } from 'node:child_process';

const run = promisify(execFile);
const adb = (serial: string|null|undefined, args: string[], opts: ExecFileOptionsWithStringEncoding = {}) => run('adb', serial ? ['-s', serial, ...args] : args, { maxBuffer: 1 << 26, ...opts });

/** pid of the app's main process, or null. */
export async function pidOf(serial: string|null|undefined, pkg: string) {
  const { stdout } = await adb(serial, ['shell', 'pidof', pkg]).catch(() => ({ stdout: '' }));
  const pid = Number(stdout.trim().split(/\s+/)[0]);
  return pid > 0 ? pid : null;
}

/** Package names of debuggable apps that are running now. */
export async function debuggableRunning(serial: string|null|undefined) {
  const { stdout } = await adb(serial, ['shell', 'dumpsys', 'activity', 'processes']).catch(() => ({ stdout: '' }));
  const pkgs = new Set<string>();
  for (const m of stdout.matchAll(/ProcessRecord\{\w+ \d+:([\w.]+)\/u0a\d+\}/g)) pkgs.add(m[1]);
  const out = [];
  for (const p of pkgs) {
    const { stdout: d } = await adb(serial, ['shell', 'dumpsys', 'package', p]).catch(() => ({ stdout: '' }));
    if (/pkgFlags=\[[^\]]*\bDEBUGGABLE\b/.test(d)) out.push(p);
  }
  return out;
}

/**
 * Dump the app's heap and copy it to the Mac. `-g` runs a GC first, so only
 * strongly or softly reachable objects stay. Returns { file, bytes, ms, pauseMs }.
 */
export async function dumpHeap(serial: string|null|undefined, pkg: string, { dir = os.tmpdir() }: { dir?: string; } = {}) {
  const t0 = Date.now();
  let pauseMs = 0;
  const remote = `/data/local/tmp/leaktrail-${Date.now()}.hprof`;
  const local = path.join(dir, path.basename(remote));
  try {
    const ta = Date.now();
    const { stdout, stderr } = await adb(serial, ['shell', 'am', 'dumpheap', '-g', pkg, remote]).catch((e) => ({ stdout: e.stdout || '', stderr: e.stderr || e.message }));
    pauseMs = Date.now() - ta; // `am dumpheap` returns once ART has written the dump: the app is paused for this long
    const msg = `${stdout}${stderr}`;
    if (/SecurityException|not debuggable|Process not debuggable/i.test(msg)) throw Object.assign(new Error(`${pkg} is not a debuggable build: heap dumps need a debug build (npx expo run:android)`), { code: 'NOT_DEBUGGABLE' });
    if (/No process found|Unknown process/i.test(msg)) throw Object.assign(new Error(`${pkg} is not running`), { code: 'NOT_RUNNING' });
    // `am dumpheap` returns before the file is complete: wait until the size stops changing
    let last = -1;
    for (let i = 0; i < 600; i++) {
      await new Promise((r) => setTimeout(r, 100));
      const { stdout: s } = await adb(serial, ['shell', 'stat', '-c', '%s', remote]).catch(() => ({ stdout: '' }));
      const n = Number(s.trim());
      if (n > 0 && n === last) break;
      last = n;
    }
    await adb(serial, ['pull', remote, local]);
    return { file: local, bytes: fs.statSync(local).size, ms: Date.now() - t0, pauseMs };
  } finally {
    await adb(serial, ['shell', 'rm', '-f', remote]).catch(() => {});
  }
}
