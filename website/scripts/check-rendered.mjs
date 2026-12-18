// After `npm run build`: no page shows Markdown markers as text. A closing `**` right after
// punctuation and right before a letter (common in Korean, Japanese and Chinese, e.g.
// `**Ignore…**를`) is not read as bold and shows up as `**` on the page.
// Run: node scripts/check-rendered.mjs   (exit 1 on any problem)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : e.name === 'index.html' ? [path.join(d, e.name)] : []));
const unescape = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
const problems = [];
for (const f of walk(dist)) {
  let s = fs.readFileSync(f, 'utf8');
  const main = s.indexOf('<main');
  if (main < 0) continue;
  s = s.slice(main)
    .replace(/<button[^>]*data-md="[^"]*"[^>]*>/g, '') // the Copy page button carries the raw Markdown
    .replace(/<(pre|code|script|style)[\s\S]*?<\/\1>/g, '');
  const text = unescape(s.replace(/<[^>]+>/g, ''));
  for (const m of text.matchAll(/.{0,30}\*\*.{0,30}/g)) problems.push(`${path.relative(dist, f)}: ${m[0].trim()}`);
}
if (problems.length) {
  console.error(problems.join('\n'));
  console.error(`\n${problems.length} place(s) where ** shows as text: move the punctuation out of the bold, or add a space after it`);
  process.exit(1);
}
console.log('no Markdown markers shown as text');
