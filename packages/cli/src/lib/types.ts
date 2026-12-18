// Shared types for the CLI (docs/33 §4). Types only: nothing here exists at run time,
// so import them with `import type`.

import type { PauseInfo, growthCheck } from './core.ts';
import type { Report, nativeRows } from './format.ts';
import type { IgnoreEntry } from './config.ts';
import type { workOn } from './work.ts';
import type { MemGrowth } from './memory.ts';

// ── errors ──────────────────────────────────────────────────────────────
/** An Error with a machine-readable code (NO_APP, AMBIGUOUS, NO_MATCH, ...). */
export interface CodedError extends Error {
  code?: string;
  targets?: MetroTarget[];
  pageRemoved?: boolean;
}

// ── Metro / device ──────────────────────────────────────────────────────
/** One entry of Metro's /json/list. */
export interface MetroTarget {
  id: string;
  title?: string;
  description?: string;
  appId?: string;
  deviceName?: string;
  webSocketDebuggerUrl: string;
  reactNative?: { logicalDeviceId?: string; capabilities?: Record<string, boolean> };
  [k: string]: unknown;
}

export interface ConnectOpts { port?: number; host?: string; device?: string }
export interface PickOpts { device?: string; port?: number }
export interface WithAppOpts { idle?: boolean; device?: string }
export interface DeviceIds { udid?: string | null; serial?: string | null }

// ── app memory (memory.ts) ─────────────────────────────────────────────
/** One reading of the app's whole memory, in KB (null: not on this platform). */
export interface MemSample {
  at: number;
  totalKB: number;
  javaKB: number | null;
  nativeKB: number | null;
  graphicsKB: number | null;
  codeKB: number | null;
  bitmaps: number | null;
  bitmapsKB: number | null;
  /** JS heap after a GC (growth checks) */
  jsKB?: number | null;
  /** JS heap without a GC (live readings; moves with garbage) */
  jsAllocKB?: number | null;
}

export interface MemReader {
  platform: 'android' | 'ios';
  source: string;
  sample: () => Promise<MemSample | null>;
}

// ── heap snapshot ───────────────────────────────────────────────────────
/** A parsed Hermes heap snapshot (snapshot-stream.ts, or plain arrays in tests). */
/** One frame of an allocation stack (F16): where the leaked object was created, innermost first. */
export interface StackFrame {
  function: string;
  file: string;
  line: number;
  column: number;
  kind: 'app' | 'lib' | 'react';
  package?: string;
}

export interface Snapshot {
  snapshot: { meta: any; node_count?: number; edge_count?: number };
  nodes: Uint32Array | number[];
  edges: Uint32Array | number[];
  locations?: Uint32Array | number[];
  strings: string[];
  [k: string]: unknown;
}

/** A script the app ran, with its source map (text or parsed). */
export interface ScriptMap {
  scriptId: number | string;
  /** text, parsed JSON or a parsed map (AnyMap) */
  sourceMap?: any;
  text?: string;
  mapUrl?: string;
  key?: string;
  [k: string]: unknown;
}

// ── analysis ────────────────────────────────────────────────────────────
export interface AnalyzeOpts {
  snapshot?: Snapshot;
  snapshotText?: string;
  meta?: any[];
  sourceMap?: string | object;
  scriptId?: number | string;
  scripts?: ScriptMap[] | null;
  toolScriptIds?: Array<number | string>;
  visits?: number;
  root?: string;
  appRoot?: string | null;
  devOnly?: DevOnly | null;
  reactVersion?: string | null;
}

export interface GrowthOpts {
  steps?: number;
  scripts?: ScriptMap[];
  toolScriptIds?: Array<number | string>;
  heapSeries?: any;
  maxGroups?: number;
}

export interface DevOnly {
  creationAt: (scriptId: any, line0: number, col0: number) => any;
  stats?: any;
  [k: string]: unknown;
}

/** What core.ts hands to analyzeOff (analyze-pool.ts). */
export interface AnalyzeInput {
  snapshot: Snapshot;
  /** without meta only the growth comparison runs */
  meta?: any[] | null;
  scripts?: ScriptMap[];
  toolScriptIds?: Array<number | string>;
  visits?: number;
  root?: string;
  appRoot?: string | null;
  reactVersion?: string | null;
  /** core.ts's dev-only lookup: hermesc, the scripts' sources, and the lookup itself */
  devOnly?: { devOnly: DevOnly | null; hermesc?: any; sources?: Map<number | string, string>; reason?: string } | null;
  /** compare with this growth baseline first (copied: it may be compared again) */
  grow?: { base: any; steps: number; heap?: any } | null;
}

/** The same, as it crosses to the worker: texts keyed so each worker parses them once. */
export interface AnalyzeJob {
  snapshot: Snapshot;
  meta: any[] | null;
  scripts: Array<{ scriptId: number | string; key: string; text: string | null }>;
  toolScriptIds: Array<number | string>;
  visits?: number;
  root?: string;
  appRoot: string | null;
  reactVersion: string | null;
  devOnly: { hermesc: any; appHermes: any; sources: Array<{ scriptId: number | string; key: string; text: string }> } | null;
  grow: { base: any; steps: number; heap?: any } | null;
}

export interface AnalyzeResult {
  report: any | null;
  grown: any | null;
  growthMs: number;
  analyzeMs: number;
}

// ── dashboard server ────────────────────────────────────────────────────
export interface ServeUiOpts {
  /** Metro port (one app, or every app on it) */
  port?: number;
  /** several Metro ports: one dashboard for every app on them (docs/33) */
  ports?: number[] | null;
  uiPort?: number;
  open?: boolean;
  root?: string;
  udid?: string;
  device?: string;
  e2e?: boolean;
  headless?: boolean;
  say?: ((s: string) => void) | null;
  quiet?: boolean;
  iosClasses?: boolean;
  /** F16: record allocation stacks while attached (slows allocation in the app) */
  stacks?: boolean;
  /** F11: one line in the app when a Confirm finds leaks (toast.ts) */
  toast?: boolean;
}

/** The app a message is about: d1, d2, ... (one per app, docs/33 §2). */
export type DevId = string;

/** Fields every server message carries: seconds since the server started, and
 *  which app it is about (set by the session; absent on server-wide messages). */
interface MsgBase { at: number; dev?: DevId }

/** One component path in a runtime event (closed: with name and screen; freed: with dt). */
export interface EvItem { path: string; n: number; name?: string; screen?: string; dt?: number }

/** A runtime event from the app (live mode, __leaktrail_emit; runtime/src/index.ts).
 *  t: the app's clock; at: seconds since the server started (added by the server). */
type EvBase = { t: number; at: number };
type EvWatched = EvBase & { name: string; path: string; screen?: string; closedAt: number; unmounted: number };
export type RuntimeEv =
  | (EvBase & { e: 'closed' | 'freed' | 'devtools'; items: EvItem[] })
  | (EvBase & { e: 'gc'; og: number; forced?: boolean })
  | (EvWatched & { e: 'suspect'; suspect: number; forced?: boolean })
  | (EvWatched & { e: 'active'; active: number });

/** Check now: what the runtime judged after one GC, and how long the app's JS was blocked. */
export interface QuickResult {
  held?: number;
  watching?: number;
  ms?: number;
  pause?: { blockedMs: number; maxBlockMs: number; [k: string]: any } | null;
  totalMs: number;
  [k: string]: any;
}

/** Growth check result as the server sends it (core.ts growthCheck plus what the session adds). */
export type GrowthReport = Awaited<ReturnType<typeof growthCheck>> & {
  screen?: string | null;
  device?: string;
  native?: ReturnType<typeof nativeRows>;
};

export type ConnState = 'waiting' | 'choose' | 'connected' | 'reconnecting';

/** Messages the server pushes to the page (SSE) and the terminal, by `type`.
 *  Every message about one app carries `dev`. Runtime events carry their own time (`ev.at`). */
export type ServerMsg =
  | { type: 'ev'; dev?: DevId; ev: RuntimeEv }
  | MsgBase & (
  | { type: 'hello'; port: number; ports: number[]; multi: boolean; root: string; ignore: number; ignoreList: IgnoreEntry[]; auto: boolean; e2e: boolean }
  | { type: 'ports'; ports: Array<{ port: number; up: boolean; apps: number }> }
  | { type: 'device'; dev: DevId; port: number }
  | {
      type: 'conn'; state: ConnState; port: number;
      /** connected */
      app?: string; device?: string; runtime?: string; info?: AppInfo | null;
      /** connected again after a JS reload: why */
      reloaded?: string;
      /** choose: several apps and none picked */
      message?: string; choices?: Array<{ id: string; app: string; device: string }>;
      /** choose: the --device value, and why it did not pick one app ('NO_MATCH' | 'AMBIGUOUS') */
      want?: string; code?: string;
      /** reconnecting */
      reason?: string;
    }
  | ({ type: 'quick'; auto?: boolean } & QuickResult)
  /** Confirm: running (pause: the estimate, once known), done (always with the report) or error */
  | { type: 'check'; id: number; name?: string; state: 'running'; pause?: PauseInfo; report?: undefined; error?: undefined }
  | { type: 'check'; id: number; name?: string; state: 'done'; report: Report; pause?: undefined; error?: undefined }
  | { type: 'check'; id: number; name?: string; state: 'error'; error: string; pause?: undefined; report?: undefined }
  | { type: 'growth'; state: 'started'; closes: Array<[string, number]>; snapshotMs?: number; native?: string | null; nativeSkipped?: string | null }
  | { type: 'growth'; state: 'running' }
  | { type: 'growth'; state: 'done'; report: GrowthReport }
  | { type: 'growth'; state: 'error'; error: string }
  | { type: 'warm'; ms: number; scripts: number }
  | { type: 'autoState'; state: 'nothing' | 'busy' | 'idle'; waiting: number }
  /** leaktrail's own cost in the app (runtime selfCost) */
  | { type: 'cost'; cost: {
      heapBytes?: number;
      /** JS time in ms (runtime selfCost); scanMsTotal: absent from older runtimes */
      unmountMsTotal: number; flushMsTotal: number; tickMsTotal: number; scanMsTotal?: number;
      flushMaxSliceMs: number; tickMaxSliceMs: number;
      slicesOver1ms: number; slicesOver1msWithGC: number; watchesHeld: number;
      [k: string]: any;
    } }
  /** iOS simulator dylib report, or Android native views after Confirm */
  | { type: 'native'; native: any }
  | { type: 'work'; work: NonNullable<Awaited<ReturnType<typeof workOn>>> }
  | { type: 'mem'; platform: string; source: string; sample: MemSample }
  | { type: 'memtrend'; items: MemGrowth[] }
  | { type: 'reset'; why: string }
  | { type: 'auto'; on: boolean }
  | { type: 'ignored'; signature: string; reason?: string; count: number; list: IgnoreEntry[] }
  | { type: 'bye' }
  | { type: 'e2e'; state: 'running'; command: string }
  | { type: 'e2e'; state: 'runner-exit'; code: number | null }
  | { type: 'e2e'; state: 'checked'; name: string; leaks: number; failing: number; againstBaseline: boolean }
  | { type: 'e2e'; state: 'done'; code: number; runnerCode: number | null; checks: number; failing: number }
);

/** A message before the server stamps `at` (UiServer.push). */
export type ServerMsgIn = ServerMsg extends infer M ? (M extends any ? Omit<M, 'at'> & { at?: number } : never) : never;

export interface AppInfo {
  appId?: string;
  device?: string;
  os?: string;
  reactNative?: string;
  /** set by device.ts appInfo */
  platform?: 'android' | 'ios';
  /** 'Expo Go' or 'development build' */
  app?: string;
  /** 'simulator', 'emulator' or 'device' (null: not known) */
  target?: string | null;
  [k: string]: unknown;
}

export interface UiServer {
  /** null with --no-ui (no page) */
  url: string | null;
  multi: boolean;
  ports: number[];
  connected: () => boolean;
  target: () => MetroTarget | null;
  confirm: (o?: { dev?: DevId; [k: string]: unknown }) => Promise<any>;
  quick: (dev?: DevId) => Promise<any>;
  growthStart: (dev?: DevId) => Promise<any>;
  growthCheck: (visits?: number | null, dev?: DevId) => Promise<any>;
  /** forget what closed before (start of a test); why: shown on the page */
  reset: (why?: string) => Promise<void>;
  on: (f: (m: ServerMsg) => void) => () => void;
  openDashboard: () => void;
  choose: (id: string) => any;
  devices: () => Array<{ dev: DevId; port: number; state: string; info: AppInfo | null }>;
  select: (dev: DevId) => boolean;
  selected: () => DevId | null;
  busy: (dev?: DevId) => boolean;
  app: (dev?: DevId) => AppInfo | null;
  /** a message for the page and the terminal (E2E runs: test progress) */
  push: (m: ServerMsgIn) => void;
  /** this session as one HTML file (F15) */
  html: () => string;
  close: () => Promise<void>;
}
