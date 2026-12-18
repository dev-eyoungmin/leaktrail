// Which closure-scope references exist only in development builds?
//
// Hermes with the debugger (every development build) compiles without
// optimisation: a function's scope keeps *all* its locals, so a closure keeps
// variables it never uses (verified in the app: an unused local outlives a full
// GC while a closure from the same function lives; `hermesc -O0` puts every
// local in the environment, `-O` only the captured ones). A heap snapshot of a
// dev build therefore has paths that release builds do not have.
//
// The snapshot names scope slots only by index. We compile the module that
// created the closure with the app's own hermesc twice:
//   -O0 -dump-lra : the scope's variables in slot order (the order the app uses)
//   -O  -dump-lra : the variables the same closure still captures in release
// A slot whose variable is not captured in release is a dev-only reference.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

export type Hermesc = { bin: string, version: string | null };
/** A created function's scope: its variable names (null: not known) and environment kind. */
export type ScopeInfo = { vars: string[] | null, env: string };
export type DevOnlyStats = { modules: number, compileMs: number, cached: number, failed: number, hermesc?: string | null, appHermes?: any };

const BIN = process.platform === 'darwin' ? 'osx-bin' : process.platform === 'win32' ? 'win64-bin' : 'linux64-bin';

/** The project's hermesc and its version (must match the app's Hermes). */
export function findHermesc(root: string): Hermesc|null {
  const req = createRequire(path.join(root, 'package.json'));
  const tries = [];
  try {
    const pj = req.resolve('hermes-compiler/package.json');
    tries.push({ bin: path.join(path.dirname(pj), 'hermesc', BIN, 'hermesc'), version: JSON.parse(fs.readFileSync(pj, 'utf8')).version });
  } catch {}
  try {
    const rn = path.dirname(req.resolve('react-native/package.json'));
    const rnReq = createRequire(path.join(rn, 'package.json'));
    try {
      const pj = rnReq.resolve('hermes-compiler/package.json');
      tries.push({ bin: path.join(path.dirname(pj), 'hermesc', BIN, 'hermesc'), version: JSON.parse(fs.readFileSync(pj, 'utf8')).version });
    } catch {}
    tries.push({ bin: path.join(rn, 'sdks', 'hermesc', BIN, 'hermesc'), version: null });
  } catch {}
  return tries.find((t) => fs.existsSync(t.bin)) || null;
}

/** Metro dev bundle → module start lines (each module starts with `__d(` at column 0). */
function modulesOf(text: string) {
  const lineStarts = [0];
  for (let k = text.indexOf('\n'); k >= 0; k = text.indexOf('\n', k + 1)) lineStarts.push(k + 1);
  const starts = [];
  for (let l = 0; l < lineStarts.length; l++) if (text.startsWith('__d(', lineStarts[l])) starts.push(l);
  return { lineStarts, starts };
}

/**
 * `hermesc -dump-lra -dump-source-location=loc` → Map("L:C" of a function's
 * own start → names of the scope it is created in, or [] when it gets none).
 * Layout of the dump, per function: its `scope %VSn [...]` lines, the header
 * (`function|arrow|method NAME(...)` + `source location: [file:L:C ...`), the body
 * (its CreateFunctionInst lines name the created function and the scope), `function_end`.
 */
export function parseIR(out: string): Map<string,ScopeInfo> {
  const header = new Map(); // IR name → "L:C"
  const created = []; // [IR name of created function, vars|null, env kind]
  let inBody: boolean|'ended' = false;
  let scopes = new Map(), lastHeader = (null as string | null);
  let envKind = new Map(); // value number → kind of environment, per function body
  for (const line of out.split('\n')) {
    if (line.startsWith('scope %VS')) {
      if (inBody === 'ended') { scopes = new Map(); inBody = false; }
      const m = line.match(/^scope (%VS\d+) \[(.*)\]\s*$/);
      if (m) scopes.set(m[1], m[2] ? m[2].split(', ').map((v) => v.slice(0, v.lastIndexOf(':')).trim()) : []);
      continue;
    }
    // "function f(", "arrow \"\"(", "method m(", "base constructor A(", "generator inner \"x 1#\"(" ...
    const h = !line.startsWith('source location') && line.match(/^(?:[a-z]+ )+("(?:[^"\\]|\\.)*"|[^\s("]+)\(/);
    if (h && !line.startsWith(' ')) {
      lastHeader = h[1];
      inBody = true;
      envKind = new Map();
      continue;
    }
    if (lastHeader && line.startsWith('source location: [')) {
      const m = line.match(/^source location: \[.*?:(\d+):(\d+) \.\.\./);
      if (m) header.set(lastHeader, `${m[1]}:${m[2]}`);
      lastHeader = null;
      continue;
    }
    lastHeader = null;
    if (line.startsWith('function_end')) { inBody = 'ended'; continue; }
    // environments made in this body: detached (no parent link) or linked to the enclosing scope
    const sc = line.match(/%(\d+) = (CreateScopeInst|HBCCreateFunctionEnvironmentInst|GetParentScopeInst|\w*ResolveScopeInst)\b[^,]*, (.*)$/);
    if (sc) {
      const kind = sc[2] === 'CreateScopeInst' ? (/^empty: any/.test(sc[3]) ? 'detached' : 'linked') : sc[2] === 'HBCCreateFunctionEnvironmentInst' ? 'linked' : 'other';
      envKind.set(sc[1], kind);
      continue;
    }
    const c = line.match(/Create(?:Function|Class)Inst \(:[^)]*\) \{[^}]*\} %(\d+): ([\w|]+), (%VS\d+|empty): any, %("(?:[^"\\]|\\.)*"|[^\s(]+)\(\): functionCode/);
    if (c) {
      const kind = c[2] === 'environment' ? envKind.get(c[1]) || 'other' : 'none';
      created.push([c[4], c[3] === 'empty' ? [] : scopes.get(c[3]) || null, kind]);
    }
  }
  const byLoc = new Map();
  for (const [name, vars, kind] of created) {
    const loc = header.get(name);
    // async functions and generators share their location with the inner
    // function Hermes makes for the body; the closure the app holds is the outer one
    if (loc && !(byLoc.has(loc) && name.startsWith('?anon_'))) byLoc.set(loc, { vars, env: kind });
  }
  return byLoc;
}

export function createDevOnly({ hermesc, sources, cacheDir = path.join(os.homedir(), '.cache', 'leaktrail', 'devonly') }: { hermesc: Hermesc|null|undefined; sources: Map<number|string,string>; cacheDir?: string; }) {
  if (!hermesc) return null;
  const mods = new Map(); // scriptId → modulesOf
  const compiled = new Map(); // `${scriptId}:${startLine}` → { O0, O }
  const stats: DevOnlyStats = { modules: 0, compileMs: 0, cached: 0, failed: 0 };
  fs.mkdirSync(cacheDir, { recursive: true });

  const compile = (code: string, opt: string): Map<string,ScopeInfo> => {
    const key = crypto.createHash('sha1').update('ir-v2').update(hermesc.bin).update(opt).update(code).digest('hex');
    const f = path.join(cacheDir, key + '.json');
    if (fs.existsSync(f)) { stats.cached++; return new Map(JSON.parse(fs.readFileSync(f, 'utf8'))); }
    const tmp = path.join(os.tmpdir(), `lt-devonly-${process.pid}-${key}.js`);
    fs.writeFileSync(tmp, code);
    const t0 = Date.now();
    try {
      const out = execFileSync(hermesc.bin, [opt, '-dump-lra', '-dump-source-location=loc', tmp], { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'ignore'] });
      const r = parseIR(out);
      fs.writeFileSync(f, JSON.stringify([...r]));
      return r;
    } finally {
      stats.compileMs += Date.now() - t0;
      fs.rmSync(tmp, { force: true });
    }
  };

  /** The module around a 0-based bundle line: compiled with line numbers kept. */
  const moduleAt = (scriptId: number|string, line0: number) => {
    const text = sources.get(scriptId);
    if (!text) return null;
    let m = mods.get(scriptId);
    if (!m) mods.set(scriptId, (m = modulesOf(text)));
    // last module start <= line0
    let lo = 0, hi = m.starts.length - 1, at = -1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (m.starts[mid] <= line0) { at = mid; lo = mid + 1; } else hi = mid - 1; }
    if (at < 0) return null;
    const s = m.starts[at];
    const key = `${scriptId}:${s}`;
    if (compiled.has(key)) return compiled.get(key);
    const endLine = at + 1 < m.starts.length ? m.starts[at + 1] : m.lineStarts.length;
    const from = m.lineStarts[s], to = endLine < m.lineStarts.length ? m.lineStarts[endLine] : text.length;
    // keep line numbers: pad with empty lines so module line N stays bundle line N
    const code = '\n'.repeat(s) + text.slice(from, to);
    let r: { O0: Map<string,ScopeInfo>; O: Map<string,ScopeInfo>; }|null = null;
    try {
      r = { O0: compile(code, '-O0'), O: compile(code, '-O') };
      stats.modules++;
    } catch {
      stats.failed++;
    }
    compiled.set(key, r);
    return r;
  };

  /**
   * For a closure at snapshot location (0-based line, column) in a script:
   * { layout: [names in slot order], release: Set(names) , fn: "L:C" of the creating function } or null.
   */
  /**
   * Closure at a snapshot location (0-based line and column) →
   *   layout:  its scope's variables in slot order, as the development build has them
   *   release: variables the release build's scope for it has (null: not created there)
   *   env:     release environment: 'detached' (no link to the enclosing scope),
   *            'linked', 'none' (no environment) or 'other' (not known)
   */
  const creationAt = (scriptId: number|string, line0: number, col0: number) => {
    const m = moduleAt(scriptId, line0);
    if (!m) return null;
    const k = `${line0 + 1}:${col0 + 1}`;
    const dev = m.O0.get(k);
    if (!dev || !dev.vars) return null;
    const rel = m.O.get(k);
    if (!rel || !rel.vars) return { layout: dev.vars, release: null, env: null };
    return { layout: dev.vars, release: new Set(rel.vars), env: rel.env };
  };

  return { creationAt, stats, hermesc };
}
