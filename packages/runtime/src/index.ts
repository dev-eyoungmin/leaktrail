/*
 * @leaktrail/runtime — the in-app half of leaktrail. Development builds only.
 *
 * Two modes:
 *  - watch (default, the developer's running app): records which stateful
 *    components were unmounted and, after the app's OWN old-generation GCs,
 *    notes the ones still alive as *suspects*. Never forces a GC, never takes a
 *    heap snapshot, never draws anything in the app. Output goes to the Metro
 *    terminal and to the CLI/DevTools over CDP.
 *  - proof (a separate test instance driven by `leaktrail run/check`): same
 *    watching plus a registry of live setInterval callbacks so the analyzer
 *    can tell timer leaks apart. The CLI forces GC and snapshots this instance.
 *
 * Only components that hold a hook queue (useState, useReducer,
 * useSyncExternalStore, useTransition, ...) or are class components are
 * watched: React detaches every deleted fiber, so a fiber can only outlive its
 * unmount through something bound to it (a state dispatcher, a class instance,
 * a store-change closure). Stateless components cannot be retained that way.
 */

type Fiber = any;

type Watch = {
  lv?: boolean; // closed while live mode was on (the GUI counted its close)
  id: number;
  name: string;
  path: string;
  refs: WeakRef<object>[];
  // The component's own state: its first state queue (function) or the instance (class).
  // React detaches a deleted fiber (nulls memoizedState/stateNode), so a dev tool
  // that keeps the fiber shell does not keep these. A real leak does: setState and
  // store handlers are bound to the queue/instance. Liveness is judged on these.
  own: WeakRef<object> | null; // the same WeakRef as q for function components
  more: WeakRef<object>[] | null; // the other hook queues (a leak may hold any one)
  q: WeakRef<object> | null; // first state-hook queue (weak: never extends its life)
  qBase: number; // updates already queued at unmount
  // work after close: setState calls delivered to its hook queues since unmount.
  // React never processes them (the fiber is gone), so they pile up on the queue.
  ul?: (WeakRef<object> | null)[]; // last update counted, per queue [q, ...more]
  upd?: number; // updates counted since unmount (all queues)
  at: number; // unmount time (ms)
  og: number; // old-gen GC count at unmount
  suspect?: boolean;
  active?: boolean;
  // Fabric host instances in this component's subtree that had a public
  // instance when deleted. React DevTools (react-devtools-core 6.x) registers a
  // host by its raw instance when the public instance does not exist yet and
  // releases it by the public instance later, so it keeps the raw instance (and
  // its props, closures, setState, fibers) forever. A host of the subtree that
  // outlives the GCs means the component is explained by DevTools, not a leak.
  hosts: WeakRef<object>[] | null; // canonicals of hosts with a public instance
  h0: number; // debug: hosts noted by ancestors' descendants before this commit
  hp: number; // debug: hosts of this commit
  parent: Watch | null; // nearest watched ancestor closed in the same commit
  screen: string; // top watched component closed in the same commit (the "screen")
  dt?: boolean; // kept by React DevTools (dev builds only)
  ripe?: boolean; // GC condition met once; decided on the next pass
  dtCounted?: boolean;
};

type PathStat = {
  name: string;
  path: string;
  screen: string; // what closed with it: the top component of its commit
  unmounted: number;
  collected: number;
  suspect: number; // alive after three of the app's own old-gen GCs
  devtools: number; // alive, but a host of its subtree is kept by React DevTools
  active: number; // still receiving setState after unmount (>= 2 updates), no GC needed
  firstActiveAt: number;
  firstSuspectAt: number;
  reported: number;
};

const g = globalThis as any;
const realSetTimeout: typeof setTimeout = g.setTimeout;
const realSetInterval: typeof setInterval = g.setInterval;
const realClearInterval: typeof clearInterval = g.clearInterval;
const realClearTimeout: typeof clearTimeout = g.clearTimeout;
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const installStart = now();

const STATE = {
  enabled: true,
  mode: 'watch' as 'watch' | 'proof',
  nextId: 1,
  // pending unmounts, 5 slots each (fiber, alternate, parent path, hook list or
  // class instance, commit record)
  pending: [] as any[],
  flushScheduled: false,
  watches: new Map<number, Watch>(),
  stats: new Map<string, PathStat>(),
  closedOn: new Map<string, number>(), // `${path}\u0000${screen}` → instances unmounted on that screen
  pathMemo: new Map<Fiber, string>(),
  intervals: new Map<unknown, Function>(),
  intervalAt: new Map<unknown, number>(), // id -> creation time (watch mode registry)
  intervalStack: new Map<unknown, string>(), // id -> where setInterval was called (first frames)
  updClosed: new Map<string, number>(), // path -> updates counted on watches since collected
  timeouts: new Map<unknown, number>(), // proof mode: id -> due time (callbacks are NOT wrapped)
  log: true,
  // live mode: events pushed to the CLI through a CDP binding (Runtime.addBinding)
  live: false,
  outbox: [] as any[],
  outScheduled: false,
  qWatches: new Set<Watch>(), // not yet active, with a hook queue: checked after commits
  scanScheduled: false,
  lastScan: 0,
};
const BINDING = '__leaktrail_emit';
function emit(ev: any) {
  if (!STATE.live) return;
  STATE.outbox.push(ev);
  if (STATE.outScheduled) return;
  STATE.outScheduled = true;
  realSetTimeout(sendOut, 0); // one message per task, never inside React's commit
}
function sendOut() {
  STATE.outScheduled = false;
  const out = STATE.outbox;
  STATE.outbox = [];
  const b = g[BINDING];
  if (typeof b === 'function' && out.length) {
    try {
      b(JSON.stringify(out));
    } catch {}
  }
}
function markActive(w: Watch) {
  w.active = true;
  STATE.qWatches.delete(w);
  const s = stat(w.name, w.path);
  s.active++;
  if (!s.firstActiveAt) s.firstActiveAt = Date.now();
  emit({ e: 'active', t: Date.now(), name: w.name, path: w.path, screen: w.screen, closedAt: w.at, active: s.active, unmounted: s.unmounted });
}
/** After a render: did any closed component just receive its 2nd setState? */
let scanIter: IterableIterator<Watch> | null = null;
function scan() {
  STATE.scanScheduled = false;
  STATE.lastScan = now();
  const t0 = now();
  const gc0 = gcCount();
  if (!scanIter) scanIter = STATE.qWatches.values();
  let n = 0;
  for (let it = scanIter.next(); ; it = scanIter.next()) {
    if (it.done) {
      scanIter = null;
      break;
    }
    if ((++n & 31) === 0 && now() - t0 > BUDGET_MS) {
      STATE.scanScheduled = true;
      realSetTimeout(scan, 0);
      break;
    }
    const w = it.value;
    const q = w.q && w.q.deref();
    if (!q) STATE.qWatches.delete(w);
    else if (queued(q) - w.qBase >= 2) markActive(w);
  }
  const d = now() - t0;
  noteSlice(d, gc0);
  PERF.scanMs += d;
}
const PERF = {
  flushParts: null as any, // breakdown of the slowest flush step (diagnostics)
  unmountCalls: 0,
  compositeCalls: 0,
  watched: 0,
  unmountMs: 0,
  tags: 0, // deleted native views named (Android native layer)
  maxCommitMs: 0,
  flushes: 0,
  flushMs: 0,
  maxFlushMs: 0,
  ticks: 0,
  tickMs: 0,
  maxTickMs: 0,
  installMs: 0,
  scanMs: 0,
  workMs: 0,
  slowSlices: 0, // background slices over 1 ms
  slowSlicesWithGC: 0, // ...of which a GC ran inside the slice
};
const gcCount = () => {
  try {
    return g.HermesInternal?.getInstrumentedStats?.()?.js_numGCs ?? -1;
  } catch {
    return -1;
  }
};
function noteSlice(d: number, gc0: number) {
  if (d <= 1) return;
  PERF.slowSlices++;
  if (gcCount() !== gc0) PERF.slowSlicesWithGC++;
}

const COMPOSITE = (tag: number) => tag === 0 || tag === 11 || tag === 15;

function nameOf(f: Fiber): string | null {
  const t = f?.type;
  if (!t || typeof t === 'string') return null;
  if (typeof t === 'function') return t.displayName || t.name || null;
  if (typeof t === 'object') {
    if (t.displayName) return t.displayName;
    const inner = t.render || t.type;
    if (inner) return inner.displayName || inner.name || null;
  }
  return null;
}

// A function component calls the same hooks in every instance, so whether a
// type can be retained (and has a name) is decided once per type.
// WeakMap: must never keep a component type (and the closure it may carry) alive.
const RET = new WeakMap<object, boolean>();

// Hook queues after the first (state, reducer, external store): only allocated
// for components with more than one.
function moreQueues(hooks: any, first: any): WeakRef<object>[] | null {
  let out: WeakRef<object>[] | null = null;
  let h = hooks;
  let n = 0;
  while (h && n++ < 200) {
    const q = h.queue;
    if (q != null && typeof q === 'object' && q !== first) (out || (out = [])).push(new WeakRef(q));
    h = h.next;
  }
  return out;
}

function firstQueue(hooks: any): any {
  let h = hooks;
  let n = 0;
  while (h && n++ < 200) {
    if (h.queue != null && typeof h.queue === 'object' && 'pending' in h.queue) return h.queue;
    h = h.next;
  }
  return null;
}

/** Updates queued on a hook queue (circular list), capped. */
function queued(q: any): number {
  const last = q?.pending;
  if (!last) return 0;
  let n = 1;
  for (let u = last.next; u && u !== last && n < 64; u = u.next) n++;
  return n;
}

const hasPending = (q: any) => q != null && typeof q === 'object' && 'pending' in q;
/**
 * New updates on a hook queue since `last` (circular list: pending is the
 * newest, pending.next the oldest). O(new updates), at most `cap` per call.
 * Returns [count, newLast].
 */
function countNew(q: any, last: object | null, cap: number): [number, object | null] {
  const p = q.pending;
  if (!p || p === last) return [0, last];
  let n = 0;
  let u = last ? (last as any).next : p.next;
  for (; u && n < cap; u = u.next) {
    n++;
    if (u === p) return [n, p];
  }
  return [n, u ? u : p]; // capped: resume from here next time
}
/** Count work after close on one queue slot of a watch; returns new updates. */
function countSlot(w: Watch, i: number, ref: WeakRef<object> | null, cap: number): number {
  const q = ref && ref.deref();
  if (!hasPending(q) || !(q as any).pending) return 0;
  const lastRef = w.ul![i];
  const prev = lastRef ? lastRef.deref() || null : null;
  if ((q as any).pending === prev) return 0; // nothing new: one pointer check
  const [n, last] = countNew(q, prev, cap);
  if (!n) return 0;
  // the first queue's updates already queued at unmount are not work after close
  const base = i === 0 && !lastRef ? Math.min(w.qBase, n) : 0;
  w.ul![i] = last ? new WeakRef(last) : null;
  return n - base;
}
/** Count work after close on one watch; returns new updates. */
function countWork(w: Watch, cap: number): number {
  if (!w.q && !w.more) return 0;
  if (!w.ul) {
    w.ul = new Array((w.q ? 1 : 0) + (w.more ? w.more.length : 0)).fill(null);
    w.upd = 0;
  }
  let added = 0;
  let i = 0;
  if (w.q) added += countSlot(w, i++, w.q, cap);
  if (w.more) for (let k = 0; k < w.more.length; k++) added += countSlot(w, i++, w.more[k], cap);
  w.upd! += added;
  return added;
}

// work(): one pass over the watches in time-boxed slices (like tick)
let workIter: IterableIterator<Watch> | null = null;
let workAcc = new Map<string, any>();
let workT = 0;
let workLast: any = { pass: 0, at: 0, paths: [] };
function workSlice() {
  const t0 = now();
  const gc0 = gcCount();
  if (!workIter) {
    workIter = STATE.watches.values();
    workAcc = new Map();
    workT = Date.now();
  }
  let n = 0;
  for (let it = workIter.next(); ; it = workIter.next()) {
    if (it.done) break;
    if ((++n & 31) === 0 && now() - t0 > BUDGET_MS) {
      realSetTimeout(workSlice, 0); // continue in the next task
      const d = now() - t0;
      noteSlice(d, gc0);
      PERF.workMs += d;
      return;
    }
    const w = it.value;
    if (!w.q && !w.more) continue;
    countWork(w, 5000);
    // one late update is normal (a fetch or a one-shot timer); two or more is work that keeps going
    if (!w.upd || w.upd < 2) continue;
    let r = workAcc.get(w.path);
    if (!r) workAcc.set(w.path, (r = { name: w.name, path: w.path, screen: w.screen, updates: 0, perMin: 0, receiving: 0, closedAt: w.at }));
    r.updates += w.upd;
    r.receiving++;
    r.perMin += w.upd / Math.max(1 / 60, (workT - w.at) / 60000);
    if (w.at < r.closedAt) r.closedAt = w.at;
  }
  workIter = null;
  for (const [path, k] of STATE.updClosed) {
    const r = workAcc.get(path);
    if (r) r.updates += k;
    else {
      const st = STATE.stats.get(path);
      workAcc.set(path, { name: st ? st.name : path, path, screen: st ? st.screen : '', updates: k, perMin: 0, receiving: 0, closedAt: 0 });
    }
  }
  for (const r of workAcc.values()) r.perMin = Math.round(r.perMin);
  workLast = { pass: workLast.pass + 1, at: workT, paths: [...workAcc.values()] };
  const d = now() - t0;
  noteSlice(d, gc0);
  PERF.workMs += d;
}

function retainable(f: Fiber): boolean {
  const tag = f.tag;
  if (tag === 1) return true; // class component: instance._reactInternals -> fiber
  if (!COMPOSITE(tag)) return false;
  let h = f.memoizedState;
  let n = 0;
  while (h && n++ < 200) {
    if (h.queue != null) return true;
    h = h.next;
  }
  return false;
}

// "Parent > Child > Self" of composite names, memoised per commit so deep
// trees cost O(1) per fiber.
function pathOf(f: Fiber): string {
  if (!f) return '';
  const memo = STATE.pathMemo.get(f);
  if (memo !== undefined) return memo;
  const parent = pathOf(f.return);
  const isComp = f.tag === 1 || f.tag === 0 || f.tag === 11 || f.tag === 15;
  const n = isComp ? nameOf(f) : null;
  // plain concatenation (cheap); trimmed to the last few names only when read
  const p = n ? (parent ? parent + ' > ' + n : n) : parent;
  STATE.pathMemo.set(f, p);
  return p;
}

// Timing is per commit (first unmount → commit end), never per call: the
// clock itself would cost more than the work on a 10k-fiber unmount.
let phaseStart = -1;
const shortCache = new Map<string, string>();
function shortPath(p: string): string {
  let r = shortCache.get(p);
  if (r === undefined) {
    r = p.split(' > ').slice(-5).join(' > ');
    if (shortCache.size > 5000) shortCache.clear();
    shortCache.set(p, r);
  }
  return r;
}

// Every stateful instance is watched (no sampling: in a list, one row can be
// the only one that leaks). Per instance the cost is a WeakMap lookup and
// four array pushes; names and paths are built after the commit.
function onUnmount(fiber: Fiber) {
  if (phaseStart < 0) phaseStart = now();
  PERF.unmountCalls++;
  if (!STATE.enabled) return;
  const tag = fiber.tag;
  if (tag === 5) return onHostUnmount(fiber);
  if (tag !== 0 && tag !== 1 && tag !== 11 && tag !== 15) return; // text, fragments: fast exit
  PERF.compositeCalls++;
  const type = fiber.type;
  let ok: boolean | undefined;
  if (type === lastType) ok = lastOk; // list rows: same type in a row, skip the Map
  else {
    ok = RET.get(type);
    if (ok === undefined) {
      ok = retainable(fiber) && nameOf(fiber) !== null;
      if (type && (typeof type === 'object' || typeof type === 'function')) RET.set(type, ok);
    }
    lastType = type;
    lastOk = ok;
  }
  if (!ok) return;
  // read now: React nulls alternate/return/memoizedState when it detaches the
  // deleted fiber. The hook list itself is kept intact, so its queue is found later.
  const parent = fiber.return;
  if (parent !== lastParent) {
    lastParent = parent; // list rows share a parent: one path lookup per list
    lastParentPath = pathOf(parent);
    lastParentSeq = nearest(parent);
    lastParentDepth = sp;
    // the first watched component of a deleted subtree: remember the subtree's
    // top component (what closed: the "screen"); named later in flush
    lastTop = lastParentSeq < 0 ? topOfDeletion(fiber) : null;
  } else sp = lastParentDepth > sp || (lastParentDepth > 0 && stackS[lastParentDepth - 1] !== lastParentSeq) ? 0 : lastParentDepth; // a sibling: its subtree is done
  // numbers only here (no allocation in the commit): watches link up in flush
  const seq = seqNext++;
  if (lastParentSeq < 0 && lastTop) topPend.push(seq, lastTop);
  stackF[sp] = fiber;
  stackS[sp++] = seq;
  STATE.pending.push(fiber, fiber.alternate, lastParentPath, tag === 1 ? fiber.stateNode : fiber.memoizedState, lastParentSeq);
}

// React calls the unmount hook depth-first, parent before children, so the
// watched composites that enclose the current fiber form a stack: no map, no
// per-fiber registration. Siblings' finished subtrees are cut off the top.
const stackF: Fiber[] = [];
const stackS: number[] = []; // their pending sequence numbers
let seqNext = 0; // sequence number of the next pending composite
let pendingSeq0 = 0; // sequence number of STATE.pending[0]
const hostPend: any[] = []; // (owner seq, host instance) pairs, resolved in flush
const topPend: any[] = []; // (seq, top component fiber of its deleted subtree), in seq order
let topAt = 0; // next unread pair in topPend
let lastTop: Fiber | string | null = null;

// Walks up from a deleted composite to the root of the deletion (the child
// React listed in its parent's `deletions`) and returns the topmost component
// on the way: the thing that closed (a screen, a modal, a list row).
const listed = (d: Fiber[] | null, a: Fiber) => !!d && (d.indexOf(a) >= 0 || (!!a.alternate && d.indexOf(a.alternate) >= 0));
// Wrappers that sit above a screen but are not what the user closed.
const WRAPPER = /^(ActivityView|Activity|Offscreen|Freeze|DelayedFreeze|Suspense|Fragment|View|Screen|MaybeScreen|ScreenContainer|ScreenStack|ScreenStackItem|SceneView|StaticContainer|EnsureSingleNavigator|NavigationProvider|Anonymous|Memo\(.*\)|ForwardRef\(.*\))$/;
// the shallowest navigation route (route.name prop) inside a subtree, breadth first, bounded
const bfs: Fiber[] = [];
function routeBelow(root: Fiber): string | null {
  bfs.length = 0;
  bfs.push(root);
  for (let i = 0; i < bfs.length && i < 600; i++) {
    const f = bfs[i];
    const r = f.memoizedProps && f.memoizedProps.route;
    if (r && typeof r.name === 'string') {
      bfs.length = 0;
      return r.name;
    }
    for (let c = f.child; c; c = c.sibling) bfs.push(c);
  }
  bfs.length = 0;
  return null;
}
function topOfDeletion(f: Fiber): Fiber | string | null {
  let a = f, top = f, named: Fiber | null = null, route: string | null = null, nearRoute: string | null = null;
  for (let i = 0; i < 200 && a; i++) {
    const p = a.return;
    if (!p) return nearRoute; // reached the root: not inside a deletion (hidden by <Activity>, ...): the screen it is on, if any
    const t = a.tag;
    if ((t === 0 || t === 1 || t === 11 || t === 14 || t === 15) && a !== f) {
      top = a;
      const n = nameOf(a);
      if (n && !WRAPPER.test(n)) named = a;
    }
    // a navigation screen (React Navigation, Expo Router): its route name is what the user closed
    const r = a.memoizedProps && a.memoizedProps.route;
    if (r && typeof r.name === 'string') {
      route = r.name;
      if (!nearRoute) nearRoute = r.name;
    }
    // either copy of the parent may hold the list (the other can keep an old one)
    if (listed(p.deletions, a) || (p.alternate && listed(p.alternate.deletions, a))) {
      if (route) return route;
      // a stack card or tab closed: its screen's route is below the deleted root
      const down = routeBelow(a);
      if (down) return down;
      // the deleted part sits inside a navigation screen: name it after that screen
      let u: Fiber | null = p;
      for (let k = 0; k < 80 && u; k++, u = u.return) {
        const ur = u.memoizedProps && u.memoizedProps.route;
        if (ur && typeof ur.name === 'string') return ur.name;
      }
      return named || top;
    }
    a = p;
  }
  return nearRoute; // not found: the screen it is on, else the component's own name
}
const seqArr: (Watch | null)[] = []; // this batch's watches, index = seq - seqBase
let seqBase = 0;
let sp = 0; // stack top (arrays are reused; entries above sp are stale)
function nearest(f: Fiber): number {
  let n = 0;
  while (f && n++ < 200) {
    for (let k = sp - 1; k >= 0; k--)
      if (stackF[k] === f) {
        sp = k + 1;
        return stackS[k];
      }
    f = f.return;
  }
  sp = 0; // a new deleted subtree
  return -1;
}
function cut(depth: number, seq: number) {
  // the cached answer is still valid only if the stack still holds it
  sp = depth > sp || (depth > 0 && stackS[depth - 1] !== seq) ? 0 : depth;
}
function clearStack() {
  for (let k = 0; k < stackF.length; k++) stackF[k] = null; // never keep fibers
  sp = 0;
}
let lastParentDepth = 0;
let lastHostDepth = 0;
let lastHostParent: Fiber = null;
let lastHostSeq = -1;
let lastHostOwner: Fiber | undefined = null;
// Hosts deleted while their component stayed mounted (a re-render dropped
// them): kept weakly on that component until it closes. Capped per component.
const earlyHosts = new WeakMap<object, WeakRef<object>[]>();
let earlyN = 0; // skip the WeakMap lookups until a host was ever recorded early
function ownerOf(f: Fiber): Fiber {
  let n = 0;
  while (f && n++ < 60) {
    if (f.tag === 1 || COMPOSITE(f.tag)) {
      let ok = RET.get(f.type);
      if (ok === undefined) {
        ok = retainable(f) && nameOf(f) !== null;
        if (f.type && (typeof f.type === 'object' || typeof f.type === 'function')) RET.set(f.type, ok);
      }
      if (ok) return f;
    }
    f = f.return;
  }
  return null;
}
let lastParentSeq = -1;
// Off unless the CLI asks (Android native layer): native view tag -> the
// component that rendered it, for deleted host views. A native heap dump knows
// the view's tag but not which component made it.
let tagNames: Map<number, string> | null = null;
// React Native's own wrappers say nothing about where a view came from
const RN_WRAPPER = /^(View|Text|Image|ImageBackground|ScrollView|FlatList|SectionList|VirtualizedList|CellRenderer|Pressable|TouchableOpacity|TouchableHighlight|TouchableWithoutFeedback|TextInput|SafeAreaView|KeyboardAvoidingView|Modal|AnimatedComponent|Animated\(.*\)|.*Provider|.*Context|.*Consumer)$/;
const TAG_LABEL = new WeakMap<object, string | null>(); // component type -> name, null for RN wrappers
function labelOf(f: Fiber): string | null {
  const t = f.type;
  if (!t || typeof t === 'string') return null;
  let v = TAG_LABEL.get(t);
  if (v === undefined) {
    v = nameOf(f);
    if (v && RN_WRAPPER.test(v)) v = null;
    TAG_LABEL.set(t, v);
  }
  return v;
}
const isComp = (t: number) => t === 0 || t === 1 || t === 11 || t === 14 || t === 15;
// per commit (cleared with the unmount phase): never keeps fibers
const tagMemo = new Map<Fiber, string>();
let tagParent: Fiber | null = null;
let tagLabel = '';
function rememberTag(fiber: Fiber, c: any) {
  const t = c && c.nativeTag;
  if (typeof t !== 'number') return;
  const p = fiber.return;
  if (p !== tagParent) {
    // the nearest named component, then the one above it (once per component per commit)
    tagParent = p;
    let F: Fiber | null = null;
    let nm: string | null = null;
    for (let f = p, n = 0; f && n < 60; f = f.return, n++) if (isComp(f.tag) && (nm = labelOf(f))) { F = f; break; }
    if (!F) tagLabel = '';
    else {
      let lab = tagMemo.get(F);
      if (lab === undefined) {
        let up: string | null = null;
        for (let g = F.return, n = 0; g && n < 80; g = g.return, n++) if (isComp(g.tag)) { const u = labelOf(g); if (u && u !== nm) { up = u; break; } }
        lab = up ? up + ' > ' + nm : (nm as string);
        tagMemo.set(F, lab);
      }
      tagLabel = lab;
    }
  }
  if (!tagLabel) return;
  PERF.tags++;
  const m = tagNames!;
  if (m.size >= 8000) m.clear(); // names are a convenience: start over rather than pay per view
  m.set(t, tagLabel);
}

// React DevTools (react-devtools-core 6.x) keys a host by its public instance,
// or by the host itself while no public instance exists yet. RN creates the
// public instance lazily, so a host first seen without one is stored under the
// host and later looked up under the public instance: the delete misses and
// DevTools keeps the closed view and everything its props reach, forever.
// Measured: 1 of 759 closed hosts in React Navigation's example, and every
// "kept by DevTools" path in its snapshots went through this map. Right before
// DevTools handles a commit, a closed host stored under itself gets its public
// instance hidden for the duration of that call, so DevTools' own delete finds
// it; restored right after. Only hosts being deleted are touched.
let hook0: any = null;
const dtUnmounted: any[] = []; // canonicals (with a public instance) deleted in this commit
let dtFixed = 0;
function beforeDevToolsCommit(rendererId: number): any[] | null {
  if (dtUnmounted.length === 0) return null;
  let saved: any[] | null = null;
  try {
    const ri = hook0 && hook0.rendererInterfaces && hook0.rendererInterfaces.get(rendererId);
    if (!ri || typeof ri.getElementIDForHostInstance !== 'function') return null;
    for (let i = 0; i < dtUnmounted.length; i++) {
      const c = dtUnmounted[i];
      const pub = c.publicInstance;
      const f = c.internalInstanceHandle;
      const host = f && f.stateNode;
      if (pub == null || !host || host.canonical !== c) continue;
      if (ri.getElementIDForHostInstance(pub) == null && ri.getElementIDForHostInstance(host) != null) {
        (saved || (saved = [])).push(c, pub);
        c.publicInstance = null;
      }
    }
  } catch {
    // leave DevTools as it is
  }
  dtUnmounted.length = 0;
  return saved;
}
function afterDevToolsCommit(saved: any[] | null) {
  if (!saved) return;
  for (let i = 0; i < saved.length; i += 2) if (saved[i].publicInstance == null) saved[i].publicInstance = saved[i + 1];
  dtFixed += saved.length / 2;
}

function onHostUnmount(fiber: Fiber) {
  const sn = fiber.stateNode;
  if (tagNames) rememberTag(fiber, sn && sn.canonical);
  const c = sn && sn.canonical; // Fabric; Paper keys DevTools by number (no leak)
  // Only a host with a public instance can reach components' closures from
  // DevTools' map (props, event-dispatch parent cache): most hosts stop here.
  if (!c || c.publicInstance == null) return;
  dtUnmounted.push(c);
  const parent = fiber.return;
  if (parent !== lastHostParent) {
    lastHostParent = parent;
    lastHostSeq = sp ? nearest(parent) : -1;
    lastHostDepth = sp;
    lastHostOwner = undefined; // looked up only when needed
  } else if (lastHostSeq >= 0) cut(lastHostDepth, lastHostSeq);
  // Fabric clones the {node, canonical} wrapper on every prop update, and
  // React DevTools may still hold an older clone as a map key. All clones share
  // `canonical`, so that is what we watch. Same commit as its component: linked
  // up in flush, when the batch's watches exist.
  if (lastHostSeq >= 0) {
    // the still-mounted component above this deleted subtree (once per commit)
    if (aboveFor !== stackF[0]) {
      aboveFor = stackF[0];
      above = ownerOf(aboveFor.return);
    }
    hostPend.push(lastHostSeq, c, above);
    return;
  }
  // Deleted before its components: tell every mounted ancestor (the event-
  // dispatch parent cache of its public instance reaches them).
  const owner = lastHostOwner === undefined ? (lastHostOwner = ownerOf(parent)) : lastHostOwner;
  if (!owner) return;
  DBG.early++;
  noteUp(owner, new WeakRef(c));
}
const DBG = { pend: 0, kept: 0, noW: 0, early: 0, noted: 0 };
let aboveFor: Fiber = null;
let above: Fiber = null;
// A host stuck in DevTools' map keeps its ancestors' native elements alive too
// (event-dispatch parent cache), and with them their closures (e.g. ScrollView's
// getScrollResponder). So every mounted ancestor component learns of it and
// checks it when it unmounts later. Rare: only hosts with a public instance.
function noteUp(f: Fiber, ref: WeakRef<object>) {
  let n = 0;
  while (f && n++ < 40) {
    let a = earlyHosts.get(f);
    if (!a) {
      earlyHosts.set(f, (a = []));
      earlyN++;
    } else if (a.length >= 64) {
      a = a.filter(live); // keep the ones still alive (the DevTools-kept kind)
      if (a.length >= 64) a.shift();
      earlyHosts.set(f, a);
    }
    a.push(ref);
    DBG.noted++;
    f = ownerOf(f.return);
  }
}
// Stuck in React DevTools' map (react-devtools-core 6.1.x): DevTools keyed a
// raw wrapper while it had no public instance and later looked it up by the
// public instance, so the delete missed. The key may be an older clone than the
// last wrapper, so the shared canonical is what we watch. Only hosts with a
// public instance count: those reach the components' closures (props and the
// event-dispatch parent cache). Without one we cannot tell DevTools from a real
// leak holding the same host, and a real leak must stay red.
function stuckHost(a: WeakRef<object>[]): number {
  let n = 0;
  for (let i = 0; i < a.length; i++) {
    const c: any = a[i].deref();
    if (c !== undefined && c.publicInstance != null) n++;
  }
  return n;
}

let lastParent: Fiber = null;
let lastType: unknown = null;
let lastOk = false;
let lastParentPath = '';

let lastCommitAt = 0; // wall time of the app's latest React commit (idle = none for a while)
let lastQuickAt = 0;
let idleAlloc = -1, idleAt = 0, busyAt = 0; // idle(): JS allocation between calls
const BUSY_BYTES_PER_S = 48 * 1024;
function onCommit() {
  lastCommitAt = Date.now();
  dtUnmounted.length = 0;
  lastTop = null;
  lastParent = null;
  lastType = null;
  lastHostParent = null;
  lastHostSeq = -1;
  aboveFor = above = null;
  lastHostOwner = null;
  lastParentSeq = -1;
  clearStack();
  if (phaseStart >= 0) {
    const d = now() - phaseStart; // whole unmount phase: React + DevTools + leaktrail
    phaseStart = -1;
    PERF.unmountMs += d;
    if (d > PERF.maxCommitMs) PERF.maxCommitMs = d;
  }
  STATE.pathMemo.clear();
  tagMemo.clear();
  tagParent = null;
  // live: updates queued on closed components become visible at a render
  if (STATE.live && STATE.qWatches.size && !STATE.scanScheduled) {
    STATE.scanScheduled = true;
    realSetTimeout(scan, Math.max(0, 200 - (now() - STATE.lastScan))); // at most 5 scans/s
  }
  if (STATE.pending.length && !STATE.flushScheduled) {
    STATE.flushScheduled = true;
    realSetTimeout(flush, 0); // WeakRef creation happens after the commit, off React's critical path
  }
}

function oldGenCount(): number {
  try {
    return g.HermesInternal?.getInstrumentedStats?.()?.js_gcSpecific?.js_numOGCollections ?? -1;
  } catch {
    return -1;
  }
}

function stat(name: string, path: string, screen = name): PathStat {
  let s = STATE.stats.get(path);
  if (!s) STATE.stats.set(path, (s = { name, path, screen, unmounted: 0, collected: 0, suspect: 0, devtools: 0, active: 0, firstActiveAt: 0, firstSuspectAt: 0, reported: 0 }));
  return s;
}

const liveSamples: number[] = [];
let liveBytes: number | null = null; // allocated bytes seen after the last old-gen GC
let hostAt = 0; // host links of the current batch done so far
const SLICE = 400; // max work items per task
const BUDGET_MS = 0.4; // and at most this long per task (checked every 32 items)
function flush() {
  STATE.flushScheduled = false;
  const t0 = now();
  const gc0 = gcCount();
  const at = Date.now();
  const og = oldGenCount();
  const tA = now();
  const L = STATE.pending;
  const closed = STATE.live ? new Map<string, any>() : null;
  let i = 0;
  let k = 0;
  for (; i < L.length; i += 5) {
    // time-boxed slice: stop after ~0.4 ms and continue in the next task
    if ((++k & 3) === 0 && now() - t0 > BUDGET_MS) break;
    const f = L[i], alt = L[i + 1], parentPath = L[i + 2], st = L[i + 3], pseq: number = L[i + 4];
    const q = f.tag === 1 ? null : firstQueue(st);
    PERF.watched++;
    const name = nameOf(f) || 'Anonymous'; // type survives React's detach
    const short = shortPath(parentPath ? parentPath + ' > ' + name : name);
    const refs = [new WeakRef(f)];
    if (alt) refs.push(new WeakRef(alt));
    // ancestors were noted under whichever of the two fiber objects was current
    const e1 = earlyN ? earlyHosts.get(f) : undefined, e2 = earlyN && alt ? earlyHosts.get(alt) : undefined;
    const early = e1 && e2 ? e1.concat(e2) : e1 || e2 || null;
    const qr = q ? new WeakRef(q) : null;
    const own = qr || (f.tag === 1 && st && typeof st === 'object' ? new WeakRef(st) : null);
    const w: Watch = { id: STATE.nextId++, name, path: short, refs, own, more: f.tag === 1 ? null : moreQueues(st, q), q: qr, qBase: q ? queued(q) : 0, at, og, hosts: early ? early.filter(live) : null, h0: early ? early.length : 0, hp: 0, parent: pseq >= seqBase ? seqArr[pseq - seqBase] || null : null, screen: name, lv: !!closed };
    if (w.parent) w.screen = w.parent.screen;
    else {
      const sq = pendingSeq0 + i / 5;
      while (topAt < topPend.length && topPend[topAt] < sq) topAt += 2;
      if (topPend[topAt] === sq) { const tp = topPend[topAt + 1]; w.screen = (typeof tp === 'string' ? tp : nameOf(tp)) || name; }
    }
    seqArr[pendingSeq0 + i / 5 - seqBase] = w;
    STATE.watches.set(w.id, w);
    if (q && STATE.live) STATE.qWatches.add(w);
    stat(name, short, w.screen).unmounted++;
    const ck = short + '\u0000' + w.screen;
    STATE.closedOn.set(ck, (STATE.closedOn.get(ck) || 0) + 1);
    if (closed) {
      const c = closed.get(short);
      if (c) c.n++;
      else closed.set(short, { name, path: short, screen: w.screen, n: 1 });
    }
  }
  const tB = now();
  if (closed && closed.size) emit({ e: 'closed', t: at, items: [...closed.values()] });
  L.splice(0, i);
  const tC = now();
  pendingSeq0 += i / 5;
  if (L.length) {
    STATE.flushScheduled = true;
    realSetTimeout(flush, 0);
  } else {
    // batch done: attach the recorded hosts to their components, in time-boxed
    // slices too (one screen can delete ~500 hosts; each walks its ancestors)
    let j = hostAt;
    for (; j < hostPend.length; j += 3) {
      if (j > hostAt && now() - t0 > BUDGET_MS) break;
      const w = hostPend[j] >= seqBase ? seqArr[hostPend[j] - seqBase] : null;
      const c = hostPend[j + 1];
      DBG.pend++;
      const ref = new WeakRef(c);
      if (w) {
        (w.hosts || (w.hosts = [])).push(ref);
        w.hp++;
      } else DBG.noW++;
      if (hostPend[j + 2]) {
        DBG.kept++;
        noteUp(hostPend[j + 2], ref); // and the mounted ancestors
      }
    }
    if (j < hostPend.length) {
      hostAt = j; // continue in the next task; the batch stays open until then
      STATE.flushScheduled = true;
      realSetTimeout(flush, 0);
    } else {
    hostAt = 0;
    hostPend.length = 0;
    topPend.length = 0;
    topAt = 0;
    seqArr.length = 0;
    seqBase = pendingSeq0; // the next batch starts here
    }
  }
  const tD = now();
  const gcIn = gcCount() !== gc0;
  const d = now() - t0;
  noteSlice(d, gc0);
  if (d > PERF.maxFlushMs && !gcIn) PERF.flushParts = { stats: +(tA - t0).toFixed(2), items: +(tB - tA).toFixed(2), n: i / 5, emitSplice: +(tC - tB).toFixed(2), hosts: +(tD - tC).toFixed(2), tail: +(now() - tD).toFixed(2), left: L.length / 5, hostLeft: (hostPend.length - hostAt) / 3 };
  PERF.flushes++;
  PERF.flushMs += d;
  // longest step of our own: a GC that ran inside the step is the engine's pause (counted in slicesOver1msWithGC)
  if (d > PERF.maxFlushMs && !gcIn) PERF.maxFlushMs = d;
}

const live = (r: WeakRef<object>) => r.deref() !== undefined;
// Own state decides; the fiber alone (e.g. a shell kept by React DevTools) does not.
const alive = (w: Watch) => (w.own || w.more ? (!!w.own && live(w.own)) || (!!w.more && w.more.some(live)) : w.refs.some(live));

/**
 * Watch mode: after the app's own old-generation GCs, drop collected watches
 * and count survivors as suspects. Cheap: one stats read + WeakRef derefs.
 */
let tickIter: IterableIterator<Watch> | null = null;
const freed = new Map<string, number>();
const freedDt = new Map<string, number>(); // of those, ones the GUI counted as kept by DevTools
// A watch whose component was collected: undo what it counted, and tell the GUI
// (every path that drops a watch goes through here, or the GUI's count drifts).
function dropWatch(w: Watch) {
  const s = stat(w.name, w.path);
  if (w.suspect) s.suspect--;
  if (w.active) s.active--;
  if (w.dtCounted) s.devtools--;
  if (w.upd && w.upd >= 2) STATE.updClosed.set(w.path, (STATE.updClosed.get(w.path) || 0) + w.upd);
  s.collected++;
  STATE.watches.delete(w.id);
  STATE.qWatches.delete(w);
  // only what the GUI was told was closed (closed before live mode: never sent)
  if (STATE.live && w.lv) {
    freed.set(w.path, (freed.get(w.path) || 0) + 1);
    if (w.dtCounted) freedDt.set(w.path, (freedDt.get(w.path) || 0) + 1);
  }
}
function flushFreed() {
  if (!freed.size) return;
  emit({ e: 'freed', t: Date.now(), items: [...freed].map(([path, n]) => ({ path, n, dt: freedDt.get(path) || undefined })) });
  freed.clear();
  freedDt.clear();
}
const kept = new Map<string, number>(); // live: newly found kept-by-DevTools per path
let PROBE: { last: number; max: number; sum: number; on: boolean } | null = null;
let lastOg = -1;
let tickOg = -1;
// Check now: the CLI just ran full GCs over the debugger (on request), so every
// watch is judged now instead of after three of the app's own old-gen GCs
let quickMode = false;
let forcedGc = false;
function tick() {
  const t0 = now();
  const gc0 = gcCount();
  PERF.ticks++;
  if (!tickIter) {
    tickOg = oldGenCount();
    tickIter = STATE.watches.values();
    if (tickOg !== lastOg) {
      if (lastOg >= 0) emit({ e: 'gc', t: Date.now(), og: tickOg, forced: forcedGc || undefined });
      forcedGc = false;
      lastOg = tickOg;
      // heap right after an old-gen GC: what a heap snapshot has to walk (garbage excluded)
      // (smallest of the last 3: a sample can include what the app allocated since)
      try {
        liveSamples.push(g.HermesInternal.getInstrumentedStats().js_allocatedBytes);
        if (liveSamples.length > 3) liveSamples.shift();
        liveBytes = Math.min(...liveSamples);
      } catch {}
    }
  }
  const og = tickOg;
  let n = 0;
  for (let it = tickIter.next(); ; it = tickIter.next()) {
    if (it.done) {
      tickIter = null;
      break;
    }
    if (!quickMode && (++n > SLICE || ((n & 31) === 0 && now() - t0 > BUDGET_MS))) {
      realSetTimeout(tick, 0); // continue in the next task
      const d = now() - t0;
      noteSlice(d, gc0);
      PERF.tickMs += d;
      if (d > PERF.maxTickMs && gcCount() === gc0) PERF.maxTickMs = d;
      return;
    }
    const w = it.value;
    // Three of the app's own old-gen GCs: Hades collects concurrently, so one
    // may have started before the unmount, and objects promoted while the next
    // one marks survive it too (seen on a real app: buttons freed on the third).
    const ripeOg = quickMode || (og >= 0 && og >= w.og + 3);
    // DevTools-kept hosts mark this component and its closed ancestors.
    if (w.hosts && ripeOg) {
      if (stuckHost(w.hosts))
        for (let p: Watch | null = w; p && !p.dt; p = p.parent) {
          p.dt = true;
          if (p.suspect) {
            p.suspect = false; // decided before a late-flushed descendant ripened
            stat(p.name, p.path).suspect--;
          }
        }
      w.hosts = null;
    }
    // Collected already (young-gen GCs run often): drop the watch right away.
    if (!alive(w)) {
      if (w.hosts && stuckHost(w.hosts)) continue; // decide the hosts first (above)
      dropWatch(w);
      continue;
    }
    // 1. No GC needed: an unmounted component that keeps receiving setState is
    //    still wired to a timer/subscription. Two or more updates, because a
    //    one-shot timer or a late fetch legitimately delivers exactly one.
    if (!w.active && w.q) {
      const q = w.q.deref();
      if (q && queued(q) - w.qBase >= 2) markActive(w);
    }
    // 2. Alive after three of the app's own old-gen GCs (see ripeOg).
    if (!ripeOg) continue;
    if (!w.ripe) {
      w.ripe = true; // a whole pass lets every descendant report its hosts first
      continue;
    }
    // A closed ancestor kept by React DevTools keeps its subtree reachable too
    // (its props hold the children's elements and callbacks): watching cannot
    // tell this component from a leak, so it is not red; Confirm decides.
    // Seen on a real app: every component of a closed screen held only by
    // DevTools, the inner ones were flagged because only ancestors were marked.
    if (!w.dt && w.parent) {
      for (let p: Watch | null = w.parent, n = 0; p && n < 64; p = p.parent, n++)
        if (p.dt) {
          w.dt = true;
          if (w.suspect) {
            w.suspect = false;
            stat(w.name, w.path).suspect--;
          }
          break;
        }
    }
    if (w.dt) {
      if (!w.dtCounted) {
        w.dtCounted = true;
        stat(w.name, w.path).devtools++;
        if (STATE.live) kept.set(w.path, (kept.get(w.path) || 0) + 1);
      }
      continue;
    }
    if (!w.suspect) {
      const s = stat(w.name, w.path);
      w.suspect = true;
      s.suspect++;
      if (!s.firstSuspectAt) s.firstSuspectAt = Date.now();
      emit({ e: 'suspect', t: Date.now(), name: w.name, path: w.path, screen: w.screen, closedAt: w.at, suspect: s.suspect, unmounted: s.unmounted, forced: quickMode || undefined });
    }
  }
  if (freed.size) {
    flushFreed();
  }
  if (kept.size) {
    emit({ e: 'devtools', t: Date.now(), items: [...kept].map(([path, n]) => ({ path, n })) });
    kept.clear();
  }
  if (STATE.timeouts.size > 1000) {
    const t = Date.now();
    for (const [id, due] of STATE.timeouts) if (due < t - 1000) STATE.timeouts.delete(id);
  }
  if (STATE.log) {
    for (const s of STATE.stats.values()) {
      const level = Math.max(s.suspect, s.active * 2); // one instance that keeps getting setState is enough
      if (level >= 2 && level > s.reported) {
        s.reported = level;
        // Metro/DevTools console only; never LogBox, never in-app UI.
        console.log(`[leaktrail] suspect: ${s.name} (${s.path}) — ${s.active >= 2 ? s.active + ' unmounted instances still receive setState' : s.suspect + ' of ' + s.unmounted + ' unmounted instances still alive after GC'}.`);
      }
    }
  }
  const d = now() - t0;
  noteSlice(d, gc0);
  PERF.tickMs += d;
  // a Check now pass runs whole, inside the pause it reports; not a background step
  if (d > PERF.maxTickMs && !quickMode && gcCount() === gc0) PERF.maxTickMs = d;
}

function wrapHookMethod(hook: any, key: string, after: (...a: any[]) => void, before?: (a: any) => any, done?: (t: any) => void) {
  let inner = hook[key];
  const wrapped = function (this: any, a: any, b: any, c: any, d: any) {
    let r;
    const t = before ? before(a) : null;
    try {
      r = typeof inner === 'function' ? inner.call(this, a, b, c, d) : undefined;
    } finally {
      if (done) done(t);
    }
    try {
      after(a, b, c, d);
    } catch (e) {
      STATE.enabled = false; // never break React; switch ourselves off instead
    }
    return r;
  };
  Object.defineProperty(hook, key, {
    configurable: true,
    enumerable: true,
    get: () => wrapped,
    set: (v) => {
      inner = v;
    },
  });
}

// JS-driven animations (Animated without the native driver, rAF loops) run
// every frame without a React commit and may allocate little: a GC then would
// show as a stutter. Note the last frame request (one Date.now per call).
let lastRafAt = 0;
function noteAnimationFrames() {
  const raf = g.requestAnimationFrame;
  if (typeof raf !== 'function' || raf.__leaktrail) return;
  const w = function (this: any, cb: any) {
    lastRafAt = Date.now();
    return raf.call(this, cb);
  } as any;
  w.__leaktrail = true;
  g.requestAnimationFrame = w;
}

function enableIntervalRegistry(oneShots = true) {
  if (!g.setInterval.__leaktrail) {
    const si = function (this: any, fn: any, ...rest: any[]) {
      const id = (realSetInterval as any).call(this, fn, ...rest);
      if (typeof fn === 'function') {
        STATE.intervals.set(id, fn); // already strongly held by the timer; no lifetime change
        STATE.intervalAt.set(id, Date.now());
        // where it was created: setInterval calls are rare, a stack is ~tens of µs
        const st = new Error().stack;
        if (st) {
          let cut = 0;
          for (let k = 0; k < 6 && cut >= 0; k++) cut = st.indexOf('\n', cut + 1);
          STATE.intervalStack.set(id, cut > 0 ? st.slice(0, cut) : st);
        }
      }
      return id;
    } as any;
    si.__leaktrail = true;
    const ci = function (this: any, id: any) {
      STATE.intervals.delete(id);
      STATE.intervalAt.delete(id);
      STATE.intervalStack.delete(id);
      return (realClearInterval as any).call(this, id);
    };
    g.setInterval = si;
    g.clearInterval = ci;
  }
  if (!oneShots || g.setTimeout.__leaktrail) return;
  // one-shot timers: remember only when they are due (callbacks untouched, so
  // heap paths stay exactly as the app made them). Used to settle before GC.
  const st = function (this: any, fn: any, ms?: any, ...rest: any[]) {
    const id = (realSetTimeout as any).call(this, fn, ms, ...rest);
    STATE.timeouts.set(id, Date.now() + (Number(ms) || 0));
    return id;
  } as any;
  st.__leaktrail = true;
  const ct = function (this: any, id: any) {
    STATE.timeouts.delete(id);
    return (realClearTimeout as any).call(this, id);
  };
  g.setTimeout = st;
  g.clearTimeout = ct;
}

// Per-call costs measured once, lazily (on the first selfCost() call, i.e.
// when a UI asks): estimates without timing every call in the hot path.
const UNIT = { call: 0, composite: 0, watched: 0, bytesPerWatch: 320, done: false };
function calibrate() {
  if (UNIT.done) return;
  UNIT.done = true;
  const api = g.__leaktrail__;
  const N = 1000; // small: calibration must not itself push the app into a GC
  const host = { tag: 5, type: 'View' };
  const savedPerf = { ...PERF }; // calibration must not show up in the app's own numbers
  const minOf = (f: () => number) => Math.min(f(), f(), f()); // least disturbed run
  const call = minOf(() => {
    const t0 = now();
    for (let i = 0; i < N; i++) onUnmount(host);
    const d = now() - t0;
    phaseStart = -1;
    return d / N;
  });
  const plain = minOf(() => api.bench(N, 1e9).unmountMs / N); // composite, not retainable
  let fullF = Infinity;
  const fullU = minOf(() => {
    const r = api.bench(N, 1); // every one watched
    fullF = Math.min(fullF, r.flushTotalMs / N);
    return r.unmountMs / N;
  });
  Object.assign(PERF, savedPerf);
  UNIT.call = call;
  UNIT.composite = Math.max(0, plain - call);
  UNIT.watched = Math.max(0, fullU - plain) + fullF;
}

export function install() {
  if (g.__leaktrail__) return g.__leaktrail__;
  let hook = g.__REACT_DEVTOOLS_GLOBAL_HOOK__;
  if (!hook) {
    let rid = 0;
    const renderers = new Map();
    hook = g.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
      renderers,
      supportsFiber: true,
      isDisabled: false,
      inject(r: any) {
        renderers.set(++rid, r);
        return rid;
      },
      onCommitFiberRoot() {},
      onCommitFiberUnmount() {},
      onPostCommitFiberRoot() {},
      setStrictMode() {},
      checkDCE() {},
    };
  }
  // repeating timers: remember which are still running (callbacks untouched)
  enableIntervalRegistry(false);
  wrapHookMethod(hook, 'onCommitFiberUnmount', (_rid: number, fiber: Fiber) => onUnmount(fiber));
  hook0 = hook;
  noteAnimationFrames();
  wrapHookMethod(hook, 'onCommitFiberRoot', () => onCommit(), beforeDevToolsCommit, afterDevToolsCommit);
  // Every 5 s, or right after the app's own old-gen GC in live mode
  // (one stats read per second, ~2 µs).
  let beats = 0;
  realSetInterval(() => {
    try {
      if (++beats % 5 === 0 || (STATE.live && !tickIter && oldGenCount() !== lastOg)) tick();
    } catch {
      STATE.enabled = false;
    }
  }, 1000);

  const api = {
    version: '0.1.0-dev.7',
    /**
     * Live mode (GUI): push events to the CLI through the CDP binding
     * `__leaktrail_emit` instead of waiting to be polled. Returns current stats.
     */
    live(on = true) {
      STATE.live = on;
      if (on) {
        STATE.log = false;
        for (const w of STATE.watches.values()) if (w.q && !w.active) STATE.qWatches.add(w);
      } else STATE.qWatches.clear();
      return [...STATE.stats.values()];
    },
    /** Switch to proof mode (test instance only): records live setInterval callbacks. */
    /**
     * Work after close: per component path, setState calls delivered to
     * unmounted instances (React drops them on the floor, but the timer or
     * subscription behind them keeps running), and how many repeating timers
     * are running. Never pauses the app: O(watches), pointer checks only.
     */
    work(start = true) {
      // Starts a pass if none is running and returns the last finished one
      // (pass number grows by one per pass). Slices of <= 0.4 ms, never pauses the app.
      if (start && !workIter) workSlice();
      return { pass: workLast.pass, at: workLast.at, paths: workLast.paths, running: !!workIter, intervals: STATE.intervals.size };
    },
    /** Start (or stop) remembering which component rendered each deleted native view. */
    trackTags(on = true) {
      tagNames = on ? tagNames || new Map() : null;
      return !!tagNames;
    },
    /** Component names for native view tags (only tags deleted while tracking). */
    tagNames(tags: number[]) {
      const out: Record<string, string> = {};
      if (tagNames) for (const t of tags) { const n = tagNames.get(t); if (n) out[t] = n; }
      return out;
    },
    /** Repeating timers still running: ids, creation times, where they were created (stack). */
    intervals() {
      return [...STATE.intervals.keys()].map((id) => ({ id: String(id), at: STATE.intervalAt.get(id) || 0, stack: STATE.intervalStack.get(id) || '' }));
    },
    proof() {
      STATE.mode = 'proof';
      STATE.log = false;
      enableIntervalRegistry();
      return true;
    },
    /**
     * Microbenchmark of leaktrail's own unmount work (no React, no DevTools):
     * n synthetic fibers, `statefulEvery` = every k-th one holds a state hook.
     * Returns ms for the unmount calls and for the deferred flush.
     */
    bench(n = 10000, statefulEvery = 1) {
      // distinct component types per "kind" like a real list: one row type
      const Stateful = function BenchStatefulRow() {};
      const Plain = function BenchRow() {};
      const parent = { tag: 0, type: function BenchList() {}, memoizedState: null, return: null };
      const fibers = Array.from({ length: n }, (_, i) => {
        const st = i % statefulEvery === 0;
        return {
          tag: 0,
          type: st ? Stateful : Plain,
          return: parent,
          alternate: null,
          lanes: 0,
          memoizedState: st ? { queue: { pending: null }, next: null } : { queue: null, next: null },
        };
      });
      const save = STATE.pending;
      const saveLive = STATE.live;
      const saveSeq0 = pendingSeq0;
      const saveHosts = hostPend.splice(0);
      const saveTops = topPend.splice(0), saveTopAt = topAt, saveHostAt = hostAt;
      hostAt = 0;
      topAt = 0;
      const saveArr = seqArr.splice(0);
      const saveBase = seqBase;
      const saveSeqNext = seqNext;
      pendingSeq0 = seqBase = seqNext;
      STATE.live = false; // synthetic fibers are never reported
      STATE.pending = [];
      lastParent = null;
      lastType = null;
      const t0 = now();
      for (const f of fibers) onUnmount(f);
      const t1 = now();
      phaseStart = -1;
      STATE.pathMemo.clear();
      const batch = STATE.pending.length / 5;
      clearStack();
      lastParent = null;
      lastType = null; // never keep the synthetic type (and its fibers) alive
      const before = STATE.nextId;
      const t2 = now();
      let maxSlice = 0;
      while (STATE.pending.length) {
        STATE.flushScheduled = false;
        const s0 = now();
        flush();
        maxSlice = Math.max(maxSlice, now() - s0);
      }
      const t3 = now();
      for (let id = before; id < STATE.nextId; id++) STATE.watches.delete(id);
      STATE.stats.delete('BenchList > BenchStatefulRow');
      STATE.pending = save;
      STATE.live = saveLive;
      pendingSeq0 = saveSeq0;
      seqNext = saveSeqNext; // the app's pending composites keep consecutive numbers
      hostPend.push(...saveHosts);
      topPend.length = 0;
      topPend.push(...saveTops);
      topAt = saveTopAt;
      hostAt = saveHostAt;
      seqArr.length = 0;
      seqArr.push(...saveArr);
      seqBase = saveBase;
      return { n, watched: batch, unmountMs: +(t1 - t0).toFixed(3), flushTotalMs: +(t3 - t2).toFixed(3), flushMaxSliceMs: +maxSlice.toFixed(3) };
    },
    /** A/B measurement only: switch watching off without uninstalling. */
    setEnabled(v: boolean) {
      STATE.enabled = v;
    },
    setLog(v: boolean) {
      STATE.log = v;
    },
    reset() {
      STATE.watches.clear();
      STATE.stats.clear();
      STATE.closedOn.clear();
    },
    perf() {
      return { ...PERF, watches: STATE.watches.size, intervals: STATE.intervals.size };
    },
    perfReset() {
      for (const k of Object.keys(PERF)) if (k !== 'installMs') (PERF as any)[k] = 0;
    },
    /** debug: why a closed component is (not) classified */
    explain(name: string) {
      const out: any[] = [];
      for (const w of STATE.watches.values()) {
        if (w.name !== name) continue;
        const chain: string[] = [];
        for (let p = w.parent; p && chain.length < 12; p = p.parent) chain.push(p.name + (p.dt ? '*' : ''));
        out.push({ id: w.id, h0: w.h0, hp: w.hp, path: w.path, og: w.og, hosts: w.hosts ? w.hosts.length : null, hostsAlive: w.hosts ? stuckHost(w.hosts) : null, dt: !!w.dt, ripe: !!w.ripe, suspect: !!w.suspect, own: !!w.own, ownAlive: !!w.own && live(w.own), more: w.more ? w.more.filter(live).length + '/' + w.more.length : null, chain });
      }
      return out;
    },
    /**
     * F3. Manual watch: "this object should be garbage from now on".
     * From app code, with nothing installed: globalThis.__leaktrail__?.watch(obj, 'what it is').
     * Judged like a component: alive after three of the app's own old-gen GCs is a
     * suspect, and `check` finds the path that holds it.
     */
    watch(obj: object, label = 'watched object') {
      if (obj == null || (typeof obj !== 'object' && typeof obj !== 'function')) return false;
      const name = String(label);
      const p = 'watch() > ' + name;
      const w: Watch = { id: STATE.nextId++, name, path: p, refs: [new WeakRef(obj)], own: null, more: null, q: null, qBase: 0, at: Date.now(), og: oldGenCount(), hosts: null, h0: 0, hp: 0, parent: null, screen: 'watch()' };
      STATE.watches.set(w.id, w);
      stat(name, p, 'watch()').unmounted++;
      return true;
    },
    suspects() {
      return [...STATE.stats.values()].filter((s) => s.suspect > 0 || s.active > 0);
    },
    stats() {
      return [...STATE.stats.values()];
    },
    tick,
    /**
     * Check now (on request): call right after the CLI ran full GCs over the
     * debugger. Judges every watch at once (two passes: hosts first). Returns
     * how many are held and how long it took in the app.
     */
    /**
     * For the CLI's auto check: how long the app has been quiet (no React
     * commit and no JS activity, judged by JS allocation between two calls),
     * and how many components closed since the last check are still waiting
     * to be judged. O(watches); call it every ~0.5 s.
     */
    idle() {
      let waiting = 0;
      for (const w of STATE.watches.values()) if (w.at > lastQuickAt && !w.suspect && !w.dt && !w.active && alive(w)) waiting++;
      // Scrolling and touches run JS without a React commit (measured: no commit
      // while scrolling a list), so commits alone do not say the user is idle.
      // JS allocation does: an idle app allocates ~2-8 KB/s, scrolling 100-900 KB/s.
      const t = Date.now();
      let alloc = -1;
      try {
        alloc = g.HermesInternal?.getInstrumentedStats?.()?.js_totalAllocatedBytes ?? -1;
      } catch {}
      let rate = -1;
      if (alloc >= 0 && idleAlloc >= 0 && t - idleAt <= 5000) {
        rate = ((alloc - idleAlloc) * 1000) / Math.max(1, t - idleAt);
        if (rate > BUSY_BYTES_PER_S) busyAt = t; // activity somewhere in the window: count it as now
      } else busyAt = t; // no recent sample to compare with: not known to be quiet yet
      idleAlloc = alloc;
      idleAt = t;
      return {
        sinceCommitMs: lastCommitAt ? t - lastCommitAt : -1,
        quietMs: t - Math.max(lastCommitAt, busyAt, lastRafAt), // no commit, JS activity or animation frame for this long
        allocKBps: rate < 0 ? null : Math.round(rate / 1024),
        sinceFrameMs: lastRafAt ? t - lastRafAt : -1,
        waiting,
        devToolsKeysFixed: dtFixed,
      };
    },
    quick() {
      lastQuickAt = Date.now();
      const t0 = now();
      forcedGc = true;
      quickMode = true;
      try {
        tickIter = null;
        tick();
        tickIter = null;
        tick();
      } finally {
        quickMode = false;
      }
      let held = 0;
      for (const w of STATE.watches.values()) if (w.suspect) held++;
      return { ms: +(now() - t0).toFixed(2), held, watching: STATE.watches.size };
    },
    /**
     * Confirm only: measures how long the JS thread is blocked (heap snapshot,
     * forced GCs) with a 20 ms timer chain. pauseProbe(true) starts, (false)
     * stops and returns the longest block and the sum of blocks over 20 ms.
     */
    pauseProbe(on = true) {
      if (on) {
        const p = (PROBE = { last: now(), max: 0, sum: 0, on: true });
        const f = () => {
          if (!p.on) return;
          const t = now(), gap = t - p.last - 20;
          if (gap > p.max) p.max = gap;
          if (gap > 0) p.sum += gap;
          p.last = t;
          realSetTimeout(f, 20);
        };
        realSetTimeout(f, 20);
        return 1;
      }
      const p = PROBE;
      if (!p) return null;
      p.on = false;
      PROBE = null;
      const gap = now() - p.last - 20; // a block whose timer has not fired yet
      if (gap > p.max) p.max = gap;
      if (gap > 0) p.sum += gap;
      return { maxBlockMs: Math.round(p.max), blockedMs: Math.round(p.sum) };
    },
    /** Proof instance: how many watched components are alive, and when the
     * latest one-shot timer (due within `withinMs`) fires. Used to settle. */
    settleInfo(withinMs = 3000) {
      let aliveN = 0;
      for (const w of STATE.watches.values()) if (alive(w)) aliveN++;
      const t = Date.now();
      let dueIn = 0;
      for (const [id, due] of STATE.timeouts) {
        if (due < t - 1000) STATE.timeouts.delete(id);
        else if (due - t <= withinMs) dueIn = Math.max(dueIn, due - t);
      }
      return { alive: aliveN, dueIn };
    },
    /** What leaktrail itself costs this app (for the GUI's "cost" line). */
    selfCost() {
      calibrate();
      const unmountMs = PERF.unmountCalls * UNIT.call + PERF.compositeCalls * UNIT.composite + PERF.watched * UNIT.watched;
      return {
        installMs: +PERF.installMs.toFixed(2),
        heapBytes: liveBytes, // after the last old-gen GC; null until one ran
        flushParts: PERF.flushParts,
        unmountMsTotal: +unmountMs.toFixed(2),
        unmountCalls: PERF.unmountCalls,
        tagsNamed: PERF.tags,
        watched: PERF.watched,
        flushMsTotal: +PERF.flushMs.toFixed(2),
        flushMaxSliceMs: +PERF.maxFlushMs.toFixed(3),
        tickMsTotal: +PERF.tickMs.toFixed(2),
        scanMsTotal: +PERF.scanMs.toFixed(2),
        workMsTotal: +PERF.workMs.toFixed(2),
        tickMaxSliceMs: +PERF.maxTickMs.toFixed(3),
        slicesOver1ms: PERF.slowSlices,
        slicesOver1msWithGC: PERF.slowSlicesWithGC,
        watchesHeld: STATE.watches.size,
        heapBytesEstimate: STATE.watches.size * UNIT.bytesPerWatch + STATE.stats.size * 200,
        forcedGCs: 0,
        snapshots: 0,
        unitsNs: { call: +(UNIT.call * 1e6).toFixed(0), composite: +(UNIT.composite * 1e6).toFixed(0), watched: +(UNIT.watched * 1e6).toFixed(0) },
      };
    },
    dbg() {
      return DBG;
    },
    collect() {
      const targets: object[] = [];
      const meta: { id: number; name: string; path: string; ageMs: number; closed: number; screen: string; closedOnScreen: number }[] = [];
      const t = Date.now();
      for (const w of STATE.watches.values()) {
        let any = false;
        for (const r of w.refs) {
          const o = r.deref();
          if (o) {
            targets.push(o);
            // closed: how many instances of this component were unmounted so far
            meta.push({ id: w.id, name: w.name, path: w.path, ageMs: t - w.at, closed: STATE.stats.get(w.path)?.unmounted ?? 0, screen: w.screen, closedOnScreen: STATE.closedOn.get(w.path + '\u0000' + w.screen) ?? 0 });
            any = true;
          }
        }
        // Confirm's two GCs free most of what was waiting: count it like a tick
        // would (before this, a Confirm left the GUI's line high: 429 shown, 32 real)
        if (!any) dropWatch(w);
      }
      flushFreed();
      const tools: any[] = [];
      const d = Object.getOwnPropertyDescriptor(g, '__REACT_DEVTOOLS_GLOBAL_HOOK__');
      if (d?.get) tools.push(d.get);
      if (d?.set) tools.push(d.set);
      const h = g.__REACT_DEVTOOLS_GLOBAL_HOOK__;
      if (h) {
        tools.push(h);
        h.rendererInterfaces?.forEach?.((ri: any) => tools.push(ri));
      }
      if (g.__FUSEBOX_REACT_DEVTOOLS_DISPATCHER__) tools.push(g.__FUSEBOX_REACT_DEVTOOLS_DISPATCHER__);
      g.__lt_probe = targets;
      g.__lt_tools = tools;
      g.__lt_timers = [...STATE.intervals.values()];
      return meta;
    },
    release() {
      g.__lt_probe = g.__lt_tools = g.__lt_timers = undefined;
    },
  };
  g.__leaktrail__ = api;
  PERF.installMs = now() - installStart;
  return api;
}
