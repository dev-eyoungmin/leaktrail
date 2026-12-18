---
title: Overview
description: Run leaktrail around your E2E runner (Maestro, Detox, e2e.com, Appium, any command), call it from inside tests, and fail CI on new leaks.
sidebar:
  order: 1
---

leaktrail can watch your app while your E2E tests drive it, and judge leaks while the app is still running. It is not tied to one runner: it wraps your test command, and the tests talk to it over HTTP.

| Runner | Page | Run with leaktrail? |
|---|---|---|
| [Maestro](https://docs.maestro.dev/) | [Maestro](/e2e/maestro/) | **Yes**: Maestro 2.10.0, Android emulator (2026-12-16) and iOS simulator (2026-12-17) |
| [Detox](https://wix.github.io/Detox/) | [Detox](/e2e/detox/) | **Yes**: Detox 20.51.4 + Jest 29, Android emulator (2026-12-16) and iOS simulator (2026-12-17) |
| [e2e.com](https://e2e.com/docs) | [e2e.com](/e2e/e2e-com/) | **Yes**: e2e 0.26.1 + @e2e-dev/mobile 0.13.1, Android emulator (2026-12-16) and iOS simulator (2026-12-17) |
| [Appium](https://appium.io/docs/en/latest/), [WebdriverIO](https://webdriver.io/docs/gettingstarted), your own script | [Other runners](/e2e/other-runners/) | No. They would use the same HTTP calls |

In each run, a clean screen passed and a screen with a leaked timer failed the test with the leak and its line. The runs used the repository's test app, a development build on Metro, on the Android emulator and the iOS simulator.

There are two ways to use leaktrail in E2E:

| Way | When to use it |
|---|---|
| [`leaktrail e2e -- <command>`](#leaktrail-e2e) | You already have E2E tests. leaktrail wraps your command. |
| [`leaktrail run --flow flow.json`](/e2e/scripted-flows/) | You have no runner. leaktrail drives the app itself with a small JSON flow. |

Both need a development build on Metro, on the same computer as leaktrail.

## `leaktrail e2e`

Wrap your existing command. Everything after `--` is your runner's command.

```sh
cd my-app        # your app's project folder
leaktrail e2e --visits 3 -- maestro test .maestro/
leaktrail e2e -- npx detox test -c android.emu.debug
```

What happens:

1. leaktrail attaches to the app and stays attached for the whole run. When the runner relaunches or reloads the app, leaktrail puts its runtime back.
2. **It never forces a GC and never takes a snapshot while the tests run.** The app is not paused while the tests drive it.
3. The judgement (one GC + a heap snapshot, the same as `leaktrail check`) runs:
   - from inside a test, when the test asks for it (see [the control endpoint](#from-inside-a-test)), or
   - once after your command exits, if the app is still running.

:::caution[Run it from your app's folder]
leaktrail uses the current folder (or `--root`) to tell your code from libraries. Started from another folder, a leak in your own file is reported as `library` with "no code of your app is on the path". This happened in our first Maestro run, which was started from the flows folder. Started from the app folder, the same leak was reported as `timer` with the right reason.
:::

:::caution[Check before the runner closes the app]
Many runners close the app at the end. If the app is gone after the run, no check can run. Call the check from inside the test, before the runner closes the app.
:::

### Options

| Option | Default | Meaning |
|---|---|---|
| `--visits N` | — | How many times the tests opened and closed the screens. Used for "per visit" numbers. |
| `--json [file]` | `leaktrail-report.json` when no file is given | Write the report. One check: one report object. Several checks: an array of reports. |
| `--fail-on-new --baseline old.json` | — | Fail only on leaks whose signature is not in the baseline. See [Baselines](#baselines). |
| `--no-native` | — | Android debug builds: skip the native heap dump. |
| `--no-final-check` | — | Do not check after the command exits. |
| `--ctl-port 4420` | `4420` | Port of the control endpoint for in-test checks. |
| `--ui-port 4410` | `4410` | Port of the live dashboard. |
| `--no-open` | — | Do not open the dashboard in the browser. |
| `--no-ui` | — | Run headless: no dashboard. |
| `--root <folder>` | current folder | Your app's project folder. See the caution above. |
| `--port`, `--device`, `--serial`, `--udid` | `8081` | Which Metro and which app. |

The live dashboard opens during the run unless the `CI` environment variable is set or you pass `--no-open`. With `--no-ui` it does not run at all.

### Exit codes

| Code | Meaning |
|---|---|
| The runner's code | Your runner failed. Its exit code comes first. |
| `1` | The runner passed, and leaktrail found leaks (or new leaks, with `--fail-on-new`). |
| `0` | The runner passed, and no leaks (or no new leaks) were found. |
| `127` | The runner command could not be started. |
| `2` | leaktrail itself failed (for example, the control port was already in use). |

### From inside a test

The runner gets the environment variable `LEAKTRAIL_URL` (by default `http://127.0.0.1:4420`). A test can call it to judge at the right moment, for example before the runner closes the app.

The control endpoint has three routes:

| Route | What it does |
|---|---|
| `POST $LEAKTRAIL_URL/check` | Judge now. Body: `{ "name": "...", "visits": 3 }`. Pauses the app for the snapshot. |
| `POST $LEAKTRAIL_URL/reset` | Forget components closed before this point, so the next check covers only this test. No pause. |
| `GET $LEAKTRAIL_URL/status` | `{ attached, app, dashboard }`. |

### The in-test client (Node runners)

Use the in-test client. Every call is a no-op when the test does not run under `leaktrail e2e`, so your tests still run without it.

```js
const { leaktrailCheck, leaktrailReset } = require('leaktrail/e2e-client');

beforeAll(() => leaktrailReset());                                   // forget screens from earlier tests
afterAll(() => leaktrailCheck({ name: 'chat flow', visits: 3 }));    // throws on leaks
```

`leaktrailCheck(options)`:

| Option | Default | Meaning |
|---|---|---|
| `name` | — | A name for this check in the report. |
| `visits` | — | How many visits the test made. |
| `fail` | `true` | Throw an error when leaks (or new leaks) are found. Set `false` to only get the result. |
| `timeoutMs` | `120000` | Give up after this time. |
| `url` | `LEAKTRAIL_URL` | The control endpoint. |

It returns `{ ok, againstBaseline, leaks, notLeaks, native, text }`. Each leak has `id`, `component`, `type`, `retainedBytes`, `held`, `closed`, `culprit`, `signature` and `isNew`. Outside `leaktrail e2e` it returns `{ skipped: true, reason }`.

`leaktrailReset({ name })` returns `{ ok }`, or `{ skipped: true }` outside `leaktrail e2e`. The optional `name` shows on the dashboard as "start of <name>". ES modules can `import` from `leaktrail/e2e-client` too.

For Maestro, use the two scripts on the [Maestro page](/e2e/maestro/) instead.

## Baselines

A baseline lets CI fail only on **new** leaks, not on known ones.

1. Save a report as the baseline:
   ```sh
   leaktrail e2e --json leaktrail-baseline.json -- maestro test flows/
   ```
2. Later runs compare with it:
   ```sh
   leaktrail e2e --fail-on-new --baseline leaktrail-baseline.json -- maestro test flows/
   ```

Leaks are matched by their **signature**, for example `timer:TimerScreen@src/TimerScreen.tsx:12`. The signature is `type:Component@file:line`. It stays the same across runs and machines as long as the culprit line does not move.

- If the baseline file does not exist, every leak counts as new.
- Use a report from a **single** check as the baseline. When `e2e` ran several checks, its `--json` file is an array, and the current code then finds no leaks in it, so every leak counts as new.
- `leaktrail check` and `leaktrail run` take the same two flags.

For leaks you accept on purpose, prefer [ignore rules](/guides/accepting-leaks/): they carry a reason and the team shares them.
