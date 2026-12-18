// Puts the leaktrail runtime into a running development app over the
// debugger connection. Nothing is installed in the app's project.
import fs from 'node:fs';
import { prepareAndroidNative } from './native-android.ts';

import { INJECT } from './assets.ts';
import type { Cdp } from './cdp.ts';
let source;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Returns 'present' (already there, e.g. the optional npm import) or 'injected'.
 * idle: wait (up to 1.5 s) for the app's JS thread to report an idle period
 * before sending the script, so parsing it never lands inside a busy frame.
 */
export async function ensureRuntime(cdp: Cdp, opts: { idle?: boolean; } = {}) {
  const how = await inject(cdp, opts);
  await prepareAndroidNative(cdp);
  return how;
}

async function inject(cdp: Cdp, { idle = false }: { idle?: boolean; } = {}) {
  const has = await cdp.evaluate('typeof __leaktrail__ === "object" && __leaktrail__.version');
  if (has) {
    // an older runtime from an earlier leaktrail stays until the app reloads
    const want = (source ??= fs.readFileSync(INJECT, 'utf8')).match(/version:\s*["']([^"']+)["']/)?.[1];
    if (want && has !== want) console.error(`leaktrail: the app runs leaktrail runtime ${has}, this leaktrail has ${want}. Reload the app (press r in Metro) to use the new one.`);
    return want && has !== want ? 'outdated' : 'present';
  }
  source ??= fs.readFileSync(INJECT, 'utf8');
  const hook = await cdp.evaluate('typeof __REACT_DEVTOOLS_GLOBAL_HOOK__ === "object" && !!__REACT_DEVTOOLS_GLOBAL_HOOK__.renderers');
  if (!hook) throw new Error('React DevTools hook not found: is this a development build?');
  if (idle) {
    await cdp.evaluate('(function(){globalThis.__lt_idle=0;if(typeof requestIdleCallback==="function")requestIdleCallback(function(){globalThis.__lt_idle=1},{timeout:1500});else globalThis.__lt_idle=1;return 1})()');
    for (let i = 0; i < 75; i++) {
      if (await cdp.evaluate('globalThis.__lt_idle === 1')) break;
      await sleep(20);
    }
  }
  return cdp.evaluate(source);
}
