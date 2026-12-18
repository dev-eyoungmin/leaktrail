// Native memory owners (docs/32): heapprofd trace parsing and attribution on
// Android, class diff from macOS `heap` on the iOS simulator. No device needed:
// the trace is built here with a tiny protobuf writer.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHeapprofd, attributeNative, parseHeapClasses, diffClasses } from '../src/lib/native-heap.ts';
import { formatNativeHeap, nativeRows } from '../src/lib/format.ts';
import type { NativeHeapAndroid, NativeRows } from '../src/lib/format.ts';


// ---- protobuf writer: just what a heapprofd trace uses ----
const varint = (n: number|bigint) => { const out = []; n = BigInt(n); do { let b = Number(n & 0x7fn); n >>= 7n; if (n) b |= 0x80; out.push(b); } while (n); return Buffer.from(out); };
/** @param f field
 * @param w wire type
 */
const key = (f: number, w: number) => varint((f << 3) | w);
const num = (f: number, n: number) => Buffer.concat([key(f, 0), varint(n)]);
const bytes = (f: number, b: Buffer|string) => { b = Buffer.isBuffer(b) ? b : Buffer.from(b); return Buffer.concat([key(f, 2), varint(b.length), b]); };
const msg = (f: number, ...parts: Buffer[]) => bytes(f, Buffer.concat(parts));
const packed = (f: number, list: number[]) => bytes(f, Buffer.concat(list.map(varint)));

/** stacks: [{ frames: [[fn, libParts]] (root first), allocated, freed, allocs, frees }] */
function trace(stacks: Array<{ frames: Array<[string,string[]]>; allocated: number; freed: number; allocs: number; frees: number; }>) {
  const names = new Map(), paths = new Map(), maps = new Map(), frames = new Map();
  const id = (m: Map<string,number>, k: string): number => { if (!m.has(k)) m.set(k, m.size + 1); return (m.get(k) as number); };
  const cs = stacks.map((s) => s.frames.map(([fn, lib]) => id(frames, `${id(names, fn)}|${id(maps, lib.map((p) => id(paths, p)).join(','))}`)));
  const interned = Buffer.concat([
    ...[...names].map(([s, i]) => msg(5, num(1, i), bytes(2, s))),
    ...[...paths].map(([s, i]) => msg(17, num(1, i), bytes(2, s))),
    ...[...maps].map(([p, i]) => msg(19, num(1, i), packed(7, p.split(',').map(Number)))),
    ...[...frames].map(([k, i]) => { const [f, m] = k.split('|').map(Number); return msg(6, num(1, i), num(2, f), num(3, m)); }),
    ...cs.map((fr, i) => msg(7, num(1, i + 1), packed(2, fr))),
  ]);
  const dump = msg(5, num(1, 4242), ...stacks.map((s, i) => msg(2, num(1, i + 1), num(2, s.allocated), num(3, s.freed), num(5, s.allocs), num(6, s.frees))));
  return Buffer.concat([msg(1, msg(12, interned)), msg(1, msg(37, dump))]);
}

const APP = ['data', 'app', 'dev.x-1', 'base.apk!libthumbs.so'];
const RN = ['data', 'app', 'dev.x-1', 'base.apk!libreactnative.so'];
const LIBC = ['apex', 'com.android.runtime', 'lib64', 'bionic', 'libc.so'];
const JIT = ['[anon_shmem:dalvik-jit-code-cache]'];
const KB = 1024;

test('heapprofd trace: frames, libraries and live bytes per stack', () => {
  const t = trace([{ frames: [['android.os.Looper.loop', JIT], ['thumb_add', APP], ['malloc', LIBC]], allocated: 600 * KB, freed: 100 * KB, allocs: 10, frees: 2 }]);
  const { pid, samples } = parseHeapprofd(t);
  assert.equal(pid, 4242);
  assert.equal(samples.length, 1);
  assert.equal(samples[0].live, 500 * KB);
  assert.equal(samples[0].liveCount, 8);
  assert.deepEqual(samples[0].frames.map((f) => f.fn), ['android.os.Looper.loop', 'thumb_add', 'malloc']);
  assert.match(samples[0].frames[1].lib, /base\.apk!libthumbs\.so$/);
});

test('owner is the app code nearest the allocation; freed memory and one-offs are left out', () => {
  const t = trace([
    // kept every visit: 4 visits × 512 KB
    { frames: [['android.os.Looper.loop', JIT], ['expo.modules.thumbs.ThumbsModule.add', JIT], ['thumb_cache_add', APP], ['operator new', LIBC], ['malloc', LIBC]], allocated: 2048 * KB, freed: 0, allocs: 4, frees: 0 },
    // allocated and freed (scratch buffer): nothing held
    { frames: [['android.os.Looper.loop', JIT], ['decode_scratch', APP], ['malloc', LIBC]], allocated: 4096 * KB, freed: 4096 * KB, allocs: 8, frees: 8 },
    // one large block once (a cache filling the first time): fewer than one per visit
    { frames: [['android.os.Looper.loop', JIT], ['font_cache_fill', APP], ['malloc', LIBC]], allocated: 1024 * KB, freed: 0, allocs: 1, frees: 0 },
    // React Native's debug LeakChecker: development builds only
    { frames: [['facebook::react::UIManager::createNode', RN], ['facebook::react::ConcreteComponentDescriptor<X>::createFamily', RN], ['malloc', LIBC]], allocated: 800 * KB, freed: 0, allocs: 40, frees: 0 },
  ]);
  const r = attributeNative(parseHeapprofd(t).samples, { visits: 4 });
  assert.equal(r.groups.length, 1, JSON.stringify(r.groups.map((g) => g.owner?.fn)));
  const g = r.groups[0];
  assert.equal(g.owner.fn, 'thumb_cache_add');
  assert.equal(g.perVisit, 512 * KB);
  assert.match(g.owner.where, /libthumbs\.so, in the app/);
  assert.match(g.owner.calledFrom || '', /ThumbsModule/);
  assert.equal(r.devOnly.length, 1);
  assert.equal(r.devOnly[0].kind, 'rn-debug');

  // attributeNative types each group's stack as string[] | null; it is always set by then
  const text = formatNativeHeap(({ platform: 'android', source: 'heapprofd (sampled every 64 KB)', ...r } as NativeHeapAndroid)).join('\n');
  assert.match(text, /NATIVE MEMORY OWNERS/);
  assert.match(text, /thumb_cache_add/);
  assert.match(text, /512\.0 KB\/visit/);
  assert.doesNotMatch(text, /decode_scratch|font_cache_fill/);
  assert.match(text, /development build only/);

  // dashboard and terminal rows
  // heldBytes and allocatedBytes come from r (it is spread last); source as nativeHeapStop sets it
  const rows = (nativeRows(({ platform: 'android', samplingBytes: 65536, source: 'heapprofd (sampled every 64 KB)', ...r } as NativeHeapAndroid)) as NativeRows);
  assert.equal(rows.rows.length, 1);
  assert.equal(rows.rows[0].owner, 'thumb_cache_add');
  assert.equal(rows.rows[0].per, '512 KB');
  assert.equal(rows.rows[0].kind, 'native code (C/C++)');
  assert.deepEqual(rows.rows[0].from, { cls: 'ThumbsModule', pkg: 'expo.modules.thumbs' });
  assert.match(rows.notes[0], /^Not your app: React Native’s debug LeakChecker 200 KB\/visit/);
  assert.equal((nativeRows({ skipped: 'Expo Go cannot be recorded' }) as NativeRows).none, 'Expo Go cannot be recorded');
});

test('a stack where the debugger only started the JS (far up the stack) still belongs to the app', () => {
  const t = trace([{ frames: [['facebook::react::jsinspector_modern::RuntimeTargetConsole::run', RN], ...Array.from({ length: 10 }, (_, i) => ([`hermes_${i}`, ['data', 'app', 'x', 'base.apk!libhermesvm.so']] as [string, string[]])), ['expo.modules.thumbs.ThumbsModule.add', JIT], ['thumb_cache_add', APP], ['malloc', LIBC]], allocated: 400 * KB, freed: 0, allocs: 4, frees: 0 }]);
  const r = attributeNative(parseHeapprofd(t).samples, { visits: 4 });
  assert.equal(r.groups.length, 1);
  assert.equal(r.groups[0].owner.fn, 'thumb_cache_add');
});

const HEAP = (rows: string[]) => `Process 1: 5 zones\n\n   COUNT      BYTES       AVG   CLASS_NAME                                        TYPE    BINARY\n   =====      =====       ===   ==========                                        ====    ======\n${rows.join('\n')}\n`;

test('iOS: classes that gained instances on every visit, by binary', () => {
  const before = parseHeapClasses(HEAP([
    '  460868  585477537    1270.4   non-object',
    '      10       5120     512.0   ThumbCacheEntry                                   Swift   MyApp',
    '     200      12800      64.0   NSArray                                           ObjC    CoreFoundation',
    '      50      16000     320.0   expo::ExpoViewComponentDescriptor<expo::ExpoViewShadowNode<expo::ExpoViewProps, expo::ExpoViewState>>  C++     Expo Go',
  ]));
  assert.equal(before.length, 4);
  assert.equal(before[3].type, 'C++');
  assert.equal(before[3].binary, 'Expo Go');
  const after = parseHeapClasses(HEAP([
    '  460900  585600000    1270.5   non-object',
    '     410     209920     512.0   ThumbCacheEntry                                   Swift   MyApp',
    '     203      12992      64.0   NSArray                                           ObjC    CoreFoundation',
    '      50      16000     320.0   expo::ExpoViewComponentDescriptor<expo::ExpoViewShadowNode<expo::ExpoViewProps, expo::ExpoViewState>>  C++     Expo Go',
  ]));
  const d = diffClasses(before, after, { visits: 4 });
  assert.equal(d.classes.length, 1);
  assert.equal(d.classes[0].cls, 'ThumbCacheEntry');
  assert.equal(d.classes[0].binary, 'MyApp');
  assert.equal(d.classes[0].perVisitCount, 100);
  assert.ok(d.raw);
  const text = formatNativeHeap({ platform: 'ios', visits: 4, scanMs: [9000, 8000], ...d }).join('\n');
  assert.match(text, /NATIVE OBJECTS BY CLASS/);
  assert.match(text, /ThumbCacheEntry \(Swift, MyApp\) · 10 → 410 objects/);
  assert.doesNotMatch(text, /NSArray/);
});
