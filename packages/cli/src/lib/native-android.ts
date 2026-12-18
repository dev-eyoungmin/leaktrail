// Android native layer: at Confirm, dump the app's Java heap (debug builds only)
// and find native views React Native deleted that something still holds.
// Nothing runs in the app; the dump pauses it for about 1-2 s (like Confirm's JS snapshot).
import fs from 'node:fs';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { adbDevices, isAndroidTarget } from './device.ts';
import { dumpHeap } from './android.ts';
import { findDeletedViews } from './hprof.ts';
import { asError } from './errors.ts';
import type { MetroTarget } from './types.ts';
import type { Cdp } from './cdp.ts';

const EXPO_GO = /^host\.exp\.exponent$/;
export type ImageView = { class: string, tag: number, testID: string | null, w: number, h: number };
/** What imagesOf reads from hprof's picture findings (findDeletedViews().images). */
export type Images = {
  count: number,
  bytes: number,
  groups: Array<{ kind: string, holder: string | null, w: number, h: number, count: number, bytes: number, views: ImageView[], path: any }>,
  oversized: Array<{ w: number, h: number, bytes: number, view: ImageView }>,
};

const sh = (args: string[]) => { try { return execFileSync('adb', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 8000 }); } catch { return ''; } };

/** Can this target be heap-dumped? Android, not Expo Go, debuggable. */
export function androidNativeTarget(target: MetroTarget|null|undefined): target is MetroTarget&{ appId: string; } {
  return !!target && isAndroidTarget(target) && !!target.appId && !EXPO_GO.test(target.appId);
}

/** adb serial of the device running this Metro target. */
export function serialFor(target: MetroTarget) {
  const devs = adbDevices();
  const hits = devs.filter((d) => {
    const model = sh(['-s', d.serial, 'shell', 'getprop', 'ro.product.model']).trim();
    return model && (target.deviceName || '').startsWith(model) && sh(['-s', d.serial, 'shell', 'pidof', (target.appId as string)]).trim();
  });
  return hits.length === 1 ? hits[0].serial : null;
}

/** Called after the runtime is in: remember which component rendered each deleted view. */
export async function prepareAndroidNative(cdp: Cdp) {
  if (!androidNativeTarget(cdp.target)) return false;
  return cdp.evaluate('__leaktrail__.trackTags && __leaktrail__.trackTags(true)').catch(() => false);
}

/**
 * Heap dump → grouped native suspects. Returns null when not applicable,
 * { skipped } when it cannot run here.
 */
export async function androidNative(cdp: Cdp, { keepDump = null, cache = null }: { keepDump?: string|null; cache?: { serial?: string|null;[k: string]: any; }|null; } = {}) {
  const t = cdp.target;
  if (!t || !isAndroidTarget(t)) return null;
  if (!androidNativeTarget(t)) return { platform: 'android', skipped: 'Expo Go: native views need a debug build of the app (npx expo run:android)' };
  // the warm-up found it already (several adb calls; the cache is dropped when the app reloads)
  const serial = cache?.serial || serialFor(t);
  if (!serial) return { platform: 'android', skipped: `could not tell which adb device runs ${t.appId}` };
  let d;
  try {
    d = await dumpHeap(serial, t.appId, { dir: os.tmpdir() });
  } catch (err) { const e = asError(err);
    return { platform: 'android', skipped: e.message };
  }
  try {
    const r = findDeletedViews(d.file);
    const tags = [...r.suspects.map((s) => s.tag), ...r.images.groups.flatMap((g) => g.views.map((v: ImageView) => v.tag)), ...r.images.oversized.map((o) => (o.view ? o.view.tag : 0))].filter((x) => x > 0 && x < 0x01000000);
    const names: Record<number,string> = tags.length ? await cdp.evaluate(`__leaktrail__.tagNames ? __leaktrail__.tagNames(${JSON.stringify(tags)}) : {}`).catch(() => ({})) : {};
    // one entry per (class, testID, holder): the same view left behind on each visit
    const groups = new Map();
    for (const s of r.suspects) {
      const holder = s.holder ? `${s.holder.class}${s.holder.field ? ` .${s.holder.field}` : ''}` : null;
      const k = `${s.class}|${s.testID}|${holder}|${s.type}`;
      let g = groups.get(k);
      if (!g) groups.set(k, (g = { class: s.class, testID: s.testID, component: names[s.tag] || null, type: s.type, holder, count: 0, retainedBytes: 0, tags: [], path: s.path }));
      g.count++;
      g.retainedBytes += s.retainedBytes;
      g.tags.push(s.tag);
      if (!g.component && names[s.tag]) g.component = names[s.tag];
    }
    // pictures those deleted views hold (pixels live outside the Java object: not in retainedBytes)
    for (const g of groups.values()) {
      const tags = new Set(g.tags);
      g.imageBytes = r.images.groups.filter((x) => x.kind === 'deleted-view' && x.views.some((v: ImageView) => tags.has(v.tag))).reduce((a, x) => a + x.bytes, 0);
    }
    return {
      platform: 'android',
      device: serial,
      app: t.appId,
      viewsFromRN: r.viewsFromRN,
      liveInRN: r.registered,
      pooled: r.pooled,
      suspects: [...groups.values()].sort((a, b) => b.count - a.count || b.retainedBytes - a.retainedBytes),
      // an oversized picture always has a view (hprof only marks shown ones)
      images: imagesOf((r.images as Images), names),
      dump: { bytes: d.bytes, ms: d.ms, pauseMs: d.pauseMs, parseMs: r.ms.total, file: keepDump || null },
    };
  } finally {
    if (keepDump) fs.renameSync(d.file, keepDump);
    else fs.rmSync(d.file, { force: true });
  }
}

/** Bitmaps by who keeps them, with the component that rendered the view (docs/31 §3). */
function imagesOf(im: Images, names: Record<number,string>) {
  const nameOf = (v: { tag: number; }|null|undefined) => (v && names[v.tag]) || null;
  const by = (k: string) => im.groups.filter((g) => g.kind === k);
  const sum = (gs: Images['groups']) => gs.reduce((a, g) => a + g.bytes, 0);
  const out: { count: number; bytes: number; estimated: boolean; byKind: Record<string,{ count: number; bytes: number; }>; kept?: object[]; oversized?: object[]; } = { count: im.count, bytes: im.bytes, estimated: true, byKind: {} };
  for (const k of ['deleted-view', 'static-field', 'image-cache', 'on-screen', 'other']) { const gs = by(k); out.byKind[k] = { count: gs.reduce((a, g) => a + g.count, 0), bytes: sum(gs) }; }
  // what to look at: kept by deleted views or static fields (no limit), and pictures decoded far larger than shown
  out.kept = im.groups.filter((g) => g.kind === 'deleted-view' || g.kind === 'static-field').map((g) => ({ kind: g.kind, holder: g.holder, size: `${g.w}x${g.h}`, count: g.count, bytes: g.bytes, testID: g.views.find((v) => v.testID)?.testID || null, component: g.views.map(nameOf).find(Boolean) || null, path: g.path }));
  out.oversized = im.oversized.map((o) => ({ size: `${o.w}x${o.h}`, bytes: o.bytes, view: `${o.view.w}x${o.view.h}`, class: o.view.class, testID: o.view.testID, component: nameOf(o.view) }));
  return out;
}

const mb = (b: number) => `${(b / 1048576).toFixed(1)} MB`;
/** Text lines for the image part of a report.
 * @param im a report's native.images (may come from a saved report)
 */
export function formatImages(im: any): string[] {
  if (!im) return [];
  const out = [`images (Android, from the heap dump): ${im.count} bitmaps, about ${mb(im.bytes)} (width x height x 4 bytes) · on screen ${mb(im.byKind['on-screen'].bytes)} · image caches ${mb(im.byKind['image-cache'].bytes)}`];
  for (const k of im.kept) {
    out.push(`  IMAGE  ${k.size} ×${k.count}, about ${mb(k.bytes)} — ${k.kind === 'deleted-view' ? 'held by a view React Native deleted' : 'kept in a static field (nothing removes it)'}: ${k.holder || 'native code'}${k.testID ? ` · testID=${k.testID}` : ''}${k.component ? ` (rendered by ${k.component})` : ''}`);
  }
  for (const o of im.oversized) out.push(`  LARGE  ${o.size} picture (${mb(o.bytes)}) drawn at ${o.view} px${o.testID ? ` · testID=${o.testID}` : ''}${o.component ? ` (rendered by ${o.component})` : ''}: decoded far larger than shown; resize it before showing or use resizeMethod="resize"`);
  if (!im.kept.length && !im.oversized.length) out.push('  no images kept by deleted views or static fields, none decoded far larger than shown');
  return out;
}

/** Text lines for reports.
 * @param n a report's native part (may come from a saved report)
 */
export function formatAndroidNative(n: any): string[] {
  if (!n) return [];
  if (n.skipped) return [`native (Android): not checked — ${n.skipped}`];
  const out = [`native (Android, heap dump ${(n.dump.bytes / 1e6).toFixed(0)} MB, app paused ${(n.dump.pauseMs / 1000).toFixed(1)} s, ${((n.dump.ms + n.dump.parseMs) / 1000).toFixed(1)} s in all): ${n.viewsFromRN} React Native views in memory · ${n.liveInRN} on screen or kept by React Native · ${n.suspects.reduce((a: number, s: { count: number; }) => a + s.count, 0)} deleted but still held`];
  if (!n.suspects.length) out.push('  no native suspects');
  for (const s of n.suspects) {
    out.push(`  NATIVE  ${s.class.split('.').pop()}${s.testID ? ` testID=${s.testID}` : ''}${s.component ? ` (rendered by ${s.component})` : ''} ×${s.count} — ${s.type.replace('native-', '')}, held by ${s.holder || 'native code'}, ${(s.retainedBytes / 1024).toFixed(1)} KB${s.imageBytes ? ` + about ${mb(s.imageBytes)} of pictures` : ''}`);
    out.push(`          ${s.path.map((p: { class: string; via: string|null; }, i: number) => (i ? `.${p.via} → ` : '') + (/^thread "/.test(p.class) ? p.class : p.class.split('.').pop())).join(' ')}`);
  }
  out.push(...formatImages(n.images));
  return out;
}
