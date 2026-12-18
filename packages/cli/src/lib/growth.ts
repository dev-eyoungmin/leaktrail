// Memory that grows on every visit (docs/31 §1), in the JS heap: caches,
// lists, maps and listener arrays that only get bigger while the same screen
// is opened and closed again. A closed screen does not have to stay alive for
// this, so the leak check does not see it.
//
// Two heap snapshots, the same way MemLab does it on the web: one after the
// first visit (caches that fill once are full by then) and one after the
// others. Hermes keeps object ids between snapshots of one runtime (measured
// 12-15: 372,042 of 372,056 ids kept), so "new in the second snapshot" is exact.
//
//   holder = an object from the first snapshot that points at new objects
//   it "grows" when it has at least one more entry per visit than in the first
//   snapshot (an array's elements, a Map's or object's keys, a Set's values).
//   A cache that evicts keeps its size and is not reported.
//
// Reported apart from leaks: "grows every visit", with what it holds, how
// much per visit, and the path to it (module file, object kind, sample entry).
import { repairEdges } from './snapshot-fix.ts';
import { originalPositionFor } from '@jridgewell/trace-mapping';
import type { GrowthOpts, ScriptMap, Snapshot } from './types.ts';

const TOOL = /@leaktrail\/runtime|__leaktrail__/;
// Hermes itself: identifiers and compiled code of functions run for the first time
const ENGINE = /\((IdentifierTable|Identifiers|Symbols|Strings|Compiler)\)|std::|\bRuntimeModule\b|\bDomain\b|CodeBlock/;
// holders that only exist in development builds
const DEV_ONLY: Array<[RegExp,string]> = [
  [/__REACT_DEVTOOLS_GLOBAL_HOOK__|react-devtools-core|react-devtools-shared|backend\.js$/, 'React DevTools'],
  [/LogBox/, 'LogBox (dev warnings)'],
  [/HMRClient|metro-runtime|@expo\/metro-runtime|\$RefreshReg\$|ReactRefresh/, 'Fast Refresh'],
  [/__fbBatchedBridgeConfig|RCTLog|console\b/, 'dev logging'],
  [/expo-dev-|DevMenu|expo-dev-launcher/, 'Expo dev tools'],
];

/** Typed views over one parsed snapshot: i is a node index, e an edge offset. */
export type View = {
  snap: Snapshot,
  count: number,
  fe: Uint32Array,
  EF: number,
  type: (i: number) => string,
  name: (i: number) => string,
  id: (i: number) => number,
  self: (i: number) => number,
  etype: (e: number) => string,
  eto: (e: number) => number,
  elabel: (e: number) => string,
};
/** BFS parents: parent node and the edge used (-1: not reached). */
export type Parents = { par: Int32Array, via: Int32Array };
/** Where a closure is written (line null: the map had none). */
export type ClosureLoc = { file: string, line: number | null };
/** The first snapshot of a growth check (growthBaseline). */
export type GrowthBase = { snap: Snapshot, at: number, heapBytes: number | null, visitsDone: number };

/** Typed views over one parsed snapshot. */
function view(snap: Snapshot) {
  repairEdges(snap);
  const m = snap.snapshot.meta;
  const NF = m.node_fields.length, EF = m.edge_fields.length;
  const N = snap.nodes, E = snap.edges, S = snap.strings;
  const NT = m.node_types[0], ET = m.edge_types[0];
  const iT = m.node_fields.indexOf('type'), iN = m.node_fields.indexOf('name'), iID = m.node_fields.indexOf('id'), iSZ = m.node_fields.indexOf('self_size'), iEC = m.node_fields.indexOf('edge_count');
  const count = N.length / NF;
  const fe = new Uint32Array(count + 1);
  for (let i = 0, e = 0; i < count; i++) { fe[i] = e; e += N[i * NF + iEC] * EF; fe[i + 1] = e; }
  const v: View = {
    snap, count, fe, EF,
    type: (i) => NT[N[i * NF + iT]],
    name: (i) => S[N[i * NF + iN]],
    id: (i) => N[i * NF + iID],
    self: (i) => N[i * NF + iSZ],
    etype: (e) => ET[E[e]],
    eto: (e) => E[e + 2] / NF,
    elabel: (e) => { const t = ET[E[e]], x = E[e + 1]; return t === 'element' || t === 'hidden' ? String(x) : S[x]; },
  };
  return v;
}

/** id → node index, by binary search over sorted ids (lean for millions of nodes). */
function idIndex(v: View): (id: number) => number {
  const ids = new Float64Array(v.count), order = new Uint32Array(v.count);
  for (let i = 0; i < v.count; i++) order[i] = i;
  order.sort((a, b) => v.id(a) - v.id(b));
  for (let k = 0; k < v.count; k++) ids[k] = v.id(order[k]);
  return (id) => {
    let lo = 0, hi = ids.length - 1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (ids[mid] === id) return order[mid]; if (ids[mid] < id) lo = mid + 1; else hi = mid - 1; }
    return -1;
  };
}

// JSI objects backed by native memory (Skia images and paths, other C++ objects): Hermes
// shows a few bytes of NativeState / HostObject; what they own is in the native heap
const NATIVE_BACKED = /^(NativeState|HostObject)\b/;
const STORAGE = /^(ArrayStorage|SegmentedArray|OrderedHashMap|HashMapEntry|DictPropertyMap|PropertyStorage|BigStorage)/;
const SPECIAL = /^(__proto__|constructor|prototype|length|name)$/;
/**
 * How many entries an object has. Hermes lists an array's items both as its
 * own element edges and in its `elements` storage, and a Map's keys and
 * values only in its `dataTable` storage (key, value, key, value...), so:
 * the larger of the two counts, a Map's storage halved.
 */
function entries(v: View, i: number) {
  let own = 0, slots = 0;
  const stores = new Set<number>();
  for (let e = v.fe[i]; e < v.fe[i + 1]; e += v.EF) {
    const t = v.etype(e), j = v.eto(e);
    if (t === 'element') own++;
    else if (t === 'property' && !SPECIAL.test(v.elabel(e))) own++;
    else if ((t === 'internal' || t === 'hidden') && STORAGE.test(v.name(j)) && v.elabel(e) !== 'propStorage') stores.add(j);
  }
  for (const j of stores) for (let f = v.fe[j]; f < v.fe[j + 1]; f += v.EF) if (v.etype(f) !== 'weak') slots++;
  if (/^JSMap$/.test(v.name(i))) slots = Math.floor(slots / 2);
  return Math.max(own, slots);
}
/** A storage object belongs to the object that owns it: climb to that one. */
function ownerOf(v: View, P: Parents, j: number) {
  for (let n = 0; n < 4 && j > 0 && (STORAGE.test(v.name(j)) || v.type(j) === 'array' || v.type(j) === 'hidden') && P.par[j] > 0; n++) j = P.par[j];
  return j;
}

/** BFS from the root over strong edges: parent node and the edge used. */
function parents(v: View): Parents {
  const par = new Int32Array(v.count).fill(-1), via = new Int32Array(v.count).fill(-1);
  const q = new Uint32Array(v.count);
  let h = 0, t = 0;
  q[t++] = 0; par[0] = 0;
  while (h < t) {
    const i = q[h++];
    for (let e = v.fe[i]; e < v.fe[i + 1]; e += v.EF) {
      if (v.etype(e) === 'weak') continue;
      const j = v.eto(e);
      if (par[j] !== -1) continue;
      par[j] = i; via[j] = e; q[t++] = j;
    }
  }
  return { par, via };
}

/**
 * The baseline: keep the first snapshot (parsed) and when it was taken.
 * `heapBytes` = the JS heap after GC at that moment.
 */
export function growthBaseline(snap: Snapshot, { heapBytes = null, visitsDone = 1 }: { heapBytes?: number|null; visitsDone?: number; } = {}): GrowthBase {
  return { snap, at: Date.now(), heapBytes, visitsDone };
}

/**
 * Compare the second snapshot with the baseline.
 * steps = visits between the two snapshots (≥ 2 to say "every visit").
 */
export function growth(base: GrowthBase, snapB: Snapshot, { steps, scripts = [], toolScriptIds = [], heapSeries = null, maxGroups = 12 }: GrowthOpts = {}) {
  const t0 = performance.now();
  const A = view(base.snap), B = view(snapB);
  const inA = idIndex(A);
  const isNew = new Uint8Array(B.count);
  let newCount = 0, newBytes = 0;
  for (let i = 0; i < B.count; i++) if (inA(B.id(i)) < 0 && B.type(i) !== 'synthetic') { isNew[i] = 1; newCount++; newBytes += B.self(i); }

  // seeds: old objects that point at new ones (strong edges)
  const owner = new Int32Array(B.count).fill(-1); // new node → holder (old node index in B)
  const q = new Uint32Array(newCount + 1);
  let qh = 0, qt = 0;
  const holders = new Map(); // old node → { seeds }
  for (let j = 0; j < B.count; j++) {
    if (isNew[j]) continue;
    for (let e = B.fe[j]; e < B.fe[j + 1]; e += B.EF) {
      if (B.etype(e) === 'weak') continue;
      const i = B.eto(e);
      if (!isNew[i] || owner[i] !== -1) continue;
      owner[i] = j; q[qt++] = i;
      if (!holders.has(j)) holders.set(j, { seeds: 0 });
      holders.get(j).seeds++;
    }
  }
  // every new object belongs to the nearest holder
  while (qh < qt) {
    const i = q[qh++];
    for (let e = B.fe[i]; e < B.fe[i + 1]; e += B.EF) {
      if (B.etype(e) === 'weak') continue;
      const k = B.eto(e);
      if (!isNew[k] || owner[k] !== -1) continue;
      owner[k] = owner[i]; q[qt++] = k;
    }
  }
  const P = parents(B);
  const canon = new Map();
  const agg = new Map();
  for (let i = 0; i < B.count; i++) {
    let j = owner[i];
    if (j < 0) continue;
    if (!canon.has(j)) canon.set(j, ownerOf(B, P, j));
    j = canon.get(j);
    if (j < 0) continue;
    let g = agg.get(j);
    if (!g) agg.set(j, (g = { objects: 0, bytes: 0, fibers: 0, native: 0 }));
    g.objects++; g.bytes += B.self(i);
    if (B.name(i) === 'FiberNode') g.fibers++;
    if (NATIVE_BACKED.test(B.name(i))) g.native++;
  }

  // grows: at least one more entry per visit than in the first snapshot
  const need = Math.max(1, steps || 1);
  const cand = [];
  for (const [j, g] of agg) {
    // a few bytes of JS can own megabytes of native memory (a Skia image is ~90 bytes here)
    if (g.bytes < 512 && !g.native) continue;
    const ja = inA(B.id(j));
    if (ja < 0) continue;
    const before = entries(A, ja), after = entries(B, j);
    if (after - before < need) continue;
    cand.push({ j, ...g, before, after });
  }
  cand.sort((a, b) => b.bytes - a.bytes);

  // describe: path from the root, module file of scopes, a sample entry
  const loc = closureLocations(B, scripts, toolScriptIds);
  const envFile = envFiles(B, loc);
  const groups = [], engine = [];
  for (const c of cand) {
    if (groups.length >= maxGroups * 2) break;
    const path: Array<{ node: string; via: string|null; file: string|null; }> = [];
    for (let x = c.j, n = 0; x !== 0 && n < 40; x = P.par[x], n++) {
      const file = B.name(x) === 'Environment' ? envFile.get(x) || null : null; // a module scope: its source file
      if (P.par[x] === -1) { path.unshift({ node: describe(B, x, loc, envFile), via: null, file }); break; }
      path.unshift({ node: describe(B, x, loc, envFile), via: B.elabel(P.via[x]), file });
    }
    const text = path.map((p) => `${p.via != null ? `.${p.via} → ` : ''}${p.node}`).join(' ');
    if (TOOL.test(text)) continue; // leaktrail's own runtime
    if (ENGINE.test(text) || ENGINE.test(B.name(c.j))) { engine.push({ holder: B.name(c.j), perVisit: +((c.after - c.before) / need).toFixed(1), newBytes: c.bytes }); continue; } // Hermes itself
    // A module-level variable of an app file is kept by the app in every build; in a dev
    // build the shortest path to that module often runs through Fast Refresh's registry
    // of components, which says nothing about the holder. Judge only from that module on.
    const appModule = path.findLastIndex((p) => p.file != null && /^module /.test(p.node) && !/\/node_modules\/|@leaktrail|packages\/runtime/.test(p.file));
    const fromHolder = appModule >= 0 ? path.slice(appModule).map((p) => `${p.via != null ? `.${p.via} → ` : ''}${p.node}`).join(' ') : text;
    const dev = DEV_ONLY.find(([re]) => re.test(fromHolder));
    const holder = describe(B, c.j, loc, envFile);
    const module = [...path].reverse().map((p) => /^module /.test(p.node) ? p.node.slice(7) : null).find(Boolean) || null;
    groups.push({
      holder,
      kind: kindOf(B, c.j),
      module,
      entriesBefore: c.before,
      entriesAfter: c.after,
      perVisit: +((c.after - c.before) / need).toFixed(1),
      newObjects: c.objects,
      newBytes: c.bytes,
      bytesPerVisit: Math.round(c.bytes / need),
      sample: sampleEntry(B, c.j, isNew, loc),
      // where the new functions it holds directly were made (to match callbacks a worklet keeps, core.ts)
      fns: newFns(B, c.j, isNew, loc),
      wasEmpty: c.before === 0, // a cache that is still filling up looks the same: visit more, or open the screen once before starting
      closedComponents: c.fibers > 0, // the leak check reports these screens too
      nativeObjects: c.native, // JSI objects with native memory behind them: the bytes here are their JS side only
      devOnly: dev ? dev[1] : null,
      path: path.slice(-6).map((p) => (p.via != null ? `.${p.via} → ${p.node}` : p.node)),
    });
  }
  const app = groups.filter((g) => !g.devOnly).slice(0, maxGroups);
  const devOnly = groups.filter((g) => g.devOnly).slice(0, maxGroups);
  return {
    steps: need,
    baselineAt: base.at,
    heap: heapSeries,
    heapGrowthPerVisit: heapSeries && heapSeries.length > 1 ? Math.round((heapSeries[heapSeries.length - 1] - heapSeries[0]) / (heapSeries.length - 1)) : null,
    newObjects: newCount,
    newBytes,
    grows: app,
    devOnly,
    engine: engine.slice(0, maxGroups),
    ms: Math.round(performance.now() - t0),
  };
}

function closureLocations(v: View, scripts: ScriptMap[], toolScriptIds: Array<number|string>): Map<number,ClosureLoc> {
  const maps = new Map(scripts.filter((s) => s.sourceMap).map((s) => [Number(s.scriptId), s.sourceMap]));
  const tool = new Set(toolScriptIds.map(Number));
  const L = v.snap.locations || [];
  const NF = v.snap.snapshot.meta.node_fields.length;
  const out = new Map();
  for (let k = 0; k < L.length; k += 4) {
    const i = L[k] / NF;
    if (v.type(i) !== 'closure') continue;
    if (tool.has(L[k + 1])) { out.set(i, { file: '@leaktrail/runtime', line: L[k + 2] + 1 }); continue; }
    const map = maps.get(L[k + 1]);
    if (!map) continue;
    const p = originalPositionFor(map, { line: L[k + 2] + 1, column: L[k + 3] });
    if (p.source) out.set(i, { file: p.source, line: p.line });
  }
  return out;
}

/** Environment (a function's variables) → the file of a closure that uses it. */
function envFiles(v: View, loc: Map<number,ClosureLoc>): Map<number,string> {
  const out = new Map();
  for (const [i, l] of loc) {
    for (let e = v.fe[i]; e < v.fe[i + 1]; e += v.EF) {
      const j = v.eto(e);
      if (v.name(j) === 'Environment' && !out.has(j)) out.set(j, l.file);
    }
  }
  return out;
}

const short = (f: string) => String(f).replace(/^.*\/node_modules\//, '').split('/').slice(-3).join('/');
function describe(v: View, i: number, loc: Map<number,ClosureLoc>, envFile: Map<number,string>) {
  const n = v.name(i), t = v.type(i);
  if (t === 'closure') { const l = loc.get(i); return l ? `fn ${short(l.file)}:${l.line}` : `fn ${n || '(anonymous)'}`; }
  if (n === 'Environment') { const f = envFile.get(i); return f ? `module ${short(f)}` : 'scope'; }
  if (t === 'synthetic') return n === '(Custom)' ? 'native code (timers, callbacks)' : n || '(root)';
  return n || t;
}
function kindOf(v: View, i: number) {
  const n = v.name(i);
  if (/^(JS)?Array$/.test(n)) return 'array';
  if (/^(JS)?Map$/.test(n)) return 'map';
  if (/^(JS)?Set$/.test(n)) return 'set';
  if (n === 'Environment') return 'scope';
  return 'object';
}
/** One new entry: its property names, to recognize what the cache holds. */
function newFns(v: View, j: number, isNew: Uint8Array, loc: Map<number,ClosureLoc>) {
  const out = new Set();
  for (let e = v.fe[j]; e < v.fe[j + 1] && out.size < 8; e += v.EF) {
    const k = v.eto(e);
    if (!isNew[k] || v.type(k) !== 'closure' || v.etype(e) === 'weak') continue;
    const l = loc.get(k);
    out.add(l ? `${l.file}:${l.line}` : '?');
  }
  return [...out];
}
function sampleEntry(v: View, j: number, isNew: Uint8Array, loc?: Map<number,ClosureLoc>) {
  const seen = new Set([j]);
  let frontier = [j];
  for (let d = 0; d < 3; d++) {
    const next = [];
    for (const x of frontier) for (let e = v.fe[x]; e < v.fe[x + 1]; e += v.EF) {
      const k = v.eto(e);
      if (seen.has(k) || v.etype(e) === 'weak') continue;
      seen.add(k);
      if (loc && loc.get(k)?.file === '@leaktrail/runtime') continue; // leaktrail's own (e.g. the pause probe during the snapshot)
      if (isNew[k] && v.type(k) === 'object' && !STORAGE.test(v.name(k))) {
        const keys = [];
        for (let f = v.fe[k]; f < v.fe[k + 1]; f += v.EF) if (v.etype(f) === 'property') { const l = v.elabel(f); if (!/^(__proto__|constructor)$/.test(l)) keys.push(l); }
        if (keys.length) return `{ ${keys.slice(0, 6).join(', ')}${keys.length > 6 ? ', …' : ''} }`;
      }
      if (isNew[k] && v.type(k) === 'string') return JSON.stringify(v.name(k).slice(0, 40));
      next.push(k);
    }
    frontier = next;
  }
  return null;
}
