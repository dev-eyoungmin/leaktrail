// Who keeps native memory (docs/32): the C/C++ and Java/Kotlin code behind
// native memory that is still held after the screen was opened and closed.
//
// Android (debug build, Android 10+): heapprofd, the platform's native heap
// profiler, records every native allocation of the app between start and stop
// (sampled: one in every 4 KB, large ones always) with its call stack, Java
// frames included. Before stopping, one Java GC (SIGUSR1, what ART uses for
// this) lets memory owned by freed Java objects (bitmaps) go. What is left
// "allocated but not freed" is grouped by the first frame of the app's own
// code, or else the library that allocated it.
// Nothing is added to the app. While it records, each native allocation costs
// the app a little more (a few µs); nothing runs before start or after stop.
import { execFile, execFileSync, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isAndroidTarget } from './device.ts';
import { serialFor } from './native-android.ts';
import type { ExecFileOptions } from 'node:child_process';
import type { CodedError } from './types.ts';

/** One stack frame of a heapprofd sample (src: added by symbolize). */
export type Frame = { fn: string, lib: string, pc: number, build: string, src?: string | null };
/** One call stack's native memory: bytes allocated and freed, frames root first. */
export type Sample = { allocated: number, freed: number, live: number, liveCount: number, frames: Frame[] };
/** One line of `heap -s -q`: instances of one class. */
export type HeapClass = { count: number, bytes: number, cls: string, type: string, binary: string };
/** A recording on Android (heapprofd), from nativeHeapStart. */
export type AndroidHeapState = { platform?: undefined, serial: string, pkg: string, samplingBytes: number, key: string, file: string, startedAt: number, startMs: number };
/** A recording on the iOS simulator (heap before the visits), from iosHeapStart. */
export type IosHeapState = { platform: 'ios', pid: number, before: HeapClass[], startMs: number, startedAt: number };
export type HeapState = AndroidHeapState | IosHeapState;
/** A group of held native memory, while attributeNative builds it. */
export type Group = { kind: keyof typeof KIND, cache: boolean, owner: any, site: any, bytes: number, count: number, stacks: number, stack: string[] | null, top: number };

const run = promisify(execFile);
const adb = (serial: string, args: string[], opt: Omit<ExecFileOptions,'encoding'> = {}) => run('adb', ['-s', serial, ...args], { timeout: 30000, maxBuffer: 1 << 26, ...opt }).then((r) => r.stdout);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const EXPO_GO = /^host\.exp\.exponent$/;

// ---------- protobuf (just enough for a Perfetto trace) ----------
/** Fields of one message: [field, wire type, value]; the value is a number (wire 0),
 * [start, end] (wire 2) or null (fixed 32/64-bit, skipped). */
function* fields(b: Uint8Array, s: number = 0, e: number = b.length): Generator<[number,number,any]> {
  let i = s;
  const varint = () => { let x = 0, m = 1; for (;;) { const c = b[i++]; x += (c & 127) * m; if (c < 128) return x; m *= 128; } };
  while (i < e) {
    const key = varint(), f = Math.floor(key / 8), w = key & 7;
    if (w === 0) yield [f, 0, varint()];
    else if (w === 2) { const n = varint(); yield [f, 2, [i, i + n]]; i += n; }
    else if (w === 1) { yield [f, 1, null]; i += 8; }
    else if (w === 5) { yield [f, 5, null]; i += 4; }
    else throw new Error(`not a Perfetto trace (wire type ${w})`);
  }
}
// repeated ids: one varint per field, or packed (a run of bare varints)
/** @param v a varint (wire 0) or [start, end] (wire 2) */
const ids = (b: Uint8Array, w: number, v: any): number[] => {
  if (w !== 2) return [v];
  const out = [];
  for (let i = v[0]; i < v[1];) { let x = 0, m = 1; for (;;) { const c = b[i++]; x += (c & 127) * m; if (c < 128) break; m *= 128; } out.push(x); }
  return out;
};

/** A heapprofd trace → samples { live, allocated, freed, frames: [{ fn, lib }] (root first) }. Exported for tests. */
export function parseHeapprofd(b: Buffer): { pid: number|null; samples: Sample[]; } {
  const str = (r: [number,number]) => b.toString('utf8', r[0], r[1]);
  const fn = new Map(), pth = new Map(), bid = new Map(), maps = new Map(), frames = new Map(), stacks = new Map();
  const samples = [];
  let pid: number|null = null;
  for (const [, , pr] of fields(b)) for (const [pf, , pv] of fields(b, pr[0], pr[1])) {
    if (pf === 12) for (const [qf, , qv] of fields(b, pv[0], pv[1])) {
      if (qf === 5 || qf === 17) { let iid, s = ''; for (const [f, , v] of fields(b, qv[0], qv[1])) { if (f === 1) iid = v; if (f === 2) s = str(v); } (qf === 5 ? fn : pth).set(iid, s); }
      else if (qf === 16) { let iid, h = ''; for (const [f, , v] of fields(b, qv[0], qv[1])) { if (f === 1) iid = v; if (f === 2) h = b.toString('hex', v[0], v[1]); } bid.set(iid, h); }
      else if (qf === 19) { const m = ({ paths: [] } as { paths: number[], [k: string]: any }); for (const [f, w, v] of fields(b, qv[0], qv[1])) { if (f === 1) m.iid = v; if (f === 2) m.build = v; if (f === 7) m.paths.push(...ids(b, w, v)); } maps.set(m.iid, m); }
      else if (qf === 6) { const fr = ({} as { iid?: number, fn?: number, map?: number, pc?: number }); for (const [f, , v] of fields(b, qv[0], qv[1])) { if (f === 1) fr.iid = v; if (f === 2) fr.fn = v; if (f === 3) fr.map = v; if (f === 4) fr.pc = v; } frames.set(fr.iid, fr); }
      else if (qf === 7) { const c = ({ frames: [] } as { frames: number[], [k: string]: any }); for (const [f, w, v] of fields(b, qv[0], qv[1])) { if (f === 1) c.iid = v; if (f === 2) c.frames.push(...ids(b, w, v)); } stacks.set(c.iid, c); }
    }
    if (pf === 37) for (const [qf, , qv] of fields(b, pv[0], pv[1])) if (qf === 5) for (const [f, , v] of fields(b, qv[0], qv[1])) {
      if (f === 1) pid = v;
      if (f !== 2) continue;
      const s = ({ cs: 0, allocated: 0, freed: 0, allocs: 0, frees: 0 } as Record<string, any>);
      for (const [g, , x] of fields(b, v[0], v[1])) { if (g === 1) s.cs = x; if (g === 2) s.allocated = x; if (g === 3) s.freed = x; if (g === 5) s.allocs = x; if (g === 6) s.frees = x; }
      samples.push(s);
    }
  }
  const lib = (m: { paths: number[]; }|undefined) => (m ? m.paths.map((p) => pth.get(p)).join('/') : '');
  const frameList = (cs: number): Frame[] => (stacks.get(cs)?.frames || []).map((id: number) => { const f = frames.get(id) || {}, m = maps.get(f.map); return { fn: fn.get(f.fn) || '', lib: lib(m), pc: f.pc || 0, build: m ? bid.get(m.build) || '' : '' }; });
  return { pid, samples: samples.map((s) => ({ allocated: s.allocated, freed: s.freed, live: s.allocated - s.freed, liveCount: Math.max(0, s.allocs - s.frees), frames: frameList(s.cs) })) };
}

// ---------- names for stripped libraries ----------
// Debug builds ship stripped .so files, but the build folder keeps the
// unstripped copy (same Build ID): function names and source lines from there.
function ndkTool(name: string) {
  const sdk = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || path.join(os.homedir(), 'Library/Android/sdk');
  const ndk = path.join(sdk, 'ndk');
  const vers = fs.existsSync(ndk) ? fs.readdirSync(ndk).sort().reverse() : [];
  for (const v of vers) for (const host of ['darwin-x86_64', 'linux-x86_64', 'windows-x86_64']) {
    const f = path.join(ndk, v, 'toolchains/llvm/prebuilt', host, 'bin', name);
    if (fs.existsSync(f)) return f;
  }
  return null;
}
function unstrippedLibs(root: string) {
  const out: Map<string,string[]> = new Map(); // basename → [files]
  const base0 = path.join(root, 'android/app/build/intermediates');
  const walk = (d: string, depth: number) => {
    if (depth > 8 || !fs.existsSync(d)) return;
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (/^(stripped_native_libs|apk|dex|javac|incremental)/.test(e.name)) continue;
      const f = path.join(d, e.name);
      if (e.isDirectory()) walk(f, depth + 1);
      else if (/\.so$/.test(e.name) && /arm64-v8a|x86_64|armeabi|x86/.test(d)) { if (!out.has(e.name)) out.set(e.name, []); (out.get(e.name) as string[]).push(f); }
    }
  };
  for (const d of ['merged_native_libs', 'cxx']) walk(path.join(base0, d), 0);
  return out;
}
const buildIdCache: Map<string,string> = new Map();
function buildIdOf(file: string, readelf: string) {
  if (!buildIdCache.has(file)) {
    let id = '';
    try { id = (execFileSync(readelf, ['-n', file], { timeout: 10000 }).toString().match(/Build ID:\s*([0-9a-f]+)/) || [])[1] || ''; } catch {}
    buildIdCache.set(file, id);
  }
  return buildIdCache.get(file);
}
/** Fill in names of frames in the app's stripped libraries, from the build folder. Exported for tests. */
export function symbolize(samples: Sample[], { root = process.cwd() }: { root?: string; } = {}): { named: number; libs: string[]; why?: string; } {
  const todo: Map<string,Map<number,Frame[]>> = new Map(); // lib basename → Map(pc → [frames])
  for (const s of samples) for (const f of s.frames) if (!f.src && f.pc && inApp(f.lib) && !isJava(f)) {
    const b = base(f.lib);
    if (!todo.has(b)) todo.set(b, new Map());
    const m = (todo.get(b) as Map<number, Frame[]>);
    if (!m.has(f.pc)) m.set(f.pc, []);
    (m.get(f.pc) as Frame[]).push(f);
  }
  if (!todo.size) return { named: 0, libs: [] };
  const sym = ndkTool('llvm-symbolizer'), readelf = ndkTool('llvm-readelf');
  if (!sym || !readelf) return { named: 0, libs: [], why: 'Android NDK not found (llvm-symbolizer)' };
  const libs = unstrippedLibs(root);
  let named = 0;
  const used: string[] = [];
  for (const [b, pcs] of todo) {
    const want = [...pcs.values()][0][0].build;
    const file = (libs.get(b) || []).find((f) => !want || buildIdOf(f, readelf) === want);
    if (!file) continue;
    const list = [...pcs.keys()];
    let res: any[] = [];
    try {
      const out = execFileSync(sym, ['--obj=' + file, '--output-style=JSON', '--functions=linkage', '--demangle', '--no-inlines', '--relativenames'], { input: list.map((pc) => '0x' + pc.toString(16)).join('\n'), timeout: 60000, maxBuffer: 1 << 26 }).toString();
      res = out.trim().split('\n').map((l) => { try { return JSON.parse(l); } catch { return null; } });
    } catch { continue; }
    used.push(b);
    list.forEach((pc, i) => {
      const s0 = res[i] && res[i].Symbol && res[i].Symbol[0];
      if (!s0 || !s0.FunctionName || s0.FunctionName === '??') return;
      for (const f of (pcs.get(pc) as Frame[])) { if (!f.fn) f.fn = s0.FunctionName.replace(/\(.*$/, ''); f.src = s0.FileName && s0.Line ? `${s0.FileName.split(root + '/').pop().replace(/^.*\/(node_modules|ReactAndroid|ReactCommon)\//, '$1/')}:${s0.Line}` : null; named++; }
    });
  }
  return { named, libs: used };
}

// ---------- attribution ----------
const ALLOC_LIB = /(^|\/|!)(libc|libc\+\+|libc\+\+_shared|libscudo|libjemalloc5?|libmemunreachable)\.so$/;
const ALLOC_FN = /^(malloc|calloc|realloc|free|posix_memalign|memalign|aligned_alloc|valloc|pvalloc|_Znwm|_Znam|_ZnwmRKSt9nothrow_t|_ZnamRKSt9nothrow_t|_ZnwmSt11align_val_t|operator new.*|scudo::.*|je_.*)$/;
// React Native, Hermes and Expo's own runtime: not "the app's code"
const RN_LIB = /(^|!|\/)(libhermes\w*|libreactnative\w*|libjsi|libfbjni|libexpo-modules-core|libreact_\w+|libfolly\w*|libglog|libyoga|libjscexecutor|libturbomodulejsijni|libfabricjni|librninstance|libjsinspector|libmapbufferjni|libuimanagerjni|libworklets|libc\+\+_shared|libimagepipeline|libnative-imagetranscoder|libgifimage|libstatic-webp)\.so$/;
const JAVA_FRAMEWORK = /^(android|androidx|java|javax|kotlin|kotlinx|dalvik|libcore|sun|jdk|com\.android|com\.google\.android|org\.chromium|com\.facebook\.(react|jni|hermes|soloader|fbreact|systrace|yoga|common|imagepipeline|drawee|fresco|imageutils)|expo\.modules\.(kotlin|core|adapters|interfaces)|okhttp3|okio)\./;
const DEV_ONLY = /jsinspector_modern|HermesRuntimeAgent|ChromeDevTools|libhermestooling|InspectorPackagerConnection|DevSupport|devsupport/;

// C++ standard library plumbing between the allocator and the code that asked
const STD_PLUMBING = /^(\S+\*? )?(std::|decltype|__gnu_cxx::|_ZNSt|_ZSt)/;
const isPlumbing = (f: Frame) => STD_PLUMBING.test(f.fn) || (!f.fn && /libc\+\+/.test(f.lib));
/** a long C++ name, shorter: template arguments folded, ABI tags dropped */
function shortName(n: string|null|undefined) {
  let s = String(n || '').replace(/\[abi:[^\]]+\]/g, '');
  for (let i = 0; i < 6 && /<[^<>]*>/.test(s); i++) s = s.replace(/<[^<>]*>/g, '‹›');
  s = s.replace(/‹›/g, '<…>');
  return s.length > 140 ? s.slice(0, 137) + '…' : s;
}
const isJava = (f: Frame) => (!f.lib || /dalvik-jit-code-cache|\.(oat|odex|vdex|art|dex|jar)$|\.apk$/.test(f.lib)) && /^[a-z][\w$]*(\.[\w$<>-]+){2,}$/.test(f.fn);
// Kotlin lambdas: Module$definition$lambda$3$$inlined$Function$2.invoke → Module (lambda).invoke
const javaName = (n: string) => n.replace(/\$(definition|lambda|inlined|Function|\d+|\$)+(\$[\w]+)*\.(\w+)$/, ' (lambda).$3');
const base = (l: string) => ((l.split('!').pop() || l).split('/').pop() as string);
const inApp = (l: string) => /\.apk!/.test(l) || /^\/data\/app\//.test(l);
/** One frame in plain words: a Java method, or a native function in a library. */
const where = (f: Frame) => (isJava(f) ? javaName(f.fn) : `${shortName(f.fn) || '?'} (${f.src || base(f.lib) || 'unknown library'}${!f.src && inApp(f.lib) ? ', in the app' : ''})`);

function owner(frames: Frame[]) {
  // leaf first: the first frame that belongs to the app (its Java/Kotlin code
  // or a native library it ships that is not React Native's own runtime)
  for (let i = frames.length - 1; i >= 0; i--) {
    const f = frames[i];
    if (isJava(f)) { if (!JAVA_FRAMEWORK.test(f.fn)) return { ...f, java: true, i }; continue; }
    if (inApp(f.lib) && !RN_LIB.test(f.lib) && f.lib) return { ...f, java: false, i };
  }
  return null;
}
function site(frames: Frame[]) {
  for (let i = frames.length - 1; i >= 0; i--) {
    const f = frames[i];
    if (ALLOC_LIB.test(f.lib) && (ALLOC_FN.test(f.fn) || !f.fn)) continue;
    if (ALLOC_FN.test(f.fn) || isPlumbing(f)) continue;
    return f;
  }
  return frames[frames.length - 1] || { fn: '', lib: '' };
}
function kindOf(frames: Frame[], st: { fn: string; lib: string; }, own: object|null) {
  const all = frames.map((f) => f.fn + ' ' + f.lib).join('\n');
  // only the frames next to the allocation decide "DevTools": the debugger also
  // appears further up whenever it started the JS that allocated (a test driving
  // the app over the debugger), and then the memory is the app's
  const near = [];
  for (let i = frames.length - 1; i >= 0 && near.length < 8; i--) if (!isPlumbing(frames[i]) && !ALLOC_FN.test(frames[i].fn) && !(ALLOC_LIB.test(frames[i].lib) && !frames[i].fn)) near.push(frames[i].fn + ' ' + frames[i].lib + ' ' + (frames[i].src || ''));
  if (DEV_ONLY.test(near.join('\n'))) return 'devtools';
  // React Native's LeakChecker (UIManager.cpp, only #ifdef REACT_NATIVE_DEBUG)
  // keeps a weak_ptr to every ShadowNodeFamily until its surface stops; the
  // families come from make_shared, so their memory stays until then
  if (!own && /ShadowNodeFamily|createFamily|WeakFamilyRegistry|LeakChecker/.test(near.join('\n'))) return 'rn-debug';
  if (/Bitmap.{0,40}(allocate|create)|allocateHeapBitmap|Bitmap_creator|nativeCreate.*Bitmap|BitmapFactory|ImageDecoder/.test(all)) return 'bitmap';
  if (!own && /libhermes/.test(st.lib)) return 'hermes';
  if (!own && /facebook::react::|ReactCommon|ReactAndroid/.test(near.join('\n'))) return 'rn';
  if (/libhwui|libGLES|libvulkan|libEGL|gralloc|libui\.so|libOpenglCodecCommon|gfxstream|libgfxstream/.test(st.lib + ' ' + st.fn)) return /gfxstream|libOpenglCodecCommon|_emulation/.test(st.lib + ' ' + st.fn) ? 'gpu-emulator' : 'graphics';
  return 'native';
}
const KIND = { bitmap: 'picture pixels (Bitmap)', hermes: 'Hermes, the JS engine (JS memory itself: see GROWS EVERY VISIT)', rn: 'React Native renderer', 'rn-debug': "React Native's debug LeakChecker (keeps every component's family until the surface stops; debug builds only)", graphics: 'graphics (GPU buffers)', 'gpu-emulator': "the emulator's graphics driver (not on phones)", native: 'native code', devtools: 'React Native DevTools (development builds only)' };

let demangled: Map<string,string> = new Map();
function demangle(names: string[]) {
  const todo = [...new Set(names.filter((n) => /^_Z/.test(n) && !demangled.has(n)))];
  if (!todo.length) return;
  try {
    const out = execFileSync('c++filt', [], { input: todo.join('\n'), timeout: 5000 }).toString().split('\n');
    todo.forEach((n, i) => demangled.set(n, out[i] && out[i] !== n ? out[i].replace(/\(.*$/, '').replace(/\.__uniq\.\d+$/, '') : n));
  } catch { for (const n of todo) demangled.set(n, n); }
}
const nice = (f: Frame): Frame => ({ ...f, fn: (demangled.get(f.fn) || f.fn).replace(/\.__uniq\.\d+$/, '') });

/** Samples → groups of native memory still held, by owner. Exported for tests. */
export function attributeNative(samples: Sample[], { visits = 1, minPerVisit = 32 * 1024, maxGroups = 10 }: { visits?: number; minPerVisit?: number; maxGroups?: number; } = {}) {
  demangle(samples.flatMap((s) => s.frames.map((f) => f.fn)));
  const groups: Map<string,Group> = new Map();
  let live = 0, allocated = 0;
  for (const s of samples) {
    allocated += s.allocated;
    if (s.live <= 0) continue;
    live += s.live;
    const fr = s.frames.map(nice), own = owner(fr), st = site(fr), kind = kindOf(fr, st, own);
    const key = own ? `${own.fn}|${own.lib}` : `${kind}|${st.fn}|${st.lib}`;
    let g = groups.get(key);
    // native code of the app: the app's Java/Kotlin code that called it
    let from: string|null = null;
    if (own && !own.java) for (let i = own.i - 1; i >= 0; i--) if (isJava(fr[i]) && !JAVA_FRAMEWORK.test(fr[i].fn)) { from = where(fr[i]); break; }
    const cache = /cache|lru/i.test(fr.slice(-14).map((f) => f.fn).join(' '));
    if (!g) groups.set(key, (g = { kind, cache, owner: own ? { fn: own.fn, name: own.java ? javaName(own.fn) : shortName(own.fn), src: own.src || null, lib: own.java ? null : base(own.lib), inApp: !own.java && inApp(own.lib), java: own.java, where: where(own), calledFrom: from } : null, site: { fn: st.fn, name: isJava(st) ? javaName(st.fn) : shortName(st.fn), src: st.src || null, lib: base(st.lib), where: where(st) }, bytes: 0, count: 0, stacks: 0, stack: null, top: 0 }));
    g.bytes += s.live;
    g.count += s.liveCount ?? 1;
    g.stacks++;
    if (s.live > g.top) { g.top = s.live; g.stack = fr.slice().reverse().filter((f) => !ALLOC_FN.test(f.fn) && !isPlumbing(f) && !(ALLOC_LIB.test(f.lib) && !f.fn)).filter((f) => !/libart\.so$|^art_|^\[anon/.test(base(f.lib) || f.fn) && !/^(art_|bool art::|art::)/.test(f.fn)).slice(0, 8).map(where); }
  }
  const all = [...groups.values()].sort((a, b) => b.bytes - a.bytes);
  const DEV_KINDS = new Set(['devtools', 'rn-debug']);
  const pick = (g: Group) => ({ kind: g.kind, label: KIND[g.kind], cache: g.cache, owner: g.owner, site: g.site, bytes: g.bytes, perVisit: Math.round(g.bytes / Math.max(1, visits)), held: g.count, stacks: g.stacks, stack: g.stack });
  // kept on every visit: enough bytes per visit, and at least one sampled allocation
  // still held per visit (fewer is sampling noise or a one-off cache fill)
  const big = all.filter((g) => g.bytes / Math.max(1, visits) >= minPerVisit && g.count >= visits);
  return {
    visits,
    allocatedBytes: allocated,
    heldBytes: live,
    groups: big.filter((g) => !DEV_KINDS.has(g.kind) && g.kind !== 'gpu-emulator').slice(0, maxGroups).map(pick),
    emulatorOnly: big.filter((g) => g.kind === 'gpu-emulator').map(pick),
    devOnly: big.filter((g) => DEV_KINDS.has(g.kind)).map(pick),
    restBytes: all.filter((g) => !big.includes(g)).reduce((a, g) => a + g.bytes, 0),
  };
}

// ---------- recording ----------
// one allocation in every 64 KB (and every one of 64 KB or more): measured on
// the test app, opening a 2,000-row screen took 1.40 s → 1.43 s while
// recording (4 KB: 1.36 → 11.7 s, 32 KB: 1.33 → 1.85 s); 512 KB per visit came
// out exact and 2,000 × 64 B per visit as 112 KB (true 125 KB). docs/32 §2.
export const SAMPLING = 65536;
/** Whether this app can be recorded: Android 10+, a debug build (not Expo Go). */
export async function nativeHeapSupport(target: any, { serial }: { serial?: string|null; } = {}): Promise<{ ok: false; why: string; }|{ ok: true; serial: string; pkg: string; sdk: number; }> {
  if (!target || !isAndroidTarget(target)) return { ok: false, why: 'iOS: not available yet (Android debug builds only)' };
  if (EXPO_GO.test(target.appId || '')) return { ok: false, why: 'Expo Go cannot be recorded: use a debug build (npx expo run:android)' };
  const s = serial || serialFor(target);
  if (!s) return { ok: false, why: 'could not tell which Android device runs the app' };
  const sdk = Number((await adb(s, ['shell', 'getprop', 'ro.build.version.sdk']).catch(() => '0')).trim());
  if (sdk < 29) return { ok: false, why: `Android ${sdk} is too old (needs Android 10, API 29)` };
  // run-as works only for debuggable apps: the same rule heapprofd has
  const debuggable = await adb(s, ['shell', 'run-as', target.appId, 'true']).then(() => true, () => false);
  if (!debuggable) return { ok: false, why: 'the app is a release build: native memory can be recorded in debug builds only' };
  return { ok: true, serial: s, pkg: target.appId, sdk };
}

/** Start recording the app's native allocations (heapprofd). */
export async function nativeHeapStart(target: any, { serial, udid, iosClasses = false, samplingBytes = SAMPLING, shmemBytes = 8388608, maxMs = 15 * 60 * 1000 }: { serial?: string|null; udid?: string|null; iosClasses?: boolean; samplingBytes?: number; shmemBytes?: number; maxMs?: number; } = {}): Promise<HeapState> {
  if (target && !isAndroidTarget(target)) {
    // each scan takes 8–15 s on the Mac (measured on Expo Go): only when asked
    if (!iosClasses) { const e = (new Error('iOS simulator: off by default, each scan adds about 10 s; add --ios-classes (MCP: iosClasses) for objects by class') as CodedError); e.code = 'UNSUPPORTED'; throw e; }
    return iosHeapStart(target, { udid });
  }
  const sup = await nativeHeapSupport(target, { serial });
  if (!sup.ok) { const e = (new Error(sup.why) as CodedError); e.code = 'UNSUPPORTED'; throw e; }
  const key = `leaktrail-${process.pid}-${Date.now() % 1e6}`, file = `/data/misc/perfetto-traces/${key}.pftrace`;
  const cfg = [
    'buffers { size_kb: 131072 fill_policy: DISCARD }',
    `data_sources { config { name: "android.heapprofd" heapprofd_config { sampling_interval_bytes: ${samplingBytes} process_cmdline: "${sup.pkg}" shmem_size_bytes: ${shmemBytes} block_client: true } } }`,
    `duration_ms: ${maxMs}`,
    'write_into_file: true',
    'file_write_period_ms: 2000',
  ].join('\n');
  const t0 = Date.now();
  const startOnce = () => new Promise((resolve, reject) => {
    const p = spawn('adb', ['-s', sup.serial, 'shell', 'perfetto', '--txt', '-c', '-', '-o', file, `--detach=${key}`]);
    let err = '';
    p.stderr.on('data', (d) => (err += d));
    p.on('error', reject);
    p.on('exit', (code) => (code === 0 ? resolve(undefined) : reject(new Error(`perfetto did not start: ${err.trim().split("\n").slice(-3).join(" | ")}`))));
    p.stdin.end(cfg);
  });
  // perfetto sometimes refuses right after the previous session ended: once more
  await startOnce().catch(async () => { await sleep(1500); await startOnce(); });
  // heapprofd attaches to the running app within about a second
  await sleep(1200);
  return { serial: sup.serial, pkg: sup.pkg, samplingBytes, key, file, startedAt: Date.now(), startMs: Date.now() - t0 };
}

/** Stop recording, after one Java GC, and say who keeps the native memory. */
export async function nativeHeapStop(state: HeapState, { visits = 1, keepTrace = null, root = process.cwd() }: { visits?: number; keepTrace?: string|null; root?: string; } = {}) {
  if (state.platform === 'ios') return iosHeapStop(state, { visits });
  const t0 = Date.now(), { serial, pkg } = state;
  // memory owned by Java objects that are already garbage (bitmaps) is
  // released by their cleaners after a GC: two GCs, a moment apart
  const pid = (await adb(serial, ['shell', 'pidof', pkg]).catch(() => '')).trim().split(/\s+/)[0];
  if (pid) for (let i = 0; i < 2; i++) { await adb(serial, ['shell', 'run-as', pkg, 'kill', '-10', pid]).catch(() => {}); await sleep(700); }
  await adb(serial, ['shell', 'perfetto', `--attach=${state.key}`, '--stop']).catch(() => {});
  const local = keepTrace || path.join(os.tmpdir(), `${state.key}.pftrace`);
  await adb(serial, ['pull', state.file, local]);
  await adb(serial, ['shell', 'rm', '-f', state.file]).catch(() => {});
  const stopMs = Date.now() - t0, p0 = Date.now();
  const buf = fs.readFileSync(local);
  if (!keepTrace) fs.rmSync(local, { force: true });
  const { samples } = parseHeapprofd(buf);
  if (!samples.length) { const e = (new Error('heapprofd recorded nothing: was the app restarted, or is it not a debug build?') as CodedError); e.code = 'EMPTY'; throw e; }
  const names = symbolize(samples, { root });
  const r = (attributeNative(samples, { visits }) as ReturnType<typeof attributeNative> & { symbols?: ReturnType<typeof symbolize> });
  r.symbols = names;
  return { platform: 'android', samplingBytes: state.samplingBytes || SAMPLING, source: `heapprofd (sampled every ${Math.round((state.samplingBytes || SAMPLING) / 1024)} KB)`, recordedMs: Date.now() - state.startedAt, javaGc: !!pid, traceBytes: buf.length, stopMs, parseMs: Date.now() - p0, ...r };
}

/** Stop a recording nobody will read (the app reloaded, leaktrail quits): nothing left on the device. */
export function nativeHeapAbort(state: HeapState|null|undefined) {
  if (!state || state.platform === 'ios') return;
  return adb(state.serial, ['shell', 'perfetto', `--attach=${state.key}`, '--stop']).catch(() => {})
    .then(() => adb(state.serial, ['shell', 'rm', '-f', state.file]).catch(() => {}));
}

// ---------- iOS simulator: objects by class (macOS heap) ----------
// `heap <pid>` lists every live malloc block of the app by class (Objective-C,
// Swift, C++ with a vtable, CF types) and the binary the class comes from. Two
// lists, before and after the visits: classes that gained instances on every
// visit, by binary. Raw malloc blocks without a class ("non-object") have no
// owner without allocation stacks: only their total is given. The scan takes
// several seconds on the Mac; the app keeps running (measured: longest JS
// timer gap 113 ms during an 8 s scan of Expo Go).

/** `heap -s -q` output → [{ count, bytes, cls, type, binary }]. Exported for tests. */
export function parseHeapClasses(text: string) {
  const out: HeapClass[] = [];
  for (const line of String(text).split('\n')) {
    let m = line.match(/^\s*(\d+)\s+(\d+)\s+([\d.]+)\s+(.*?)\s+(ObjC|Swift|C\+\+|CFType|C)\s+(\S.*?)\s*$/);
    if (m) { out.push({ count: +m[1], bytes: +m[2], cls: m[4].trim(), type: m[5], binary: m[6] }); continue; }
    m = line.match(/^\s*(\d+)\s+(\d+)\s+([\d.]+)\s+(non-object)\s*$/);
    if (m) out.push({ count: +m[1], bytes: +m[2], cls: 'non-object', type: '', binary: '' });
  }
  return out;
}
async function iosPid(target: any, udid: string|null|undefined) {
  const { simulatorFor } = await import('./device.ts');
  const u = simulatorFor(target, udid);
  if (!u) return null;
  const list = (await run('xcrun', ['simctl', 'spawn', u, 'launchctl', 'list'], { timeout: 10000, maxBuffer: 1 << 24 }).catch(() => ({ stdout: '' }))).stdout;
  const id = target.appId === 'host.exp.Exponent' || /^host\.exp/i.test(target.appId || '') ? 'host.exp.Exponent' : target.appId;
  const line = list.split('\n').find((l) => l.includes(`UIKitApplication:${id}[`));
  return line ? Number(line.trim().split(/\s+/)[0]) || null : null;
}
async function heapClasses(pid: number) {
  const t0 = Date.now();
  const { stdout } = await run('heap', ['-s', '-q', String(pid)], { timeout: 180000, maxBuffer: 1 << 28 });
  return { classes: parseHeapClasses(stdout), ms: Date.now() - t0 };
}
/** Classes that gained instances on every visit, between two `heap` lists. Exported for tests. */
export function diffClasses(before: HeapClass[], after: HeapClass[], { visits = 1, minPerVisit = 16 * 1024, max = 12 }: { visits?: number; minPerVisit?: number; max?: number; } = {}) {
  const key = (c: HeapClass) => `${c.cls}|${c.binary}`;
  const b = new Map(before.map((c) => [key(c), c]));
  const rows: Array<{ cls: string; type: string; binary: string; countBefore: number; countAfter: number; perVisitCount: number; bytes: number; perVisit: number; }> = [];
  let raw: { countBefore: number; countAfter: number; bytes: number; perVisit: number; }|null = null;
  for (const c of after) {
    const p = b.get(key(c)) || { count: 0, bytes: 0 };
    const dc = c.count - p.count, db = c.bytes - p.bytes;
    if (c.cls === 'non-object') { raw = { countBefore: p.count, countAfter: c.count, bytes: db, perVisit: Math.round(db / visits) }; continue; }
    if (dc >= visits && db / visits >= minPerVisit) rows.push({ cls: c.cls, type: c.type, binary: c.binary, countBefore: p.count, countAfter: c.count, perVisitCount: +(dc / visits).toFixed(1), bytes: db, perVisit: Math.round(db / visits) });
  }
  rows.sort((x, y) => y.bytes - x.bytes);
  // not used: the count of React Native component families went up more on a
  // screen with no leak (+9.8/visit) than on one that keeps components (+2.5):
  // make_shared blocks stay while weak_ptrs remain (docs/32 §4)
  return { classes: rows.slice(0, max), raw };
}

export async function iosHeapStart(target: any, { udid }: { udid?: string|null; } = {}): Promise<IosHeapState> {
  const pid = await iosPid(target, udid);
  if (!pid) { const e = (new Error('could not find the app process on the iOS simulator (physical iPhones are not supported)') as CodedError); e.code = 'UNSUPPORTED'; throw e; }
  const h = await heapClasses(pid);
  return { platform: 'ios', pid, before: h.classes, startMs: h.ms, startedAt: Date.now() };
}
export async function iosHeapStop(state: IosHeapState, { visits = 1 }: { visits?: number; } = {}) {
  const h = await heapClasses(state.pid).catch((e) => { throw Object.assign(new Error(`the app process is gone (relaunched?): ${e.message.split('\n')[0]}`), { code: 'GONE' }); });
  const d = diffClasses(state.before, h.classes, { visits });
  return { platform: 'ios', source: 'macOS heap (live objects by class, iOS simulator)', visits, scanMs: [state.startMs, h.ms], recordedMs: Date.now() - state.startedAt, ...d };
}
