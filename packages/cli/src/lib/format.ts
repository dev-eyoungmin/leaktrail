import { formatAndroidNative } from './native-android.ts';
import type { MemSample, StackFrame } from './types.ts';
import type { HeldBy } from './analyze.ts';

const stackSameAsCulprit = (l: any) => { const own = l.stack.filter((f: any) => f.kind !== 'react'); return own.length === 1 && own[0].file === l.culprit.file && own[0].line === l.culprit.line; };

/** Allocation stack (F16) in one line: your code and libraries, innermost first; React's own frames counted. */
export function stackLine(st: StackFrame[]) {
  const own = st.filter((f) => f.kind !== 'react');
  const shown = own.slice(0, 3).map((f) => `${f.file}:${f.line}${f.function && f.function !== '(anonymous)' ? ' ' + f.function : ''}`);
  const more = own.length - shown.length, react = st.length - own.length;
  return [shown.join(' ← ') || '(React only)', more ? `+${more} more` : '', react ? `+${react} React` : ''].filter(Boolean).join(' · ');
}

// Report shapes as the formatters read them. Reports are built in analyze.ts,
// growth.ts, memory.ts and native-heap.ts; only the fields read here are named.
/** One step of a retainer path. */
export type PathStep = { name: string, kind?: string, [k: string]: any };
/** A leak in a report. */
export type Leak = { id: string, component: string, type: string, componentPath: string, signature: string,
  retainedBytes: number, bytesPerVisit: number, culprit: { file: string, line?: number | null, what: string, heldBy?: HeldBy },
  path: PathStep[], [k: string]: any };
/** A component the report says is not a leak (kept by DevTools, React internals, dev builds). */
export type NotLeak = { componentPath: string, fibers: number, [k: string]: any };
/** A leak report (analyze.ts). */
export type Report = { leaks: Leak[], notLeaks: { keptByDevTools: NotLeak[], reactTransient: NotLeak[], devBuildOnly?: NotLeak[], heldByWorklets?: NotLeak[] },
  stats: any, [k: string]: any };
/** Something that grew on every visit (growth.ts). */
export type GrowthItem = { kind: string, path: string[], perVisit: number, bytesPerVisit: number, module?: string | null, holder?: string, [k: string]: any };
/** The growth part of a report (growth.ts). */
export type Growth = { steps: number, heapGrowthPerVisit?: number | null, grows: GrowthItem[], devOnly: Array<{ devOnly: string, perVisit: number }>, workletHeld?: GrowthItem[] };
/** The whole-app memory part of a report (core.ts, from memory.ts readings). */
export type Memory = { platform: string, source: string, visits: number, samples: MemSample[],
  perVisitKB: Record<string, number>, grows: Array<{ metric: string, perVisitKB: number, jsAlsoGrows?: boolean }>, rough?: boolean };
/** A native class that gained instances (iOS). */
export type NativeClass = { cls: string, type: string, binary: string, countBefore: number, countAfter: number, perVisitCount: number, perVisit: number };
/** A stack frame that owns or allocated native memory (Android). */
export type NativeFrame = { name: string, where: string, fn?: string, src?: string, lib?: string, java?: boolean, calledFrom?: string | null };
/** Native memory kept by one owner (Android). */
export type NativeGroup = { kind: string, label: string, perVisit: number, bytes: number, held?: number, cache?: boolean,
  owner?: NativeFrame | null, site: NativeFrame, stack: string[] };
/** Who keeps native memory (native-heap.ts): not recorded, iOS classes, or Android groups. */
export type NativeHeapSkipped = { skipped: string, platform?: undefined };
export type NativeHeapIos = { skipped?: undefined, platform: 'ios', visits: number, classes: NativeClass[], scanMs: number[],
  raw?: { perVisit: number } | null };
export type NativeHeapAndroid = { skipped?: undefined, platform?: 'android', visits: number, source: string,
  groups: NativeGroup[], devOnly: NativeGroup[], emulatorOnly?: NativeGroup[] | null,
  heldBytes: number, allocatedBytes: number, samplingBytes?: number, symbols?: { why?: string } | null };
export type NativeHeap = NativeHeapSkipped | NativeHeapIos | NativeHeapAndroid;
/** One native owner row for the dashboard and the terminal. */
export type NativeRow = { owner: string, where: string, stack: string, kind: string, cache: boolean, per: string, perBytes: number,
  from: { cls: string, pkg: string } | null };
/** One native class row (iOS). */
export type NativeClassRow = { cls: string, type: string, binary: string, objects: string, per: string, perBytes: number };
/** nativeRows() output. */
export type NativeRows = { how: string, none: string | null, rows: NativeRow[], classes: NativeClassRow[], notes: string[] };

const kb = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : b >= 1024 ? `${(b / 1024).toFixed(1)} KB` : `${b} B`);

function pathLine(path: PathStep[], component: string) {
  const parts = [];
  for (const d of path) {
    if (d.kind === 'closure') parts.push(`fn ${d.file}:${d.line}`);
    else if (d.kind === 'bound') parts.push('setState');
    else if (d.kind === 'scope') { if (d.module) parts.push(`module ${d.file}`); continue; }
    else if (d.kind === 'synthetic') parts.push(d.name);
    else if (/^ArrayStorage|^HiddenClass|^PropStorage|^DictPropertyMap/.test(d.name)) continue;
    else if (d.name === 'FiberNode') { parts.push(component); continue; }
    else if (/^(JSSet|JSMap|JSArray)$/.test(d.name)) parts.push(`${d.via && !/^\[|^\d+$/.test(d.via) ? d.via + ' ' : ''}(${d.name.replace('JS', '')})`);
    else if (d.name !== 'HiddenClass' && d.name !== 'Environment') parts.push(d.name);
  }
  return parts.join(' → ');
}


/** How many closed instances are still held: facts, no guess about release builds.
 * @param l a leak (reads instances, visits, held, closed, screen...) */
export function heldText(l: Leak) {
  if (l.visits > 1 && l.grows) return `${l.instances}/${l.visits} visits — grows every visit`;
  if (l.held === 'several') return `${l.heldOnScreen} of ${l.closed} closed${l.screen && !/^(ActivityView|Activity|View|Fragment|Freeze|DelayedFreeze|Suspense|Screen|MaybeScreen|ScreenContainer|ScreenStack|Anonymous)$/.test(l.screen) && l.screen !== l.component ? ' on ' + l.screen : ''} still held`;
  if (l.held === 'latest-only') return `only the last of ${l.closed} closed${l.screens && l.screens.length > 1 ? ' (on each of ' + l.screens.length + ' screens)' : ''} still held`;
  if (l.held === 'single') return 'closed once, still held — close it again to see if more stay';
  return `${l.instances} kept`;
}

/** References that exist only in development builds (Hermes debug scopes, React dev fields). */
export function devOnlyText(r: Report) {
  // one line per component: how many, and every reason seen
  const by = new Map();
  for (const x of r.notLeaks?.devBuildOnly || []) {
    const name = x.componentPath.split(' > ').pop();
    const g = by.get(name) || by.set(name, { n: 0, why: new Set() }).get(name);
    g.n += x.fibers;
    const at = x.closure ? ` (${x.closure.file}:${x.closure.line})` : '';
    g.why.add(x.field ? `React dev field \`${x.field}\`` : x.scopeLink ? `Hermes debug scope links to the enclosing call${at}` : x.variable ? `unused variable \`${x.variable}\`${at} kept by Hermes debug scope` : 'development-only reference');
  }
  return [...by].map(([name, g]) => `${name} ×${g.n} — ${[...g.why].join('; ')}`);
}

/** One line when the heap snapshot itself could not be made consistent. */
export function snapshotWarning(r: Report) {
  const f = r.stats?.snapshotRepair;
  if (!f || f.ok) return null;
  return `The heap snapshot is inconsistent (${f.extraEdges} edges without a node, not located): retainer paths may be wrong. Run the check again.`;
}

/** One line when the release-build filter could not run. */
export function devOnlyWarning(r: Report) {
  const d = r.stats?.devOnly;
  if (!d || d.available !== false) return null;
  return `Development-only references were not filtered (${d.reason}): a path may exist only in development builds.`;
}

export function formatReport(r: Report, { visits, flowName }: { visits: number; flowName?: string; }) {
  const out = [];
  const perVisit = !(r.flow && r.flow.visitsKnown === false);
  out.push(`leaktrail — ${flowName} · ${perVisit ? `${visits} visit(s)` : 'visits not given'} · ${r.stats.snapshotBytes ? `snapshot ${kb(r.stats.snapshotBytes)} · analyzed in ${r.stats.analyzeMs} ms` : 'nothing closed was still held after a GC, so no snapshot was needed'}`);
  if (r.app?.label) out.push(`app       ${r.app.label}`);
  out.push('');
  if (!r.leaks.length) out.push('No leaks.');
  else {
    out.push(`LEAKS (${r.leaks.length})`);
    for (const l of r.leaks) {
      const growth = heldText(l);
      out.push(`  ${l.id}  ${l.component.padEnd(22)} ${l.type.padEnd(17)} ${kb(l.retainedBytes).padStart(9)}  ${perVisit ? `(${kb(l.bytesPerVisit)}/visit)  ` : ''}${growth}`);
      out.push(`      where    ${l.componentPath}`);
      out.push(`      culprit  ${l.culprit.file}${l.culprit.line ? ':' + l.culprit.line : ''} — ${l.culprit.what}`);
      out.push(`      path     ${pathLine(l.path, l.component)}`);
      // only when it says more than the culprit line (a callback made in an effect is just that line plus React)
      if (l.stack && !stackSameAsCulprit(l)) out.push(`      made at  ${stackLine(l.stack)}`);
      out.push(`      id       ${l.signature}`);
    }
  }
  const dt = r.notLeaks.keptByDevTools, rt = r.notLeaks.reactTransient, dv = devOnlyText(r), wk = r.notLeaks.heldByWorklets || [];
  if (dt.length || rt.length || dv.length || wk.length) {
    out.push('');
    out.push('NOT LEAKS');
    if (wk.length) out.push(`  kept by the worklet runtime until it collects garbage (a callback handed to a worklet with scheduleOnRN / runOnJS, by your code or a library; nothing to clean up in your code): ${wk.map((x) => `${x.componentPath.split(' > ').pop()} ×${x.fibers} (${x.file}:${x.line})`).join(', ')}`);
    if (dv.length) out.push(`  kept only by development-build references (release builds do not have them): ${dv.join('; ')}`);
    if (dt.length) out.push(`  kept only by React DevTools (dev builds only): ${dt.map((x) => `${x.componentPath.split(' > ').pop()} ×${x.fibers}`).join(', ')}`);
    if (rt.length) out.push(`  React internal, released on next render: ${rt.map((x) => `${x.componentPath.split(' > ').pop()} ×${x.fibers}`).join(', ')}`);
  }
  for (const warn of [snapshotWarning(r), devOnlyWarning(r)].filter(Boolean)) {
    out.push('');
    out.push(`NOTE  ${warn}`);
  }
  if (r.ignored && r.ignored.length) {
    out.push('');
    out.push(`IGNORED (${r.ignored.length}, leaktrail.config.json)`);
    for (const x of r.ignored) out.push(`  ${x.signature} — ${x.reason}`);
  }
  if (r.growth) {
    out.push('');
    out.push(...formatGrowth(r.growth));
  }
  if (r.memory) {
    out.push('');
    out.push(...formatMemory(r.memory));
  }
  if (r.nativeHeap) {
    out.push('');
    out.push(...formatNativeHeap(r.nativeHeap));
  }
  if (r.native) {
    out.push('');
    out.push(...formatAndroidNative(r.native));
  }
  if (r.toast) {
    out.push('');
    out.push(r.toast.shown ? `in-app notice: shown ("${r.toast.text}")` : `in-app notice: not shown — ${r.toast.why}`);
  }
  return out.join('\n');
}

const kbs = (k: number) => (Math.abs(k) >= 1024 ? `${(k / 1024).toFixed(1)} MB` : `${k} KB`);
const signed = (k: number) => `${k >= 0 ? '+' : '−'}${kbs(Math.abs(k))}`;
/** Growth part of a report (docs/31 §1): what got bigger on every visit. Not leaks: observed growth. */
export function formatGrowth(g: Growth) {
  const out = [`GROWS EVERY VISIT (JS heap, ${g.steps} visit(s) between two snapshots${g.heapGrowthPerVisit != null ? ` · heap after GC ${g.heapGrowthPerVisit >= 0 ? '+' : ''}${kb(g.heapGrowthPerVisit)}/visit` : ''})`];
  if (g.steps < 2) out.push('  one visit between the snapshots: "grew", not yet "grows every visit" (visit 3+ times)');
  if (!g.grows.length) out.push('  nothing grew by at least one entry per visit');
  for (const x of g.grows) {
    out.push(`  ${x.kind.padEnd(6)} ${x.module ? `in ${x.module}` : x.holder}: ${x.entriesBefore} → ${x.entriesAfter} entries (+${x.perVisit}/visit), ${kb(x.bytesPerVisit)}/visit${x.sample ? ` · entry ${x.sample}` : ''}${x.closedComponents ? ' · holds closed screens (see LEAKS)' : ''}${x.nativeObjects ? ` · its entries own native objects (${x.nativeObjects} new, e.g. Skia images): the size here is their JS side only, their memory is native (see NATIVE MEMORY OWNERS and APP MEMORY)` : ''}${x.wasEmpty ? ' · was empty at the start: a cache still filling up looks the same (visit more times)' : ''}`);
    out.push(`         path ${x.path.join(' ')}`);
  }
  if (g.devOnly.length) out.push(`  development build only (not in release): ${g.devOnly.map((x) => `${x.devOnly} +${x.perVisit}/visit`).join(', ')}`);
  if (g.workletHeld?.length) out.push(`  kept by the worklet runtime until it collects garbage (the callbacks under NOT LEAKS): native code +${g.workletHeld.map((x) => x.perVisit).join(', +')}/visit`);
  return out;
}
/** Who keeps native memory part (docs/32). */
export function formatNativeHeap(n: NativeHeap|null|undefined) {
  if (!n) return [];
  if (n.skipped !== undefined) return [`NATIVE MEMORY OWNERS: not recorded (${n.skipped})`]; // even with no reason given
  if (n.platform === 'ios') {
    const out = [`NATIVE OBJECTS BY CLASS (iOS simulator, macOS heap, before and after ${n.visits} visit(s)):`];
    if (!n.classes.length) out.push(`  no class gained instances on average every visit (${kb(16 * 1024)}+ per visit)`);
    for (const c of n.classes) out.push(`  ${c.cls} (${c.type}, ${c.binary}) · ${c.countBefore} → ${c.countAfter} objects · +${c.perVisitCount}/visit · ${kb(c.perVisit)}/visit`);
    if (n.raw) out.push(`  memory blocks without a class (malloc, C/C++ without a vtable): ${signed(Math.round(n.raw.perVisit / 1024))}/visit (no owner: no allocation stacks on iOS)`);
    out.push(`  two scans (${n.scanMs.map((x) => (x / 1000).toFixed(1) + ' s').join(', ')}, the app keeps running): an average over the visits, not proof every visit adds; caches filling count too`);
    return out;
  }
  const out = [`NATIVE MEMORY OWNERS (Android heapprofd, ${n.visits} visit(s), after a Java GC): ${kb(n.heldBytes)} still held of ${kb(n.allocatedBytes)} allocated while recording`];
  if (!n.groups.length) out.push(`  nothing kept at least ${kb(32 * 1024)} per visit`);
  for (const g of n.groups) {
    const who = g.owner ? g.owner.where : `${g.site.where} (no app code on the stack)`;
    out.push(`  ${g.label}: ${who} · ${kb(g.perVisit)}/visit${g.cache ? ' · a cache on the stack: it may stop growing at its limit' : ''}${g.owner && g.owner.calledFrom ? ` · called from ${g.owner.calledFrom}` : ''}${g.owner && g.site.fn !== g.owner.fn ? ` · allocated in ${g.site.where}` : ''}`);
    if (g.stack && g.stack.length) out.push(`         stack ${g.stack.slice(0, 5).join(' ← ')}`);
  }
  if (n.devOnly && n.devOnly.length) out.push(`  development build only (not in release): ${n.devOnly.map((g) => `${g.label.replace(/ \(.*\)$/, '')} ${kb(g.perVisit)}/visit`).join(', ')}`);
  if (n.emulatorOnly && n.emulatorOnly.length) out.push(`  emulator only (not on phones): its graphics driver ${kb(n.emulatorOnly.reduce((x, g) => x + g.perVisit, 0))}/visit`);
  if (n.symbols && n.symbols.why) out.push(`  function names of the app's native libraries: ${n.symbols.why}`);
  out.push(`  ${n.source}: allocations of that size or more are exact, smaller ones are estimated; memory a cache frees later (on low memory) counts as held`);
  return out;
}
const MEM = ({ totalKB: 'whole app', nativeKB: 'native heap', graphicsKB: 'graphics', bitmapsKB: 'bitmaps', javaKB: 'Java heap', jsKB: 'JS heap (after GC)' } as Record<string, string>);
/** Whole-app memory part (docs/31 §2): per-visit change by kind, read from outside the app. */
export function formatMemory(m: Memory) {
  const per = Object.entries(m.perVisitKB).filter(([k]) => MEM[k]).map(([k, v]) => `${MEM[k]} ${signed(v)}`).join(' · ');
  const out = [`APP MEMORY (${m.platform === 'android' ? 'Android' : 'iOS simulator'}, ${m.source}, ${m.samples.length} readings over ${m.visits} visit(s)): per visit ${per}`];
  if (m.rough) out.push('  two readings (start and end): rough, the app\'s memory moves by several MB on its own; `leaktrail run --flow` reads it after every visit');
  for (const g of m.grows.filter((x) => x.metric !== 'jsKB')) out.push(`  ${MEM[g.metric] || g.metric} went up after every visit (${signed(g.perVisitKB)}/visit)${g.jsAlsoGrows ? '; the JS heap grows too (see GROWS EVERY VISIT)' : '; the JS heap does not: native code or images'}`);
  if (!m.grows.length && !m.rough) out.push('  nothing went up after every visit');
  out.push('  observed, not proof: caches may still be filling; simulator and emulator numbers differ from phones');
  return out;
}

// ---- native memory owners for the dashboard and the terminal (docs/32, mock/native-v1) ----
const javaClass = (s: string|null|undefined) => {
  const parts = String(s || '').replace(/ \(lambda\).*$/, '').replace(/\$.*$/, '').split('.');
  let i = parts.length - 1;
  while (i > 0 && !/^[A-Z]/.test(parts[i])) i--;
  return { cls: parts[i] || '', pkg: parts.slice(0, i).join('.') };
};
const kbText = (b: number) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.round(b / 1024)} KB`);
/** A native heap result → short rows: { how, rows | classes, none, notes }. */
export function nativeRows(n: NativeHeap|null|undefined): NativeRows|null {
  if (!n) return null;
  if (n.skipped !== undefined) return { how: 'not recorded', none: n.skipped, rows: [], classes: [], notes: [] };
  if (n.platform === 'ios') {
    return {
      how: `macOS heap, before and after (iOS simulator) · each scan ${n.scanMs.map((x) => (x / 1000).toFixed(0)).join('–')} s, the app keeps running`,
      rows: [],
      classes: n.classes.map((c) => ({ cls: c.cls, type: c.type, binary: c.binary, objects: `${c.countBefore} → ${c.countAfter}`, per: `+${c.perVisitCount} · ${kbText(c.perVisit)}`, perBytes: c.perVisit })),
      none: n.classes.length ? null : `No class gained instances every visit (16 KB+ per visit) in ${n.visits} visit${n.visits === 1 ? '' : 's'}.`,
      notes: [...(n.raw ? [`Memory blocks without a class (malloc, C++ without a vtable): ${n.raw.perVisit >= 0 ? '+' : '−'}${kbText(Math.abs(n.raw.perVisit))}/visit, no owner on iOS (no allocation stacks).`] : []), 'An average over the visits; a cache that is still filling looks the same.'],
    };
  }
  const interval = n.samplingBytes || 65536;
  const rows = n.groups.map((g) => {
    const o = g.owner, s = g.site;
    const java = o ? o.java : false;
    // Java owner: Class.member (the package goes on the line below)
    const name = o ? (java ? `${javaClass(o.name).cls}${o.name.slice(o.name.indexOf(javaClass(o.name).cls) + javaClass(o.name).cls.length)}` : o.name) : s.name || '?';
    const where = o
      ? (java ? `${javaClass(o.fn).pkg}.${javaClass(o.fn).cls} (Java/Kotlin)` : [o.src, o.lib].filter(Boolean).join(' · '))
      : `${[s.src, s.lib].filter(Boolean).join(' · ')} · no app code on the stack`;
    const avg = g.bytes / Math.max(1, g.held || 1);
    const from = o && o.calledFrom ? javaClass(o.calledFrom) : null;
    return {
      owner: name, where,
      // short: function names with the file name only, Java classes without their package
      stack: (g.stack || []).slice(0, 3).map((x) => x.replace(/, in the app\)/, ')').replace(/ \((?:[^()]*\/)?([^/()]+)\)$/, ' ($1)').replace(/^(?:[a-z_][\w]*\.)+(?=[A-Z])/, '')).join(' ← '),
      kind: g.kind === 'native' ? (java ? 'native memory (Java/Kotlin)' : 'native code (C/C++)') : g.label.replace(/ \(JS memory itself.*\)$/, ''),
      cache: !!g.cache,
      per: `${avg <= interval ? 'about ' : ''}${kbText(g.perVisit)}`, perBytes: g.perVisit,
      from: from && from.cls ? from : null,
    };
  });
  const not = [...n.devOnly.map((g) => `${g.kind === 'rn-debug' ? 'React Native’s debug LeakChecker' : g.label.replace(/ \(.*\)$/, '')} ${kbText(g.perVisit)}/visit (development builds only)`), ...(n.emulatorOnly || []).map((g) => `the emulator’s graphics driver ${kbText(g.perVisit)}/visit`)];
  return {
    how: `Android heapprofd, after a Java GC · held ${kbText(n.heldBytes)} of ${kbText(n.allocatedBytes)} allocated`,
    rows, classes: [],
    none: rows.length ? null : `Nothing kept 32 KB or more on every visit (${n.visits} visit${n.visits === 1 ? '' : 's'}).`,
    notes: [
      ...(not.length ? [`Not your app: ${not.join(', ')}.`] : []),
      `Allocations under ${Math.round(interval / 1024)} KB are sampled, so their sizes are about.`,
      ...(n.symbols && n.symbols.why ? [`Function names of the app’s own libraries: ${n.symbols.why}.`] : []),
    ],
  };
}
