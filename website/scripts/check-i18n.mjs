// Checks the translated docs against the English pages (the source):
// - every English page has a page in each language, with valid frontmatter and the same keys;
// - the same headings in the same order, each keeping the English id (`## 제목 {#id}`);
// - code blocks exactly the same (commands and printed output stay in English);
// - links to other docs pages stay in the page's language, and their #anchors exist;
// - relative image and file paths point at files that exist.
// Run: node scripts/check-i18n.mjs   (exit 1 on any problem)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from 'yaml'; // Astro's own frontmatter parser

const docs = fileURLToPath(new URL('../src/content/docs/', import.meta.url));
const LOCALES = ['ko', 'ja', 'zh-cn'];
// files served from public/, not docs pages
const STATIC = /^\/(casts|favicon|llms|_astro|pagefind)/;

/** @param {string} dir @returns {string[]} */
const walk = (dir) =>
  fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return dir === docs && LOCALES.includes(e.name) ? [] : walk(p);
    return /\.mdx?$/.test(e.name) ? [p] : [];
  });

/** github-slugger, as Astro uses it for headings without an explicit id */
const slug = (s) => s.toLowerCase().replace(/<[^>]+>/g, '').replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '').replace(/ /g, '-');
const plain = (s) => s.replace(/`([^`]*)`/g, '$1').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\*/g, '');

/** @param {string} text */
function parse(text) {
  const fm = text.match(/^---\n([\s\S]*?)\n---\n/);
  const keys = fm ? [...fm[1].matchAll(/^([A-Za-z]+):/gm)].map((m) => m[1]) : [];
  let yamlError = null;
  try { if (fm) YAML.parse(fm[1]); } catch (e) { yamlError = String(e.message).split('\n')[0]; }
  const body = fm ? text.slice(fm[0].length) : text;
  const code = [], heads = [], links = [], files = [];
  const seen = new Map(); // repeated headings get -1, -2 … like the site's ids
  const unique = (id) => { const n = seen.get(id) ?? 0; seen.set(id, n + 1); return n ? `${id}-${n}` : id; };
  let block = null;
  for (const line of body.split('\n')) {
    if (/^\s*```/.test(line)) {
      if (block === null) block = [line];
      else { block.push(line); code.push(block.join('\n')); block = null; }
      continue;
    }
    if (block !== null) { block.push(line); continue; }
    const h = line.match(/^(#{2,6})\s+(.*?)\s*(?:\{#([A-Za-z0-9_-]+)\})?\s*$/);
    if (h) heads.push({ level: h[1].length, text: h[2], id: h[3] ?? unique(slug(plain(h[2]))), explicit: !!h[3] });
    for (const m of line.matchAll(/\]\((\/[^)\s]*)\)|href="(\/[^"]*)"|link:\s*(\/\S*)/g)) links.push(m[1] ?? m[2] ?? m[3]);
    for (const m of line.matchAll(/\]\((\.\.?\/[^)\s]*)\)|src="(\.\.?\/[^"]*)"/g)) files.push(m[1] ?? m[2]);
  }
  return { keys, code, heads, links, files, yamlError };
}

const problems = [];
const pages = new Map(); // route (with locale prefix) → heading ids
const english = walk(docs).map((f) => path.relative(docs, f));
const routeOf = (rel) => '/' + rel.replace(/\.mdx?$/, '').replace(/(^|\/)index$/, '') + (rel.match(/(^|\/)index\.mdx?$/) ? '' : '/');
const parsed = new Map();
for (const rel of english) {
  const en = parse(fs.readFileSync(path.join(docs, rel), 'utf8'));
  parsed.set(rel, en);
  pages.set(routeOf(rel).replace(/\/+$/, '/') || '/', new Set(en.heads.map((h) => h.id)));
  for (const loc of LOCALES) {
    const f = path.join(docs, loc, rel);
    if (!fs.existsSync(f)) { problems.push(`${loc}/${rel}: missing`); continue; }
    const tr = parse(fs.readFileSync(f, 'utf8'));
    parsed.set(`${loc}/${rel}`, tr);
    pages.set(`/${loc}${routeOf(rel)}`.replace(/\/+$/, '/'), new Set(tr.heads.map((h) => h.id)));
    if (tr.keys.join() !== en.keys.join()) problems.push(`${loc}/${rel}: frontmatter keys ${tr.keys.join(',')} ≠ ${en.keys.join(',')}`);
    if (tr.heads.length !== en.heads.length) problems.push(`${loc}/${rel}: ${tr.heads.length} headings, English has ${en.heads.length}`);
    tr.heads.forEach((h, i) => {
      const e = en.heads[i];
      if (!e) return;
      if (!h.explicit) problems.push(`${loc}/${rel}: heading "${h.text}" has no {#${e.id}}`);
      else if (h.id !== e.id || h.level !== e.level) problems.push(`${loc}/${rel}: heading ${i + 1} is {#${h.id}} (h${h.level}), English is {#${e.id}} (h${e.level})`);
    });
    if (tr.code.length !== en.code.length) problems.push(`${loc}/${rel}: ${tr.code.length} code blocks, English has ${en.code.length}`);
    else tr.code.forEach((c, i) => { if (c !== en.code[i]) problems.push(`${loc}/${rel}: code block ${i + 1} differs from the English one`); });
  }
}
// links: in a translated page they keep its language; the target page and #anchor must exist
for (const [key, p] of parsed) {
  const loc = LOCALES.find((l) => key.startsWith(l + '/'));
  for (const link of p.links) {
    if (STATIC.test(link)) continue;
    const [route, hash] = link.split('#');
    const r = (route.endsWith('/') ? route : route + '/');
    if (loc && !r.startsWith(`/${loc}/`)) { problems.push(`${key}: link ${link} goes to the English page (use /${loc}${link})`); continue; }
    if (!loc && LOCALES.some((l) => r.startsWith(`/${l}/`))) { problems.push(`${key}: link ${link} goes to a translation`); continue; }
    const ids = pages.get(r);
    if (!ids) { problems.push(`${key}: link ${link}: no such page`); continue; }
    if (hash && !ids.has(hash)) problems.push(`${key}: link ${link}: no #${hash} on that page`);
  }
}
for (const [key, p] of parsed) if (p.yamlError) problems.push(`${key}: frontmatter is not valid YAML (${p.yamlError}); quote the value`);
// relative files (images): resolved from the page's own folder
for (const [key, p] of parsed) for (const rel of p.files) {
  const target = path.resolve(path.dirname(path.join(docs, key)), rel.split('#')[0]);
  if (!fs.existsSync(target)) problems.push(`${key}: ${rel}: no such file`);
}
if (problems.length) {
  console.error(problems.join('\n'));
  console.error(`\n${problems.length} problem(s)`);
  process.exit(1);
}
console.log(`${english.length} pages × ${LOCALES.length} languages: headings, code blocks and links match the English pages`);
