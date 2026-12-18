import { test } from 'node:test';
import assert from 'node:assert/strict';
import { samePageGroups, pagesOfThisMetro } from '../src/lib/device.ts';
import type { MetroTarget } from '../src/lib/types.ts';

const t = (id: string, appId: string, deviceName: string = 'sdk_gphone64_arm64 - 16 - API 36'): MetroTarget => ({ id, appId, title: `${appId} (Google sdk_gphone64_arm64)`, description: 'React Native Bridgeless [C++ connection]', deviceName, webSocketDebuggerUrl: `ws://x/${id}` });

test('Expo Go: two pages of one app on one device form a group; other devices and apps do not', () => {
  const list = [t('abc-1', 'host.exp.exponent'), t('abc-2', 'host.exp.exponent'), t('def-1', 'host.exp.exponent'), t('abc-3', 'dev.other')];
  assert.deepEqual(samePageGroups(list).map((g) => g.map((x) => x.id)), [['abc-1', 'abc-2']]);
});

test('the page whose bundle came from this Metro is kept, whatever its number', () => {
  const group = [t('abc-1', 'host.exp.exponent'), t('abc-2', 'host.exp.exponent')];
  const bundles = new Map([
    ['abc-1', ['http://127.0.0.1:8094/node_modules/expo-router/entry.bundle?platform=android']],
    ['abc-2', ['http://127.0.0.1:8093/node_modules/expo-router/entry.bundle?platform=android']],
  ]);
  assert.deepEqual(pagesOfThisMetro(group, bundles, 8094)?.map((x) => x.id), ['abc-1']);
  assert.deepEqual(pagesOfThisMetro(group, bundles, 8093)?.map((x) => x.id), ['abc-2']);
  assert.equal(pagesOfThisMetro(group, new Map(), 8094), null); // nothing known: keep asking
});
