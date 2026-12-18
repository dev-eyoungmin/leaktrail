---
title: Maestro
description: Run Maestro flows under leaktrail, judge leaks from inside a flow with runScript, and what a real run printed.
sidebar:
  order: 2
---

**Run with leaktrail:** yes, on 2026-12-16 (Maestro 2.10.0, Android emulator) and on 2026-12-17 (iOS simulator, iPhone 18 Pro, iOS 27.0), the repository's test app in a development build.

**Official Maestro docs:**
- [Maestro documentation](https://docs.maestro.dev/) and [Quickstart](https://docs.maestro.dev/get-started/quickstart) (install)
- [`runScript`](https://docs.maestro.dev/reference/commands-available/runscript): runs the leaktrail scripts below
- [Make HTTP requests](https://docs.maestro.dev/maestro-flows/javascript/make-http-requests): the `http.post` the scripts use
- [`launchApp`](https://docs.maestro.dev/reference/commands-available/launchapp): `stopApp` / `clearState` restart the app

## Run your flows under leaktrail

From your app's project folder:

```sh
leaktrail e2e --visits 3 -- maestro test .maestro/
```

With nothing else, leaktrail judges once after Maestro exits, if the app is still running.

## Judge inside the flow

Maestro's JavaScript runs on your computer, so it reaches leaktrail at `127.0.0.1`. Two scripts come with leaktrail:

| Script | What it does | Pauses the app |
|---|---|---|
| `node_modules/leaktrail/e2e/maestro-reset.js` | Forget screens closed before this point. Put it at the start of a flow that reuses the running app. Optional `NAME` in `env` labels it on the dashboard. | No |
| `node_modules/leaktrail/e2e/maestro-check.js` | Judge now. The step fails when leaks are found. | Yes: one GC + heap snapshot |

```yaml
appId: com.example.app
---
- launchApp
- runScript: ../node_modules/leaktrail/e2e/maestro-reset.js
- repeat:
    times: 3
    commands:
      - tapOn: "Chat"
      - back
- runScript:
    file: ../node_modules/leaktrail/e2e/maestro-check.js
    env:
      NAME: chat flow
      VISITS: 3
```

- `runScript` paths are relative to the flow file. The paths above are for a flow in your project's `.maestro/` folder.
- `NAME` names the check in the report. `VISITS` is how many times the flow opened the screen.
- If you changed `--ctl-port`, also pass `LEAKTRAIL_CTL_PORT` in `env`.
- The script puts the result in `output.leaktrail`, so later steps can read it.
- Put the check **before** a `launchApp` with `stopApp` or `clearState`, or before the flow ends, if the app is closed after it.

## What a real run printed

Three flows against the test app. They are in `examples/e2e/maestro/` in the repository, and were run from the app folder.

| Flow | What it does | Result |
|---|---|---|
| `timer-leak.yaml` | Opens the timer screen 3 times, then `maestro-check.js` | The step failed with the timer leak. Exit 1, 40 s in all. |
| `clean.yaml` | `maestro-reset.js`, the clean screen 3 times, then `maestro-check.js` | Passed: nothing closed was still held after a GC. Exit 0. |
| `timer-leak.yaml`, `clean.yaml` on the iOS simulator (2026-12-17) | The same flows with `maestro --device <udid> test …` | The same results: timer leak, exit 1; clean, exit 0. |
| `relaunch.yaml` | `launchApp: stopApp: true`, the listener screen twice, no check in the flow | leaktrail re-attached after the restart. The check after the run found the listener leak (`AppStateBadge`, `App.tsx:66`). Exit 1. |

The failing step from `timer-leak.yaml`:

```text
Run ../../examples/e2e/maestro/timer-leak.yaml...
[leaktrail] LEAKS (1)
[leaktrail]   L1  TickerBadge   timer   3.9 KB  (1.3 KB/visit)  3/3 visits — grows every visit
[leaktrail]       culprit  App.tsx:10 — setInterval callback is still scheduled (never cleared)
maestro.js.JsEvaluationException: leaktrail: TickerBadge (timer) held by App.tsx:10
[leaktrail] 1 leak(s): TickerBadge
```

<details>
<summary>Why did the first run say "library" for the same leak?</summary>

The first run was started from `examples/e2e/maestro/`, not from the app folder. leaktrail then could not tell that `app/App.tsx` was the app's own file, and reported it as `library` with "no code of your app is on the path". Run from the app folder (or with `--root <app folder>`), the type and reason were right. See [Run it from your app's folder](/e2e/overview/#leaktrail-e2e).

</details>

## Notes

- Development builds on Metro only, on a simulator, an emulator or a USB device with `adb reverse`. Maestro Cloud and other device farms cannot reach Metro on your computer.
- Each check pauses the app's JS thread for the heap snapshot. On Android debug builds the native heap dump also pauses the whole app for about 1–2 s; `--no-native` skips it. See [Cost](/concepts/cost/).
