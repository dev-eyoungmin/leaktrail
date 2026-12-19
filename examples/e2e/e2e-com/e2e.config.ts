// e2e.com config for the repository's test app (examples/fixture-app): Android emulator and iOS simulator.
// Deterministic steps only (getByText), so no model or login is needed.
// Run from here, with leaktrail pointed at the app folder:
//   leaktrail e2e --port 8092 --root ../../fixture-app -- npx e2e run --target android
//   leaktrail e2e --port 8092 --root ../../fixture-app -- npx e2e run --target ios
// (iOS: the Debug build from `npx expo run:ios --port 8092`; FIXTURE_IOS_UDID picks the simulator)
import type { E2EConfig } from 'e2e';
import { mobile } from '@e2e-dev/mobile';

export default {
  targets: [
    { name: 'android', engine: mobile({ platform: 'android', device: 'emulator-5554' }), app: { bundleId: 'dev.leaktrail.spike0' } },
    { name: 'ios', engine: mobile({ platform: 'ios', device: process.env.FIXTURE_IOS_UDID }), app: { bundleId: 'dev.leaktrail.spike0' } },
  ],
  workers: 1,
} satisfies E2EConfig;
