// Streaming parser for .heapsnapshot JSON. Chunks from
// HeapProfiler.addHeapSnapshotChunk are parsed as they arrive, straight into
// typed arrays, so the whole snapshot text never sits in memory at once
// (and is never JSON.parse'd as one string).
//
// Output has the same shape the analyzer reads: { snapshot, nodes, edges,
// locations, strings, ... } with number arrays as Uint32Array/Float64Array.

import type { Snapshot } from './types.ts';

class Grow {
  a: Uint32Array | Float64Array;
  n: number;
  float: boolean;
  constructor(cap = 1 << 16) {
    this.a = new Uint32Array(cap);
    this.n = 0;
    this.float = false;
  }
  push(v: number) {
    if (this.n === this.a.length) {
      const b = new (this.float ? Float64Array : Uint32Array)(this.a.length * 2);
      b.set(this.a);
      this.a = b;
    }
    if (!this.float && (v < 0 || v > 0xffffffff || !Number.isInteger(v))) {
      const b = new Float64Array(this.a.length);
      b.set(this.a);
      this.a = b;
      this.float = true;
    }
    this.a[this.n++] = v;
  }
  done() {
    return this.a.subarray(0, this.n);
  }
}

const NUMBER_KEYS = new Set(['nodes', 'edges', 'locations', 'trace_function_infos', 'trace_tree', 'samples']);

export class SnapshotParser {
  st: string;
  depth: number;
  started: boolean;
  key: string;
  inStr: boolean;
  esc: boolean;
  part: string;
  raw: string;
  objDepth: number;
  num: number;
  numText: string | null;
  arr: Grow | null;
  out: any;
  strings: string[];
  bytes: number;
  tree: any;
  hasEsc: boolean | undefined;
  constructor() {
    this.st = 'key'; // key | colon | value | object | numbers | strings | skip
    this.depth = 0; // top-level object depth handling
    this.started = false;
    this.key = '';
    this.inStr = false;
    this.esc = false;
    this.part = ''; // partial token across chunks
    this.raw = ''; // raw text of the "snapshot" object
    this.objDepth = 0;
    this.num = -1; // current integer being read (-1 = none)
    this.numText = null; // fallback for non-integer tokens
    this.arr = null;
    this.out = {};
    this.strings = [];
    this.bytes = 0;
  }

  feed(chunk: string) {
    this.bytes += chunk.length;
    const n = chunk.length;
    let i = 0;
    while (i < n) {
      switch (this.st) {
        case 'key': {
          // find opening quote of the next top-level key (skip '{', ',', ws)
          if (!this.inStr) {
            const q = chunk.indexOf('"', i);
            if (q < 0) return;
            this.inStr = true;
            this.part = '';
            i = q + 1;
          }
          const e = chunk.indexOf('"', i);
          if (e < 0) {
            this.part += chunk.slice(i);
            return;
          }
          this.key = this.part + chunk.slice(i, e);
          this.inStr = false;
          this.st = 'colon';
          i = e + 1;
          break;
        }
        case 'colon': {
          const c = chunk.indexOf(':', i);
          if (c < 0) return;
          i = c + 1;
          this.st = 'value';
          break;
        }
        case 'value': {
          const ch = chunk.charCodeAt(i);
          if (ch === 32 || ch === 10 || ch === 13 || ch === 9) {
            i++;
            break;
          }
          if (this.key === 'snapshot' || ch === 123 /* { */) {
            this.st = 'object';
            this.raw = '';
            this.objDepth = 0;
            this.inStr = false;
            break;
          }
          if (ch !== 91 /* [ */) throw new Error(`heapsnapshot: unexpected value for ${this.key}`);
          i++;
          if (this.key === 'strings') {
            this.st = 'strings';
            this.inStr = false;
            this.part = '';
          } else {
            let cap = 1 << 12;
            const meta = this.out.snapshot?.meta;
            if (meta && this.key === 'nodes') cap = Math.max(cap, this.out.snapshot.node_count * meta.node_fields.length);
            if (meta && this.key === 'edges') cap = Math.max(cap, this.out.snapshot.edge_count * meta.edge_fields.length);
            this.arr = new Grow(cap);
            this.st = this.key === 'trace_tree' ? 'tree' : 'numbers';
            if (this.key === 'trace_tree') this.tree = { id: new Grow(), fi: new Grow(), parent: new Grow(), stack: [0], field: 0, depth: 1, cur: 0 };
            this.num = -1;
            this.numText = null;
          }
          break;
        }
        case 'object': {
          // copy the raw object text; track braces outside strings
          let j = i;
          for (; j < n; j++) {
            const ch = chunk.charCodeAt(j);
            if (this.inStr) {
              if (this.esc) this.esc = false;
              else if (ch === 92) this.esc = true;
              else if (ch === 34) this.inStr = false;
            } else if (ch === 34) this.inStr = true;
            else if (ch === 123) this.objDepth++;
            else if (ch === 125) {
              if (--this.objDepth === 0) {
                j++;
                break;
              }
            }
          }
          this.raw += chunk.slice(i, j);
          i = j;
          if (this.objDepth === 0 && this.raw.length) {
            this.out[this.key] = JSON.parse(this.raw);
            this.raw = '';
            this.st = 'key';
          }
          break;
        }
        case 'numbers': {
          const g = this.arr;
          if (!g) throw new Error('snapshot: numbers outside an array');
          let v = this.num;
          for (; i < n; i++) {
            const ch = chunk.charCodeAt(i);
            if (ch >= 48 && ch <= 57) {
              if (this.numText !== null) this.numText += chunk[i];
              else v = v < 0 ? ch - 48 : v * 10 + (ch - 48);
            } else if (ch === 44 /* , */ || ch === 93 /* ] */) {
              if (this.numText !== null) {
                g.push(Number(this.numText));
                this.numText = null;
              } else if (v >= 0) g.push(v);
              v = -1;
              if (ch === 93) {
                i++;
                this.out[this.key] = g.done();
                this.arr = null;
                this.st = 'key';
                break;
              }
            } else if (ch === 45 || ch === 46 || ch === 101 || ch === 69 || ch === 43) {
              // '-', '.', 'e', 'E', '+': rare non-integer token → text fallback
              if (this.numText === null) this.numText = v >= 0 ? String(v) : '';
              this.numText += chunk[i];
              v = -1;
            }
            // whitespace ignored
          }
          this.num = v;
          break;
        }
        case 'tree': {
          // trace_tree (allocation stacks, F16) is nested: [id, function_info_index, count, size, [children…], …].
          // Kept flat: for each trace node its id, function info and parent id.
          const T = (this.tree as any);
          let v = this.num;
          const put = () => {
            if (v < 0) return;
            if (T.field === 0) { T.cur = v; T.id.push(v); T.parent.push(T.stack[T.stack.length - 1]); }
            else if (T.field === 1) T.fi.push(v);
            T.field++;
            v = -1;
          };
          for (; i < n; i++) {
            const ch = chunk.charCodeAt(i);
            if (ch >= 48 && ch <= 57) v = v < 0 ? ch - 48 : v * 10 + (ch - 48);
            else if (ch === 44) put();
            else if (ch === 91) { put(); T.depth++; T.stack.push(T.cur); T.field = 0; }
            else if (ch === 93) {
              put(); T.depth--; T.stack.pop(); T.field = 0;
              if (T.depth === 0) {
                i++;
                this.out.trace_nodes = { id: T.id.done(), fi: T.fi.done(), parent: T.parent.done() };
                this.tree = null; this.arr = null; this.st = 'key';
                break;
              }
            }
          }
          this.num = v;
          break;
        }
        case 'strings': {
          for (; i < n; ) {
            if (!this.inStr) {
              const ch = chunk.charCodeAt(i);
              if (ch === 34) {
                this.inStr = true;
                this.esc = false;
                this.hasEsc = false;
                this.part = '';
                i++;
                continue;
              }
              if (ch === 93) {
                i++;
                this.out.strings = this.strings;
                this.st = 'key';
                break;
              }
              i++;
              continue;
            }
            // inside a string: find the closing quote, honoring escapes
            let j = i;
            for (; j < n; j++) {
              const ch = chunk.charCodeAt(j);
              if (this.esc) this.esc = false;
              else if (ch === 92) {
                this.esc = true;
                this.hasEsc = true;
              } else if (ch === 34) break;
            }
            if (j === n) {
              this.part += chunk.slice(i, j);
              i = n;
              break;
            }
            const tok = this.part + chunk.slice(i, j);
            this.strings.push(this.hasEsc ? JSON.parse('"' + tok + '"') : tok);
            this.inStr = false;
            this.part = '';
            i = j + 1;
          }
          break;
        }
      }
    }
  }

  finish(): Snapshot&{ bytes?: number; } {
    if (!this.out.snapshot || !this.out.nodes || !this.out.edges || !this.out.strings) throw new Error('heapsnapshot: incomplete');
    this.out.locations ??= new Uint32Array(0);
    return this.out;
  }
}
