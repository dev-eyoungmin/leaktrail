// leaktrail.config.json: ignore entries and baselines.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadConfig, findConfig, addIgnore, applyIgnore, newSince, signatureOf } from '../src/lib/config.ts';

const leak = (component: string, file: string, line: number, type: string = 'timer') => {
  const l = { id: 'L?', type, component, culprit: { file, line } };
  return { ...l, signature: signatureOf(l) };
};
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'leaktrail-test-'));

test('signature: type, component and where it is held', () => {
  assert.equal(signatureOf({ type: 'timer', component: 'A', culprit: { file: 'src/A.tsx', line: 3 } }), 'timer:A@src/A.tsx:3');
  assert.equal(signatureOf({ type: 'library', component: 'A', culprit: { file: 'lib', line: null } }), 'library:A@lib');
});

test('no config file: empty ignore list pointing at the project root', () => {
  const d = tmp();
  const c = loadConfig(d);
  assert.deepEqual(c.ignore, []);
  assert.equal(c.file, path.join(d, 'leaktrail.config.json'));
});

test('the config file is found from a subfolder', () => {
  const d = tmp();
  fs.writeFileSync(path.join(d, 'leaktrail.config.json'), '{"ignore":[]}');
  fs.mkdirSync(path.join(d, 'src', 'screens'), { recursive: true });
  assert.equal(findConfig(path.join(d, 'src', 'screens')), path.join(d, 'leaktrail.config.json'));
});

test('addIgnore needs a reason, writes once, and applyIgnore moves the leak out', () => {
  const d = tmp();
  const l = leak('Chat', 'src/Chat.tsx', 10);
  assert.throws(() => addIgnore(loadConfig(d), { signature: l.signature }), /reason/);
  addIgnore(loadConfig(d), { signature: l.signature, reason: 'cache on purpose' });
  addIgnore(loadConfig(d), { signature: l.signature, reason: 'again' });
  const c = loadConfig(d);
  assert.equal(c.ignore.length, 1);
  const r = applyIgnore({ leaks: [l, leak('Feed', 'src/Feed.tsx', 2)] }, c);
  assert.deepEqual(r.leaks.map((x: { component: string; }) => x.component), ['Feed']);
  assert.equal(r.ignored[0].reason, 'cache on purpose');
});

test('newSince: only leaks whose signature the baseline does not have', () => {
  const a = leak('A', 'src/A.tsx', 1), b = leak('B', 'src/B.tsx', 2);
  assert.deepEqual(newSince({ leaks: [a, b] }, { leaks: [a] }).map((x) => x.component), ['B']);
  assert.equal(newSince({ leaks: [a] }, { leaks: [{ type: 'timer', component: 'A', culprit: { file: 'src/A.tsx', line: 1 } }] }).length, 0);
});

test('newSince: a baseline written by e2e with several checks (an array) knows every check\'s leaks', () => {
  const a = leak('A', 'src/A.tsx', 1), b = leak('B', 'src/B.tsx', 2), c = leak('C', 'src/C.tsx', 3);
  const baseline = [{ leaks: [a] }, { leaks: [b] }, { leaks: [] }];
  assert.deepEqual(newSince({ leaks: [a, b, c] }, baseline).map((x) => x.component), ['C']);
  assert.deepEqual(newSince({ leaks: [a] }, []).map((x) => x.component), ['A']);
});
