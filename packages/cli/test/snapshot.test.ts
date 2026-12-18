// Snapshot plumbing: the streaming parser and the edge repair.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SnapshotParser } from '../src/lib/snapshot-stream.ts';
import { repairEdges } from '../src/lib/snapshot-fix.ts';
import { heap } from './helpers/heap.ts';

function sample() {
  const h = heap();
  const f = h.fiber();
  const fn = h.el(h.prop(h.global, 'x "quoted" \\ name ✓', h.obj()), 0, h.closure('cb', { scriptId: 2, line0: 3, col0: 9 }));
  h.internal(h.internal(fn, 'environment', h.env()), '0', f);
  h.probe([f]);
  return h.build();
}

test('the streaming parser gives the same snapshot as JSON.parse, whatever the chunk size', () => {
  const s = sample();
  const text = JSON.stringify(s);
  for (const size of [1, 7, 64, text.length]) {
    const p = new SnapshotParser();
    for (let i = 0; i < text.length; i += size) p.feed(text.slice(i, i + size));
    const out = p.finish();
    assert.deepEqual([...out.nodes], s.nodes, `nodes, chunk ${size}`);
    assert.deepEqual([...out.edges], s.edges, `edges, chunk ${size}`);
    assert.deepEqual([...(out.locations as Uint32Array | number[])], s.locations, `locations, chunk ${size}`);
    assert.deepEqual(out.strings, s.strings, `strings, chunk ${size}`);
    assert.deepEqual(out.snapshot.meta, s.snapshot.meta);
  }
});

test('an incomplete snapshot is an error, not a silent empty result', () => {
  const text = JSON.stringify(sample());
  const p = new SnapshotParser();
  p.feed(text.slice(0, text.indexOf('"edges"') + 12)); // the transfer stopped inside the edges
  assert.throws(() => p.finish(), /incomplete/);
});

test('a consistent snapshot is left alone', () => {
  const s = sample();
  const edges = s.edges.slice();
  const r = repairEdges(s);
  assert.equal(r.ok, true);
  assert.equal(r.extraEdges, 0);
  assert.deepEqual(s.edges, edges);
});

test('extra edges after an Environment are found and removed', () => {
  const s = sample();
  const NF = s.snapshot.meta.node_fields.length;
  const before = s.edges.slice();
  // one stray `description` edge just before the Environment's own edges (as
  // Hermes wrote it for a symbol made during the snapshot): the Environment and
  // every node after it would read shifted edges
  const envIdx = s.nodes.findIndex((v, i) => i % NF === 1 && s.strings[v] === 'Environment') - 1;
  let at = 0;
  for (let i = 0; i < envIdx / NF; i++) at += s.nodes[i * NF + 4] * 3;
  const desc = s.strings.push('description') - 1;
  s.edges.splice(at, 0, 2, desc, 0);
  const r = repairEdges(s);
  assert.equal(r.extraEdges, 1);
  assert.equal(r.ok, true);
  assert.deepEqual([...s.edges], before);
});
