// Builds dist/inject.js: the runtime as one self-installing script that the
// CLI sends into a running app over the debugger connection (no npm install
// in the app). Also dist/index.js (CommonJS) for the optional in-app import.
// Plain .mjs on purpose: the repository root is not "type": "module" (and the CommonJS dist/ must
// not sit under one that is), so Node would reparse a .ts version of this script with a warning.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const here = path.dirname(new URL(import.meta.url).pathname);
const root = path.resolve(here, '..');
const require = createRequire(import.meta.url);
// TypeScript 7 (used for type checking) has no JS API, so transpile with TypeScript 6,
// installed as the repo dev dependency `typescript-api`.
const ts = require('typescript-api');

const src = fs.readFileSync(path.join(root, 'src/index.ts'), 'utf8');
const { outputText } = ts.transpileModule(src, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2019, removeComments: true },
});
fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
fs.writeFileSync(path.join(root, 'dist/index.js'), outputText);
const terser = require('terser');
let body = outputText;
{
  // smaller script = less parse time on the app's JS thread when attaching
  const r = await terser.minify(outputText, { ecma: 2019, compress: { passes: 2 }, mangle: true, keep_fnames: true, format: { comments: false } });
  body = r.code;
}
const inject = `(function () {
  if (typeof globalThis.__leaktrail__ === 'object') return 'present';
  var exports = {}, module = { exports: exports };
${body}
  var api = exports.install();
  api.injected = true;
  return 'injected';
})()
//# sourceURL=leaktrail-runtime.js
`;
fs.writeFileSync(path.join(root, 'dist/inject.js'), inject);
console.log('dist/inject.js', inject.length, 'bytes (minified)');
