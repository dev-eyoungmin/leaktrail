// Retained sizes from the dominator tree (analyze.ts) against a plain
// definition: d dominates v when v cannot be reached from the root without d.
import test from 'node:test';
import assert from 'node:assert/strict';
import { dominatorRetained } from '../src/lib/analyze.ts';

function naive(n: number, adj: number[][], size: number[]) {
  const reach = (skip: number) => {
    const seen = new Uint8Array(n);
    if (skip === 0) return seen;
    const st = [0]; seen[0] = 1;
    while (st.length) for (const w of adj[(st.pop() as number)]) if (w !== skip && !seen[w]) { seen[w] = 1; st.push(w); }
    return seen;
  };
  const all = reach(-1);
  const ret = new Float64Array(n);
  for (let d = 0; d < n; d++) {
    if (!all[d]) continue;
    const without = reach(d);
    for (let v = 0; v < n; v++) if (all[v] && !without[v]) ret[d] += size[v];
  }
  return ret;
}

let seed = 7;
const rnd = (m: number) => ((seed = (seed * 1103515245 + 12345) % 2147483648) % m);

test('retained sizes match the definition on random graphs', () => {
  for (let t = 0; t < 300; t++) {
    const n = 2 + rnd(30), m = rnd(n * 3);
    const adj = Array.from({ length: n }, () => ([] as number[]));
    for (let i = 0; i < m; i++) adj[rnd(n)].push(rnd(n));
    const size = Array.from({ length: n }, () => 1 + rnd(9));
    // as a snapshot: edges [type, name, to * EF]
    const EF = 3, fe = new Uint32Array(n + 1), E: number[] = [];
    for (let v = 0; v < n; v++) { fe[v] = E.length; for (const w of adj[v]) E.push(0, 0, w); fe[v + 1] = E.length; }
    const got = dominatorRetained(n, fe, EF, (e) => E[e + 2], () => true, (i) => size[i]);
    assert.deepEqual([...got], [...naive(n, adj, size)], `graph ${t}`);
  }
});
