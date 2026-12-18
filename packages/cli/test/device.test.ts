// Choosing the app when several share one Metro.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pickTarget, isAndroidTarget } from '../src/lib/device.ts';
import type { CodedError } from '../src/lib/types.ts';

// no adb or xcrun on PATH: the result must not depend on devices plugged into this computer
process.env.PATH = path.dirname(process.execPath);

const ios = { id: 'a1', title: 'com.example.app (iPhone 17)', appId: 'com.example.app', deviceName: 'iPhone 17', webSocketDebuggerUrl: 'ws://127.0.0.1:8081/inspector/debug?device=a1&page=1' };
const android = { id: 'b2', title: 'com.example.app (sdk_gphone64_arm64)', appId: 'com.example.app', deviceName: 'sdk_gphone64_arm64 - 16 - API 36', webSocketDebuggerUrl: 'ws://127.0.0.1:8081/inspector/debug?device=b2&page=1' };

test('Android targets are told apart by the " - API n" device name', () => {
  assert.equal(isAndroidTarget(android), true);
  assert.equal(isAndroidTarget(ios), false);
});

test('no app: NO_APP; one app: that app', () => {
  assert.throws(() => pickTarget([], { port: 8081 }), (e: CodedError) => e.code === 'NO_APP');
  assert.equal(pickTarget([ios], { port: 8081 }), ios);
});

test('two apps and no choice: AMBIGUOUS, naming both', () => {
  assert.throws(() => pickTarget([ios, android], { port: 8081 }), (e: CodedError) => e.code === 'AMBIGUOUS' && /iPhone 17/.test(e.message) && /Android/.test(e.message));
});

test('choose by Metro id or by part of the device name', () => {
  assert.equal(pickTarget([ios, android], { device: 'b2' }), android);
  assert.equal(pickTarget([ios, android], { device: 'iphone' }), ios);
  assert.throws(() => pickTarget([ios, android], { device: 'pixel tablet zz' }), (e: CodedError) => e.code === 'NO_MATCH');
});

// Expo Go keeps an earlier project's page next to the dev build on the same device
const goAndroid = { id: 'c3', title: 'host.exp.exponent (sdk_gphone64_arm64)', appId: 'host.exp.exponent', deviceName: 'sdk_gphone64_arm64 - 16 - API 36', webSocketDebuggerUrl: 'ws://127.0.0.1:8081/inspector/debug?device=c3&page=1' };

test('a device, then an app on it: filters joined by " & " narrow one after another', () => {
  assert.equal(pickTarget([ios, android, goAndroid], { device: 'sdk_gphone & com.example.app' }), android);
  assert.equal(pickTarget([ios, android, goAndroid], { device: 'iphone & com.example.app' }), ios);
  // the app id alone is on both devices
  assert.throws(() => pickTarget([ios, android, goAndroid], { device: 'com.example.app' }), (e: CodedError) => e.code === 'AMBIGUOUS');
});

test('one device, two apps: the message says to name the app, not an id both devices share', () => {
  assert.throws(
    () => pickTarget([ios, android, goAndroid], { device: 'sdk_gphone' }),
    (e: CodedError) => e.code === 'AMBIGUOUS' && e.message.includes('device "sdk_gphone & com.example.app"'),
  );
});
