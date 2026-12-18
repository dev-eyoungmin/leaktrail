---
title: Other runners
description: Appium, WebdriverIO, Jest or your own script — wrap the command with leaktrail e2e and call the control endpoint.
sidebar:
  order: 5
---

**Run with leaktrail:** no. Appium and WebdriverIO were not run with leaktrail. They use the same two HTTP calls that the Maestro scripts and the Node helper use, and those were run (see [Maestro](/e2e/maestro/), [Detox](/e2e/detox/), [e2e.com](/e2e/e2e-com/)).

**Official docs:**
- [Appium](https://appium.io/docs/en/latest/) and its [Quickstart](https://appium.io/docs/en/latest/quickstart/)
- [WebdriverIO](https://webdriver.io/docs/gettingstarted) and its [configuration file](https://webdriver.io/docs/configurationfile) (hooks such as `after`)
- [Jest setup and teardown](https://jestjs.io/docs/setup-teardown) (`beforeAll`, `afterAll`)

## Wrap the command

```sh
leaktrail e2e -- npx wdio run wdio.conf.js
leaktrail e2e -- ./scripts/my-e2e.sh
```

Run it from your app's project folder, or pass `--root <app folder>`.

## Call the control endpoint

The command gets `LEAKTRAIL_URL` (by default `http://127.0.0.1:4420`).

**From Node** (WebdriverIO, Jest, your own script), use the helper:

```js
const { leaktrailCheck, leaktrailReset } = require('leaktrail/e2e-client');

await leaktrailReset();                                   // start of a test
// ... drive the app ...
await leaktrailCheck({ name: 'checkout', visits: 3 });    // throws on leaks
```

**From anything else**, call the HTTP routes:

```sh
curl -s -X POST "$LEAKTRAIL_URL/reset"
curl -s -X POST "$LEAKTRAIL_URL/check" -H 'content-type: application/json' -d '{"name":"checkout","visits":3}'
curl -s "$LEAKTRAIL_URL/status"
```

`/check` answers `{ "ok": false, "leaks": [...], "text": "..." }`. Fail your test when `ok` is `false`. The routes are on the [overview](/e2e/overview/#from-inside-a-test).

## Notes

- The app must be a development build on Metro, on this computer: a simulator, an emulator, or a USB device with `adb reverse`. Device clouds cannot reach Metro here.
- Call the check before your runner closes the app.
