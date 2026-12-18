---
title: CLI
description: Every leaktrail command and flag, with defaults and exit codes.
tableOfContents:
  maxHeadingLevel: 2
sidebar:
  order: 1
---

Run `leaktrail --help` for the short version of this page. In your app's project, type `npx leaktrail` for `leaktrail`. See [Install](/getting-started/install/).

:::note
The outputs under **Example** show the real format, but the values in them (device names, sizes, times) are illustrative, not from one recorded run.
:::

Every command below has the same parts: Usage, Options, Output, Example, Pauses the app, Support and Notes. Options marked "(not in `--help`)" work, but `--help` does not list them.

## All commands {#overview}

| Command | What it does | Pauses the app |
|---|---|---|
| [`leaktrail ui`](#leaktrail-ui) | Live dashboard in the browser, plus the terminal UI. `leaktrail` alone does the same. | Only for Check now, auto check and Confirm |
| [`leaktrail watch`](#leaktrail-watch) | Live suspects in the terminal. | Never |
| [`leaktrail status`](#leaktrail-status) | JSON of what watch mode has seen. | One GC once the app is idle (tens of ms) |
| [`leaktrail check`](#leaktrail-check) | Judge everything closed so far with a heap snapshot. | Heap snapshot: about 1–5 s |
| [`leaktrail run`](#leaktrail-run) | Drive a scripted flow N times, then check. | Heap snapshot, plus one more for growth (3+ visits) |
| [`leaktrail growth`](#leaktrail-growth) | Snapshot, you open and close a screen, snapshot. | Two heap snapshots |
| [`leaktrail e2e`](#leaktrail-e2e) | Run any E2E runner with leaktrail watching. | Only at checks |
| [`leaktrail native`](#leaktrail-native) | iOS simulator: native views that outlive their delete. | Never |
| [`leaktrail html`](#leaktrail-html) | A saved JSON report as the dashboard in one HTML file. | Never |
| [`leaktrail ignore`](#leaktrail-ignore) | Accept a leak in `leaktrail.config.json`. | — |
| [`leaktrail mcp`](#leaktrail-mcp) | MCP server over stdio. | — |
| [`leaktrail init`](#leaktrail-init) | Write the agent skill and register the MCP server. | — |
| `leaktrail --help` | Print usage. Also `help`, `-h`. | — |
| `leaktrail --version` | Print the version. Also `version`, `-v`. | — |

The pause times were measured on simulators and emulators, not on physical devices. See [Cost](/concepts/cost/).

Several apps on one Metro? Pick one with `--device`, `--serial` or `--udid`. See [Several devices](/guides/several-devices/). For Android apps, the commands that attach add `adb reverse tcp:<port>` when it is missing.

## `leaktrail ui`

Live dashboard in the browser, plus the terminal UI. `leaktrail` with no command, or with only options, runs `ui`.

### Usage

```sh
leaktrail ui [--port 8081] [--ui-port 4410] [--no-open] [--ios-classes]
```

### Options

| Name | Type | Default | Description |
|---|---|---|---|
| `--port` | number or list | `8081` | Metro port. A comma-separated list watches several Metro servers: `--port 8081,8082`. |
| `--ui-port` | number | `4410` | Port of the dashboard page on `127.0.0.1`. |
| `--no-open` | flag | off | Do not open the browser. |
| `--ios-classes` | flag | off | iOS simulator: list native objects by class in growth checks. Each scan adds about 10 s. |
| `--stacks` | flag | off | Record where objects are made while leaktrail is attached, so leaks found by Check now show the stack. Slows allocation in the app (measured 2–6× on an allocation-heavy loop). Objects made before attaching have no stack. |
| `--toast` | flag | off | One line in the app when a Confirm finds leaks. Development builds only; iOS needs the simulator with `leaktrail native --launch`. See [In-app notice](/guides/dashboard/#in-app-notice). |
| `--device` | string | — | Attach to one app only: part of the device name, an AVD name, an app id, an adb serial, a simulator UDID or Metro's device id. |
| `--serial` | string | — | Attach to one Android device by adb serial. |
| `--udid` | string | — | Attach to one iOS simulator. |

Without `--device`, `--serial` or `--udid`, every app on the ports is attached.

### Output

The dashboard at `http://127.0.0.1:4410`, and a terminal UI (plain lines when the output is not a terminal). It runs until you stop it with Ctrl+C.

### Example

```sh
leaktrail --port 8081,8082 --no-open
```

### Pauses the app

Only for Check now and auto check (one GC once the app is idle, tens of ms) and Confirm (heap snapshot, about 1–5 s, depending on the heap). Only the app it runs on pauses.

### Support

| iOS simulator | Android emulator | Physical device | Expo Go | Release build |
|---|---|---|---|---|
| Yes | Yes | Not tested | Yes, for JS features | No |

### Notes

- App memory is read from outside the app every 10 s: on Android with `dumpsys meminfo`, on the iOS simulator with `footprint`. Not on physical iPhones.
- Android native views (at Confirm) and native memory owners need a debug build, not Expo Go. Native memory owners also need Android 10+.
- Auto check starts on. Set `LEAKTRAIL_AUTO_CHECK=0` to start with it off.
- Guides: [Dashboard](/guides/dashboard/), [Terminal](/guides/terminal/).

## `leaktrail watch`

Live suspects in the terminal, from the app's own GCs.

### Usage

```sh
leaktrail watch [--port 8081] [--cost]
```

### Options

| Name | Type | Default | Description |
|---|---|---|---|
| `--port` | number | `8081` | Metro port. |
| `--cost` | flag | off | Once a minute, print leaktrail's own cost in the app. |
| `--interval` | ms | `5000` | How often to read suspects. (not in `--help`) |
| `--root` | folder | current folder | Project root, for the file paths of timers that keep running. (not in `--help`) |
| `--device`, `--serial`, `--udid` | string | — | Which app, when several share Metro. |

### Output

One line per event, with the time: attached, suspects, "still growing", setIntervals still running after their screen closed, components kept by React DevTools, reloads and reconnects. It runs until you stop it.

Exit code: 2 when several apps are on Metro and none was picked. Otherwise it keeps running.

### Example

```sh
$ leaktrail watch
[10:42:03] attached to iPhone 16 · iOS 18.2 · simulator · development build · RN 0.81.4 (runtime injected, nothing installed in the app)
           watching every stateful component that unmounts; no forced GC, no snapshot, nothing drawn in the app
[10:42:38] suspect: TimerScreen — 2 of 2 unmounted instances still receive setState (a timer or subscription is still wired to them)
           where App > TimerScreen
```

### Pauses the app

Never. It does not force a GC or take a snapshot.

### Support

| iOS simulator | Android emulator | Physical device | Expo Go | Release build |
|---|---|---|---|---|
| Yes | Yes | Not tested | Yes | No |

### Notes

It re-attaches after reloads. If the app you picked with `--device` is not there yet, it waits for it.

## `leaktrail status`

JSON of what watch mode has seen so far. `leaktrail suspects` is the same command.

### Usage

```sh
leaktrail status [--port 8081]
```

### Options

| Name | Type | Default | Description |
|---|---|---|---|
| `--port` | number | `8081` | Metro port. |
| `--udid` | string | — | iOS simulator, for the native views report when several simulators are booted. Also picks the app. |
| `--device`, `--serial` | string | — | Which app, when several share Metro. |

### Output

JSON with: `app`, `runtime`, `checkNow` (`ranGC`, `jsBlockedMs`, `waitedForIdleMs`, or a `reason`), `unmounted`, `collected`, `suspects` (each `component`, `screen`, `path`, `unmounted`, `stillReceivingSetState`, `aliveAfterGC`), `keptByDevTools`, `native` (iOS simulator), `work` and `cost`.

Exit code: 0, or 2 when leaktrail fails.

### Example

```sh
leaktrail status --device "Pixel" > status.json
```

### Pauses the app

One GC once the app is idle (tens of ms).

### Support

| iOS simulator | Android emulator | Physical device | Expo Go | Release build |
|---|---|---|---|---|
| Yes | Yes | Not tested | Yes | No |

### Notes

<details><summary>Why did no GC run?</summary>

`status` first waits up to 4 s for the app to be idle, then runs one GC to judge closed components. If the app stays busy, no GC runs. No GC runs either when leaktrail has just sent its runtime into the app: watching starts from there. The `checkNow` field says what happened.

</details>

Suspects are not confirmed leaks. Confirm with [`check`](#leaktrail-check) on a test instance.

## `leaktrail check`

Judges everything closed since leaktrail attached: GC, heap snapshot, then the report. Use it on a test instance after your own steps.

### Usage

```sh
leaktrail check [--json out.json] [--visits N]
                [--fail-on-new --baseline old.json]
                [--no-native] [--keep-dump f.hprof]
                [--html report.html]
```

### Options

| Name | Type | Default | Description |
|---|---|---|---|
| `--json` | file | `leaktrail-report.json` when no file is given | Also write the report as JSON. See [Report JSON](/reference/report-json/). |
| `--html` | file | `leaktrail-report.html` when no file is given | Also write the dashboard as one HTML file. See [`leaktrail html`](#leaktrail-html). |
| `--visits` | number | not given | How many visits you made. Without it, the report says "visits not given" and has no per-visit numbers. |
| `--fail-on-new` | flag | off | Exit 1 only for leaks whose signature is not in the baseline. |
| `--baseline` | file | — | The report to compare with. A missing file counts as empty. |
| `--no-native` | flag | off | Android debug builds: skip the heap dump for native views. |
| `--keep-dump` | file | — | Android debug builds: keep the heap dump. |
| `--settle` | ms | `3000` | Longest wait for closed components to settle before the snapshot. (not in `--help`) |
| `--keep-snapshot` | file | — | Save the JS heap snapshot. (not in `--help`) |
| `--root` | folder | current folder | Project root for file paths and `leaktrail.config.json`. (not in `--help`) |
| `--port` | number | `8081` | Metro port. |
| `--device`, `--serial`, `--udid` | string | — | Which app, when several share Metro. |

### Output

Before the snapshot, the expected pause on stderr. Then the report: a summary line, the app, then `LEAKS` (each with id, component, type, size, how many are held, where, culprit, path and signature), `NOT LEAKS`, notes, `IGNORED`, and Android native views.

Exit code: 0 when there are no leaks (or no new leaks with `--fail-on-new`), 1 when there are, 2 when leaktrail fails.

### Example

```sh
$ leaktrail check --visits 3 --json
leaktrail: taking a heap snapshot — the app's JS thread pauses about 1.5 s (estimated from its 21 MB heap)
leaktrail — check · 3 visit(s) · snapshot 46.2 MB · analyzed in 2140 ms
app       iPhone 16 · iOS 18.2 · simulator · development build · RN 0.81.4

LEAKS (1)
  L1  TimerScreen            timer                3.0 KB  (1.0 KB/visit)  3/3 visits — grows every visit
      where    App > TimerScreen
      culprit  src/TimerScreen.tsx:12 — setInterval callback is still scheduled (never cleared)
      path     fn src/TimerScreen.tsx:12 → TimerScreen
      id       timer:TimerScreen@src/TimerScreen.tsx:12
```

### Pauses the app

Heap snapshot: about 1–5 s, depending on the heap. Android debug builds: plus a heap dump of about 1–1.5 s (skip it with `--no-native`).

### Support

| iOS simulator | Android emulator | Physical device | Expo Go | Release build |
|---|---|---|---|---|
| Yes | Yes. Native views: debug builds | Not tested | Yes, without Android native views | No |

### Notes

<details><summary>Why use a test instance?</summary>

The heap snapshot blocks the app's JS thread for seconds, and the check judges everything closed since leaktrail attached. Run it on an app that you or a test drove for this purpose, not on someone's working session.

</details>

## `leaktrail run`

Runs a flow N times on a test instance, then checks.

### Usage

```sh
leaktrail run --flow flow.json [--visits 3] [--no-growth] [--no-native-heap] [--ios-classes]
```

### Options

| Name | Type | Default | Description |
|---|---|---|---|
| `--flow` | file | required | The flow JSON file. See [the flow file format](/e2e/scripted-flows/#the-flow-file). |
| `--visits` | number | the flow's `visits`, else 3 | How many times to run the flow's `visit` steps. |
| `--no-growth` | flag | off | Skip the "grows every visit" and app memory checks. They run with 3+ visits. |
| `--no-native-heap` | flag | off | Android debug builds: do not record who keeps native memory. |
| `--ios-classes` | flag | off | iOS simulator: native objects by class, before and after. Adds about 10 s per scan. |
| `--stacks` | flag | off | Also record where each leaked object was made, from the first visit. Slows allocation in the app during the run. See [Report JSON](/reference/report-json/). |
| `--toast` | flag | off | One line in the app when the run finds leaks. See [In-app notice](/guides/dashboard/#in-app-notice). |
| `--json` | file | `leaktrail-report.json` when no file is given | Also write the report as JSON. |
| `--html` | file | `leaktrail-report.html` when no file is given | Also write the dashboard as one HTML file. See [`leaktrail html`](#leaktrail-html). |
| `--fail-on-new` | flag | off | As in `check`. |
| `--baseline` | file | — | As in `check`. |
| `--no-native` | flag | off | As in `check`. |
| `--keep-dump` | file | — | As in `check`. |
| `--settle` | ms | `3000` | As in `check`. (not in `--help`) |
| `--keep-snapshot` | file | — | As in `check`. (not in `--help`) |
| `--root` | folder | current folder | As in `check`. (not in `--help`) |
| `--port` | number | `8081` | Metro port. |
| `--udid` | string | — | iOS simulator, for the app memory and `--ios-classes` when it cannot be told apart. Also picks the app. |
| `--device`, `--serial` | string | — | Which app, when several share Metro. |

### Output

The same report as `check`. With 3+ visits it adds `GROWS EVERY VISIT`, `APP MEMORY`, and `NATIVE MEMORY OWNERS` (Android) or `NATIVE OBJECTS BY CLASS` (`--ios-classes`).

Exit code: as in `check`. 2 also when the flow file is missing.

### Example

```sh
leaktrail run --flow flows/timer.json --visits 5 --json report.json
```

### Pauses the app

Heap snapshot (about 1–5 s, depending on the heap). With 3+ visits: one GC after each visit and one more heap snapshot after the first visit (about 1 s on a small heap).

### Support

| iOS simulator | Android emulator | Physical device | Expo Go | Release build |
|---|---|---|---|---|
| Yes | Yes. Native views and native memory owners: debug builds; owners need Android 10+ | Not tested | Yes, without Android native views or native memory owners | No |

### Notes

<details><summary>Why does a flow need its own way to drive the app?</summary>

Each step's `eval` is JavaScript run inside the app over the debugger. Your app needs a function it can call to open and leave the screen. If it has none, use [`leaktrail e2e`](#leaktrail-e2e) with your E2E runner instead.

</details>

App memory: `dumpsys meminfo` on Android, `footprint` on the iOS simulator.

## `leaktrail growth`

Memory that grows every visit. First snapshot; you open and close the screen and press Enter; second snapshot.

### Usage

```sh
leaktrail growth [--visits N] [--json out.json] [--no-native-heap] [--ios-classes]
```

### Options

| Name | Type | Default | Description |
|---|---|---|---|
| `--visits` | number | asked after you press Enter | How many times you opened and closed the screen. |
| `--json` | file | `leaktrail-growth.json` when no file is given | Also write the result as JSON (without the raw memory readings). |
| `--no-native-heap` | flag | off | Android debug builds: do not record native memory owners. |
| `--ios-classes` | flag | off | iOS simulator: native objects by class. Each scan takes 8–15 s. |
| `--port` | number | `8081` | Metro port. |
| `--udid` | string | — | iOS simulator, for the app memory when it cannot be told apart. Also picks the app. |
| `--device`, `--serial` | string | — | Which app, when several share Metro. |

### Output

`GROWS EVERY VISIT`, then `APP MEMORY` (two readings, marked rough) and `NATIVE MEMORY OWNERS` or `NATIVE OBJECTS BY CLASS` when they ran.

Exit code: 0, or 2 when leaktrail fails, for example when the app reloaded between the two snapshots.

### Example

```sh
$ leaktrail growth --visits 3
leaktrail growth: open the screen once before this (caches fill on the first visit). Taking the first snapshot…
leaktrail growth: first snapshot taken (1.1 s).
Open and close the screen you suspect 3 or more times, then press Enter (do not reload the app).
```

### Pauses the app

Two heap snapshots, one at the start and one at the end: about 1 s each on a small heap, more on a large one. Recording on Android and `--ios-classes` scans add time, but the app keeps running.

### Support

| iOS simulator | Android emulator | Physical device | Expo Go | Release build |
|---|---|---|---|---|
| Yes | Yes. Native memory owners: debug builds, Android 10+ | Not tested | Yes, without native memory owners | No |

### Notes

- It reads Enter from the terminal, so it does not suit CI. Use [`run`](#leaktrail-run) or the MCP growth tools there.
- Open the screen once before you start: caches fill on the first visit.
- See [Growth and app memory](/guides/growth-and-app-memory/).

## `leaktrail e2e`

Runs your E2E command with leaktrail watching, then judges.

### Usage

```sh
leaktrail e2e [options] -- <E2E command>
```

### Options

| Name | Type | Default | Description |
|---|---|---|---|
| `--visits` | number | — | Visits, for per-visit numbers. |
| `--ctl-port` | number | `4420` | Control endpoint for in-test checks. The runner gets it as `LEAKTRAIL_URL`. |
| `--no-final-check` | flag | off | Do not check after the command exits. |
| `--json` | file | `leaktrail-report.json` when no file is given | Write the report(s). One check: an object. Several: an array. |
| `--html` | file | `leaktrail-report.html` when no file is given | Also write the dashboard as one HTML file. See [`leaktrail html`](#leaktrail-html). |
| `--stacks` | flag | off | Record where objects are made during the run. Slows allocation in the app. |
| `--toast` | flag | off | One line in the app when a check finds leaks. See [In-app notice](/guides/dashboard/#in-app-notice). |
| `--fail-on-new` | flag | off | As in `check`. |
| `--baseline` | file | — | As in `check`. |
| `--no-native` | flag | off | As in `check`. |
| `--ui-port` | number | `4410` | Dashboard port. |
| `--no-open` | flag | off | Do not open the browser. It also does not open when `CI` is set. |
| `--no-ui` | flag | off | No dashboard. |
| `--settle` | ms | `3000` | As in `check`. (not in `--help`) |
| `--root` | folder | current folder | As in `check`. (not in `--help`) |
| `--port` | number | `8081` | Metro port. |
| `--device`, `--serial`, `--udid` | string | — | Which app, when several share Metro. |

### Output

Lines on stderr that start with `[leaktrail]`: the dashboard URL, the control endpoint, then the report of each check. The runner's own output is passed through.

The control endpoint has `POST /check` (body `{ "name", "visits" }`, both optional), `POST /reset` (body `{ "name" }`) and `GET /status`.

Exit code: the runner's exit code when it failed (`127` when it could not be started). Otherwise 1 when leaks (or new leaks with `--fail-on-new`) were found, else 0.

### Example

```sh
leaktrail e2e --visits 3 --json leaktrail-report.json -- maestro test flows/
```

### Pauses the app

Never during the run. Each check pauses it like [`check`](#leaktrail-check): heap snapshot, about 1–5 s.

### Support

| iOS simulator | Android emulator | Physical device | Expo Go | Release build |
|---|---|---|---|---|
| Yes | Yes. Native views: debug builds | Not tested | Yes, without Android native views | No |

### Notes

<details><summary>Why call the check from inside the test?</summary>

The final check needs the app still running. Many runners close the app when they finish, so the final check finds nothing to judge. Call `POST $LEAKTRAIL_URL/check` from the test before the runner closes the app. See [E2E tests and CI](/e2e/overview/).

</details>

## `leaktrail native`

iOS simulator: native views that React Native deleted but something in native code still holds.

### Usage

```sh
leaktrail native [--launch] [--bundle id]
```

### Options

| Name | Type | Default | Description |
|---|---|---|---|
| `--launch` | flag | off | Relaunch the app with the native library loaded. |
| `--bundle` | string | `host.exp.Exponent` (Expo Go) | The app's bundle id. |
| `--udid` | string | the booted simulator | Needed when several simulators are booted. |
| `--port` | number | `8081` | Metro port, used in the Expo Go URL after `--launch`. |
| `--url` | URL | `exp://127.0.0.1:<port>` for Expo Go | URL to open after `--launch`. (not in `--help`) |
| `--json` | flag | off | Print the report as JSON. (not in `--help`) |

### Output

With `--launch`: one line saying the app was launched with the native layer.

Without `--launch`: the library's last report. It lists views deleted, pooled for reuse, freed and not freed yet, then each suspect with its class, `testID`, `nativeID`, count and age. If the app was not launched with the library, it says "not watching".

Exit code: without `--launch`, 1 if native suspects were found, else 0. 2 when leaktrail fails, for example with no booted simulator.

### Example

```sh
leaktrail native --launch --bundle com.example.app
leaktrail native
```

### Pauses the app

Never. `--launch` restarts the app.

### Support

| iOS simulator | Android emulator | Physical device | Expo Go | Release build |
|---|---|---|---|---|
| Yes | No | No (needs a simulator) | Yes | Not tested |

### Notes

<details><summary>Why the iOS simulator only?</summary>

The library is a simulator dylib, loaded at launch through `DYLD_INSERT_LIBRARIES` with `simctl`. Nothing is added to your project. Physical iPhones cannot load it this way. On Android, native views come from the heap dump at Confirm and [`check`](#leaktrail-check).

</details>

The dylib must be built first. See [Native memory](/guides/native-memory/#ios-simulator).

## `leaktrail ignore`

Accepts a leak, so it is no longer reported.

### Usage

```sh
leaktrail ignore <signature> --reason "..."
```

### Options

| Name | Type | Default | Description |
|---|---|---|---|
| `<signature>` | string | — | The leak signature, for example `timer:Clock@src/Clock.tsx:12`. |
| `--reason` | string | required | Why the leak is accepted. |
| `--component` | string | — | Instead of a signature: accept every leak of this component. (not in `--help`) |
| `--root` | folder | current folder | Where to look for `leaktrail.config.json`. (not in `--help`) |

### Output

`added to <file> (N entries)`. The same signature or component is not added twice.

Exit code: 0, or 2 without a reason or without a signature or component.

### Example

```sh
leaktrail ignore "timer:Clock@src/Clock.tsx:12" --reason "app-wide ticker, by design"
```

### Pauses the app

—

### Support

—

### Notes

It looks for `leaktrail.config.json` in the root folder and its parents. If there is none, it creates one in the root folder. Commit it so the team shares it. See [Accepting leaks](/guides/accepting-leaks/).

## `leaktrail mcp`

Starts the MCP server over stdio.

### Usage

```sh
leaktrail mcp
```

### Output

`leaktrail MCP server <version> on stdio` on stderr, then newline-delimited JSON-RPC 2.0 on stdout. It exits when stdin closes.

### Example

```json
{ "mcpServers": { "leaktrail": { "command": "npx", "args": ["leaktrail", "mcp"] } } }
```

### Pauses the app

—

### Support

—

### Notes

The tools attach to apps when they are called. The `LEAKTRAIL_METRO_PORT` environment variable sets their default Metro port. See [MCP tools](/reference/mcp-tools/).

## `leaktrail init`

Writes the agent skill and registers the MCP server in the project.

### Usage

```sh
leaktrail init [--root <folder>]
```

### Options

| Name | Type | Default | Description |
|---|---|---|---|
| `--root` | folder | current folder | The project to write into. |

### Output

One line per file: `.claude/skills/leaktrail/SKILL.md`, `.agents/skills/leaktrail/SKILL.md` and `.mcp.json`, then the next steps.

Exit code: 0, or 2 when leaktrail fails.

### Example

```sh
cd my-app && leaktrail init
```

### Pauses the app

—

### Support

—

### Notes

The two `SKILL.md` files are overwritten each time. `.mcp.json` is changed only when it has no `leaktrail` server yet. Nothing is added to the app's code. See [Agents and MCP](/guides/agents-mcp/).

## `leaktrail html`

Turns a report that `check`, `run` or `e2e` wrote with `--json` into the dashboard as one HTML file. `check`, `run` and `e2e` can also write it directly with `--html`.

### Usage

```sh
leaktrail html <report.json> [--out report.html]
```

### Options

| Name | Type | Default | Description |
|---|---|---|---|
| `--out` | file | the report's name with `.html` | Where to write the file. |

### Output

The path of the file it wrote. The file is the same page as the live dashboard, with the report stored inside it: it opens from disk, needs no network and no running leaktrail, and can be kept as a CI artifact. The page says **Report** instead of Live, and the bottom of the sidebar shows when it was saved. Buttons that would ask the app for something (Check now, Confirm, Auto check, Ignore) are not shown.

Exit code: 0, or 2 when leaktrail fails.

### Example

```sh
$ leaktrail check --json r.json
$ leaktrail html r.json
r.html
```

### Pauses the app

Never. It reads a file.

### Support

—

### Notes

While `leaktrail ui` (or `leaktrail e2e`) is running, the dashboard address with `/report.html` gives the whole session the same way, for example `http://127.0.0.1:4410/report.html?download`. Times in the file are shown as they were when it was saved.

## Exit codes

| Code | When |
|---|---|
| `0` | Success; no leaks (or no new leaks). |
| `1` | `check`, `run`, `e2e`: leaks found (or new leaks with `--fail-on-new`). `native`: native suspects found. |
| `2` | leaktrail failed (the error is printed as `leaktrail: <message>`), an unknown command, or `watch` found several apps and none was picked. |
| other | `e2e`: the runner's own exit code when the runner failed; `127` when it could not be started. |
