// Builds a small heap snapshot in the format Hermes writes (the same fields,
// node types and edge types), so the analyzer can be tested without a device.
import type { Snapshot } from '../../src/lib/types.ts';

const NODE_TYPES = ['hidden', 'array', 'string', 'object', 'code', 'closure', 'regexp', 'number', 'native', 'synthetic', 'concatenated string', 'sliced string', 'symbol', 'bigint'];
const EDGE_TYPES = ['context', 'element', 'property', 'internal', 'hidden', 'shortcut', 'weak'];
const NODE_FIELDS = ['type', 'name', 'id', 'self_size', 'edge_count', 'trace_node_id', 'detachedness'];

type EdgeType = 'context' | 'element' | 'property' | 'internal' | 'hidden' | 'shortcut' | 'weak';
/** A node being built: its edges are [type, name or index, target]. */
type HeapNode = { i: number, type: string, name: string, size: number, edges: Array<[EdgeType, string | number, HeapNode]> };

export function heap() {
  const nodes: HeapNode[] = [];
  const strings: string[] = [''];
  const sid = new Map([['', 0]]);
  const locations: Array<[HeapNode,number,number,number]> = [];
  const str = (s: string|number): number => { s = String(s); if (!sid.has(s)) { sid.set(s, strings.length); strings.push(s); } return (sid.get(s) as number); };
  const node = (type: string, name: string, size: number = 32): HeapNode => { const n = { i: nodes.length, type, name, size, edges: [] }; nodes.push(n); return n; };
  const root = node('synthetic', '(GC roots)', 0);
  const global = node('object', 'global');
  root.edges.push(['element', 0, global]);
  const h = {
    root, global,
    node,
    obj: (name = 'Object') => node('object', name),
    array: () => node('object', 'JSArray'),
    fiber: () => node('object', 'FiberNode', 120),
    env: () => node('object', 'Environment'),
    closure: (name: string, loc: { scriptId?: number; line0?: number; col0?: number; }) => { const c = node('closure', name); if (loc) locations.push([c, loc.scriptId ?? 1, loc.line0 ?? 0, loc.col0 ?? 0]); return c; },
    prop: (from: HeapNode, name: string, to: HeapNode) => { from.edges.push(['property', name, to]); return to; },
    el: (from: HeapNode, index: number, to: HeapNode) => { from.edges.push(['element', index, to]); return to; },
    internal: (from: HeapNode, name: string, to: HeapNode) => { from.edges.push(['internal', name, to]); return to; },
    weak: (from: HeapNode, name: string, to: HeapNode) => { from.edges.push(['weak', name, to]); return to; },
    // what __leaktrail__.collect() leaves on the global object before the snapshot
    probe(targets: HeapNode[]) { const a = h.prop(global, '__lt_probe', h.array()); targets.forEach((t, k) => h.el(a, k, t)); return a; },
    /** Plain arrays, as JSON.parse gives them. */
    build(): Snapshot&{ nodes: number[]; edges: number[]; locations: number[]; } {
      const N: number[] = [];
      const E: number[] = [];
      for (const n of nodes) {
        N.push(NODE_TYPES.indexOf(n.type), str(n.name), n.i * 2 + 1, n.size, n.edges.length, 0, 0);
        for (const [t, k, to] of n.edges) E.push(EDGE_TYPES.indexOf(t), t === 'element' || t === 'hidden' ? (k as number) : str(k), to.i * NODE_FIELDS.length);
      }
      return {
        snapshot: { meta: { node_fields: NODE_FIELDS, node_types: [NODE_TYPES, 'string', 'number', 'number', 'number', 'number', 'number'], edge_fields: ['type', 'name_or_index', 'to_node'], edge_types: [EDGE_TYPES, 'string_or_number', 'node'], location_fields: ['object_index', 'script_id', 'line', 'column'] }, node_count: nodes.length, edge_count: E.length / 3 },
        nodes: N, edges: E, strings,
        locations: locations.flatMap(([c, s, l, col]) => [c.i * NODE_FIELDS.length, s, l, col]),
      };
    },
  };
  return h;
}

// one generated line/column → one original position (enough for closures at line 1 col 0)
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const vlq = (n: number) => { let v = n < 0 ? (-n << 1) | 1 : n << 1, s = ''; do { let d = v & 31; v >>>= 5; if (v) d |= 32; s += B64[d]; } while (v); return s; };
export const sourceMap = (file: string, line: number, column: number = 0) => JSON.stringify({ version: 3, sources: [file], names: [], mappings: vlq(0) + vlq(0) + vlq(line - 1) + vlq(column) });

/** One component's entry as the runtime reports it to Confirm. */
export const meta = (name: string, path: string, extra: Record<string,any> = {}) => ({ id: extra.id ?? 1, name, path, ageMs: 5000, closed: 1, screen: name, closedOnScreen: 1, ...extra });
