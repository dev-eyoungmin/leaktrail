// Runs Confirm's analysis (and the growth comparison) off the main thread
// (docs/33 §3): with several apps attached, one app's analysis must not hold up
// the others' live events, snapshots or the dashboard. Parsed source maps are
// kept here between jobs, keyed by the bundle.
import { parentPort } from 'node:worker_threads';
import { AnyMap } from '@jridgewell/trace-mapping';
import { analyze } from './analyze.ts';
import { growth } from './growth.ts';
import { createDevOnly } from './devonly.ts';
import { asError } from './errors.ts';
import type { TraceMap } from '@jridgewell/trace-mapping';
import type { AnalyzeJob } from './types.ts';

const MAX = 8; // bundles kept (each app on each reload is one)
const maps: Map<string,TraceMap> = new Map(); // key → AnyMap
const keep = <V>(m: Map<string,V>, k: string, v: V): V => { m.delete(k); m.set(k, v); if (m.size > MAX) m.delete((m.keys().next().value as string)); return v; };

function run(job: AnalyzeJob) {
  const scripts = job.scripts.map((s) => ({ scriptId: s.scriptId, sourceMap: maps.get(s.key) || (s.text ? keep(maps, s.key, new AnyMap(s.text)) : null) }));
  // a new one per job, as on the main thread (its numbers are per Confirm); hermesc results are cached on disk
  const d = job.devOnly;
  const devOnly = d ? createDevOnly({ hermesc: d.hermesc, sources: new Map(d.sources.map((x) => [x.scriptId, x.text])) }) : null;
  if (d && devOnly) { devOnly.stats.hermesc = d.hermesc.version; devOnly.stats.appHermes = d.appHermes; }
  let t = performance.now();
  const grown = job.grow ? growth(job.grow.base, job.snapshot, { steps: job.grow.steps, scripts, toolScriptIds: job.toolScriptIds, heapSeries: job.grow.heap }) : null;
  const growthMs = Math.round(performance.now() - t);
  t = performance.now();
  const report = job.meta ? analyze({ snapshot: job.snapshot, meta: job.meta, scripts, toolScriptIds: job.toolScriptIds, visits: job.visits, root: job.root, appRoot: job.appRoot, devOnly, reactVersion: job.reactVersion }) : null;
  return { report, grown, growthMs, analyzeMs: Math.round(performance.now() - t) };
}

const port = parentPort;
if (!port) throw new Error('analyze-worker.ts runs as a worker thread (analyze-pool.ts)');
port.on('message', ({ id, job }) => {
  try {
    port.postMessage({ id, ok: run(job) });
  } catch (err) { const e = asError(err);
    port.postMessage({ id, error: { message: e.message, stack: e.stack } });
  }
});
