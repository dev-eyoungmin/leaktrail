---
title: Scripted flows (no runner)
description: leaktrail run --flow drives the app with a small JSON flow, then checks. For projects without an E2E runner.
sidebar:
  order: 6
---


`leaktrail run` drives a flow N times, then checks. It runs on a **test instance**: it forces GCs and takes heap snapshots.

```sh
leaktrail run --flow examples/timer.flow.json --visits 3
```

## The flow file

```json
{
  "name": "timer screen",
  "visits": 3,
  "setup": [{ "eval": "__spike_nav('home')", "wait": 300 }],
  "visit": [
    { "eval": "__spike_nav('timer')", "wait": 400 },
    { "eval": "__spike_nav('home')", "wait": 300 }
  ]
}
```

| Field | Meaning |
|---|---|
| `name` | A name for the report. Default: the file name. |
| `visits` | How many times to run `visit`. `--visits` overrides it. Default: 3. |
| `setup` | Steps run once, before the visits. Optional. |
| `visit` | Steps for one visit: open the screen, then leave it. |
| step `eval` | A JavaScript expression evaluated **inside the app**, over the debugger. |
| step `wait` | Milliseconds to wait after the step. |

:::note
The example flows call `__spike_nav(...)`. This is a function that the repository's test app puts on `globalThis`. Your app needs its own way to be driven from JavaScript. If it has none, use `leaktrail e2e` with your E2E runner instead.
:::

## What a run does

1. Runs `setup`, then forgets everything closed so far.
2. Runs `visit` N times.
3. With **3 or more visits** it also checks [what grows every visit](/guides/growth-and-app-memory/) and the app's memory after every visit. It takes a first heap snapshot after visit 1 (about 1 s more). On Android debug builds it also records [who keeps native memory](/guides/native-memory/). `--no-growth` and `--no-native-heap` turn these off.
4. Waits until closed components settle (at most 3 s), runs GCs, takes the heap snapshot and prints the report.

Exit code: 1 when leaks are found (or new leaks, with `--fail-on-new`), else 0. 2 when leaktrail itself fails.
