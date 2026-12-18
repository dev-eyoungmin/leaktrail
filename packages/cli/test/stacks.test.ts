// F16 allocation stacks: the nested trace_tree is read as a flat parent list,
// and the one-line form shows your frames first and counts React's.
import test from 'node:test';
import assert from 'node:assert/strict';
import { SnapshotParser } from '../src/lib/snapshot-stream.ts';
import { stackLine } from '../src/lib/format.ts';

const snap = {
  snapshot: { meta: { node_fields: ['type', 'name', 'id', 'self_size', 'edge_count', 'trace_node_id'], edge_fields: ['type', 'name_or_index', 'to_node'], node_types: [['object']], edge_types: [['element']], trace_function_info_fields: ['function_id', 'name', 'script_name', 'script_id', 'line', 'column'], trace_node_fields: ['id', 'function_info_index', 'count', 'size', 'children'] }, node_count: 1, edge_count: 0 },
  nodes: [0, 0, 1, 8, 0, 4],
  edges: [],
  trace_function_infos: [0, 0, 0, 1, 1, 1, 1, 0, 0, 1, 2, 2],
  trace_tree: [1, 0, 0, 0, [2, 1, 0, 0, [4, 0, 1, 8, []], 3, 1, 0, 0, []], 5, 1, 0, 0, []],
  strings: ['a'],
};

test('trace_tree is read with each node’s parent, in any chunk size', () => {
  const text = JSON.stringify(snap);
  for (const size of [1, 3, 7, 1000]) {
    const p = new SnapshotParser();
    for (let i = 0; i < text.length; i += size) p.feed(text.slice(i, i + size));
    const s = (p.finish() as any);
    assert.deepEqual([...s.trace_nodes.id], [1, 2, 4, 3, 5]);
    assert.deepEqual([...s.trace_nodes.parent], [0, 1, 2, 1, 0]);
    assert.deepEqual([...s.trace_nodes.fi], [0, 1, 0, 1, 1]);
    assert.deepEqual([...s.nodes], snap.nodes);
  }
});

test('stackLine: own frames first, React counted', () => {
  const f = (file: string, line: number, kind: any, fn = '(anonymous)') => ({ function: fn, file, line, column: 1, kind });
  assert.equal(stackLine([f('app/A.tsx', 3, 'app', 'Row'), f('r.js', 1, 'react'), f('app/List.tsx', 9, 'app', 'List')]), 'app/A.tsx:3 Row ← app/List.tsx:9 List · +1 React');
  assert.equal(stackLine([f('r.js', 1, 'react')]), '(React only) · +1 React');
});
