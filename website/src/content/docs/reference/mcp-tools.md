---
title: MCP tools
description: The six tools of the leaktrail MCP server, their inputs, and what each returns.
tableOfContents:
  maxHeadingLevel: 2
sidebar:
  order: 3
---

`leaktrail mcp` starts an MCP server over stdio (newline-delimited JSON-RPC 2.0). `leaktrail init` registers it for your project. See [Agents and MCP](/guides/agents-mcp/).

:::note
The outputs under **Example** show the real format, but the values in them (device names, sizes, times) are illustrative, not from one recorded run.
:::

Every tool below has the same parts: Usage, Input, Output, Example, Pauses the app, Support and Notes.

## All tools {#overview}

| Tool | What it does | Pauses the app |
|---|---|---|
| [`leaktrail_status`](#leaktrail_status) | What leaktrail has seen in the running app so far. | One GC once the app is idle (tens of ms). With `checkNow: false`, never |
| [`leaktrail_check`](#leaktrail_check) | Confirm leaks with a heap snapshot. | Heap snapshot: about 1–5 s |
| [`leaktrail_get_leak`](#leaktrail_get_leak) | Full detail of one leak from the last check. | Never |
| [`leaktrail_ignore`](#leaktrail_ignore) | Accept a leak in `leaktrail.config.json`. | — |
| [`leaktrail_growth_start`](#leaktrail_growth_start) | Start a growth check: first heap snapshot. | Heap snapshot: about 1–5 s |
| [`leaktrail_growth_check`](#leaktrail_growth_check) | Finish a growth check: second heap snapshot. | Heap snapshot: about 1–5 s |

The pause times were measured on simulators and emulators, not on physical devices. See [Cost](/concepts/cost/).

## What every tool returns

- A short **text** for the agent: a summary line, then where / type / size / evidence.
- **Structured content** (JSON) with the same data.

On an error, the answer has `isError: true` and a text that starts with `leaktrail: `.

The default `port` is the `LEAKTRAIL_METRO_PORT` environment variable of the server, else `8081`. The default `root` is the server's current folder. On Android, the tools that attach add `adb reverse tcp:<port>` when it is missing.

## `leaktrail_status`

What leaktrail has seen in the running development app so far. Nothing is installed in the app.

### Usage

```json
{ "name": "leaktrail_status", "arguments": { "port": 8081, "checkNow": true } }
```

### Input

| Name | Type | Default | Description |
|---|---|---|---|
| `port` | number | `8081` | Metro port of the app. |
| `device` | string | — | Which app when several share Metro: part of the device name (for example `"iPhone 16"`, `"Pixel"`), an adb serial or an iOS simulator UDID. Without it and with several apps, the call fails and lists them. |
| `checkNow` | boolean | `true` | Run one GC first and judge everything closed so far. `false`: read only, never pauses the app. |
| `udid` | string | — | iOS simulator UDID, for the native layer when several simulators are booted. |

### Output

Text: components unmounted and collected, then the suspects (components that still receive `setState` after unmount, or are still alive after a GC), work after close, native views, components kept by React DevTools, and leaktrail's own cost.

Structured content: `app`, `runtime`, `checkNow` (`ranGC`, `jsBlockedMs`, `waitedForIdleMs`, or a `reason`), `unmounted`, `collected`, `suspects` (each `component`, `screen`, `path`, `unmounted`, `stillReceivingSetState`, `aliveAfterGC`), `keptByDevTools`, `native`, `work`, `cost`.

### Example

```
iPhone 16 · iOS 18.2 · simulator · development build · RN 0.81.4: 14 components unmounted, 11 collected; leaktrail already watching. Ran one GC to judge them while the app was idle (app JS thread blocked 38 ms).
1 suspect (not confirmed; confirm with leaktrail_check on a test instance):
  TimerScreen: 3 still receive setState after unmount of 3 — App > TimerScreen
Native layer: not running (iOS simulator only: `leaktrail native --launch`).
leaktrail cost: 4.2 ms during commits, 1.3 ms background (max slice 0.5 ms), forced GCs 1.
```

### Pauses the app

One GC once the app is idle (tens of ms). With `checkNow: false`, never.

### Support

| iOS simulator | Android emulator | Physical device | Expo Go | Release build |
|---|---|---|---|---|
| Yes | Yes | Not tested | Yes | No |

### Notes

<details><summary>Why did no GC run?</summary>

With `checkNow` (the default), the tool first waits up to 4 s until nobody is using the app, then runs one GC. If the app stays busy, no GC runs. No GC runs either when leaktrail has just sent its runtime into the app: watching starts from there. `checkNow.reason` says which.

</details>

Suspects are not confirmed leaks. Confirm with `leaktrail_check` on a test instance.

## `leaktrail_check`

Confirms leaks with a heap snapshot.

### Usage

```json
{ "name": "leaktrail_check", "arguments": { "flow": "flows/timer.json", "visits": 3 } }
```

### Input

| Name | Type | Default | Description |
|---|---|---|---|
| `port` | number | `8081` | Metro port of the app. |
| `device` | string | — | Which app, as in `leaktrail_status`. |
| `flow` | string | — | Path to a flow JSON (`{ name, visits, setup: [{eval, wait}], visit: [{eval, wait}] }`), relative to `root`. With a flow, the tool drives the visits itself. |
| `visits` | number | the flow's `visits`, else 3 | With a flow: how many times to run its `visit` steps. Without a flow: how many visits you made, for per-visit numbers. |
| `native` | boolean | `true` | Android debug builds: also dump the Java heap to find native views still held. |
| `root` | string | the server's current folder | Project root for file paths and `leaktrail.config.json`. |
| `toast` | boolean | `false` | Also show one line in the app when leaks are found, for a person watching the device. Development builds only; iOS only on a simulator launched with `leaktrail native --launch`. See [In-app notice](/guides/dashboard/#in-app-notice). |
| `udid` | string | — | iOS simulator UDID, when several are booted (for `toast`). |

### Output

Text: a summary line, then for each leak its id, component, type, size, how many are held, `where` (component path and culprit `file:line`), `path` and `signature`. Then what is not an app leak, warnings, growth and memory parts (with a flow of 3+ visits), Android native views, and ignored leaks.

Structured content: `leaks` (as in the [report JSON](/reference/report-json/#leak), without `path`), `notLeaks`, `ignored`, and `toast` (`shown`, `text`, `why`) when `toast` was on.

The full report, with the measured pause in `stats.appPause`, is saved to `<root>/.leaktrail/last-report.json`.

### Example

```
app: iPhone 16 · iOS 18.2 · simulator · development build · RN 0.81.4
1 leak (timer.json, 3 visits)

L1 TimerScreen — timer, 3.0 KB, 3/3 visits — grows every visit
  where: App > TimerScreen — culprit src/TimerScreen.tsx:12 (setInterval callback is still scheduled (never cleared))
  path: fn src/TimerScreen.tsx:12 → TimerScreen
  signature: timer:TimerScreen@src/TimerScreen.tsx:12
```

### Pauses the app

Heap snapshot: about 1–5 s, depending on the heap (about 4.5 s at 72 MB on a simulator). Android debug builds: plus a heap dump of about 1–1.5 s (`native: false` skips it). With a flow of 3+ visits: also one GC after each visit and one more heap snapshot after the first visit.

### Support

| iOS simulator | Android emulator | Physical device | Expo Go | Release build |
|---|---|---|---|---|
| Yes | Yes. Native views: debug builds; native memory owners: debug builds, Android 10+ | Not tested | Yes, without Android native views or native memory owners | No |

### Notes

<details><summary>Why drive the screens first?</summary>

Without a flow, the tool judges everything closed since leaktrail attached. Open and close the screen (for example 3 times), then call it. Use a test instance, not someone's working session: the snapshot blocks the app's JS thread for seconds.

</details>

## `leaktrail_get_leak`

Full detail of one leak from the last `leaktrail_check`.

### Usage

```json
{ "name": "leaktrail_get_leak", "arguments": { "id": "L1" } }
```

### Input

| Name | Type | Default | Description |
|---|---|---|---|
| `id` | string | required | Leak id from `leaktrail_check`, for example `"L1"`. |

### Output

Text: id, component and type; where; size and how many are held; signature; a one-line hint; then every step of the path from the GC root to the component, numbered.

Structured content: the whole leak object, with `path`.

Errors: `run leaktrail_check first`, or `no leak L9 in the last check (L1, L2)`.

### Example

```
L1 TimerScreen — timer
where: App > TimerScreen — culprit src/TimerScreen.tsx:12 (setInterval callback is still scheduled (never cleared))
size: 3.0 KB retained; 3/3 visits — grows every visit
signature: timer:TimerScreen@src/TimerScreen.tsx:12
hint: Clear the interval in the effect cleanup (return () => clearInterval(id)).
path from the GC root to the component:
  1. function at src/TimerScreen.tsx:12
  2. TimerScreen (component fiber)
```

### Pauses the app

Never. It reads the last report and does not touch the app.

### Support

—

### Notes

If the server has no check in memory (for example after a restart), it reads `.leaktrail/last-report.json` from the server's current folder. `leaktrail_check` saves that file under its `root`, so the two match only when `root` is the server's folder.

## `leaktrail_ignore`

Accepts a leak so it is no longer reported. Writes `leaktrail.config.json`, which the team commits.

### Usage

```json
{ "name": "leaktrail_ignore", "arguments": { "signature": "timer:Clock@src/Clock.tsx:12", "reason": "app-wide ticker, by design" } }
```

### Input

| Name | Type | Default | Description |
|---|---|---|---|
| `signature` | string | required | The leak signature from `leaktrail_check`, for example `"timer:Clock@src/Clock.tsx:12"`. |
| `reason` | string | required | Why it is accepted, in the person's words. |
| `root` | string | the server's current folder | Project root. |

### Output

Text: `Accepted <signature> in <file> (N entries). Commit it so the team shares it.`

Structured content: `{ file }`.

### Example

```
Accepted timer:Clock@src/Clock.tsx:12 in /path/to/app/leaktrail.config.json (1 entries). Commit it so the team shares it.
```

### Pauses the app

—

### Support

—

### Notes

Use it only when a person has decided the leak is intended and said why. Never to make a check pass. The config file is found in `root` or its parents; if there is none, it is created in `root`.

## `leaktrail_growth_start`

Starts a growth check: memory that gets bigger every time a screen is opened and closed, without a closed screen staying alive.

### Usage

```json
{ "name": "leaktrail_growth_start", "arguments": { "port": 8081 } }
```

### Input

| Name | Type | Default | Description |
|---|---|---|---|
| `port` | number | `8081` | Metro port of the app. |
| `device` | string | — | Which app, as in `leaktrail_status`. |
| `udid` | string | — | iOS simulator UDID, when several are booted (for the app's whole memory). |
| `iosClasses` | boolean | `false` | iOS simulator: also list native objects by class before and after. Each scan adds about 10 s; the app keeps running. |

### Output

Text: the time of the first snapshot and the app's memory, then: "Open and close the screen 3 or more times, then call leaktrail_growth_check with that number."

Structured content: `{ startedAt }`.

### Example

```
Growth check started (first snapshot taken in 1.1 s; app memory 212 MB). Open and close the screen 3 or more times, then call leaktrail_growth_check with that number.
```

### Pauses the app

Heap snapshot: about 1–5 s, depending on the heap.

### Support

| iOS simulator | Android emulator | Physical device | Expo Go | Release build |
|---|---|---|---|---|
| Yes | Yes. Native memory owners: debug builds, Android 10+ | Not tested | Yes, without native memory owners | No |

### Notes

- Do not reload the app before `leaktrail_growth_check`.
- Android debug builds always record native memory owners. There is no input to turn this off.
- App memory: `dumpsys meminfo` on Android, `footprint` on the iOS simulator.

## `leaktrail_growth_check`

Finishes a growth check started with `leaktrail_growth_start`, with the same `port` and `device`.

### Usage

```json
{ "name": "leaktrail_growth_check", "arguments": { "visits": 3 } }
```

### Input

| Name | Type | Default | Description |
|---|---|---|---|
| `visits` | number | required | How many times the screen was opened and closed since `leaktrail_growth_start` (3+ to say "every visit"). |
| `port` | number | `8081` | Metro port of the app. Same as in `leaktrail_growth_start`. |
| `device` | string | — | Which app. Same as in `leaktrail_growth_start`. |
| `root` | string | the server's current folder | Project root, to name functions in the app's own native libraries from its Android build folder. |

### Output

Text: the GROWS EVERY VISIT, APP MEMORY and native parts of the [growth result](/guides/growth-and-app-memory/).

Structured content: `growth`, `memory` (two readings, marked `rough`), `nativeHeap`, `visits`, `visitsGiven`.

Errors: `call leaktrail_growth_start first (same port and device)`, or `the app reloaded since the growth check started (object ids start over): start it again`.

### Example

```
GROWS EVERY VISIT (JS heap, 3 visit(s) between two snapshots · heap after GC +1.2 KB/visit)
  nothing grew by at least one entry per visit

APP MEMORY (Android, dumpsys meminfo (PSS), 2 readings over 3 visit(s)): per visit whole app +2.1 MB · native heap +1.9 MB · graphics +0 KB · bitmaps +0 KB · Java heap +12 KB · JS heap (after GC) +1 KB
  two readings (start and end): rough, the app's memory moves by several MB on its own; `leaktrail run --flow` reads it after every visit
  observed, not proof: caches may still be filling; simulator and emulator numbers differ from phones

NATIVE MEMORY OWNERS: not recorded (Expo Go cannot be recorded: use a debug build (npx expo run:android))
```

### Pauses the app

Heap snapshot: about 1–5 s, depending on the heap.

### Support

| iOS simulator | Android emulator | Physical device | Expo Go | Release build |
|---|---|---|---|---|
| Yes | Yes. Native memory owners: debug builds, Android 10+ | Not tested | Yes, without native memory owners | No |

### Notes

<details><summary>Why is growth not reported as a leak?</summary>

Growth is an observation, not proof: a cache that is still filling up looks the same. Report it as "grows every visit", apart from leaks.

</details>

The first snapshot is kept in the server's memory, so restarting the server loses it.
