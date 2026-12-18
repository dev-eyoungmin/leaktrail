// leaktrail analyzer: heap snapshot (+ pinned targets) → leaks with verdict,
// type, culprit file:line, retainer path, retained bytes (dominator tree with
// dev-tool and React-internal references removed) and growth per visit.
import fs from 'node:fs';
import path from 'node:path';
import { AnyMap, originalPositionFor } from '@jridgewell/trace-mapping';
import { repairEdges } from './snapshot-fix.ts';
import type { AnalyzeOpts, Snapshot, StackFrame } from './types.ts';

const TOOL_FILE = /react-devtools-core|setUpReactDevTools|ReactDevTools|Fusebox|\/LogBox\/|react-refresh|HMRClient|packages\/runtime\/src|@leaktrail\//;
const REACT_FILE = /\/Renderer\/implementations\/|\/react-reconciler\/|node_modules\/react\/cjs\//;
const EMITTER_FILE = /EventEmitter|\/AppState\/|\/Keyboard\/|\/Dimensions|\/Linking\/|NativeEventEmitter/;
const NAV_FILE = /@react-navigation\/|expo-router\//;
const ANIM_FILE = /react-native-reanimated|\/Animated\//;
const COLLECTION = /^(JSSet|JSMap|JSArray|Set|Map|Array|JSWeakMap)$/;

/** A closure's original source position. */
export type SrcPos = { file: string, line: number, column: number };
/** What devOnly.creationAt returns: the scope's dev layout and what release keeps. */
export type Release = { layout: string[], release: Set<string> | null, env: string | null };
/** A virtual node: a closure entering a dev scope, following only what release keeps. */
export type VNode = { env: number, vars: Set<string>, link: boolean, layout: string[] };
/** A retainer path: edges[i] goes nodes[i] -> nodes[i+1]. */
export type NodePath = { nodes: number[], edges: number[] };
/** Library code that keeps an app callback. */
export type HeldBy = { file: string, line: number, package: string, function: string | null, variable: string | null };
export type Culprit = { file: string, line: number | null, column?: number, what: string, library?: string | null, heldBy?: HeldBy };
/** Leaks grouped by component, type and culprit. md fields come from the runtime's meta (loose). */
/** Instances of one group held on one screen. */
export type ScreenCount = { ids: Set<any>, closed: number };
export type LeakGroup = { component: any, componentPath: any, type: string, culprit: Culprit, roots: Set<number>, instances: Set<any>, closed: number, byScreen: Map<any, ScreenCount>, path: any[] | null, raw?: string[], stack?: StackFrame[] };

const HINT: Record<string,string> = {
  timer: 'Clear the interval in the effect cleanup (return () => clearInterval(id)).',
  subscription: 'Call the unsubscribe function in the effect cleanup.',
  'event-listener': 'Call subscription.remove() in the effect cleanup.',
  'global-reference': 'Clear the module variable on unmount, or keep it in a ref/context instead.',
  navigation: 'Remove the navigation listener or avoid passing the component state in params.',
  animation: 'Stop the animation / remove its listener on unmount.',
  library: 'Held inside a library; check its issue tracker or call its dispose/cleanup API.',
  unknown: 'Follow the retainer path to the first reference your code owns.',
};

// what to do: the generic advice fits only when the app's own code holds it
function hintFor(g: LeakGroup) {
  const c = g.culprit;
  if (c.heldBy) return `Held inside ${c.heldBy.package} (${c.heldBy.file}:${c.heldBy.line}), not by a listener your code registered: your code at ${c.file}${c.line ? ':' + c.line : ''} is what it keeps. Check whether a newer ${c.heldBy.package} fixes it, or report it with this path.`;
  if (c.library) return `Held inside ${c.library}; no code of your app is on the path. Check whether a newer ${c.library} fixes it, or report it with this path.`;
  return HINT[g.type];
}

export function analyze({ snapshot, snapshotText, meta, sourceMap, scriptId, scripts = null, toolScriptIds = [], visits = 1, root = process.cwd(), appRoot = null, devOnly = null, reactVersion = null }: AnalyzeOpts) {
  const t0 = performance.now();
  const tm: Record<string,number> = {};
  let tl = t0;
  const T = (k: string) => { const n = performance.now(); tm[k] = Math.round(n - tl); tl = n; };
  const snap = ((snapshot || JSON.parse(snapshotText || '')) as Snapshot);
  // Hermes can write a few edges that belong to no node; without removing them
  // every later node reads its neighbour's edges (snapshot-fix.ts)
  const snapFix = repairEdges(snap);
  const m = snap.snapshot.meta;
  const NF = m.node_fields.length, EF = m.edge_fields.length;
  const N = snap.nodes, E = snap.edges, S = snap.strings;
  const NT = m.node_types[0], ET = m.edge_types[0];
  const iT = m.node_fields.indexOf('type'), iN = m.node_fields.indexOf('name'), iEC = m.node_fields.indexOf('edge_count'), iSZ = m.node_fields.indexOf('self_size');
  const count = N.length / NF;
  const fe = new Uint32Array(count + 1);
  for (let i = 0, e = 0; i < count; i++) {
    fe[i] = e;
    e += N[i * NF + iEC] * EF;
    fe[i + 1] = e;
  }
  const ntype = (i: number) => NT[N[i * NF + iT]];
  const nname = (i: number) => S[N[i * NF + iN]];
  const etype = (e: number) => ET[E[e]];
  const eto = (e: number) => E[e + 2] / NF;
  const elabel = (e: number) => {
    const t = etype(e), v = E[e + 1];
    return t === 'element' || t === 'hidden' ? `[${v}]` : S[v];
  };

  T('parse+edges');
  // 1. closure → original source position (app bundle + scripts added by Fast Refresh)
  const maps = new Map();
  for (const sc of scripts || [{ scriptId, sourceMap }]) if (sc.sourceMap) maps.set(Number(sc.scriptId), new AnyMap(sc.sourceMap));
  const src: Map<number,SrcPos> = new Map();
  const cloc: Map<number,{ scriptId: number; line0: number; col0: number; }> = new Map(); // closure → { scriptId, line0, col0 } in the running bundle
  const L = snap.locations || [];
  const toolScripts = new Set(toolScriptIds);
  for (let i = 0; i < L.length; i += 4) {
    if (ntype(L[i] / NF) !== 'closure') continue; // objects carry their constructor's location; only closures own code
    if (toolScripts.has(L[i + 1])) {
      // runtime injected over the debugger connection (no source map; it is ours)
      src.set(L[i] / NF, { file: '@leaktrail/runtime (injected)', line: L[i + 2] + 1, column: L[i + 3] });
      continue;
    }
    const map = maps.get(L[i + 1]);
    if (!map) continue;
    cloc.set(L[i] / NF, { scriptId: L[i + 1], line0: L[i + 2], col0: L[i + 3] });
    const p = originalPositionFor(map, { line: L[i + 2] + 1, column: L[i + 3] }); // snapshot lines are 0-based
    if (p.source) src.set(L[i] / NF, { file: p.source, line: p.line, column: p.column });
  }
  // nearest package.json of a file: { name, dir } (monorepo packages have no node_modules in their path)
  const pkgMemo = new Map();
  const pkgOf = (f: string|null|undefined) => {
    if (!f || !f.startsWith('/')) return null;
    let d = path.dirname(f);
    const seen = [];
    for (let i = 0; i < 12 && d !== path.dirname(d); i++, d = path.dirname(d)) {
      if (pkgMemo.has(d)) { const v = pkgMemo.get(d); seen.forEach((x) => pkgMemo.set(x, v)); return v; }
      seen.push(d);
      const pj = path.join(d, 'package.json');
      if (fs.existsSync(pj)) {
        let v: { name: string; dir: string; }|null = null;
        try { const name = JSON.parse(fs.readFileSync(pj, 'utf8')).name; v = name ? { name, dir: d } : null; } catch {}
        if (v) { seen.forEach((x) => pkgMemo.set(x, v)); return v; }
      }
    }
    seen.forEach((x) => pkgMemo.set(x, null));
    return null;
  };
  // package of a library file: its package.json, else the node_modules path (the
  // map's paths may not exist on this computer, e.g. a report analyzed in CI)
  const pkgName = (f: string) => pkgOf(f)?.name || (String(f).match(/node_modules\/((?:@[^/]+\/)?[^/]+)/) || [])[1] || rel(f).split('/')[0];
  const rootAbs = path.resolve(root);
  const appAbs = appRoot ? path.resolve(appRoot) : rootAbs;
  // outside the app's own folder: node_modules or another workspace package
  const outsideApp = (f: string) => !!f && (TOOL_FILE.test(f) || REACT_FILE.test(f) || /node_modules\//.test(f) || (f.startsWith('/') && !f.startsWith(appAbs + '/')));
  // app = the project's own files; everything outside it (node_modules or other workspace packages) is a library
  const kindOfFile = (f: string) => (TOOL_FILE.test(f) ? 'tool' : REACT_FILE.test(f) ? 'react' : /node_modules\//.test(f) ? 'lib' : f.startsWith('/') && !f.startsWith(rootAbs + '/') ? 'lib' : 'app');
  const NAV_PKG = /^@react-navigation\/|^expo-router$/, ANIM_PKG = /^react-native-reanimated$|^react-native-worklets$/;
  const isNav = (f: string) => NAV_FILE.test(f) || NAV_PKG.test(pkgOf(f)?.name || '');
  const isAnim = (f: string) => ANIM_FILE.test(f) || ANIM_PKG.test(pkgOf(f)?.name || '');

  T('sources');
  // 2. environments → owner (tool/react) by vote of the closures using them; file of each env
  const envClosures: Map<number,number[]> = new Map(), envChildren: Map<number,number[]> = new Map(), envParent: Map<number,number> = new Map();
  const push = (mp: Map<number,number[]>, k: number, v: number) => ((mp.get(k) || mp.set(k, []).get(k)) as number[]).push(v);
  for (let i = 0; i < count; i++) {
    for (let e = fe[i]; e < fe[i + 1]; e += EF) {
      const k = elabel(e);
      if (k === 'environment' && ntype(i) === 'closure') push(envClosures, eto(e), i);
      if (k === 'parentEnvironment') {
        push(envChildren, eto(e), i);
        envParent.set(i, eto(e));
      }
    }
  }
  const owner = new Map();
  for (const [n, s] of src) {
    const k = kindOfFile(s.file);
    if (k === 'tool' || k === 'react') owner.set(n, k);
  }
  const envs = new Set([...envClosures.keys(), ...envChildren.keys()]);
  const users = (env: number) => [...(envClosures.get(env) || []), ...(envChildren.get(env) || [])];
  const vote = () => {
    let changed = false;
    for (const env of envs) {
      if (owner.has(env)) continue;
      const kinds = new Set(users(env).filter((u) => owner.has(u) || src.has(u)).map((u) => owner.get(u) || 'other'));
      if (kinds.size === 1 && !kinds.has('other')) {
        owner.set(env, [...kinds][0]);
        changed = true;
      }
    }
    return changed;
  };
  let changed = true;
  while (changed) {
    changed = vote();
    for (const [env, p] of envParent) {
      if (owner.has(env) || !owner.has(p)) continue;
      if (users(env).some((u) => src.has(u) && !owner.has(u))) continue;
      owner.set(env, owner.get(p));
      changed = true;
    }
  }
  const envFile: Map<number,string|null> = new Map();
  const fileOfEnv: (env: number,depth?: number) => string|null = (env, depth = 0): string|null => {
    if (envFile.has(env)) return (envFile.get(env) as string | null);
    let f: string|null = null;
    for (const c of envClosures.get(env) || []) if (src.has(c)) { f = (src.get(c) as SrcPos).file; break; }
    if (!f) for (const k of envChildren.get(env) || []) if (depth < 8 && (f = fileOfEnv(k, depth + 1))) break;
    envFile.set(env, f);
    return f;
  };
  const fileOf = (n: number) => (src.has(n) ? (src.get(n) as SrcPos).file : nname(n) === 'Environment' ? fileOfEnv(n) : null);

  T('envOwners');
  // 2b. scope slots that only development builds keep (see devonly.ts). The
  // slot an edge points into is named by compiling the closure's module; the
  // reference is dev-only when the release compile does not capture that name.
  const devMemo = new Map();
  const devStats = { available: !!devOnly, checked: 0, devOnly: 0, unknown: 0, notInRelease: 0, layoutMismatch: 0 };
  // slots of an environment in the snapshot (it leaves out some primitive values, so indexes can skip)
  const presentOf = (env: number) => {
    const out = [];
    for (let f = fe[env]; f < fe[env + 1]; f += EF) {
      const lab = S[E[f + 1]];
      if (/^\d+$/.test(lab ?? '')) out.push([Number(lab), E[f + 2] / NF]);
    }
    return out;
  };
  const norm = (x: string) => String(x).replace(/^\?/, '').replace(/#\d+$/, '');
  // a compiled layout must explain what the snapshot shows: every index exists,
  // and a slot holding a named function sits where the layout puts that name
  // (or the layout's slot for that name holds the same function: `const a = b`)
  const fitsMemo = new Map();
  const fits = (env: number, layout: string[]) => {
    const key = env + ':' + layout.join(',');
    if (fitsMemo.has(key)) return fitsMemo.get(key);
    const present = presentOf(env);
    const NL = layout.map(norm);
    let ok = true;
    for (const [i, t] of present) {
      if (i >= layout.length) { ok = false; break; }
      if (ntype(t) !== 'closure') continue;
      const fname = nname(t);
      const j = NL.indexOf(fname);
      if (j < 0 || NL[i] === fname) continue;
      if (!present.some(([x, u]) => x === j && nname(u) === fname)) { ok = false; break; }
    }
    fitsMemo.set(key, ok);
    return ok;
  };
  const releaseOf = (c: number): Release|null => {
    const l = cloc.get(c);
    return (l && devOnly && devOnly.creationAt(l.scriptId, l.line0, l.col0)) || null;
  };
  // Without knowing who entered the scope: dev-only when no closure created in
  // it keeps the reference in release. `parentEnvironment`: no closure's release
  // environment links to the enclosing scope. A slot: no closure's release scope
  // has that variable.
  const devOnlyEdge = (env: number, e: number) => {
    if (!devOnly || nname(env) !== 'Environment') return null;
    const k = S[E[e + 1]];
    const isLink = k === 'parentEnvironment';
    if (!isLink && !/^\d+$/.test(k)) return null;
    if (devMemo.has(e)) return devMemo.get(e);
    devStats.checked++;
    const cs = envClosures.get(env) || [];
    if (isLink) {
      let ok = cs.length > 0, by: number|null = null;
      for (const c of cs) {
        const r = releaseOf(c);
        if (!r || !r.release || !fits(env, r.layout) || !(r.env === 'detached' || r.env === 'none')) { ok = false; break; }
        by = by ?? c;
      }
      const out = ok ? { scopeLink: true, closure: by } : null;
      if (out) devStats.devOnly++;
      devMemo.set(e, out);
      return out;
    }
    // every closure created in this scope must agree; anything unclear keeps the edge
    let name: string|null = null, by: number|null = null, ok = false;
    for (const c of cs) {
      const r = releaseOf(c);
      ok = false;
      if (!r) { devStats.unknown++; break; }
      if (!r.release) { devStats.notInRelease++; break; } // inlined or removed by the optimiser
      if (!fits(env, r.layout)) { devStats.layoutMismatch++; break; }
      const nm = r.layout[Number(k)];
      if (name != null && nm !== name) { devStats.layoutMismatch++; break; }
      name = nm;
      if (r.release.has(nm)) break; // release keeps it too
      by = by ?? c;
      ok = true;
    }
    if (by == null && !(envClosures.get(env) || []).length) devStats.unknown++;
    if (process.env.LEAKTRAIL_DEBUG_DEVONLY) {
      const cs2 = cs.slice(0, 3).map((c) => { const l = cloc.get(c), r = l && devOnly.creationAt(l.scriptId, l.line0, l.col0), sc = src.get(c); return `${nname(c)}@${sc ? String(sc.file).split('/').slice(-2).join('/') + ':' + sc.line : '?'} loc=${l ? l.line0 + ':' + l.col0 : '-'} layout=${r ? r.layout.length : 'null'} rel=${r ? (r.release ? r.release.size : 'none') : '-'} name=${r ? r.layout[Number(k)] : '-'}`; });
      console.error(`DEVONLY env#${env} slot ${k}/${presentOf(env).length} -> ${nname(E[e + 2] / NF)} ok=${ok} closures=${cs.length} ${cs2.join(' ; ')}`);
    }
    const out = ok ? { variable: name, closure: by } : null;
    if (out) devStats.devOnly++;
    devMemo.set(e, out);
    return out;
  };

  T('devOnlySetup');
  // 2c. fields React keeps only in development builds: fibers' _debug* and
  // elements' _store everywhere, elements' _owner since React 19 (verified in
  // react@19.3 / RN renderer production files). Hermes lists a property twice
  // (named edge + its internal slot), so an edge is dev-only when every named
  // edge from the same object to the same value is such a field.
  const reactMajor = Number(String(reactVersion || '').split('.')[0]) || 0;
  const DEV_FIELD = reactMajor >= 19 ? /^(?:_debug\w*|_store|_owner)$/ : /^(?:_debug\w*|_store)$/;
  const reactDev = new Set<number>();
  const reactDevStats = { edges: 0, react: reactVersion || null };
  for (let i = 0; i < count; i++) {
    const nm = nname(i);
    if (nm !== 'FiberNode' && !nm.startsWith('JSObject($$typeof')) continue;
    const names: Map<number,string[]> = new Map();
    for (let e = fe[i]; e < fe[i + 1]; e += EF) {
      if (etype(e) !== 'property') continue;
      const t = eto(e);
      ((names.get(t) || names.set(t, []).get(t)) as string[]).push(S[E[e + 1]]);
    }
    for (let e = fe[i]; e < fe[i + 1]; e += EF) {
      const ns = names.get(eto(e));
      if (ns && ns.every((x) => DEV_FIELD.test(x))) { reactDev.add(e); reactDevStats.edges++; }
    }
  }

  T('reactDev');
  // 3. markers pinned by the runtime
  let probe = -1;
  const timers = new Set();
  for (let i = 0; i < count; i++)
    for (let e = fe[i]; e < fe[i + 1]; e += EF) {
      if (etype(e) !== 'property') continue;
      const k = S[E[e + 1]], to = eto(e);
      if (k === '__lt_probe') probe = to;
      else if (k === '__REACT_DEVTOOLS_GLOBAL_HOOK__' || k === '__leaktrail__') owner.set(to, 'tool');
      else if (k === '__lt_tools' || k === '__lt_timers') {
        owner.set(to, 'tool');
        for (let f = fe[to]; f < fe[to + 1]; f += EF)
          if (etype(f) === 'element') {
            if (k === '__lt_tools') owner.set(eto(f), 'tool');
            else timers.add(eto(f));
          }
      }
    }
  if (probe < 0) throw new Error('snapshot has no __lt_probe marker (call __leaktrail__.collect() before the snapshot)');
  owner.set(probe, 'tool');
  // React keeps the last commit's deleted fibers in parent.deletions until it re-renders (bounded, transient)
  for (let i = 0; i < count; i++) {
    if (nname(i) !== 'FiberNode') continue;
    for (let e = fe[i]; e < fe[i + 1]; e += EF) {
      if (elabel(e) !== 'propStorage') continue;
      const ps = eto(e);
      for (let f = fe[ps]; f < fe[ps + 1]; f += EF) {
        const a = eto(f);
        if (nname(a) !== 'JSArray') continue;
        let fibers = 0, total = 0;
        for (let g = fe[a]; g < fe[a + 1]; g += EF) if (etype(g) === 'element') { total++; if (nname(eto(g)) === 'FiberNode') fibers++; }
        if (total && fibers === total) owner.set(a, 'react');
      }
    }
  }
  const targets = [];
  for (let e = fe[probe]; e < fe[probe + 1]; e += EF) if (etype(e) === 'element') targets.push(eto(e));

  T('markers');
  // 4. shortest retainer paths with blocked owners
  let parent = new Int32Array(count), pedge = new Int32Array(count);
  // A closure whose release environment is narrower than the shared development
  // scope (only some variables, maybe no link to the enclosing scope) enters
  // that scope through its own virtual node, which only follows what release keeps.
  const vnodes: VNode[] = []; // { env, vars: Set, link: bool, layout }
  const vOf = new Map(); // closure → virtual node id (count + index)
  const vAllows = (vn: VNode, e: number) => {
    const k = S[E[e + 1]];
    if (k === 'parentEnvironment') return vn.link;
    if (/^\d+$/.test(k ?? '')) return vn.vars.has(vn.layout[Number(k)]);
    return true;
  };
  const real = (n: number) => (n >= count ? vnodes[n - count].env : n);
  const namesTo = (i: number, t: number) => {
    const out = [];
    for (let e = fe[i]; e < fe[i + 1]; e += EF) if (etype(e) === 'property' && eto(e) === t) out.push(S[E[e + 1]]);
    return out;
  };
  // Per-edge and per-node flags in typed arrays: the searches below walk all
  // edges up to ~30 times, so no Map/Set/string work per edge.
  const EB_WEAK = 1, EB_REACTDEV = 2, EB_DEV = 4, EB_DELETIONS = 8, EB_ENV = 16;
  const eflag = new Uint8Array(E.length / EF);
  {
    const weakT = ET.indexOf('weak'), elT = ET.indexOf('element'), hidT = ET.indexOf('hidden');
    for (let i = 0; i < count; i++) {
      const fiber = nname(i) === 'FiberNode';
      for (let e = fe[i]; e < fe[i + 1]; e += EF) {
        const t = E[e];
        let f = t === weakT ? EB_WEAK : 0;
        if (t !== elT && t !== hidT) {
          const k = S[E[e + 1]];
          if (k === 'environment') f |= EB_ENV;
          else if (fiber && k === 'deletions') f |= EB_DELETIONS;
        }
        eflag[e / EF] = f;
      }
    }
    for (const e of reactDev) eflag[e / EF] |= EB_REACTDEV;
  }
  let useReactDev = true; // the first search counts development-only React fields too
  const OWN: Record<string,number> = { tool: 1, react: 2, probe: 4 };
  const ownCode = new Uint8Array(count);
  const setOwnCodes = () => { ownCode.fill(0); for (const [n, k] of owner) if (n < count && OWN[k]) ownCode[n] = OWN[k]; };
  setOwnCodes();
  const maskOf = (block: Set<string>) => { let m = 0; for (const k of block) m |= OWN[k] || 0; return m; };
  const edgeOkM = (e: number, mask: number) => {
    const f = eflag[e / EF];
    if (f & (EB_WEAK | EB_DEV)) return false;
    if (useReactDev && f & EB_REACTDEV) return false;
    if (ownCode[E[e + 2] / NF] & mask) return false;
    if (mask & 2 && f & EB_DELETIONS) return false;
    return true;
  };
  const edgeOk = (i: number, e: number, block: Set<string>) => edgeOkM(e, maskOf(block));
  let bfsN = 0, bfsMs = 0;
  function bfs(block: Set<string>) {
    const tb = performance.now();
    bfsN++;
    const V = count + vnodes.length;
    const mask = maskOf(block);
    parent = new Int32Array(V).fill(-1);
    pedge = new Int32Array(V);
    const vis = new Uint8Array(V);
    vis[0] = 1;
    const q = new Int32Array(V); // breadth first: one array, read head / write tail
    let head = 0, tail = 0;
    q[tail++] = 0;
    while (head < tail) {
      const i = q[head++];
      const vn = i >= count ? vnodes[i - count] : null;
      const from = vn ? vn.env : i;
      const vi = vn ? -1 : vOf.get(i);
      for (let e = fe[from], end = fe[from + 1]; e < end; e += EF) {
        if (!edgeOkM(e, mask) || (vn && !vAllows(vn, e))) continue;
        let to = E[e + 2] / NF;
        if (vi != null && vi >= 0 && eflag[e / EF] & EB_ENV) to = vi;
        if (vis[to]) continue;
        vis[to] = 1;
        parent[to] = i;
        pedge[to] = e;
        q[tail++] = to;
      }
    }
    bfsMs += performance.now() - tb;
  }
  const pathTo = (t: number): NodePath => {
    const nodes = [t], edges: number[] = [];
    let c = t;
    while (c > 0 && parent[c] >= 0) {
      edges.unshift(pedge[c]);
      c = parent[c];
      nodes.unshift(c);
    }
    return { nodes: nodes.map(real), edges }; // edges[i] goes nodes[i] -> nodes[i+1]
  };
  // closure c entered scope A (edge i), next edge i+1 leaves A: does release keep that step?
  const ctxViolation = (nodes: number[], edges: number[], i: number) => {
    const c = nodes[i], A = nodes[i + 1], e2 = edges[i + 1];
    if (e2 == null || ntype(c) !== 'closure' || S[E[edges[i] + 1]] !== 'environment' || vOf.has(c)) return null;
    const r = releaseOf(c);
    if (!r || !r.release || !(r.env === 'detached' || r.env === 'linked' || r.env === 'none') || !fits(A, r.layout)) return null;
    const k = S[E[e2 + 1]];
    const vn = { env: A, vars: r.env === 'none' ? new Set<string>() : r.release, link: r.env === 'linked', layout: r.layout };
    if (vAllows(vn, e2)) return null;
    vOf.set(c, count + vnodes.length);
    vnodes.push(vn);
    devStats.devOnly++;
    return k === 'parentEnvironment' ? { scopeLink: true, closure: c } : { variable: r.layout[Number(k)], closure: c };
  };
  const strict = new Set(['tool', 'react']);
  const verdict: any[] = targets.map(() => null);
  // reachable at all, counting development-only references?
  useReactDev = false;
  bfs(strict);
  const reached0 = targets.map((t) => parent[t] >= 0);
  const firstPath = targets.map((t) => (parent[t] >= 0 ? pathTo(t) : null));
  useReactDev = true;
  bfs(strict);
  const devWhy: any[] = targets.map(() => null);
  // Block dev-only scope slots found on the shortest paths and look again,
  // until every remaining path is one a release build also has.
  for (let round = 0; devOnly && round < 80; round++) {
    let found = false;
    targets.forEach((t, k) => {
      if (parent[t] < 0) return;
      const { nodes, edges } = pathTo(t);
      for (let i = 0; i < edges.length; i++) {
        const v = ctxViolation(nodes, edges, i);
        if (v) {
          devWhy[k] = devWhy[k] || v;
          found = true;
          break; // the path changes from here; look again
        }
        const d = devOnlyEdge(nodes[i], edges[i]);
        if (!d) continue;
        eflag[edges[i] / EF] |= EB_DEV;
        devWhy[k] = devWhy[k] || d;
        found = true;
      }
    });
    if (!found) break;
    bfs(strict);
  }
  targets.forEach((t, k) => {
    if (parent[t] >= 0) verdict[k] = { v: 'leak', path: pathTo(t) };
    else if (reached0[k]) {
      let why = devWhy[k];
      if (!why && firstPath[k]) {
        const { nodes, edges } = firstPath[k];
        const i = edges.findIndex((e) => reactDev.has(e));
        if (i >= 0) why = { field: [...new Set(namesTo(nodes[i], nodes[i + 1]))].join('/'), holder: nname(nodes[i]) };
      }
      verdict[k] = { v: 'dev-only', why };
    }
  });
  bfs(new Set(['tool']));
  targets.forEach((t, k) => verdict[k] || (verdict[k] = parent[t] >= 0 ? { v: 'react-transient' } : { v: 'tool-held' }));
  if (process.env.LEAKTRAIL_DEBUG_TOOLPATH) {
    owner.set(probe, 'probe');
    setOwnCodes();
    bfs(new Set(['probe']));
    owner.set(probe, 'tool');
    setOwnCodes();
    let shown = 0;
    const seen = new Set();
    targets.forEach((t, k) => {
      if (verdict[k].v !== 'tool-held' || shown >= 6 || parent[t] < 0) return;
      const { nodes, edges } = pathTo(t);
      const sig = nodes.slice(-6).map((n) => nname(n)).join('|');
      if (seen.has(sig)) return;
      seen.add(sig);
      shown++;
      const line = nodes.map((n, i) => `${nname(n)}#${n}${owner.get(n) ? '[' + owner.get(n) + ']' : ''}${fileOf(n) ? '{' + String(fileOf(n)).replace(/.*node_modules\//, '') + '}' : ''}` + (i < edges.length ? ` -${elabel(edges[i])}-> ` : ''));
      console.error('TOOLPATH', meta?.[k]?.name, '\n  ' + line.join(''));
    });
  }

  T('paths');
  tm.bfsCalls = bfsN;
  tm.bfsMs = Math.round(bfsMs);
  // 5. dominator tree on the release-like graph (dev tools + React transients removed)
  const strictMask = maskOf(strict);
  const retained = dominatorRetained(count, fe, EF, eto, (i, e) => edgeOkM(e, strictMask), (i) => N[i * NF + iSZ]);

  T('dominators');
  // 6. culprit, type, grouping
  const rel = (f: string|null|undefined) => {
    if (!f) return '?';
    if (f.startsWith(rootAbs + '/')) return f.slice(rootAbs.length + 1);
    if (/node_modules\//.test(f)) return f.replace(/.*node_modules\//, '');
    const p = pkgOf(f);
    return p ? `${p.name}/${path.relative(p.dir, f)}` : f;
  };
  // the global object: Hermes names it JSGlobalObject, or JSObject(Dictionary) once it has many properties
  const globalMemo: Map<number,boolean> = new Map();
  const isGlobalObject = (i: number) => {
    let v = globalMemo.get(i);
    if (v != null) return v;
    v = nname(i) === 'JSGlobalObject';
    if (!v && /^JSObject/.test(nname(i))) for (let e = fe[i]; e < fe[i + 1]; e += EF) if (etype(e) === 'property' && (S[E[e + 1]] === 'HermesInternal' || S[E[e + 1]] === 'globalThis')) { v = true; break; }
    globalMemo.set(i, v);
    return v;
  };
  // allocation stacks (F16, docs/41): only when allocation tracking was on while the
  // object was made (`--stacks`); each trace node is one frame, its parent the caller.
  // Frame positions are the running statement: 1-based line, column as the map reads it.
  const iTR = m.node_fields.indexOf('trace_node_id');
  const TN = (snap.trace_nodes as { id: ArrayLike<number>, fi: ArrayLike<number>, parent: ArrayLike<number> } | undefined);
  const TF = (snap.trace_function_infos as ArrayLike<number> | undefined);
  let stackOf: ((n: number) => StackFrame[]|null)|null = null;
  if (iTR >= 0 && TN && TF && TN.id.length) {
    const FI = ((m.trace_function_info_fields || []) as string[]);
    const FW = FI.length, fN = FI.indexOf('name'), fS = FI.indexOf('script_id'), fL = FI.indexOf('line'), fC = FI.indexOf('column');
    const at: Map<number,number> = new Map();
    for (let k = 0; k < TN.id.length; k++) at.set(TN.id[k], k);
    stackOf = (n) => {
      let t = N[n * NF + iTR];
      if (!t) return null;
      const out: StackFrame[] = [];
      for (let guard = 0; t && guard < 200 && out.length < 40; guard++) {
        const k = at.get(t);
        if (k == null) break;
        const b = TN.fi[k] * FW;
        const map = maps.get(TF[b + fS]);
        const fn = S[TF[b + fN]] || '(anonymous)';
        if (map) {
          const q = originalPositionFor(map, { line: TF[b + fL], column: TF[b + fC] });
          if (q.source && q.line != null) {
            const kind = kindOfFile(q.source);
            const prev = out[out.length - 1];
            if (!prev || prev.file !== rel(q.source) || prev.line !== q.line) {
              const f: StackFrame = { function: fn, file: rel(q.source), line: q.line, column: (q.column ?? 0) + 1, kind: kind === 'tool' ? 'lib' : (kind as 'app' | 'lib' | 'react') };
              if (kind === 'lib') f.package = pkgName(q.source);
              out.push(f);
            }
          }
        }
        t = TN.parent[k];
      }
      return out.length ? out : null;
    };
  }
  const declLine = (file: string, name: string) => {
    try {
      const lines = fs.readFileSync(file, 'utf8').split('\n');
      const re = new RegExp(`\\b(let|var|const)\\s+${name.replace(/[^\w$]/g, '')}\\b`);
      const i = lines.findIndex((l) => re.test(l));
      return i >= 0 ? i + 1 : null;
    } catch {
      return null;
    }
  };
  // Hermes snapshots name scope slots by index only; recover a collection's
  // variable name from the source when the file declares exactly one of that kind.
  const findDecl = (file: string, kind: string) => {
    try {
      const lines = fs.readFileSync(file, 'utf8').split('\n');
      const re = new RegExp(`\\b(?:const|let|var)\\s+([\\w$]+)[^=]*=\\s*new\\s+${kind}\\b`);
      const hits = lines.flatMap((l, i) => { const mm = l.match(re); return mm ? [{ name: mm[1], line: i + 1 }] : []; });
      return hits.length === 1 ? hits[0] : null;
    } catch {
      return null;
    }
  };
  /** A function held from native code: was it handed to a worklet (scheduleOnRN / runOnJS)?
   * Worklets keep such a callback until the worklet (UI) runtime collects garbage. */
  const handedToWorklet = (file: string, line: number): { name: string; call: string; line: number; }|null => {
    try {
      const lines = fs.readFileSync(file, 'utf8').split('\n');
      const at = lines[line - 1] || '';
      if (/\bset(?:Interval|Timeout)\s*\(/.test(at)) return null;
      const m = at.match(/\b(?:const|let|var)\s+([\w$]+)\s*=|\bfunction\s+([\w$]+)/);
      const name = m && (m[1] || m[2]);
      if (!name) return null;
      const re = new RegExp(`\\b(scheduleOnRN|runOnJS|runOnJSThread)\\(\\s*${name.replace(/\$/g, '\\$')}\\b`);
      const i = lines.findIndex((l) => re.test(l));
      return i >= 0 ? { name, call: (lines[i].match(re) as RegExpMatchArray)[1], line: i + 1 } : null;
    } catch {
      return null;
    }
  };
  // Functions handed to a worklet are kept for the UI runtime by react-native-worklets:
  // it caches each one as a key of a WeakMap in one of its own modules, and native code
  // holds it until the UI runtime collects garbage. Found from the heap (the WeakMap's
  // module scope is a react-native-worklets file), so it also works when a library,
  // not the app, did the handing over.
  let workletFns: Set<number>|null = null;
  const WORKLETS_FILE = /[\\/]react-native-worklets[\\/]/;
  const keptByWorklets = (fn: number) => {
    if (!workletFns) {
      workletFns = new Set();
      for (let n = 0; n < count; n++) {
        if (nname(n) !== 'Environment') continue;
        const f = fileOfEnv(n);
        if (!f || !WORKLETS_FILE.test(f)) continue;
        for (let e = fe[n]; e < fe[n + 1]; e += EF) {
          const m = eto(e);
          if (nname(m) !== 'JSWeakMap') continue;
          for (let k = fe[m]; k < fe[m + 1]; k += EF) if (etype(k) === 'weak' && ntype(eto(k)) === 'closure') workletFns.add(eto(k));
        }
      }
    }
    return workletFns.has(fn);
  };
  // A closed component whose state setter is still being called: the updates pile up
  // on the dead fiber, either in React's list of not yet processed updates (an array
  // of [fiber, queue, update, lane] groups) or on a hook's queue (queue.pending, a
  // ring of updates). A worklet callback the UI runtime merely has not collected yet
  // is never called again, so it has none; one or two can be left from a setState
  // just before the screen closed, hence the threshold.
  const STILL_CALLED = 10;
  const prop = (n: number, name: string) => {
    for (let e = fe[n]; e < fe[n + 1]; e += EF) if (etype(e) === 'property' && S[E[e + 1]] === name) return eto(e);
    return -1;
  };
  let queued: Map<number,number>|null = null;
  /** @returns updates waiting on this (dead) fiber */
  const pendingUpdates = (fiber: number): number => {
    if (!queued) {
      queued = new Map();
      for (let n = 0; n < count; n++) {
        if (nname(n) !== 'JSArray') continue;
        let isQueue = false;
        for (let e = fe[n]; e < fe[n + 1] && !isQueue; e += EF) if (etype(e) === 'element' && E[e + 1] % 4 === 2 && prop(eto(e), 'hasEagerState') >= 0) isQueue = true;
        if (!isQueue) continue;
        for (let e = fe[n]; e < fe[n + 1]; e += EF) if (etype(e) === 'element' && E[e + 1] % 4 === 0 && nname(eto(e)) === 'FiberNode') queued.set(eto(e), (queued.get(eto(e)) || 0) + 1);
      }
    }
    let total = 0;
    for (const f of [fiber, prop(fiber, 'alternate')]) {
      // a processed slot is set back to null, and a fiber with no alternate has null there
      if (f < 0 || nname(f) !== 'FiberNode') continue;
      total += queued.get(f) || 0;
      // hooks: fiber.memoizedState → hook → .next; each hook's queue.pending is a ring of updates
      for (let h = prop(f, 'memoizedState'), i = 0; h >= 0 && i < 100; h = prop(h, 'next'), i++) {
        const q = prop(h, 'queue');
        const first = q >= 0 ? prop(q, 'pending') : -1;
        for (let u = first, j = 0; u >= 0 && j < 1000; j++) {
          total++;
          u = prop(u, 'next');
          if (u === first) break;
        }
      }
    }
    return total;
  };
  const isModuleScope = (env: number) => {
    const p = envParent.get(env);
    return p == null || fileOfEnv(p) !== fileOfEnv(env);
  };
  // Module-level `let`/`var` that is re-assigned inside a function: the usual
  // shape of a "keep the latest instance" global. Named only when unambiguous.
  const guessModuleVar = (file: string) => {
    try {
      const lines = fs.readFileSync(file, 'utf8').split('\n');
      const decls = new Map();
      lines.forEach((l, i) => {
        const mm = l.match(/^(?:export\s+)?(?:let|var)\s+([\w$]+)/);
        if (mm) decls.set(mm[1], i + 1);
      });
      const assigned = [...decls.keys()].filter((name) => lines.some((l) => new RegExp(`^\\s+${name.replace('$', '\\$')}\\s*=[^=]`).test(l)));
      return assigned.length === 1 ? { name: assigned[0], line: decls.get(assigned[0]) } : null;
    } catch {
      return null;
    }
  };
  // scope slot → variable name (from the compiled layout), else its index
  const slotName = (env: number, e: number) => {
    const k = S[E[e + 1]];
    if (!devOnly || nname(env) !== 'Environment' || !/^\d+$/.test(k ?? '')) return null;
    for (const c of envClosures.get(env) || []) {
      const r = releaseOf(c);
      if (r && fits(env, r.layout) && r.layout[Number(k)]) return String(r.layout[Number(k)]).replace(/#\d+$/, '');
    }
    return null;
  };
  const describeNode = (n: number, edgeIn?: number|null) => {
    const s = src.get(n);
    const label = edgeIn != null ? elabel(edgeIn) : null;
    const t = ntype(n), nm = nname(n);
    if (s) return { kind: 'closure', name: nm, file: rel(s.file), line: s.line, via: label };
    if (t === 'closure') return { kind: 'bound', name: nm || 'bound function', via: label };
    if (nm === 'Environment') return { kind: 'scope', file: rel(fileOfEnv(n)), module: isModuleScope(n) && kindOfFile(fileOfEnv(n) || '') === 'app', via: label };
    return { kind: t, name: nm, via: label };
  };
  const groups: Map<string,LeakGroup> = new Map();
  const notLeaks: Record<string,Map<any,number>> = { 'tool-held': new Map(), 'react-transient': new Map() };
  const devOnlyGroups = new Map();
  targets.forEach((t, k) => {
    const md = meta?.[k] ?? {};
    const vd = verdict[k];
    if (vd.v === 'dev-only') {
      const c = vd.why?.closure;
      const s = c != null ? src.get(c) : null;
      const where = s ? `${rel(s.file)}:${s.line}` : '?';
      const key = `${md.path}|${vd.why?.variable}|${vd.why?.field}|${vd.why?.scopeLink}|${where}`;
      const g = devOnlyGroups.get(key) || devOnlyGroups.set(key, { componentPath: md.path, fibers: 0, reason: vd.why?.field ? 'react-dev-field' : vd.why?.variable || vd.why?.scopeLink ? 'hermes-debug-scope' : 'dev-only', variable: vd.why?.variable ?? null, scopeLink: !!vd.why?.scopeLink, field: vd.why?.field ?? null, closure: s ? { name: nname(c), file: rel(s.file), line: s.line } : null }).get(key);
      g.fibers++;
      return;
    }
    if (vd.v !== 'leak') {
      const mp = notLeaks[vd.v];
      mp.set(md.path, (mp.get(md.path) || 0) + 1);
      return;
    }
    const { nodes, edges } = (vd.path as NodePath);
    // Culprit = the last app-code closure on the path, unless the value bound
    // to the component sits in a *module-level* scope of an app file: that is a
    // module variable, shared by every closure of the file, and is the real
    // owner no matter which closure the shortest path happened to go through.
    let c = -1;
    for (let i = nodes.length - 2; i >= 1; i--) {
      if (src.has(nodes[i]) && kindOfFile((src.get(nodes[i]) as SrcPos).file) === 'app') { c = i; break; }
    }
    for (let i = nodes.length - 2; i > Math.max(c, 0); i--) {
      if (nname(nodes[i]) !== 'Environment') continue;
      const f = fileOfEnv(nodes[i]);
      if (f && kindOfFile(f) === 'app' && isModuleScope(nodes[i])) c = i;
      break; // only the scope closest to the component matters
    }
    const upTo = c >= 0 ? c : nodes.length - 1;
    const filesBefore = (nodes.slice(0, upTo).map(fileOf).filter(Boolean) as string[]);
    const namesBefore = nodes.slice(0, upTo).map(nname);
    let type, culprit: Culprit, leakRoot;
    // a property of the global object (globalThis.x = ...): Hermes keeps it under (RuntimeFields)
    const gi = c < 0 ? nodes.findIndex((n, i) => i > 0 && i < nodes.length - 1 && nname(nodes[i - 1]) === '(RuntimeFields)' && /^JSObject|^JSGlobalObject/.test(nname(n))) : -1;
    if (c < 0 && gi > 0 && !nodes.some((n) => { const f = fileOf(n); return f && kindOfFile(f) === 'lib'; })) {
      type = 'global-reference';
      const prop = elabel(edges[gi]);
      culprit = { file: '(global)', line: null, what: `global variable \`${prop}\` still points to it` };
      leakRoot = nodes[gi + 1];
    } else if (c < 0) {
      const libs = (nodes.map(fileOf).filter((f) => f && kindOfFile(f) === 'lib') as string[]);
      type = libs.some(isNav) ? 'navigation' : libs.some(isAnim) ? 'animation' : 'library';
      // the last library function on the path: closest to the component
      let li = -1;
      for (let i = nodes.length - 1; i >= 0; i--) if (src.has(nodes[i]) && kindOfFile((src.get(nodes[i]) as SrcPos).file) === 'lib') { li = i; break; }
      const ls = li >= 0 ? src.get(nodes[li]) : null;
      const lf = ls ? ls.file : libs[libs.length - 1];
      const pk = lf ? pkgName(lf) : null;
      culprit = { file: rel(lf), line: ls ? ls.line : null, what: lf ? `held inside ${pk}${ls && nname(nodes[li]) && nname(nodes[li]) !== 'JSFunction' ? ' (' + nname(nodes[li]) + ')' : ''}; no code of your app is on the path` : 'no app or library code on the path' };
      if (lf) culprit.library = pk;
      // the path starts at a native-held function: a native module, or a callback the library
      // handed to a worklet (kept until the worklet runtime collects garbage)
      const ci = nodes.findIndex((n, i) => i < 3 && nname(n) === '(Custom)' && ntype(n) === 'synthetic');
      const handed = ci >= 0 ? nodes.slice(ci + 1, ci + 3).find((n) => keptByWorklets(n)) : undefined;
      if (handed != null) {
        // a callback the library handed to a worklet: kept by react-native-worklets
        const sc = pendingUpdates(t);
        type = sc >= STILL_CALLED ? 'animation' : 'worklet-callback';
        culprit.what = sc >= STILL_CALLED
          ? `callback that ${pk || 'a library'} handed to a worklet is still being called after the screen closed (${sc} state updates waiting on the closed component): something on the worklet side still holds it, such as a shared value listener, a reaction or an animation that never stops`
          : `callback that ${pk || 'a library'} handed to a worklet: react-native-worklets keeps it until the worklet runtime collects garbage, and it is not called anymore; there is nothing for your code to clean up`;
      } else if (ci >= 0) culprit.what += ' · held from native code (a native module, or a callback handed to a worklet, which keeps it until the worklet runtime collects garbage)';
      leakRoot = nodes[Math.max(1, nodes.length - 2)];
    } else if (src.has(nodes[c])) {
      const s = (src.get(nodes[c]) as SrcPos);
      leakRoot = nodes[c];
      const holder = nodes[c - 1];
      const holderName = nname(holder);
      let nativeHeld = false;
      let worklet: { name: string; call: string; line: number; }|null = null;
      let stillCalled = 0;
      if (timers.has(nodes[c])) type = 'timer';
      else if (nname(holder) === '(Custom)' && ntype(holder) === 'synthetic') {
        // held directly by the native side: RN's timer table holds interval callbacks this
        // way (the interval registry was not active when it was created, e.g. `check`
        // attached after the screen mounted), and so do worklets for scheduleOnRN callbacks
        worklet = handedToWorklet(s.file, s.line) || (keptByWorklets(nodes[c]) ? { name: nname(nodes[c]) || 'function', call: '', line: s.line } : null);
        stillCalled = worklet ? pendingUpdates(t) : 0;
        type = worklet ? (stillCalled >= STILL_CALLED ? 'animation' : 'worklet-callback') : 'timer';
        nativeHeld = true;
      }
      else if (filesBefore.some((f) => EMITTER_FILE.test(f)) || namesBefore.some((n) => /EventEmitter|EventSubscription/.test(n))) type = 'event-listener';
      else if (filesBefore.some(isNav)) type = 'navigation';
      else if (filesBefore.some(isAnim)) type = 'animation';
      else if (isGlobalObject(holder)) type = 'global-reference'; // globalThis.x = callback (the global object can be a plain dictionary object)
      else if (COLLECTION.test(holderName) || COLLECTION.test(nname(nodes[c - 2] ?? 0))) type = 'subscription';
      else if (holderName === 'Environment') type = 'global-reference';
      else type = ntype(holder) === 'synthetic' ? 'unknown' : 'subscription';
      let what;
      const handedAt = worklet ? (worklet.call ? ` (\`${worklet.call}(${worklet.name})\`, line ${worklet.line})` : '') : '';
      if (worklet && type === 'animation') what = `callback handed to a worklet${handedAt} is still being called after the screen closed (${stillCalled} state updates waiting on the closed component): something on the worklet side still holds it, such as a shared value listener, a reaction or an animation that never stops`;
      else if (worklet) what = `callback handed to a worklet${handedAt}: the worklet runtime keeps it until that runtime collects garbage; there is nothing for your code to clean up`;
      else if (type === 'timer') what = nativeHeld ? 'callback is held by native code: most likely a setInterval never cleared (started before leaktrail attached), or a native module' : 'setInterval callback is still scheduled (never cleared)';
      else if (type === 'event-listener') what = 'event listener was never removed';
      else if (type === 'subscription') {
        // name of the collection: the edge label into it from its owning scope
        const ci = COLLECTION.test(holderName) ? c - 1 : c - 2;
        const kind = nname(nodes[ci]).replace(/^JS/, '');
        const cf = ci >= 1 ? fileOf(nodes[ci - 1]) : null;
        const decl = cf ? findDecl(cf, kind) : null;
        what = `callback is still registered in ${decl ? '`' + decl.name + '` (' + kind + ', ' + rel(cf) + ':' + decl.line + ')' : 'a ' + kind + (cf ? ' in ' + rel(cf) : '')}`;
      } else if (type === 'global-reference') what = isGlobalObject(holder) ? `global variable \`${elabel(edges[c - 1])}\` keeps this callback` : `variable \`${slotName(nodes[c - 1], edges[c - 1]) || elabel(edges[c - 1])}\` keeps this callback`;
      else what = 'callback is still referenced';
      culprit = { file: rel(s.file), line: s.line, column: s.column, what };
      if (outsideApp(s.file)) culprit.library = pkgName(s.file);
      // a callback, kept by code outside the app: say which (the nearest such
      // function on the path) and through which variable, when known
      if (type === 'navigation' || type === 'animation' || type === 'library' || type === 'unknown' || type === 'subscription') {
        let h = -1;
        for (let i = c - 1; i >= 1; i--) if (src.has(nodes[i]) && outsideApp((src.get(nodes[i]) as SrcPos).file)) { h = i; break; }
        if (h > 0) {
          const hs = (src.get(nodes[h]) as SrcPos);
          const pk = pkgName(hs.file);
          let via: string|null = null;
          for (let i = h + 1; i < c && !via; i++) via = slotName(nodes[i], edges[i]);
          culprit.heldBy = { file: rel(hs.file), line: hs.line, package: pk, function: nname(nodes[h]) || null, variable: via };
          const who = outsideApp(s.file) ? 'this callback' : 'your callback';
          culprit.what = `${who} is kept by ${pk} (${rel(hs.file)}:${hs.line}${culprit.heldBy.function && culprit.heldBy.function !== 'JSFunction' ? ' ' + culprit.heldBy.function : ''}${via ? ', via `' + via + '`' : ''}) after the screen closed`;
        }
      }
    } else {
      // an app scope holds a value bound to the component (e.g. a module variable storing a setter)
      const f = fileOfEnv(nodes[c]);
      const v = f ? guessModuleVar(f) : null;
      type = 'global-reference';
      leakRoot = nodes[c + 1];
      culprit = { file: rel(f), line: v ? v.line : null, what: v ? `module variable \`${v.name}\` still points to it` : 'a module-level variable still points to it' };
    }
    const key = `${md.path}|${type}|${culprit.file}:${culprit.line}`;
    let g = groups.get(key);
    if (!g) groups.set(key, (g = { component: md.name, componentPath: md.path, type, culprit, roots: new Set(), instances: new Set(), closed: 0, byScreen: new Map(), path: null }));
    g.closed = Math.max(g.closed, md.closed || 0);
    const sk = md.screen ?? md.path;
    const sc = ((g.byScreen.get(sk) || g.byScreen.set(sk, { ids: new Set(), closed: 0 }).get(sk)) as ScreenCount);
    sc.ids.add(md.id);
    sc.closed = Math.max(sc.closed, md.closedOnScreen || (md.screen == null ? md.closed || 0 : 0));
    g.roots.add(leakRoot);
    g.instances.add(md.id);
    if (!g.stack && stackOf && leakRoot != null) g.stack = stackOf(leakRoot) || undefined;
    if (!g.path) {
      g.path = nodes.slice(1).map((n, i) => describeNode(n, edges[i])).filter((d) => d.kind !== 'scope' || d.via);
      if (process.env.LEAKTRAIL_DEBUG_PATHS) g.raw = nodes.map((n, i) => `#${n} ${ntype(n)}:${nname(n).slice(0, 40)}` + (i < edges.length ? ` -${etype(edges[i])}:${elabel(edges[i])}->` : ''));
    }
  });

  const all = [...groups.values()]
    .map((g) => {
      const bytes = [...g.roots].reduce((a, r) => a + retained[r], 0);
      const instances = g.instances.size;
      // Facts only, counted per screen (a component that appears on three
      // screens and is held once on each is not building up):
      //   several     → on one screen, more than one closed instance is held
      //   latest-only → closed more than once on a screen, only the last one held
      //   single      → closed once on its screen; whether it builds up is unknown
      const screens = [...g.byScreen].map(([screen, x]) => ({ screen, held: x.ids.size, closed: Math.max(x.closed, x.ids.size) })).sort((a, b) => b.held - a.held || b.closed - a.closed);
      const top = screens[0] || { held: instances, closed: Math.max(g.closed, instances) };
      const held = top.held >= 2 ? 'several' : top.closed >= 2 ? 'latest-only' : 'single';
      return {
        held,
        heldOnScreen: top.held,
        closed: top.closed,
        screen: (top as any).screen ?? null,
        screens,
        type: g.type,
        component: g.component,
        componentPath: g.componentPath,
        instances,
        visits,
        grows: instances >= visits && visits > 1,
        retainedBytes: bytes,
        bytesPerVisit: Math.round(bytes / Math.max(1, visits)),
        culprit: g.culprit,
        // stable across runs and machines: what it is and where it is held
        signature: `${g.type}:${g.component}@${g.culprit.file}${g.culprit.line ? ':' + g.culprit.line : ''}`,
        path: g.path,
        ...(g.stack ? { stack: g.stack } : {}),
        ...(g.raw ? { raw: g.raw } : {}),
        hint: hintFor(g),
      };
    })
    .sort((a, b) => Number(b.held === 'several') - Number(a.held === 'several') || b.retainedBytes - a.retainedBytes);
  // callbacks a worklet keeps (scheduleOnRN / runOnJS): not app code to fix, listed apart
  const heldByWorklets = all.filter((l) => l.type === 'worklet-callback').map((l) => ({ componentPath: l.componentPath, fibers: l.instances, file: l.culprit.file, line: l.culprit.line, what: l.culprit.what }));
  const leaks = all.filter((l) => l.type !== 'worklet-callback').map((l, i) => ({ id: `L${i + 1}`, ...l }));
  const toList = (mp: Map<any,number>) => [...mp].map(([componentPath, fibers]) => ({ componentPath, fibers }));
  return {
    schemaVersion: 1,
    leaks,
    notLeaks: { keptByDevTools: toList(notLeaks['tool-held']), reactTransient: toList(notLeaks['react-transient']), devBuildOnly: [...devOnlyGroups.values()], heldByWorklets },
    stats: { analyzePhasesMs: (T('report'), tm), snapshotRepair: snapFix, nodes: count, snapshotBytes: snap.bytes ?? snapshotText?.length ?? 0, mappedClosures: src.size, targets: targets.length, devOnly: { ...devStats, ...(devOnly ? devOnly.stats : {}), reactDevEdges: reactDevStats.edges, react: reactDevStats.react }, analyzeMs: Math.round(performance.now() - t0) },
  };
}

/**
 * Cooper–Harvey–Kennedy dominators from node 0; returns retained size per node.
 * @param fe first edge of each node
 */
export function dominatorRetained(count: number, fe: Uint32Array, EF: number, eto: (e: number) => number, edgeOk: (i: number,e: number) => boolean, selfSize: (i: number) => number) {
  // Lengauer–Tarjan with path compression (docs/41 §3): near-linear. The
  // iterative Cooper–Harvey–Kennedy method used before took minutes on a
  // 900k-node heap (it needs many passes over graphs like this one).
  // 1. depth-first preorder from the root
  const dfn = new Int32Array(count).fill(-1);
  const vert = new Int32Array(count), par = new Int32Array(count);
  const cursor = new Uint32Array(count), stack = new Int32Array(count);
  let n = 1, sp = 0;
  dfn[0] = 0;
  stack[sp++] = 0;
  cursor[0] = fe[0];
  while (sp) {
    const v = stack[sp - 1];
    if (cursor[v] < fe[v + 1]) {
      const e = cursor[v];
      cursor[v] += EF;
      if (!edgeOk(v, e)) continue;
      const w = eto(e);
      if (dfn[w] >= 0) continue;
      dfn[w] = n;
      vert[n] = w;
      par[n] = dfn[v];
      n++;
      cursor[w] = fe[w];
      stack[sp++] = w;
    } else sp--;
  }
  // 2. predecessors, as preorder numbers
  const pc = new Uint32Array(n + 1);
  for (let k = 0; k < n; k++) {
    const v = vert[k];
    for (let e = fe[v]; e < fe[v + 1]; e += EF) if (edgeOk(v, e) && dfn[eto(e)] >= 0) pc[dfn[eto(e)] + 1]++;
  }
  for (let i = 0; i < n; i++) pc[i + 1] += pc[i];
  const preds = new Int32Array(pc[n]);
  const fill = pc.slice();
  for (let k = 0; k < n; k++) {
    const v = vert[k];
    for (let e = fe[v]; e < fe[v + 1]; e += EF) if (edgeOk(v, e) && dfn[eto(e)] >= 0) preds[fill[dfn[eto(e)]]++] = k;
  }
  // 3. semidominators, then immediate dominators
  const semi = new Int32Array(n), label = new Int32Array(n), anc = new Int32Array(n).fill(-1), idom = new Int32Array(n);
  const bhead = new Int32Array(n).fill(-1), bnext = new Int32Array(n);
  for (let i = 0; i < n; i++) semi[i] = label[i] = i;
  const path = new Int32Array(n);
  const evalv = (v: number) => {
    if (anc[v] < 0) return v;
    let len = 0;
    for (let x = v; anc[anc[x]] >= 0; x = anc[x]) path[len++] = x;
    for (let i = len - 1; i >= 0; i--) {
      const x = path[i], a = anc[x];
      if (semi[label[a]] < semi[label[x]]) label[x] = label[a];
      anc[x] = anc[a];
    }
    return label[v];
  };
  for (let w = n - 1; w >= 1; w--) {
    for (let p = pc[w]; p < pc[w + 1]; p++) {
      const u = evalv(preds[p]);
      if (semi[u] < semi[w]) semi[w] = semi[u];
    }
    bnext[w] = bhead[semi[w]];
    bhead[semi[w]] = w;
    const pw = par[w];
    anc[w] = pw;
    for (let v = bhead[pw]; v >= 0; v = bnext[v]) {
      const u = evalv(v);
      idom[v] = semi[u] < semi[v] ? u : pw;
    }
    bhead[pw] = -1;
  }
  for (let w = 1; w < n; w++) if (idom[w] !== semi[w]) idom[w] = idom[idom[w]];
  // 4. retained size: a dominator comes before everything it dominates in preorder
  const r = new Float64Array(n);
  for (let k = n - 1; k >= 0; k--) {
    r[k] += selfSize(vert[k]);
    if (k) r[idom[k]] += r[k];
  }
  const ret = new Float64Array(count);
  for (let k = 0; k < n; k++) ret[vert[k]] = r[k];
  return ret;
}
