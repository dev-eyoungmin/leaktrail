import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatReport } from '../src/lib/format.ts';

test('a check that needed no snapshot says so instead of "snapshot 0 B"', () => {
  const r = ({ schemaVersion: 1, leaks: [], notLeaks: { keptByDevTools: [], reactTransient: [] }, stats: { snapshotBytes: 0, analyzeMs: 0, targets: 0 } } as any);
  const text = formatReport(r, { flowName: 'clean screen', visits: 3 });
  assert.match(text, /no snapshot was needed/);
  assert.doesNotMatch(text, /snapshot 0 B/);
});
