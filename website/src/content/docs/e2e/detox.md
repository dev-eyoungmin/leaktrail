---
title: Detox
description: Run Detox tests under leaktrail and judge leaks from Jest hooks with leaktrailCheck(). Setup used for the real Android run.
sidebar:
  order: 3
---

**Run with leaktrail:** yes, on 2026-12-16 (Detox 20.51.4 + Jest 29, Android emulator) and on 2026-12-17 (iOS simulator, iPhone 18 Pro, iOS 27.0), the repository's test app in a development build.

**Official Detox docs:**
- [Getting started](https://wix.github.io/Detox/docs/introduction/getting-started/) and [Project setup](https://wix.github.io/Detox/docs/introduction/project-setup/) (Android and iOS native setup)
- [Device configuration](https://wix.github.io/Detox/docs/config/devices/): `android.attached` for an emulator that is already running
- [`device` API](https://wix.github.io/Detox/docs/api/device/): `launchApp`, `disableSynchronization`
- [Synchronization troubleshooting](https://wix.github.io/Detox/docs/troubleshooting/synchronization/)

## Run your tests under leaktrail

From your app's project folder:

```sh
leaktrail e2e -- npx detox test -c android.emu.debug
```

Use a **debug** configuration with Metro running. leaktrail cannot read release builds.

## Judge from the test

```js
const { leaktrailCheck, leaktrailReset } = require('leaktrail/e2e-client');

test('chat screen', async () => {
  await leaktrailReset();                          // forget screens from earlier tests
  for (let i = 0; i < 3; i++) {
    await element(by.text('Chat')).tap();
    await element(by.id('back')).tap();
  }
  await leaktrailCheck({ name: 'chat screen', visits: 3 });   // throws on leaks
});
```

- Call `leaktrailCheck()` while the app is still running, before `device.terminateApp()` or the end of the suite.
- Without `leaktrail e2e`, `LEAKTRAIL_URL` is not set and both helpers do nothing. Your tests run as before.
- Options and the result are on the [overview](/e2e/overview/#the-in-test-client-node-runners).

## What a real run printed

The test file is `examples/fixture-app/e2e/leaks.test.js` in the repository. It has two tests: the clean screen 3 times, then the timer screen 3 times.

| Run | Result |
|---|---|
| `npx detox test` alone | 2 passed. The helpers did nothing. Exit 0, 23 s. |
| Under `leaktrail e2e` | "clean screen" passed. "timer screen" failed with the timer leak. Exit 1, about 30 s. The same in 3 of 4 runs; see the note below. |
| Under `leaktrail e2e`, iOS simulator (2026-12-17, configuration `ios.sim.debug`) | The same result. Exit 1, 25 s. 1 run. |

```text
  ✓ clean screen (5424 ms)
  ✕ timer screen (6174 ms)

  ● timer screen

    leaktrail: 1 leak(s) — TickerBadge (timer) held by App.tsx:10

[leaktrail] 1 leak(s): TickerBadge
[leaktrail] E2E command failed (exit 1), including a leaktrail check called from the test
```

:::note
The first of the 4 runs under `leaktrail e2e`, right after the setup, exited after 10 s without any Detox output. We did not find the cause. The next 3 runs gave the result above.
:::

## Setup we used on iOS

The iOS configuration in `examples/fixture-app/.detoxrc.js` points at the simulator Debug build that `npx expo run:ios --port 8092` made. Detox adds its own framework when it launches the app, so the app did not need a new build for Detox. `applesimutils` was installed (Homebrew), as Detox requires.

```js
apps: { 'ios.debug': { type: 'ios.app', binaryPath: 'ios/build/Build/Products/Debug-iphonesimulator/app.app' } },
devices: { simulator: { type: 'ios.simulator', device: { type: 'iPhone 18 Pro' } } },
configurations: { 'ios.sim.debug': { device: 'simulator', app: 'ios.debug' } },
```

## Setup we used (Android, Expo project with an `android/` folder)

This is what the run above needed. Follow the [official project setup](https://wix.github.io/Detox/docs/introduction/project-setup/) for your own app; these are the same steps.

1. `npm i -D detox jest@29`
2. `android/build.gradle`, in `allprojects.repositories`:
   ```groovy
   maven { url "$rootDir/../node_modules/detox/Detox-android" }
   ```
3. `android/app/build.gradle`:
   ```groovy
   defaultConfig {
       testBuildType System.getProperty("testBuildType", "debug")
       testInstrumentationRunner "androidx.test.runner.AndroidJUnitRunner"
   }
   dependencies {
       androidTestImplementation("com.wix:detox:+")
   }
   ```
4. `android/app/src/androidTest/java/<your package>/DetoxTest.java`, as in the official setup.
5. `.detoxrc.js` and `e2e/jest.config.js`. Ours are in `examples/fixture-app/`.

<details>
<summary>Why did the test turn off Detox synchronization?</summary>

Detox waits until the app is idle, including its JavaScript timers. The test app's timer screen leaks a `setInterval` on purpose, and that timer keeps running after the screen closes. So the test calls `device.disableSynchronization()` and waits for elements with `waitFor(...)` instead. We did not try the run with synchronization on. If your app has a leaked timer, Detox may wait on it too; leaktrail will name it.

</details>

## Notes

- **Expo:** `npx expo prebuild --clean` rewrites `android/` and removes the edits above. The community config plugin [`@config-plugins/detox`](https://www.npmjs.com/package/@config-plugins/detox) makes them during prebuild instead. We did not test it.
- **Port:** if Metro is not on 8081, build with `-PreactNativeDevServerPort=<port>` and pass `--port <port>` to leaktrail.
- **Space on the emulator:** with `android.attached`, Detox uninstalls and reinstalls the app. Our 145 MB debug APK (4 CPU types) did not fit on an emulator with 440 MB free. Building only the emulator's type (`-PreactNativeArchitectures=arm64-v8a`) made it 47 MB.
- Cloud device farms cannot reach Metro on your computer.
