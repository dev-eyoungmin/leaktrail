---
title: e2e.com
description: Run e2e.com device tests under leaktrail and judge leaks with leaktrailCheck(). Config and results from a real Android run.
sidebar:
  order: 4
---

**Run with leaktrail:** yes, on 2026-12-16 (e2e 0.26.1 + @e2e-dev/mobile 0.13.1, Android emulator) and on 2026-12-17 (iOS simulator, iPhone 18 Pro, iOS 27.0), the repository's test app in a development build. The tests used exact locators only, so no model or login was needed.

**Official e2e.com docs:**
- [Introduction](https://e2e.com/docs) and [Quickstart](https://e2e.com/docs/quickstart)
- [Mobile](https://e2e.com/docs/mobile): iOS simulators, Android emulators, Expo development builds
- [Core concepts](https://e2e.com/docs/core-concepts): agent steps vs exact locators (no model call)
- [`test` reference](https://e2e.com/docs/reference/test) (hooks) and [`e2e.config.ts` reference](https://e2e.com/docs/reference/config)

## Run your tests under leaktrail

From your app's project folder:

```sh
leaktrail e2e -- npx e2e run
```

If your e2e.com project is in another folder, run it there and point leaktrail at the app with `--root`:

```sh
leaktrail e2e --root ../my-app -- npx e2e run
```

## Judge from the test

e2e.com tests are Node code, so the same helper as Detox works:

```ts
import { expect, test } from 'e2e';
import { leaktrailCheck, leaktrailReset } from 'leaktrail/e2e-client';

test('timer screen', async ({ screen }) => {
  await leaktrailReset();
  for (let i = 0; i < 3; i++) {
    await screen.getByText('timer', { exact: true }).first().tap();
    await expect(screen.getByText('Timer leak', { exact: true })).toBeVisible();
    await screen.getByText('home', { exact: true }).first().tap();
  }
  await leaktrailCheck({ name: 'timer screen', visits: 3 });   // throws on leaks
});
```

The app stays where the last test left it, so call `leaktrailReset()` at the start of each test that should be judged on its own.

## What a real run printed

The example is in `examples/e2e/e2e-com/` in the repository (`e2e.config.ts`, `tests/leaks.e2e.ts`). It ran from that folder with `--root ../../../spike0/app`.

| Run | Result |
|---|---|
| `npx e2e run` alone | 2 passed. The helpers did nothing. Exit 0, 17 s. |
| Under `leaktrail e2e` | "clean screen" passed. "timer screen" failed with the timer leak. Exit 1, about 28 s. The same in 2 of 2 runs. |
| Under `leaktrail e2e`, iOS simulator (2026-12-17, `npx e2e run --target ios`) | The same result. Exit 1; the tests took 22 s after 42 s to prepare the device engine. 1 run. |

```text
   ✓ |android| tests/leaks.e2e.ts > clean screen 8.78s
[leaktrail]   L1  TickerBadge   timer   3.0 KB  (1013 B/visit)  3/3 visits — grows every visit
[leaktrail]       culprit  App.tsx:10 — setInterval callback is still scheduled (never cleared)
   × |android| tests/leaks.e2e.ts > timer screen 7.45s
     → leaktrail: 1 leak(s) — TickerBadge (timer) held by App.tsx:10
      Tests  1 failed | 1 passed (2)
[leaktrail] E2E command failed (exit 1), including a leaktrail check called from the test
```

The config we used:

```ts
import type { E2EConfig } from 'e2e';
import { mobile } from '@e2e-dev/mobile';

export default {
  targets: [{ name: 'android', engine: mobile({ platform: 'android', device: 'emulator-5554' }), app: { bundleId: 'dev.leaktrail.spike0' } }],
  workers: 1,
} satisfies E2EConfig;
```

## Notes

- Use a development build served by Metro. e2e.com's [Expo development builds](https://e2e.com/docs/mobile) section shows how `app.command` can start the dev server. A release build (for example, the one the CI pipeline from `e2e init --ci` builds) cannot be read by leaktrail.
- Hosted devices (Limrun, BrowserStack and others) cannot reach Metro on your computer, so leaktrail cannot attach to them.
- With several workers, each check judges one app. We ran one worker on one emulator.
