// Where the package's own files are. src/lib/x.ts (a checkout, run as TypeScript with
// Node's type stripping, Node 22.18+) and dist/lib/x.js (the built package) are both two
// levels under the package root, so one relative step finds it from either.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

/** The package root as a file URL (with a trailing slash). */
export const PKG_ROOT = new URL('../../', import.meta.url);
/** True when running the .ts sources, false from the built dist/. */
export const FROM_SOURCE = import.meta.url.endsWith('.ts');

/** A path relative to the package root (package.json, ui/index.html, assets/…), as a file URL. */
export const pkgUrl = (rel: string) => new URL(rel, PKG_ROOT);
/** The same as a file system path. */
export const pkgPath = (rel: string) => fileURLToPath(pkgUrl(rel));

/** The CLI's entry point: what `leaktrail init` and the Expo plugin start in a child process. */
export const BIN = pkgPath(FROM_SOURCE ? 'src/bin/leaktrail.ts' : 'dist/bin/leaktrail.js');
/** The dashboard page: static HTML at the package root; its script is built to dist/ui/app.js. */
export const PAGE_HTML = pkgUrl('ui/index.html');
export const PAGE_SCRIPT = pkgUrl('dist/ui/app.js');

/** The built dashboard script. A checkout has to build it first (`npm run build`): a browser cannot run .ts. */
export function readPageScript(): string {
  try {
    return fs.readFileSync(PAGE_SCRIPT, 'utf8');
  } catch {
    throw new Error('dist/ui/app.js is missing: run `npm run build` in packages/cli (the dashboard script is built from src/ui/app.ts)');
  }
}
