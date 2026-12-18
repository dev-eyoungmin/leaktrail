// `leaktrail init`: writes the agent skill into the project and registers the
// MCP server for Claude Code (.mcp.json). Nothing goes into the app's code.
import fs from 'node:fs';
import path from 'node:path';
import { BIN } from './paths.ts';

import { SKILL } from './assets.ts';

export function init({ root, version = '' }: { root: string; version?: string; }) {
  const color = process.stdout.isTTY && !('NO_COLOR' in process.env);
  const c = (code: string, t: string) => (color ? `\x1b[${code}m${t}\x1b[0m` : t);
  const rows: Array<[made: boolean,file: string,what: string]> = [];
  for (const [dir, what] of [['.claude/skills/leaktrail', 'skill for Claude Code'], ['.agents/skills/leaktrail', 'skill for other agents']]) {
    const to = path.join(root, dir, 'SKILL.md');
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(SKILL, to);
    rows.push([true, path.relative(root, to), what]);
  }
  const mcpFile = path.join(root, '.mcp.json');
  const cur = fs.existsSync(mcpFile) ? JSON.parse(fs.readFileSync(mcpFile, 'utf8')) : {};
  cur.mcpServers = cur.mcpServers || {};
  if (!cur.mcpServers.leaktrail) {
    // Installed in this project (node_modules): `npx leaktrail` finds it on every machine.
    // A checkout of the repository: the absolute path to its bin.
    const local = !path.relative(path.join(root, 'node_modules'), BIN).startsWith('..');
    cur.mcpServers.leaktrail = local ? { command: 'npx', args: ['leaktrail', 'mcp'] } : { command: 'node', args: [BIN, 'mcp'] };
    fs.writeFileSync(mcpFile, JSON.stringify(cur, null, 2) + '\n');
    rows.push([true, '.mcp.json', 'MCP server "leaktrail"']);
  } else rows.push([false, '.mcp.json', 'MCP server "leaktrail" was already there']);
  const w = Math.max(...rows.map((r) => r[1].length)) + 3;
  const out = [`${c('1', 'leaktrail')}${version ? c('90', ' ' + version) : ''}${c('90', ' · connect your coding agent')}`, ''];
  for (const [made, file, what] of rows) out.push(`${made ? c('92', '✓') : c('90', '·')} ${file.padEnd(w)}${c('90', what)}`);
  out.push(c('90', "  Nothing was added to your app's code."), '');
  out.push(`${c('1', 'Next:')}  npx leaktrail          ${c('90', 'opens the dashboard')}`);
  out.push(`       ${c('90', 'or ask your agent:')} "check this screen for memory leaks"`);
  out.push(`       ${c('90', 'other agents: run')} leaktrail mcp ${c('90', 'as a stdio MCP server')}`);
  console.log(out.join('\n'));
}
