// Hermes heap snapshots can list more edges than the nodes' edge_count adds up
// to (seen: 4 extra `description` edges of symbols created while the snapshot
// was written). Every node after that point then reads its edges shifted, so a
// path can run through edges of the neighbouring object.
//
// repairEdges() finds where the extra edges sit, using node kinds whose edges
// are fixed (an Environment only has parentEnvironment and numbered slots,
// array storage only numbered elements, a string at most its storage, a symbol only its
// description), and removes them from snap.edges. The report says what was
// done and whether the result is consistent.

import type { Snapshot } from './types.ts';

/** [node kind check (type, name), edge check (label, edge type)] */
const RULES: Array<[(t: string,n: string) => boolean,(l: string,et: string) => boolean]> = [
  [(t, n) => n === 'Environment', (l, et) => et === 'internal' && (l === 'parentEnvironment' || /^\d+$/.test(l))],
  [(t, n) => /^ArrayStorage/.test(n) || n === 'SegmentedArray', (l, et) => et === 'internal' && /^\d+$/.test(l)],
  [(t) => t === 'string', (l, et) => et === 'internal' && (l === 'storage' || l === 'externalString')],
  [(t) => t === 'symbol', (l, et) => l === 'description' || et === 'weak'],
];

export function repairEdges(snap: Snapshot) {
  const m = snap.snapshot.meta;
  const NF = m.node_fields.length, EF = m.edge_fields.length;
  const N = snap.nodes, S = snap.strings;
  const NT = m.node_types[0], ET = m.edge_types[0];
  const iT = m.node_fields.indexOf('type'), iN = m.node_fields.indexOf('name'), iEC = m.node_fields.indexOf('edge_count');
  const count = N.length / NF;
  let E = snap.edges;
  let total = 0;
  for (let i = 0; i < count; i++) total += N[i * NF + iEC] * EF;
  const extra = (E.length - total) / EF;
  const report: { extraEdges: number; removed: Array<{ beforeNode: number; edges: number; labels: any[]; }>; badNodes: number; ok: boolean; } = { extraEdges: extra, removed: [], badNodes: 0, ok: extra === 0 };
  if (extra === 0) return report;
  if (extra < 0 || !Number.isInteger(extra)) return { ...report, ok: false };

  const label = (e: number) => {
    const t = ET[E[e]];
    return t === 'element' || t === 'hidden' ? String(E[e + 1]) : S[E[e + 1]];
  };
  const ruleOf = (i: number) => {
    const t = NT[N[i * NF + iT]], n = S[N[i * NF + iN]];
    for (const [is, ok] of RULES) if (is(t, n)) return ok;
    return null;
  };
  const ec = (i: number) => N[i * NF + iEC] * EF;
  // node i, its edges starting at offset a: do they fit its kind? (null: kind not checkable)
  const fitsAt = (i: number, a: number) => {
    const ok = ruleOf(i);
    if (!ok) return null;
    const b = a + ec(i);
    if (b > E.length) return false;
    for (let e = a; e < b; e += EF) if (!ok(label(e), ET[E[e]])) return false;
    return true;
  };
  // the next checkable nodes from i, edges starting at a, mostly fit?
  const runFits = (i: number, a: number, n = 400) => {
    let seen = 0, bad = 0;
    for (let j = i; j < count && seen < n; j++) {
      const f = fitsAt(j, a);
      a += ec(j);
      if (f == null) continue;
      seen++;
      if (!f) bad++;
    }
    return seen > 0 && bad <= Math.max(1, Math.floor(seen / 200));
  };

  // walk the nodes; where a node stops fitting and skipping d edges makes it
  // and the following nodes fit, those d edges belong to no node
  const skip = []; // [edge offset, count of edges]
  let left = extra, a = 0;
  for (let i = 0; i < count; i++) {
    if (left > 0 && fitsAt(i, a) === false) {
      for (let d = 1; d <= left; d++) {
        if (fitsAt(i, a + d * EF) && runFits(i, a + d * EF)) {
          skip.push([a, d]);
          report.removed.push({ beforeNode: i, edges: d, labels: Array.from({ length: d }, (_, k) => label(a + k * EF)) });
          a += d * EF;
          left -= d;
          break;
        }
      }
    }
    a += ec(i);
  }
  if (left !== 0) return { ...report, ok: false, unexplained: left };

  // rebuild the edge list without them
  const keep = [];
  let from = 0;
  for (const [at, d] of skip) {
    keep.push([from, at]);
    from = at + d * EF;
  }
  keep.push([from, E.length]);
  if (Array.isArray(E)) {
    snap.edges = E = keep.flatMap(([x, y]) => (E as number[]).slice(x, y));
  } else {
    const out = new (E.constructor as Uint32ArrayConstructor)(E.length - extra * EF);
    let to = 0;
    for (const [x, y] of keep) {
      out.set(E.subarray(x, y), to);
      to += y - x;
    }
    snap.edges = E = out;
  }

  // check the result over every checkable node
  a = 0;
  for (let i = 0; i < count; i++) {
    if (fitsAt(i, a) === false) report.badNodes++;
    a += ec(i);
  }
  report.ok = report.badNodes === 0;
  return report;
}
