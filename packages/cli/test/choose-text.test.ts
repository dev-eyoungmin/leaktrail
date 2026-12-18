import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chooseText } from '../src/lib/terminal.ts';

test('the chooser says why it asks: no match, several matches, or no --device', () => {
  assert.equal(chooseText('NO_MATCH', 'iphone', 1, 8092), 'no app matches "iphone" on Metro :8092. Choose one');
  assert.equal(chooseText('AMBIGUOUS', 'pixel', 2, 8081), '"pixel" matches 2 apps on Metro :8081. Which one?');
  assert.equal(chooseText(undefined, undefined, 1, 8081), '1 app is on Metro :8081. Which one?');
  assert.equal(chooseText('AMBIGUOUS', undefined, 3, 8081), '3 apps are on Metro :8081. Which one?');
});
