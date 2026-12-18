// Confirm's analysis in worker threads (docs/33 §3). Measured before: a 51 MB
// snapshot is 0.15 s to parse (streamed, in pieces of a few ms while it
// arrives) and 0.6 s to analyze in one block; with two apps attached, that
// block made the other app's snapshot take 0.83 s instead of 0.23 s. The main
// thread now only receives the snapshot; the analysis runs here.
//
// Up to two workers (two apps can be analyzed at once; more would only add
// memory: each job holds a whole snapshot). Texts (source maps, script sources)
// go with every job (copying a 10 MB string costs a few ms); each worker keeps
// what it parsed from them by bundle, so the parsing happens once.
// LEAKTRAIL_NO_WORKER=1 runs everything on the main thread (as before).
import os from 'node:os';
import { Worker } from 'node:worker_threads';
import { FROM_SOURCE } from './paths.ts';
import { analyze } from './analyze.ts';
import { growth } from './growth.ts';
import type { AnalyzeInput, AnalyzeResult } from './types.ts';

const SIZE = Math.max(1, Math.min(2, (os.availableParallelism?.() || os.cpus().length) - 1));
const pool: { w: Worker; busy: boolean; jobs: Map<number,{ resolve: Function; reject: Function; }>; }[] = [];
const queue: { input: AnalyzeInput; resolve: (v: AnalyzeResult) => void; reject: (e: unknown) => void; }[] = [];
let nextId = 1;

function spawn() {
  const w = new Worker(new URL(FROM_SOURCE ? './analyze-worker.ts' : './analyze-worker.js', import.meta.url));
  const slot = { w, busy: false, jobs: new Map() };
  w.on('message', ({ id, ok, error }) => {
    const j = slot.jobs.get(id);
    slot.jobs.delete(id);
    slot.busy = false;
    if (j) error ? j.reject(Object.assign(new Error(error.message), { stack: error.stack })) : j.resolve(ok);
    pump();
  });
  // a crashed worker fails its job and is replaced on the next one
  w.on('error', (e) => { for (const j of slot.jobs.values()) j.reject(e); slot.jobs.clear(); pool.splice(pool.indexOf(slot), 1); pump(); });
  w.unref();
  pool.push(slot);
  return slot;
}

function pump() {
  while (queue.length) {
    let slot = pool.find((s) => !s.busy);
    if (!slot && pool.length < SIZE) slot = spawn();
    if (!slot) return;
    const { input, resolve, reject } = (queue.shift() as typeof queue[number]);
    slot.busy = true;
    slot.w.ref();
    const id = nextId++;
    slot.jobs.set(id, { resolve: (v: AnalyzeResult) => { slot.w.unref(); resolve(v); }, reject: (e: unknown) => { slot.w.unref(); reject(e); } });
    const { job, transfer } = toJob(input);
    slot.w.postMessage({ id, job }, transfer);
  }
}

// typed arrays of a snapshot are moved to the worker, not copied (the caller is done with them)
/** @param snap a Snapshot */
const buffersOf = (snap: { [k: string]: any; }|null|undefined) => (snap ? ['nodes', 'edges', 'locations'].map((k) => snap[k] && snap[k].buffer).filter((b) => b instanceof ArrayBuffer) : []);

function toJob(x: AnalyzeInput) {
  const scripts = (x.scripts || []).map((s) => ({ scriptId: s.scriptId, key: `map|${s.scriptId}|${s.text ? s.text.length : 0}|${s.mapUrl || ''}`, text: s.text || null }));
  const d = x.devOnly, lookup = d && d.devOnly;
  const devOnly = d && lookup ? {
    hermesc: d.hermesc,
    appHermes: lookup.stats.appHermes || null,
    sources: [...(d.sources || [])].map(([scriptId, text]) => { const key = `src|${scriptId}|${text.length}`; return { scriptId, key, text }; }),
  } : null;
  const grow = x.grow ? { base: x.grow.base, steps: x.grow.steps, heap: x.grow.heap } : null;
  const job = { snapshot: x.snapshot, meta: x.meta || null, scripts, toolScriptIds: x.toolScriptIds || [], visits: x.visits, root: x.root, appRoot: x.appRoot || null, reactVersion: x.reactVersion || null, devOnly, grow };
  // the growth baseline is copied: a growth check may compare against it again
  const transfer = buffersOf(x.snapshot);
  return { job, transfer };
}

/**
 * Growth comparison and/or leak analysis of one snapshot, off the main thread.
 * Without meta only the growth comparison runs. The snapshot can't be used by
 * the caller afterwards (its arrays move to the worker).
 */
export function analyzeOff(input: AnalyzeInput): Promise<{ report: any; grown: any; growthMs: number; analyzeMs: number; }> {
  if (process.env.LEAKTRAIL_NO_WORKER) return Promise.resolve(inline(input));
  return new Promise((resolve, reject) => { queue.push({ input, resolve, reject }); pump(); });
}

function inline(x: AnalyzeInput): AnalyzeResult {
  const scripts = (x.scripts || []).map((s) => ({ scriptId: s.scriptId, sourceMap: s.sourceMap }));
  let t = performance.now();
  const grown = x.grow ? growth(x.grow.base, x.snapshot, { steps: x.grow.steps, scripts, toolScriptIds: x.toolScriptIds, heapSeries: x.grow.heap }) : null;
  const growthMs = Math.round(performance.now() - t);
  t = performance.now();
  const report = x.meta ? analyze({ snapshot: x.snapshot, meta: x.meta, scripts, toolScriptIds: x.toolScriptIds, visits: x.visits, root: x.root, appRoot: x.appRoot, devOnly: x.devOnly ? x.devOnly.devOnly : null, reactVersion: x.reactVersion }) : null;
  return { report, grown, growthMs, analyzeMs: Math.round(performance.now() - t) };
}
