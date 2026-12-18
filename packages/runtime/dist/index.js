"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.install = install;
const g = globalThis;
const realSetTimeout = g.setTimeout;
const realSetInterval = g.setInterval;
const realClearInterval = g.clearInterval;
const realClearTimeout = g.clearTimeout;
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
const installStart = now();
const STATE = {
    enabled: true,
    mode: 'watch',
    nextId: 1,
    pending: [],
    flushScheduled: false,
    watches: new Map(),
    stats: new Map(),
    closedOn: new Map(),
    pathMemo: new Map(),
    intervals: new Map(),
    intervalAt: new Map(),
    intervalStack: new Map(),
    updClosed: new Map(),
    timeouts: new Map(),
    log: true,
    live: false,
    outbox: [],
    outScheduled: false,
    qWatches: new Set(),
    scanScheduled: false,
    lastScan: 0,
};
const BINDING = '__leaktrail_emit';
function emit(ev) {
    if (!STATE.live)
        return;
    STATE.outbox.push(ev);
    if (STATE.outScheduled)
        return;
    STATE.outScheduled = true;
    realSetTimeout(sendOut, 0);
}
function sendOut() {
    STATE.outScheduled = false;
    const out = STATE.outbox;
    STATE.outbox = [];
    const b = g[BINDING];
    if (typeof b === 'function' && out.length) {
        try {
            b(JSON.stringify(out));
        }
        catch { }
    }
}
function markActive(w) {
    w.active = true;
    STATE.qWatches.delete(w);
    const s = stat(w.name, w.path);
    s.active++;
    if (!s.firstActiveAt)
        s.firstActiveAt = Date.now();
    emit({ e: 'active', t: Date.now(), name: w.name, path: w.path, screen: w.screen, closedAt: w.at, active: s.active, unmounted: s.unmounted });
}
let scanIter = null;
function scan() {
    STATE.scanScheduled = false;
    STATE.lastScan = now();
    const t0 = now();
    const gc0 = gcCount();
    if (!scanIter)
        scanIter = STATE.qWatches.values();
    let n = 0;
    for (let it = scanIter.next();; it = scanIter.next()) {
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
        if (!q)
            STATE.qWatches.delete(w);
        else if (queued(q) - w.qBase >= 2)
            markActive(w);
    }
    const d = now() - t0;
    noteSlice(d, gc0);
    PERF.scanMs += d;
}
const PERF = {
    flushParts: null,
    unmountCalls: 0,
    compositeCalls: 0,
    watched: 0,
    unmountMs: 0,
    tags: 0,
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
    slowSlices: 0,
    slowSlicesWithGC: 0,
};
const gcCount = () => {
    var _a, _b, _c, _d;
    try {
        return (_d = (_c = (_b = (_a = g.HermesInternal) === null || _a === void 0 ? void 0 : _a.getInstrumentedStats) === null || _b === void 0 ? void 0 : _b.call(_a)) === null || _c === void 0 ? void 0 : _c.js_numGCs) !== null && _d !== void 0 ? _d : -1;
    }
    catch {
        return -1;
    }
};
function noteSlice(d, gc0) {
    if (d <= 1)
        return;
    PERF.slowSlices++;
    if (gcCount() !== gc0)
        PERF.slowSlicesWithGC++;
}
const COMPOSITE = (tag) => tag === 0 || tag === 11 || tag === 15;
function nameOf(f) {
    const t = f === null || f === void 0 ? void 0 : f.type;
    if (!t || typeof t === 'string')
        return null;
    if (typeof t === 'function')
        return t.displayName || t.name || null;
    if (typeof t === 'object') {
        if (t.displayName)
            return t.displayName;
        const inner = t.render || t.type;
        if (inner)
            return inner.displayName || inner.name || null;
    }
    return null;
}
const RET = new WeakMap();
function moreQueues(hooks, first) {
    let out = null;
    let h = hooks;
    let n = 0;
    while (h && n++ < 200) {
        const q = h.queue;
        if (q != null && typeof q === 'object' && q !== first)
            (out || (out = [])).push(new WeakRef(q));
        h = h.next;
    }
    return out;
}
function firstQueue(hooks) {
    let h = hooks;
    let n = 0;
    while (h && n++ < 200) {
        if (h.queue != null && typeof h.queue === 'object' && 'pending' in h.queue)
            return h.queue;
        h = h.next;
    }
    return null;
}
function queued(q) {
    const last = q === null || q === void 0 ? void 0 : q.pending;
    if (!last)
        return 0;
    let n = 1;
    for (let u = last.next; u && u !== last && n < 64; u = u.next)
        n++;
    return n;
}
const hasPending = (q) => q != null && typeof q === 'object' && 'pending' in q;
function countNew(q, last, cap) {
    const p = q.pending;
    if (!p || p === last)
        return [0, last];
    let n = 0;
    let u = last ? last.next : p.next;
    for (; u && n < cap; u = u.next) {
        n++;
        if (u === p)
            return [n, p];
    }
    return [n, u ? u : p];
}
function countSlot(w, i, ref, cap) {
    const q = ref && ref.deref();
    if (!hasPending(q) || !q.pending)
        return 0;
    const lastRef = w.ul[i];
    const prev = lastRef ? lastRef.deref() || null : null;
    if (q.pending === prev)
        return 0;
    const [n, last] = countNew(q, prev, cap);
    if (!n)
        return 0;
    const base = i === 0 && !lastRef ? Math.min(w.qBase, n) : 0;
    w.ul[i] = last ? new WeakRef(last) : null;
    return n - base;
}
function countWork(w, cap) {
    if (!w.q && !w.more)
        return 0;
    if (!w.ul) {
        w.ul = new Array((w.q ? 1 : 0) + (w.more ? w.more.length : 0)).fill(null);
        w.upd = 0;
    }
    let added = 0;
    let i = 0;
    if (w.q)
        added += countSlot(w, i++, w.q, cap);
    if (w.more)
        for (let k = 0; k < w.more.length; k++)
            added += countSlot(w, i++, w.more[k], cap);
    w.upd += added;
    return added;
}
let workIter = null;
let workAcc = new Map();
let workT = 0;
let workLast = { pass: 0, at: 0, paths: [] };
function workSlice() {
    const t0 = now();
    const gc0 = gcCount();
    if (!workIter) {
        workIter = STATE.watches.values();
        workAcc = new Map();
        workT = Date.now();
    }
    let n = 0;
    for (let it = workIter.next();; it = workIter.next()) {
        if (it.done)
            break;
        if ((++n & 31) === 0 && now() - t0 > BUDGET_MS) {
            realSetTimeout(workSlice, 0);
            const d = now() - t0;
            noteSlice(d, gc0);
            PERF.workMs += d;
            return;
        }
        const w = it.value;
        if (!w.q && !w.more)
            continue;
        countWork(w, 5000);
        if (!w.upd || w.upd < 2)
            continue;
        let r = workAcc.get(w.path);
        if (!r)
            workAcc.set(w.path, (r = { name: w.name, path: w.path, screen: w.screen, updates: 0, perMin: 0, receiving: 0, closedAt: w.at }));
        r.updates += w.upd;
        r.receiving++;
        r.perMin += w.upd / Math.max(1 / 60, (workT - w.at) / 60000);
        if (w.at < r.closedAt)
            r.closedAt = w.at;
    }
    workIter = null;
    for (const [path, k] of STATE.updClosed) {
        const r = workAcc.get(path);
        if (r)
            r.updates += k;
        else {
            const st = STATE.stats.get(path);
            workAcc.set(path, { name: st ? st.name : path, path, screen: st ? st.screen : '', updates: k, perMin: 0, receiving: 0, closedAt: 0 });
        }
    }
    for (const r of workAcc.values())
        r.perMin = Math.round(r.perMin);
    workLast = { pass: workLast.pass + 1, at: workT, paths: [...workAcc.values()] };
    const d = now() - t0;
    noteSlice(d, gc0);
    PERF.workMs += d;
}
function retainable(f) {
    const tag = f.tag;
    if (tag === 1)
        return true;
    if (!COMPOSITE(tag))
        return false;
    let h = f.memoizedState;
    let n = 0;
    while (h && n++ < 200) {
        if (h.queue != null)
            return true;
        h = h.next;
    }
    return false;
}
function pathOf(f) {
    if (!f)
        return '';
    const memo = STATE.pathMemo.get(f);
    if (memo !== undefined)
        return memo;
    const parent = pathOf(f.return);
    const isComp = f.tag === 1 || f.tag === 0 || f.tag === 11 || f.tag === 15;
    const n = isComp ? nameOf(f) : null;
    const p = n ? (parent ? parent + ' > ' + n : n) : parent;
    STATE.pathMemo.set(f, p);
    return p;
}
let phaseStart = -1;
const shortCache = new Map();
function shortPath(p) {
    let r = shortCache.get(p);
    if (r === undefined) {
        r = p.split(' > ').slice(-5).join(' > ');
        if (shortCache.size > 5000)
            shortCache.clear();
        shortCache.set(p, r);
    }
    return r;
}
function onUnmount(fiber) {
    if (phaseStart < 0)
        phaseStart = now();
    PERF.unmountCalls++;
    if (!STATE.enabled)
        return;
    const tag = fiber.tag;
    if (tag === 5)
        return onHostUnmount(fiber);
    if (tag !== 0 && tag !== 1 && tag !== 11 && tag !== 15)
        return;
    PERF.compositeCalls++;
    const type = fiber.type;
    let ok;
    if (type === lastType)
        ok = lastOk;
    else {
        ok = RET.get(type);
        if (ok === undefined) {
            ok = retainable(fiber) && nameOf(fiber) !== null;
            if (type && (typeof type === 'object' || typeof type === 'function'))
                RET.set(type, ok);
        }
        lastType = type;
        lastOk = ok;
    }
    if (!ok)
        return;
    const parent = fiber.return;
    if (parent !== lastParent) {
        lastParent = parent;
        lastParentPath = pathOf(parent);
        lastParentSeq = nearest(parent);
        lastParentDepth = sp;
        lastTop = lastParentSeq < 0 ? topOfDeletion(fiber) : null;
    }
    else
        sp = lastParentDepth > sp || (lastParentDepth > 0 && stackS[lastParentDepth - 1] !== lastParentSeq) ? 0 : lastParentDepth;
    const seq = seqNext++;
    if (lastParentSeq < 0 && lastTop)
        topPend.push(seq, lastTop);
    stackF[sp] = fiber;
    stackS[sp++] = seq;
    STATE.pending.push(fiber, fiber.alternate, lastParentPath, tag === 1 ? fiber.stateNode : fiber.memoizedState, lastParentSeq);
}
const stackF = [];
const stackS = [];
let seqNext = 0;
let pendingSeq0 = 0;
const hostPend = [];
const topPend = [];
let topAt = 0;
let lastTop = null;
const listed = (d, a) => !!d && (d.indexOf(a) >= 0 || (!!a.alternate && d.indexOf(a.alternate) >= 0));
const WRAPPER = /^(ActivityView|Activity|Offscreen|Freeze|DelayedFreeze|Suspense|Fragment|View|Screen|MaybeScreen|ScreenContainer|ScreenStack|ScreenStackItem|SceneView|StaticContainer|EnsureSingleNavigator|NavigationProvider|Anonymous|Memo\(.*\)|ForwardRef\(.*\))$/;
const bfs = [];
function routeBelow(root) {
    bfs.length = 0;
    bfs.push(root);
    for (let i = 0; i < bfs.length && i < 600; i++) {
        const f = bfs[i];
        const r = f.memoizedProps && f.memoizedProps.route;
        if (r && typeof r.name === 'string') {
            bfs.length = 0;
            return r.name;
        }
        for (let c = f.child; c; c = c.sibling)
            bfs.push(c);
    }
    bfs.length = 0;
    return null;
}
function topOfDeletion(f) {
    let a = f, top = f, named = null, route = null, nearRoute = null;
    for (let i = 0; i < 200 && a; i++) {
        const p = a.return;
        if (!p)
            return nearRoute;
        const t = a.tag;
        if ((t === 0 || t === 1 || t === 11 || t === 14 || t === 15) && a !== f) {
            top = a;
            const n = nameOf(a);
            if (n && !WRAPPER.test(n))
                named = a;
        }
        const r = a.memoizedProps && a.memoizedProps.route;
        if (r && typeof r.name === 'string') {
            route = r.name;
            if (!nearRoute)
                nearRoute = r.name;
        }
        if (listed(p.deletions, a) || (p.alternate && listed(p.alternate.deletions, a))) {
            if (route)
                return route;
            const down = routeBelow(a);
            if (down)
                return down;
            let u = p;
            for (let k = 0; k < 80 && u; k++, u = u.return) {
                const ur = u.memoizedProps && u.memoizedProps.route;
                if (ur && typeof ur.name === 'string')
                    return ur.name;
            }
            return named || top;
        }
        a = p;
    }
    return nearRoute;
}
const seqArr = [];
let seqBase = 0;
let sp = 0;
function nearest(f) {
    let n = 0;
    while (f && n++ < 200) {
        for (let k = sp - 1; k >= 0; k--)
            if (stackF[k] === f) {
                sp = k + 1;
                return stackS[k];
            }
        f = f.return;
    }
    sp = 0;
    return -1;
}
function cut(depth, seq) {
    sp = depth > sp || (depth > 0 && stackS[depth - 1] !== seq) ? 0 : depth;
}
function clearStack() {
    for (let k = 0; k < stackF.length; k++)
        stackF[k] = null;
    sp = 0;
}
let lastParentDepth = 0;
let lastHostDepth = 0;
let lastHostParent = null;
let lastHostSeq = -1;
let lastHostOwner = null;
const earlyHosts = new WeakMap();
let earlyN = 0;
function ownerOf(f) {
    let n = 0;
    while (f && n++ < 60) {
        if (f.tag === 1 || COMPOSITE(f.tag)) {
            let ok = RET.get(f.type);
            if (ok === undefined) {
                ok = retainable(f) && nameOf(f) !== null;
                if (f.type && (typeof f.type === 'object' || typeof f.type === 'function'))
                    RET.set(f.type, ok);
            }
            if (ok)
                return f;
        }
        f = f.return;
    }
    return null;
}
let lastParentSeq = -1;
let tagNames = null;
const RN_WRAPPER = /^(View|Text|Image|ImageBackground|ScrollView|FlatList|SectionList|VirtualizedList|CellRenderer|Pressable|TouchableOpacity|TouchableHighlight|TouchableWithoutFeedback|TextInput|SafeAreaView|KeyboardAvoidingView|Modal|AnimatedComponent|Animated\(.*\)|.*Provider|.*Context|.*Consumer)$/;
const TAG_LABEL = new WeakMap();
function labelOf(f) {
    const t = f.type;
    if (!t || typeof t === 'string')
        return null;
    let v = TAG_LABEL.get(t);
    if (v === undefined) {
        v = nameOf(f);
        if (v && RN_WRAPPER.test(v))
            v = null;
        TAG_LABEL.set(t, v);
    }
    return v;
}
const isComp = (t) => t === 0 || t === 1 || t === 11 || t === 14 || t === 15;
const tagMemo = new Map();
let tagParent = null;
let tagLabel = '';
function rememberTag(fiber, c) {
    const t = c && c.nativeTag;
    if (typeof t !== 'number')
        return;
    const p = fiber.return;
    if (p !== tagParent) {
        tagParent = p;
        let F = null;
        let nm = null;
        for (let f = p, n = 0; f && n < 60; f = f.return, n++)
            if (isComp(f.tag) && (nm = labelOf(f))) {
                F = f;
                break;
            }
        if (!F)
            tagLabel = '';
        else {
            let lab = tagMemo.get(F);
            if (lab === undefined) {
                let up = null;
                for (let g = F.return, n = 0; g && n < 80; g = g.return, n++)
                    if (isComp(g.tag)) {
                        const u = labelOf(g);
                        if (u && u !== nm) {
                            up = u;
                            break;
                        }
                    }
                lab = up ? up + ' > ' + nm : nm;
                tagMemo.set(F, lab);
            }
            tagLabel = lab;
        }
    }
    if (!tagLabel)
        return;
    PERF.tags++;
    const m = tagNames;
    if (m.size >= 8000)
        m.clear();
    m.set(t, tagLabel);
}
let hook0 = null;
const dtUnmounted = [];
let dtFixed = 0;
function beforeDevToolsCommit(rendererId) {
    if (dtUnmounted.length === 0)
        return null;
    let saved = null;
    try {
        const ri = hook0 && hook0.rendererInterfaces && hook0.rendererInterfaces.get(rendererId);
        if (!ri || typeof ri.getElementIDForHostInstance !== 'function')
            return null;
        for (let i = 0; i < dtUnmounted.length; i++) {
            const c = dtUnmounted[i];
            const pub = c.publicInstance;
            const f = c.internalInstanceHandle;
            const host = f && f.stateNode;
            if (pub == null || !host || host.canonical !== c)
                continue;
            if (ri.getElementIDForHostInstance(pub) == null && ri.getElementIDForHostInstance(host) != null) {
                (saved || (saved = [])).push(c, pub);
                c.publicInstance = null;
            }
        }
    }
    catch {
    }
    dtUnmounted.length = 0;
    return saved;
}
function afterDevToolsCommit(saved) {
    if (!saved)
        return;
    for (let i = 0; i < saved.length; i += 2)
        if (saved[i].publicInstance == null)
            saved[i].publicInstance = saved[i + 1];
    dtFixed += saved.length / 2;
}
function onHostUnmount(fiber) {
    const sn = fiber.stateNode;
    if (tagNames)
        rememberTag(fiber, sn && sn.canonical);
    const c = sn && sn.canonical;
    if (!c || c.publicInstance == null)
        return;
    dtUnmounted.push(c);
    const parent = fiber.return;
    if (parent !== lastHostParent) {
        lastHostParent = parent;
        lastHostSeq = sp ? nearest(parent) : -1;
        lastHostDepth = sp;
        lastHostOwner = undefined;
    }
    else if (lastHostSeq >= 0)
        cut(lastHostDepth, lastHostSeq);
    if (lastHostSeq >= 0) {
        if (aboveFor !== stackF[0]) {
            aboveFor = stackF[0];
            above = ownerOf(aboveFor.return);
        }
        hostPend.push(lastHostSeq, c, above);
        return;
    }
    const owner = lastHostOwner === undefined ? (lastHostOwner = ownerOf(parent)) : lastHostOwner;
    if (!owner)
        return;
    DBG.early++;
    noteUp(owner, new WeakRef(c));
}
const DBG = { pend: 0, kept: 0, noW: 0, early: 0, noted: 0 };
let aboveFor = null;
let above = null;
function noteUp(f, ref) {
    let n = 0;
    while (f && n++ < 40) {
        let a = earlyHosts.get(f);
        if (!a) {
            earlyHosts.set(f, (a = []));
            earlyN++;
        }
        else if (a.length >= 64) {
            a = a.filter(live);
            if (a.length >= 64)
                a.shift();
            earlyHosts.set(f, a);
        }
        a.push(ref);
        DBG.noted++;
        f = ownerOf(f.return);
    }
}
function stuckHost(a) {
    let n = 0;
    for (let i = 0; i < a.length; i++) {
        const c = a[i].deref();
        if (c !== undefined && c.publicInstance != null)
            n++;
    }
    return n;
}
let lastParent = null;
let lastType = null;
let lastOk = false;
let lastParentPath = '';
let lastCommitAt = 0;
let lastQuickAt = 0;
let idleAlloc = -1, idleAt = 0, busyAt = 0;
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
        const d = now() - phaseStart;
        phaseStart = -1;
        PERF.unmountMs += d;
        if (d > PERF.maxCommitMs)
            PERF.maxCommitMs = d;
    }
    STATE.pathMemo.clear();
    tagMemo.clear();
    tagParent = null;
    if (STATE.live && STATE.qWatches.size && !STATE.scanScheduled) {
        STATE.scanScheduled = true;
        realSetTimeout(scan, Math.max(0, 200 - (now() - STATE.lastScan)));
    }
    if (STATE.pending.length && !STATE.flushScheduled) {
        STATE.flushScheduled = true;
        realSetTimeout(flush, 0);
    }
}
function oldGenCount() {
    var _a, _b, _c, _d, _e;
    try {
        return (_e = (_d = (_c = (_b = (_a = g.HermesInternal) === null || _a === void 0 ? void 0 : _a.getInstrumentedStats) === null || _b === void 0 ? void 0 : _b.call(_a)) === null || _c === void 0 ? void 0 : _c.js_gcSpecific) === null || _d === void 0 ? void 0 : _d.js_numOGCollections) !== null && _e !== void 0 ? _e : -1;
    }
    catch {
        return -1;
    }
}
function stat(name, path, screen = name) {
    let s = STATE.stats.get(path);
    if (!s)
        STATE.stats.set(path, (s = { name, path, screen, unmounted: 0, collected: 0, suspect: 0, devtools: 0, active: 0, firstActiveAt: 0, firstSuspectAt: 0, reported: 0 }));
    return s;
}
const liveSamples = [];
let liveBytes = null;
let hostAt = 0;
const SLICE = 400;
const BUDGET_MS = 0.4;
function flush() {
    STATE.flushScheduled = false;
    const t0 = now();
    const gc0 = gcCount();
    const at = Date.now();
    const og = oldGenCount();
    const tA = now();
    const L = STATE.pending;
    const closed = STATE.live ? new Map() : null;
    let i = 0;
    let k = 0;
    for (; i < L.length; i += 5) {
        if ((++k & 3) === 0 && now() - t0 > BUDGET_MS)
            break;
        const f = L[i], alt = L[i + 1], parentPath = L[i + 2], st = L[i + 3], pseq = L[i + 4];
        const q = f.tag === 1 ? null : firstQueue(st);
        PERF.watched++;
        const name = nameOf(f) || 'Anonymous';
        const short = shortPath(parentPath ? parentPath + ' > ' + name : name);
        const refs = [new WeakRef(f)];
        if (alt)
            refs.push(new WeakRef(alt));
        const e1 = earlyN ? earlyHosts.get(f) : undefined, e2 = earlyN && alt ? earlyHosts.get(alt) : undefined;
        const early = e1 && e2 ? e1.concat(e2) : e1 || e2 || null;
        const qr = q ? new WeakRef(q) : null;
        const own = qr || (f.tag === 1 && st && typeof st === 'object' ? new WeakRef(st) : null);
        const w = { id: STATE.nextId++, name, path: short, refs, own, more: f.tag === 1 ? null : moreQueues(st, q), q: qr, qBase: q ? queued(q) : 0, at, og, hosts: early ? early.filter(live) : null, h0: early ? early.length : 0, hp: 0, parent: pseq >= seqBase ? seqArr[pseq - seqBase] || null : null, screen: name, lv: !!closed };
        if (w.parent)
            w.screen = w.parent.screen;
        else {
            const sq = pendingSeq0 + i / 5;
            while (topAt < topPend.length && topPend[topAt] < sq)
                topAt += 2;
            if (topPend[topAt] === sq) {
                const tp = topPend[topAt + 1];
                w.screen = (typeof tp === 'string' ? tp : nameOf(tp)) || name;
            }
        }
        seqArr[pendingSeq0 + i / 5 - seqBase] = w;
        STATE.watches.set(w.id, w);
        if (q && STATE.live)
            STATE.qWatches.add(w);
        stat(name, short, w.screen).unmounted++;
        const ck = short + '\u0000' + w.screen;
        STATE.closedOn.set(ck, (STATE.closedOn.get(ck) || 0) + 1);
        if (closed) {
            const c = closed.get(short);
            if (c)
                c.n++;
            else
                closed.set(short, { name, path: short, screen: w.screen, n: 1 });
        }
    }
    const tB = now();
    if (closed && closed.size)
        emit({ e: 'closed', t: at, items: [...closed.values()] });
    L.splice(0, i);
    const tC = now();
    pendingSeq0 += i / 5;
    if (L.length) {
        STATE.flushScheduled = true;
        realSetTimeout(flush, 0);
    }
    else {
        let j = hostAt;
        for (; j < hostPend.length; j += 3) {
            if (j > hostAt && now() - t0 > BUDGET_MS)
                break;
            const w = hostPend[j] >= seqBase ? seqArr[hostPend[j] - seqBase] : null;
            const c = hostPend[j + 1];
            DBG.pend++;
            const ref = new WeakRef(c);
            if (w) {
                (w.hosts || (w.hosts = [])).push(ref);
                w.hp++;
            }
            else
                DBG.noW++;
            if (hostPend[j + 2]) {
                DBG.kept++;
                noteUp(hostPend[j + 2], ref);
            }
        }
        if (j < hostPend.length) {
            hostAt = j;
            STATE.flushScheduled = true;
            realSetTimeout(flush, 0);
        }
        else {
            hostAt = 0;
            hostPend.length = 0;
            topPend.length = 0;
            topAt = 0;
            seqArr.length = 0;
            seqBase = pendingSeq0;
        }
    }
    const tD = now();
    const gcIn = gcCount() !== gc0;
    const d = now() - t0;
    noteSlice(d, gc0);
    if (d > PERF.maxFlushMs && !gcIn)
        PERF.flushParts = { stats: +(tA - t0).toFixed(2), items: +(tB - tA).toFixed(2), n: i / 5, emitSplice: +(tC - tB).toFixed(2), hosts: +(tD - tC).toFixed(2), tail: +(now() - tD).toFixed(2), left: L.length / 5, hostLeft: (hostPend.length - hostAt) / 3 };
    PERF.flushes++;
    PERF.flushMs += d;
    if (d > PERF.maxFlushMs && !gcIn)
        PERF.maxFlushMs = d;
}
const live = (r) => r.deref() !== undefined;
const alive = (w) => (w.own || w.more ? (!!w.own && live(w.own)) || (!!w.more && w.more.some(live)) : w.refs.some(live));
let tickIter = null;
const freed = new Map();
const freedDt = new Map();
function dropWatch(w) {
    const s = stat(w.name, w.path);
    if (w.suspect)
        s.suspect--;
    if (w.active)
        s.active--;
    if (w.dtCounted)
        s.devtools--;
    if (w.upd && w.upd >= 2)
        STATE.updClosed.set(w.path, (STATE.updClosed.get(w.path) || 0) + w.upd);
    s.collected++;
    STATE.watches.delete(w.id);
    STATE.qWatches.delete(w);
    if (STATE.live && w.lv) {
        freed.set(w.path, (freed.get(w.path) || 0) + 1);
        if (w.dtCounted)
            freedDt.set(w.path, (freedDt.get(w.path) || 0) + 1);
    }
}
function flushFreed() {
    if (!freed.size)
        return;
    emit({ e: 'freed', t: Date.now(), items: [...freed].map(([path, n]) => ({ path, n, dt: freedDt.get(path) || undefined })) });
    freed.clear();
    freedDt.clear();
}
const kept = new Map();
let PROBE = null;
let lastOg = -1;
let tickOg = -1;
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
            if (lastOg >= 0)
                emit({ e: 'gc', t: Date.now(), og: tickOg, forced: forcedGc || undefined });
            forcedGc = false;
            lastOg = tickOg;
            try {
                liveSamples.push(g.HermesInternal.getInstrumentedStats().js_allocatedBytes);
                if (liveSamples.length > 3)
                    liveSamples.shift();
                liveBytes = Math.min(...liveSamples);
            }
            catch { }
        }
    }
    const og = tickOg;
    let n = 0;
    for (let it = tickIter.next();; it = tickIter.next()) {
        if (it.done) {
            tickIter = null;
            break;
        }
        if (!quickMode && (++n > SLICE || ((n & 31) === 0 && now() - t0 > BUDGET_MS))) {
            realSetTimeout(tick, 0);
            const d = now() - t0;
            noteSlice(d, gc0);
            PERF.tickMs += d;
            if (d > PERF.maxTickMs && gcCount() === gc0)
                PERF.maxTickMs = d;
            return;
        }
        const w = it.value;
        const ripeOg = quickMode || (og >= 0 && og >= w.og + 3);
        if (w.hosts && ripeOg) {
            if (stuckHost(w.hosts))
                for (let p = w; p && !p.dt; p = p.parent) {
                    p.dt = true;
                    if (p.suspect) {
                        p.suspect = false;
                        stat(p.name, p.path).suspect--;
                    }
                }
            w.hosts = null;
        }
        if (!alive(w)) {
            if (w.hosts && stuckHost(w.hosts))
                continue;
            dropWatch(w);
            continue;
        }
        if (!w.active && w.q) {
            const q = w.q.deref();
            if (q && queued(q) - w.qBase >= 2)
                markActive(w);
        }
        if (!ripeOg)
            continue;
        if (!w.ripe) {
            w.ripe = true;
            continue;
        }
        if (!w.dt && w.parent) {
            for (let p = w.parent, n = 0; p && n < 64; p = p.parent, n++)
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
                if (STATE.live)
                    kept.set(w.path, (kept.get(w.path) || 0) + 1);
            }
            continue;
        }
        if (!w.suspect) {
            const s = stat(w.name, w.path);
            w.suspect = true;
            s.suspect++;
            if (!s.firstSuspectAt)
                s.firstSuspectAt = Date.now();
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
        for (const [id, due] of STATE.timeouts)
            if (due < t - 1000)
                STATE.timeouts.delete(id);
    }
    if (STATE.log) {
        for (const s of STATE.stats.values()) {
            const level = Math.max(s.suspect, s.active * 2);
            if (level >= 2 && level > s.reported) {
                s.reported = level;
                console.log(`[leaktrail] suspect: ${s.name} (${s.path}) — ${s.active >= 2 ? s.active + ' unmounted instances still receive setState' : s.suspect + ' of ' + s.unmounted + ' unmounted instances still alive after GC'}.`);
            }
        }
    }
    const d = now() - t0;
    noteSlice(d, gc0);
    PERF.tickMs += d;
    if (d > PERF.maxTickMs && !quickMode && gcCount() === gc0)
        PERF.maxTickMs = d;
}
function wrapHookMethod(hook, key, after, before, done) {
    let inner = hook[key];
    const wrapped = function (a, b, c, d) {
        let r;
        const t = before ? before(a) : null;
        try {
            r = typeof inner === 'function' ? inner.call(this, a, b, c, d) : undefined;
        }
        finally {
            if (done)
                done(t);
        }
        try {
            after(a, b, c, d);
        }
        catch (e) {
            STATE.enabled = false;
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
let lastRafAt = 0;
function noteAnimationFrames() {
    const raf = g.requestAnimationFrame;
    if (typeof raf !== 'function' || raf.__leaktrail)
        return;
    const w = function (cb) {
        lastRafAt = Date.now();
        return raf.call(this, cb);
    };
    w.__leaktrail = true;
    g.requestAnimationFrame = w;
}
function enableIntervalRegistry(oneShots = true) {
    if (!g.setInterval.__leaktrail) {
        const si = function (fn, ...rest) {
            const id = realSetInterval.call(this, fn, ...rest);
            if (typeof fn === 'function') {
                STATE.intervals.set(id, fn);
                STATE.intervalAt.set(id, Date.now());
                const st = new Error().stack;
                if (st) {
                    let cut = 0;
                    for (let k = 0; k < 6 && cut >= 0; k++)
                        cut = st.indexOf('\n', cut + 1);
                    STATE.intervalStack.set(id, cut > 0 ? st.slice(0, cut) : st);
                }
            }
            return id;
        };
        si.__leaktrail = true;
        const ci = function (id) {
            STATE.intervals.delete(id);
            STATE.intervalAt.delete(id);
            STATE.intervalStack.delete(id);
            return realClearInterval.call(this, id);
        };
        g.setInterval = si;
        g.clearInterval = ci;
    }
    if (!oneShots || g.setTimeout.__leaktrail)
        return;
    const st = function (fn, ms, ...rest) {
        const id = realSetTimeout.call(this, fn, ms, ...rest);
        STATE.timeouts.set(id, Date.now() + (Number(ms) || 0));
        return id;
    };
    st.__leaktrail = true;
    const ct = function (id) {
        STATE.timeouts.delete(id);
        return realClearTimeout.call(this, id);
    };
    g.setTimeout = st;
    g.clearTimeout = ct;
}
const UNIT = { call: 0, composite: 0, watched: 0, bytesPerWatch: 320, done: false };
function calibrate() {
    if (UNIT.done)
        return;
    UNIT.done = true;
    const api = g.__leaktrail__;
    const N = 1000;
    const host = { tag: 5, type: 'View' };
    const savedPerf = { ...PERF };
    const minOf = (f) => Math.min(f(), f(), f());
    const call = minOf(() => {
        const t0 = now();
        for (let i = 0; i < N; i++)
            onUnmount(host);
        const d = now() - t0;
        phaseStart = -1;
        return d / N;
    });
    const plain = minOf(() => api.bench(N, 1e9).unmountMs / N);
    let fullF = Infinity;
    const fullU = minOf(() => {
        const r = api.bench(N, 1);
        fullF = Math.min(fullF, r.flushTotalMs / N);
        return r.unmountMs / N;
    });
    Object.assign(PERF, savedPerf);
    UNIT.call = call;
    UNIT.composite = Math.max(0, plain - call);
    UNIT.watched = Math.max(0, fullU - plain) + fullF;
}
function install() {
    if (g.__leaktrail__)
        return g.__leaktrail__;
    let hook = g.__REACT_DEVTOOLS_GLOBAL_HOOK__;
    if (!hook) {
        let rid = 0;
        const renderers = new Map();
        hook = g.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
            renderers,
            supportsFiber: true,
            isDisabled: false,
            inject(r) {
                renderers.set(++rid, r);
                return rid;
            },
            onCommitFiberRoot() { },
            onCommitFiberUnmount() { },
            onPostCommitFiberRoot() { },
            setStrictMode() { },
            checkDCE() { },
        };
    }
    enableIntervalRegistry(false);
    wrapHookMethod(hook, 'onCommitFiberUnmount', (_rid, fiber) => onUnmount(fiber));
    hook0 = hook;
    noteAnimationFrames();
    wrapHookMethod(hook, 'onCommitFiberRoot', () => onCommit(), beforeDevToolsCommit, afterDevToolsCommit);
    let beats = 0;
    realSetInterval(() => {
        try {
            if (++beats % 5 === 0 || (STATE.live && !tickIter && oldGenCount() !== lastOg))
                tick();
        }
        catch {
            STATE.enabled = false;
        }
    }, 1000);
    const api = {
        version: '0.1.0-dev.7',
        live(on = true) {
            STATE.live = on;
            if (on) {
                STATE.log = false;
                for (const w of STATE.watches.values())
                    if (w.q && !w.active)
                        STATE.qWatches.add(w);
            }
            else
                STATE.qWatches.clear();
            return [...STATE.stats.values()];
        },
        work(start = true) {
            if (start && !workIter)
                workSlice();
            return { pass: workLast.pass, at: workLast.at, paths: workLast.paths, running: !!workIter, intervals: STATE.intervals.size };
        },
        trackTags(on = true) {
            tagNames = on ? tagNames || new Map() : null;
            return !!tagNames;
        },
        tagNames(tags) {
            const out = {};
            if (tagNames)
                for (const t of tags) {
                    const n = tagNames.get(t);
                    if (n)
                        out[t] = n;
                }
            return out;
        },
        intervals() {
            return [...STATE.intervals.keys()].map((id) => ({ id: String(id), at: STATE.intervalAt.get(id) || 0, stack: STATE.intervalStack.get(id) || '' }));
        },
        proof() {
            STATE.mode = 'proof';
            STATE.log = false;
            enableIntervalRegistry();
            return true;
        },
        bench(n = 10000, statefulEvery = 1) {
            const Stateful = function BenchStatefulRow() { };
            const Plain = function BenchRow() { };
            const parent = { tag: 0, type: function BenchList() { }, memoizedState: null, return: null };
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
            STATE.live = false;
            STATE.pending = [];
            lastParent = null;
            lastType = null;
            const t0 = now();
            for (const f of fibers)
                onUnmount(f);
            const t1 = now();
            phaseStart = -1;
            STATE.pathMemo.clear();
            const batch = STATE.pending.length / 5;
            clearStack();
            lastParent = null;
            lastType = null;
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
            for (let id = before; id < STATE.nextId; id++)
                STATE.watches.delete(id);
            STATE.stats.delete('BenchList > BenchStatefulRow');
            STATE.pending = save;
            STATE.live = saveLive;
            pendingSeq0 = saveSeq0;
            seqNext = saveSeqNext;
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
        setEnabled(v) {
            STATE.enabled = v;
        },
        setLog(v) {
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
            for (const k of Object.keys(PERF))
                if (k !== 'installMs')
                    PERF[k] = 0;
        },
        explain(name) {
            const out = [];
            for (const w of STATE.watches.values()) {
                if (w.name !== name)
                    continue;
                const chain = [];
                for (let p = w.parent; p && chain.length < 12; p = p.parent)
                    chain.push(p.name + (p.dt ? '*' : ''));
                out.push({ id: w.id, h0: w.h0, hp: w.hp, path: w.path, og: w.og, hosts: w.hosts ? w.hosts.length : null, hostsAlive: w.hosts ? stuckHost(w.hosts) : null, dt: !!w.dt, ripe: !!w.ripe, suspect: !!w.suspect, own: !!w.own, ownAlive: !!w.own && live(w.own), more: w.more ? w.more.filter(live).length + '/' + w.more.length : null, chain });
            }
            return out;
        },
        watch(obj, label = 'watched object') {
            if (obj == null || (typeof obj !== 'object' && typeof obj !== 'function'))
                return false;
            const name = String(label);
            const p = 'watch() > ' + name;
            const w = { id: STATE.nextId++, name, path: p, refs: [new WeakRef(obj)], own: null, more: null, q: null, qBase: 0, at: Date.now(), og: oldGenCount(), hosts: null, h0: 0, hp: 0, parent: null, screen: 'watch()' };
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
        idle() {
            var _a, _b, _c, _d;
            let waiting = 0;
            for (const w of STATE.watches.values())
                if (w.at > lastQuickAt && !w.suspect && !w.dt && !w.active && alive(w))
                    waiting++;
            const t = Date.now();
            let alloc = -1;
            try {
                alloc = (_d = (_c = (_b = (_a = g.HermesInternal) === null || _a === void 0 ? void 0 : _a.getInstrumentedStats) === null || _b === void 0 ? void 0 : _b.call(_a)) === null || _c === void 0 ? void 0 : _c.js_totalAllocatedBytes) !== null && _d !== void 0 ? _d : -1;
            }
            catch { }
            let rate = -1;
            if (alloc >= 0 && idleAlloc >= 0 && t - idleAt <= 5000) {
                rate = ((alloc - idleAlloc) * 1000) / Math.max(1, t - idleAt);
                if (rate > BUSY_BYTES_PER_S)
                    busyAt = t;
            }
            else
                busyAt = t;
            idleAlloc = alloc;
            idleAt = t;
            return {
                sinceCommitMs: lastCommitAt ? t - lastCommitAt : -1,
                quietMs: t - Math.max(lastCommitAt, busyAt, lastRafAt),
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
            }
            finally {
                quickMode = false;
            }
            let held = 0;
            for (const w of STATE.watches.values())
                if (w.suspect)
                    held++;
            return { ms: +(now() - t0).toFixed(2), held, watching: STATE.watches.size };
        },
        pauseProbe(on = true) {
            if (on) {
                const p = (PROBE = { last: now(), max: 0, sum: 0, on: true });
                const f = () => {
                    if (!p.on)
                        return;
                    const t = now(), gap = t - p.last - 20;
                    if (gap > p.max)
                        p.max = gap;
                    if (gap > 0)
                        p.sum += gap;
                    p.last = t;
                    realSetTimeout(f, 20);
                };
                realSetTimeout(f, 20);
                return 1;
            }
            const p = PROBE;
            if (!p)
                return null;
            p.on = false;
            PROBE = null;
            const gap = now() - p.last - 20;
            if (gap > p.max)
                p.max = gap;
            if (gap > 0)
                p.sum += gap;
            return { maxBlockMs: Math.round(p.max), blockedMs: Math.round(p.sum) };
        },
        settleInfo(withinMs = 3000) {
            let aliveN = 0;
            for (const w of STATE.watches.values())
                if (alive(w))
                    aliveN++;
            const t = Date.now();
            let dueIn = 0;
            for (const [id, due] of STATE.timeouts) {
                if (due < t - 1000)
                    STATE.timeouts.delete(id);
                else if (due - t <= withinMs)
                    dueIn = Math.max(dueIn, due - t);
            }
            return { alive: aliveN, dueIn };
        },
        selfCost() {
            calibrate();
            const unmountMs = PERF.unmountCalls * UNIT.call + PERF.compositeCalls * UNIT.composite + PERF.watched * UNIT.watched;
            return {
                installMs: +PERF.installMs.toFixed(2),
                heapBytes: liveBytes,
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
            var _a, _b, _c, _d, _e;
            const targets = [];
            const meta = [];
            const t = Date.now();
            for (const w of STATE.watches.values()) {
                let any = false;
                for (const r of w.refs) {
                    const o = r.deref();
                    if (o) {
                        targets.push(o);
                        meta.push({ id: w.id, name: w.name, path: w.path, ageMs: t - w.at, closed: (_b = (_a = STATE.stats.get(w.path)) === null || _a === void 0 ? void 0 : _a.unmounted) !== null && _b !== void 0 ? _b : 0, screen: w.screen, closedOnScreen: (_c = STATE.closedOn.get(w.path + '\u0000' + w.screen)) !== null && _c !== void 0 ? _c : 0 });
                        any = true;
                    }
                }
                if (!any)
                    dropWatch(w);
            }
            flushFreed();
            const tools = [];
            const d = Object.getOwnPropertyDescriptor(g, '__REACT_DEVTOOLS_GLOBAL_HOOK__');
            if (d === null || d === void 0 ? void 0 : d.get)
                tools.push(d.get);
            if (d === null || d === void 0 ? void 0 : d.set)
                tools.push(d.set);
            const h = g.__REACT_DEVTOOLS_GLOBAL_HOOK__;
            if (h) {
                tools.push(h);
                (_e = (_d = h.rendererInterfaces) === null || _d === void 0 ? void 0 : _d.forEach) === null || _e === void 0 ? void 0 : _e.call(_d, (ri) => tools.push(ri));
            }
            if (g.__FUSEBOX_REACT_DEVTOOLS_DISPATCHER__)
                tools.push(g.__FUSEBOX_REACT_DEVTOOLS_DISPATCHER__);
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
