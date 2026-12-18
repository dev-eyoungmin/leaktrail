// Android heap dump (HPROF, ART flavour) → native views React Native deleted
// that something still holds. Nothing runs in the app: `am dumpheap` writes the
// file (debuggable builds only), this reads it on the Mac.
//
// Judgement (RN 0.88 Fabric, docs/19 §1.2):
//   a View created by React Native (its mID is the React tag; class from
//   com.facebook.react.* or expo.modules.*), detached (mParent and mAttachInfo
//   null), not in any live SurfaceMountingManager ViewState (deleteView removes
//   it), not in a ViewManager's recycle pool (mRecyclableViews), and still
//   reachable from a GC root through strong references.
import fs from 'node:fs';

const T = { OBJ: 2, BOOL: 4, CHAR: 5, FLOAT: 6, DOUBLE: 7, BYTE: 8, SHORT: 9, INT: 10, LONG: 11 };
const SIZE: Record<number,number> = { 4: 1, 5: 2, 6: 4, 7: 8, 8: 1, 9: 2, 10: 4, 11: 8 };
const K = { INST: 1, OARR: 2, PARR: 3, CLASS: 4 };

/** An instance field. name: string id; n: the name (filled in after parsing). */
export type HprofField = { name: number, type: number, n: string };
/** A static reference field. */
export type HprofStatic = { name: number, value: number, n: string };
/** A class. name is filled in after parsing. */
export type HprofClass = { id: number, superId: number, fields: HprofField[], statics: HprofStatic[], instSize: number, name: string };
export type Hprof = ReturnType<typeof parseHprof>;
export type Heap = ReturnType<typeof heap>;
/** One step of a path from a GC root: the object's class and the field that led to it. */
export type PathStep = { class: string, via: string | null };
/** Called for each strong reference out of an object. */
export type EachFn = (j: number, label: string) => void;

export function parseHprof(file: string) {
  const buf = fs.readFileSync(file);
  let p = buf.indexOf(0) + 1; // "JAVA PROFILE 1.0.3\0"
  const idSize = buf.readUInt32BE(p);
  p += 12;
  const rid: (o: number) => number = idSize === 4 ? (o) => buf.readUInt32BE(o) : (o) => Number(buf.readBigUInt64BE(o));
  const strings: Map<number,string> = new Map();
  const classNameById: Map<number,number> = new Map();
  // objects: id -> index; per index: kind, class index/id, data offset, length
  const index: Map<number,number> = new Map();
  const kind: number[] = [], cls: number[] = [], off: number[] = [], len: number[] = [], elemType: number[] = [];
  const classes: Map<number,HprofClass> = new Map(); // class object id -> { name, superId, fields:[{name,type}], statics:[{name,type,value}], instSize }
  const roots = [];
  const add: (id: number,k: number,c: number,o: number,l: number,et?: number) => void = (id, k, c, o, l, et = 0): void => {
    index.set(id, kind.length);
    kind.push(k); cls.push(c); off.push(o); len.push(l); elemType.push(et);
  };
  const end = buf.length;
  while (p < end) {
    const tag = buf[p];
    const rlen = buf.readUInt32BE(p + 5);
    let q = p + 9;
    const rend = q + rlen;
    if (tag === 0x01) strings.set(rid(q), buf.toString('utf8', q + idSize, rend));
    else if (tag === 0x02) classNameById.set(rid(q + 4), rid(q + 8 + idSize));
    else if (tag === 0x0c || tag === 0x1c) {
      while (q < rend) {
        const st = buf[q++];
        switch (st) {
          case 0xff: case 0x05: case 0x07: case 0x89: case 0x8a: case 0x8b: case 0x8c: case 0x8d:
            roots.push({ id: rid(q), type: st }); q += idSize; break;
          case 0x90: q += idSize; break; // ROOT_UNREACHABLE: not a root
          case 0x01: roots.push({ id: rid(q), type: st }); q += idSize * 2; break;
          // JNI local, Java frame, thread object: the thread's serial number follows the id
          case 0x02: case 0x03: case 0x08: roots.push({ id: rid(q), type: st, thread: buf.readUInt32BE(q + idSize) }); q += idSize + 8; break;
          case 0x8e: roots.push({ id: rid(q), type: st }); q += idSize + 8; break;
          case 0x04: case 0x06: roots.push({ id: rid(q), type: st, thread: buf.readUInt32BE(q + idSize) }); q += idSize + 4; break;
          case 0xfe: q += 4 + idSize; break; // HEAP_DUMP_INFO
          case 0x20: {
            const id = rid(q); q += idSize + 4;
            const superId = rid(q); q += idSize * 6;
            const instSize = buf.readUInt32BE(q); q += 4;
            const cp = buf.readUInt16BE(q); q += 2;
            for (let i = 0; i < cp; i++) { const t = buf[q + 2]; q += 3 + (t === T.OBJ ? idSize : SIZE[t]); }
            const ns = buf.readUInt16BE(q); q += 2;
            const statics: HprofStatic[] = [];
            for (let i = 0; i < ns; i++) {
              const name = rid(q), t = buf[q + idSize]; q += idSize + 1;
              if (t === T.OBJ) statics.push(({ name, value: rid(q) } as HprofStatic));
              q += t === T.OBJ ? idSize : SIZE[t];
            }
            const nf = buf.readUInt16BE(q); q += 2;
            const fields: HprofField[] = [];
            for (let i = 0; i < nf; i++) { fields.push(({ name: rid(q), type: buf[q + idSize] } as HprofField)); q += idSize + 1; }
            classes.set(id, ({ id, superId, fields, statics, instSize } as HprofClass));
            add(id, K.CLASS, 0, 0, 0);
            break;
          }
          case 0x21: {
            const id = rid(q), c = rid(q + idSize + 4), n = buf.readUInt32BE(q + idSize * 2 + 4);
            add(id, K.INST, c, q + idSize * 2 + 8, n);
            q += idSize * 2 + 8 + n;
            break;
          }
          case 0x22: {
            const id = rid(q), n = buf.readUInt32BE(q + idSize + 4), c = rid(q + idSize + 8);
            add(id, K.OARR, c, q + idSize * 2 + 8, n);
            q += idSize * 2 + 8 + n * idSize;
            break;
          }
          case 0x23: {
            const id = rid(q), n = buf.readUInt32BE(q + idSize + 4), t = buf[q + idSize + 8];
            add(id, K.PARR, 0, q + idSize + 9, n, t);
            q += idSize + 9 + n * SIZE[t];
            break;
          }
          case 0xc3: { // PRIMITIVE_ARRAY_NODATA (Android)
            const id = rid(q), n = buf.readUInt32BE(q + idSize + 4), t = buf[q + idSize + 8];
            add(id, K.PARR, 0, -1, n, t);
            q += idSize + 9;
            break;
          }
          default:
            throw new Error(`hprof: unknown heap record 0x${st.toString(16)} at ${q - 1}`);
        }
      }
    }
    p = rend;
  }
  for (const c of classes.values()) {
    c.name = (strings.get((classNameById.get(c.id) as number)) || `class@${c.id}`).replace(/\//g, '.');
    for (const f of c.fields) f.n = strings.get(f.name) || '?';
    for (const s of c.statics) s.n = strings.get(s.name) || '?';
  }
  return { buf, idSize, rid, strings, classes, index, kind, cls, off, len, elemType, roots };
}

/** Heap helpers: class chains, field reads, strong outgoing references. */
function heap(h: Hprof) {
  const { buf, idSize, rid, classes, index, kind, cls, off, len, elemType } = h;
  const chainMemo: Map<number,HprofClass[]> = new Map();
  const chain = (cid: number) => {
    let r = chainMemo.get(cid);
    if (r) return r;
    r = ([] as HprofClass[]);
    for (let c = classes.get(cid); c; c = classes.get(c.superId)) r.push(c);
    chainMemo.set(cid, r);
    return r;
  };
  // reference fields per class: [{ off, name }], instance data = class fields, then super's...
  const refMemo: Map<number,Array<{ off: number; name: string; }>> = new Map();
  const isRef = (cid: number) => chain(cid).some((c) => c.name === 'java.lang.ref.Reference');
  const refFields = (cid: number) => {
    let r = refMemo.get(cid);
    if (r) return r;
    r = ([] as Array<{ off: number, name: string }>);
    let o = 0;
    const weak = isRef(cid);
    for (const c of chain(cid))
      for (const f of c.fields) {
        if (f.type === T.OBJ && !(weak && f.n === 'referent')) r.push({ off: o, name: f.n });
        o += f.type === T.OBJ ? idSize : SIZE[f.type];
      }
    refMemo.set(cid, r);
    return r;
  };
  const fieldAt = (cid: number, name: string) => {
    let o = 0;
    for (const c of chain(cid))
      for (const f of c.fields) {
        if (f.n === name) return { off: o, type: f.type };
        o += f.type === T.OBJ ? idSize : SIZE[f.type];
      }
    return null;
  };
  const read = (i: number, name: string) => {
    if (kind[i] !== K.INST) return undefined;
    const f = fieldAt(cls[i], name);
    if (!f) return undefined;
    const o = off[i] + f.off;
    if (f.type === T.OBJ) return rid(o);
    if (f.type === T.INT) return buf.readInt32BE(o);
    if (f.type === T.BOOL || f.type === T.BYTE) return buf[o];
    return undefined;
  };
  /** Strong references out of object i: calls fn(childIndex, label). */
  const each = (i: number, fn: EachFn) => {
    const k = kind[i];
    if (k === K.INST) {
      for (const f of refFields(cls[i])) {
        const v = rid(off[i] + f.off);
        if (v) { const j = index.get(v); if (j !== undefined) fn(j, f.name); }
      }
      const j = index.get(cls[i]);
      if (j !== undefined) fn(j, '<class>');
    } else if (k === K.OARR) {
      for (let e = 0; e < len[i]; e++) {
        const v = rid(off[i] + e * idSize);
        if (v) { const j = index.get(v); if (j !== undefined) fn(j, `[${e}]`); }
      }
    } else if (k === K.CLASS) {
      const c = (classes.get(idOf(i)) as HprofClass);
      for (const s of c.statics) if (s.value) { const j = index.get(s.value); if (j !== undefined) fn(j, `static ${s.n}`); }
      const j = index.get(c.superId);
      if (j !== undefined) fn(j, '<super>');
    }
  };
  const ids: number[] = new Array(kind.length);
  for (const [id, i] of index) ids[i] = id;
  const idOf = (i: number) => ids[i];
  const className = (i: number) => (kind[i] === K.CLASS ? `class ${(classes.get(idOf(i)) as HprofClass).name}` : kind[i] === K.INST ? chain(cls[i])[0]?.name || '?' : kind[i] === K.OARR ? `${classes.get(cls[i])?.name || 'Object[]'}` : `${['', '', '', '', 'boolean', 'char', 'float', 'double', 'byte', 'short', 'int', 'long'][elemType[i]]}[]`);
  const shallow = (i: number) => (kind[i] === K.INST ? len[i] + 8 : kind[i] === K.OARR ? len[i] * idSize + 12 : kind[i] === K.PARR ? len[i] * SIZE[elemType[i]] + 12 : 0);
  const str = (i: number) => {
    // java.lang.String: ART stores the chars in a synthetic "value" array
    const v = read(i, 'value');
    const j = v ? index.get(v) : undefined;
    if (j === undefined || off[j] < 0) return null;
    if (elemType[j] === T.BYTE) return buf.toString('latin1', off[j], off[j] + len[j]);
    if (elemType[j] === T.CHAR) { let s = ''; for (let e = 0; e < len[j]; e++) s += String.fromCharCode(buf.readUInt16BE(off[j] + e * 2)); return s; }
    return null;
  };
  return { chain, read, each, idOf, className, shallow, str };
}

/** BFS from the GC roots over strong references; `skip` = indices not to enter. */
function reach(h: Hprof, H: Heap, skip: Set<number>|null) {
  const n = h.kind.length;
  const parent = new Int32Array(n).fill(-2); // -2 unreached, -1 root
  const q = new Int32Array(n);
  let qh = 0, qt = 0;
  for (const r of h.roots) {
    const i = h.index.get(r.id);
    if (i === undefined || parent[i] !== -2 || (skip && skip.has(i))) continue;
    parent[i] = -1;
    q[qt++] = i;
  }
  // a loaded class keeps its static fields alive: treat classes as roots too
  for (let i = 0; i < n; i++) {
    if (h.kind[i] !== K.CLASS || parent[i] !== -2 || (skip && skip.has(i))) continue;
    parent[i] = -1;
    q[qt++] = i;
  }
  while (qh < qt) {
    const i = q[qh++];
    H.each(i, (j) => {
      if (parent[j] !== -2 || (skip && skip.has(j))) return;
      parent[j] = i;
      q[qt++] = j;
    });
  }
  return parent;
}

export function findDeletedViews(file: string) {
  const t0 = Date.now();
  const h = parseHprof(file);
  const H = heap(h);
  const parseMs = Date.now() - t0;
  const parent = reach(h, H, null);
  const reached = (i: number) => parent[i] !== -2;
  const n = h.kind.length;
  const isA = (i: number, name: string) => h.kind[i] === K.INST && H.chain(h.cls[i]).some((c) => c.name === name);
  const fromRN = (i: number) => H.chain(h.cls[i]).some((c) => /^(com\.facebook\.react\.|expo\.modules\.)/.test(c.name));

  // objects held by a thread's stack (local variables), and each thread's name
  const stackRoot: Map<number,number> = new Map();
  const threadName: Map<number,string> = new Map();
  for (const r of h.roots) {
    if (r.thread === undefined) continue;
    const i = h.index.get(r.id);
    if (i === undefined) continue;
    if (r.type === 0x08) {
      const nm = H.read(i, 'name');
      const s = nm ? h.index.get(nm) : undefined;
      const name = s !== undefined && H.className(s) === 'java.lang.String' ? H.str(s) : null;
      if (name) threadName.set(r.thread, name);
    } else if (!stackRoot.has(i)) stackRoot.set(i, r.thread);
  }

  // views React Native still knows: ViewState.view of reachable ViewStates
  const registered: Set<number> = new Set();
  // views waiting for reuse: anything within a few hops of ViewManager.mRecyclableViews
  const pooled: Set<number> = new Set();
  for (let i = 0; i < n; i++) {
    if (h.kind[i] !== K.INST || !reached(i)) continue;
    const top = H.chain(h.cls[i])[0]?.name || '';
    if (/SurfaceMountingManager\$ViewState$/.test(top)) {
      const v = H.read(i, 'view');
      const j = v ? h.index.get(v) : undefined;
      if (j !== undefined) registered.add(j);
    } else if (isA(i, 'com.facebook.react.uimanager.ViewManager')) {
      const r = H.read(i, 'mRecyclableViews');
      const s = r ? h.index.get(r) : undefined;
      if (s === undefined) continue;
      let frontier = [s];
      for (let d = 0; d < 7 && frontier.length; d++) {
        const next: number[] = [];
        for (const x of frontier) H.each(x, (y, label) => { if (label !== '<class>' && !pooled.has(y)) { pooled.add(y); next.push(y); } });
        frontier = next;
      }
    }
  }

  // views React Native manages: its own classes, and any class it registered a
  // view of (library views: react-native-screens, svg, ...)
  const regClasses = new Set([...registered].map((j) => h.cls[j]));
  const managed = (i: number) => reached(i) && isA(i, 'android.view.View') && (fromRN(i) || regClasses.has(h.cls[i]));
  const suspects = [];
  for (let i = 0; i < n; i++) {
    if (!managed(i)) continue;
    const tag = (H.read(i, 'mID') as number); // undefined fails the > 0 test
    // React Native tags are small numbers; resource ids (0x7f......) are not
    if (!(tag > 0) || tag >= 0x01000000 || registered.has(i) || pooled.has(i)) continue;
    if (H.read(i, 'mParent') || H.read(i, 'mAttachInfo')) continue; // still in a view tree
    suspects.push(i);
  }

  // retained: what each suspect alone keeps (reachable from it, unreachable once all suspects go)
  const without = suspects.length ? reach(h, H, new Set(suspects)) : null;
  const out = suspects.map((i) => {
    const seen = new Set([i]);
    const st = [i];
    let bytes = 0, objects = 0;
    while (st.length) {
      const x = (st.pop() as number);
      bytes += H.shallow(x);
      objects++;
      H.each(x, (y, label) => { if (label !== '<class>' && !seen.has(y) && without?.[y] === -2) { seen.add(y); st.push(y); } });
    }
    // path from a root, with the field names on the way
    const chainIdx: number[] = [];
    for (let x = i; x >= 0 && chainIdx.length < 60; x = parent[x]) chainIdx.unshift(x);
    const path = chainIdx.map((x, k) => {
      let via = (null as string | null);
      if (k > 0) H.each(chainIdx[k - 1], (y, label) => { if (y === x && via === null) via = label; });
      return { class: H.className(x), via };
    });
    // app code that is running holds it (a local variable on a thread's stack): name the
    // thread. Not when the local is Android's own (the main looper holds the message queue).
    const t = stackRoot.get(chainIdx[0]);
    if (t !== undefined && !PLATFORM.test(path[0].class.replace(/^class /, ''))) {
      path.unshift({ class: `thread "${threadName.get(t) || '?'}"`, via: null });
      path[1].via = 'stack';
    }
    return {
      class: H.className(i),
      tag: (H.read(i, 'mID') as number), // suspects passed the tag > 0 test
      testID: testIdOf(h, H, i),
      retainedBytes: bytes,
      retainedObjects: objects,
      path,
      type: classify(path),
      holder: holderOf(path),
    };
  });
  const images = findImages(h, H, parent, new Set(suspects), managed);
  return {
    file,
    images,
    objects: n,
    viewsFromRN: [...Array(n).keys()].filter(managed).length,
    registered: [...registered].filter(managed).length,
    pooled: [...pooled].filter((i) => isA(i, 'android.view.View')).length,
    suspects: out,
    ms: { parse: parseMs, total: Date.now() - t0 },
  };
}

/** testID: React Native keeps it as a View tag (mKeyedTags) string. */
function testIdOf(h: Hprof, H: Heap, i: number) {
  const kt = H.read(i, 'mKeyedTags');
  const j = kt ? h.index.get(kt) : undefined;
  if (j === undefined) return null;
  const vals = H.read(j, 'mValues');
  const a = vals ? h.index.get(vals) : undefined;
  if (a === undefined || h.kind[a] !== K.OARR) return null;
  for (let e = 0; e < h.len[a]; e++) {
    const v = h.rid(h.off[a] + e * h.idSize);
    const s = v ? h.index.get(v) : undefined;
    if (s !== undefined && H.className(s) === 'java.lang.String') return H.str(s);
  }
  return null;
}

/** What kind of holder: from the path's shape (docs/19 §1.2). */
export function classify(path: PathStep[]) {
  const t = path.map((p) => `${p.class} ${p.via || ''}`).join(' | ');
  if (/^thread "/.test(path[0]?.class || '')) return 'native-thread';
  if (/android\.os\.Message\b|MessageQueue/.test(t)) return 'native-handler';
  if (/Animator|Choreographer/.test(t)) return 'native-animator';
  if (/[Ll]istener|[Oo]bserver|[Cc]allback/.test(t)) return 'native-listener';
  if (path.some((p) => /^static /.test(p.via || ''))) return 'native-static';
  return 'native-view';
}

const PLATFORM = /^(java\.|javax\.|kotlin\.|android\.|dalvik\.|libcore\.|sun\.|jdk\.|\[)/;

/** The first app/library object on the path that is not JDK/Android plumbing. */
export function holderOf(path: PathStep[]) {
  // a posted Runnable: the code that posted it is the lambda's outer class
  if (/^thread "/.test(path[0]?.class || '')) return { class: path[0].class, field: 'running code (a local variable)' };
  // a posted Runnable: the code that posted it is the lambda's outer class
  // (the last Message: queued messages are chained by .next)
  const msg = path.findLastIndex((p) => p.class === 'android.os.Message');
  if (msg >= 0 && path[msg + 1]) return { class: path[msg + 1].class.replace(/\$\$?(External)?Synthetic.*|\$\$Lambda.*|\$\d+$/, ''), field: 'Handler.post callback (still queued)' };
  const lambda = /\$\$(External)?SyntheticLambda|\$\$Lambda/;
  for (let k = 0; k < path.length - 1; k++) {
    const c = path[k].class.replace(/^class /, '');
    if (lambda.test(c)) continue;
    if (!PLATFORM.test(c) && !/\[\]$/.test(c)) return { class: c, field: path[k + 1]?.via || null };
  }
  // only Android objects on the way (a listener list of the window, ...): the object
  // whose list holds the callback, stepping back over the list's own plumbing
  const first = path.findIndex((p) => lambda.test(p.class) || !PLATFORM.test(p.class.replace(/^class /, '')));
  for (let k = first - 1; k >= 0; k--) {
    if (/\[\]$|^\[|(ArrayList|LinkedList|CopyOnWrite\w*|HashMap|HashSet|ArraySet|ArrayMap|\$Node|\$Entry)$/.test(path[k].class)) continue;
    return { class: path[k].class.replace(/^class /, ''), field: path[k + 1]?.via || null };
  }
  return null;
}

// ---- images (docs/31 §3) ----
// Every android.graphics.Bitmap in the dump: its size (width x height x 4 bytes,
// the usual ARGB_8888; the pixel format is not in the Java object, so "about"),
// which view shows it, and who keeps it:
//   deleted view   a view React Native deleted still holds it (a native leak, with its picture)
//   on screen      a view on screen shows it; "oversized" when it is over twice
//                  the drawn size in both width and height (decoded far larger than shown)
//   image cache    Fresco / Glide / Coil memory caches (bounded by the library)
//   static field   an app or library class keeps it in a static field (no limit)
//   other          anything else, with the first app/library class on the path
/** Reverse edges (who points at whom), as two typed arrays. */
function reverse(h: Hprof, H: Heap) {
  const n = h.kind.length;
  const deg = new Uint32Array(n + 1);
  for (let i = 0; i < n; i++) H.each(i, (j, label) => { if (label !== '<class>') deg[j + 1]++; });
  for (let i = 0; i < n; i++) deg[i + 1] += deg[i];
  const from = new Uint32Array(deg[n]);
  const fill = deg.slice(0, n);
  for (let i = 0; i < n; i++) H.each(i, (j, label) => { if (label !== '<class>') from[fill[j]++] = i; });
  return { start: deg, from };
}
const LIB_CACHE = /^(class )?(com\.facebook\.(imagepipeline|fresco|drawee|common\.references)|com\.bumptech\.glide|coil\.|expo\.modules\.image)/;
const SKIP_VIA = /^(mParent|mAttachInfo|mContext|mResources|mListenerInfo|mViewRootImpl|mBase|mThemeResources|mLayoutParams|<class>)$/;
function findImages(h: Hprof, H: Heap, parent: Int32Array, deleted: Set<number>, managed: (i: number) => boolean) {
  const n = h.kind.length;
  const isBitmap = (i: number) => h.kind[i] === 1 && H.chain(h.cls[i])[0]?.name === 'android.graphics.Bitmap';
  const isView = (i: number) => h.kind[i] === 1 && H.chain(h.cls[i]).some((c) => c.name === 'android.view.View');
  const bitmaps = [];
  for (let i = 0; i < n; i++) if (isBitmap(i) && parent[i] !== -2 && !H.read(i, 'mRecycled')) bitmaps.push(i);
  if (!bitmaps.length) return { count: 0, bytes: 0, groups: [], oversized: [] };
  const bset = new Set(bitmaps);
  // which view shows each bitmap: walk back from the bitmap to the nearest view
  // (reverse edges, built once; fields like mParent/mContext do not count)
  const rev = reverse(h, H);
  const shownBy: Map<number,number> = new Map();
  for (const b of bitmaps) {
    const seen = new Set([b]);
    let frontier = [b], found = -1;
    for (let d = 0; d < 10 && frontier.length && found < 0; d++) {
      const next: number[] = [];
      for (const x of frontier) {
        for (let k = rev.start[x]; k < rev.start[x + 1] && found < 0; k++) {
          const p = rev.from[k];
          if (seen.has(p) || h.kind[p] === K.CLASS) continue;
          seen.add(p);
          let via = (null as string | null);
          H.each(p, (y, label) => { if (y === x && via === null) via = label; });
          if (via === null || SKIP_VIA.test(via)) continue;
          if (isView(p)) { found = p; break; }
          next.push(p);
        }
        if (found >= 0) break;
      }
      frontier = next;
    }
    if (found >= 0) shownBy.set(b, found);
  }
  const size = (v: number) => {
    const w = (H.read(v, 'mRight') ?? 0) - (H.read(v, 'mLeft') ?? 0), ht = (H.read(v, 'mBottom') ?? 0) - (H.read(v, 'mTop') ?? 0);
    return { w, h: ht };
  };
  const items = bitmaps.map((b) => {
    const w = H.read(b, 'mWidth') || 0, ht = H.read(b, 'mHeight') || 0;
    const hardware = !!H.read(b, 'mHardwareBuffer');
    const bytes = w * ht * 4;
    const chainIdx: number[] = [];
    for (let x = b; x >= 0 && chainIdx.length < 60; x = parent[x]) chainIdx.unshift(x);
    const path = chainIdx.map((x, k) => {
      let via = (null as string | null);
      if (k > 0) H.each(chainIdx[k - 1], (y, label) => { if (y === x && via === null) via = label; });
      return { class: H.className(x), via };
    });
    const v = shownBy.get(b);
    const view = v !== undefined ? { class: H.className(v), tag: H.read(v, 'mID'), testID: testIdOf(h, H, v), ...size(v), attached: !!H.read(v, 'mAttachInfo'), deleted: deleted.has(v) } : null;
    let kind;
    if (view?.deleted || chainIdx.some((x) => deleted.has(x))) kind = 'deleted-view';
    else if (view?.attached) kind = 'on-screen';
    else if (path.some((p) => LIB_CACHE.test(p.class))) kind = 'image-cache';
    else if (path.some((p) => /^static /.test(p.via || ''))) kind = 'static-field';
    else kind = 'other';
    // decoded over twice the drawn size both ways (a stretched background is not)
    const oversized = !!(view && view.attached && view.w > 0 && view.h > 0 && w > 2 * view.w && ht > 2 * view.h && bytes >= 256 * 1024);
    return { w, h: ht, bytes, hardware, kind, view, oversized, holder: holderOf(path), path };
  });
  // one group per (kind, holder, size): the same picture kept again on each visit
  const groups = new Map();
  for (const it of items) {
    const holder = it.holder ? `${it.holder.class}${it.holder.field ? ` .${it.holder.field}` : ''}` : null;
    const k = `${it.kind}|${holder}|${it.w}x${it.h}`;
    let g = groups.get(k);
    if (!g) groups.set(k, (g = { kind: it.kind, holder, w: it.w, h: it.h, count: 0, bytes: 0, hardware: it.hardware, views: [], path: it.path }));
    g.count++; g.bytes += it.bytes;
    if (it.view && g.views.length < 5) g.views.push({ class: it.view.class, tag: it.view.tag, testID: it.view.testID, w: it.view.w, h: it.view.h });
  }
  return {
    count: items.length,
    bytes: items.reduce((a, x) => a + x.bytes, 0),
    groups: [...groups.values()].sort((a, b) => b.bytes - a.bytes),
    oversized: items.filter((x) => x.oversized).map((x) => ({ w: x.w, h: x.h, bytes: x.bytes, view: x.view })).sort((a, b) => b.bytes - a.bytes),
  };
}
