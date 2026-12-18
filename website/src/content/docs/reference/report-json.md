---
title: Report JSON
description: The shape of the JSON report written by `check --json`, `run --json` and `e2e --json`.
sidebar:
  order: 2
---

`leaktrail check --json out.json` writes the full report as JSON. `leaktrail run --json` writes the same shape. `leaktrail e2e --json` writes one report when one check ran, and an **array** of reports when several checks ran.

The report has `"schemaVersion": 1`. leaktrail is 0.1.0, an early release, so the shape can still change.

:::note
This page lists the fields the code builds today (`packages/cli/src/lib/analyze.ts`, `core.ts`, `growth.ts`, `memory.ts`, `native-heap.ts`). Fields used only for debugging leaktrail itself are left out.
:::

## A short example

The values below are shortened. They follow the README's example leak. The numbers in `stats` are made up for the example, and `path` steps depend on the app.

```json
{
  "schemaVersion": 1,
  "leaks": [
    {
      "id": "L1",
      "held": "several",
      "heldOnScreen": 3,
      "closed": 3,
      "screen": "TimerScreen",
      "screens": [{ "screen": "TimerScreen", "held": 3, "closed": 3 }],
      "type": "timer",
      "component": "TimerScreen",
      "componentPath": "App > TimerScreen",
      "instances": 3,
      "visits": 3,
      "grows": true,
      "retainedBytes": 3072,
      "bytesPerVisit": 1024,
      "culprit": {
        "file": "src/TimerScreen.tsx",
        "line": 12,
        "what": "setInterval callback is still scheduled (never cleared)"
      },
      "signature": "timer:TimerScreen@src/TimerScreen.tsx:12",
      "path": [
        { "kind": "closure", "file": "src/TimerScreen.tsx", "line": 12 },
        { "name": "FiberNode" }
      ],
      "hint": "Clear the interval in the effect cleanup (return () => clearInterval(id))."
    }
  ],
  "notLeaks": { "keptByDevTools": [], "reactTransient": [], "devBuildOnly": [], "heldByWorklets": [] },
  "stats": { "snapshotBytes": 48234496, "analyzeMs": 1830, "heapBytes": 22020096, "appPause": { "maxBlockMs": 1450, "blockedMs": 1480 } },
  "flow": { "name": "timer screen", "visits": 3, "visitsKnown": true },
  "ignored": [],
  "configFile": null,
  "app": {
    "platform": "ios",
    "os": "iOS 26.2",
    "reactNative": "0.83.0",
    "device": "iPhone 17",
    "appId": "com.example.app",
    "app": "development build",
    "target": "simulator",
    "label": "iPhone 17 · iOS 26.2 · simulator · development build · RN 0.83.0"
  }
}
```

## Top level

| Field | Type | Meaning |
|---|---|---|
| `schemaVersion` | number | `1`. |
| `leaks` | array | Confirmed leaks, after [ignore rules](/guides/accepting-leaks/) are applied. See [Leak](#leak). |
| `notLeaks` | object | Closed components that are still in memory but are not app leaks. See [notLeaks](#notleaks). |
| `stats` | object | Sizes and timings of this check. See [stats](#stats). |
| `flow` | object | `name` (the flow's name, or `"check"`), `visits`, and `visitsKnown` (false when no flow and no `--visits` were given). |
| `stacks` | object | Only with `--stacks`: `recorded` (leaks with a stack), `of` (all leaks), `since` (when recording started). |
| `ignored` | array | Leaks moved out by `leaktrail.config.json`. Each: `id`, `signature`, `component`, `type`, `reason`. |
| `configFile` | string or null | Path of the `leaktrail.config.json` used, or null. |
| `app` | object | The attached app. See [app](#app). |
| `growth` | object | Only with a flow of 3+ visits (`run`). What grows every visit. See [growth](#growth). |
| `memory` | object | Only with a flow of 3+ visits, when the app's memory can be read. See [memory](#memory). |
| `nativeHeap` | object | Only with a flow of 3+ visits. Who keeps native memory. See [nativeHeap](#nativeheap). |
| `native` | object or null | Android: native views from the heap dump, or `{ "platform": "android", "skipped": "<reason>" }`. Null on iOS. |

## Leak

| Field | Type | Meaning |
|---|---|---|
| `id` | string | `L1`, `L2`, … in this report only. Not stable across runs. |
| `type` | string | `timer`, `subscription`, `event-listener`, `global-reference`, `navigation`, `animation`, `library` or `unknown`. See [Leak types](/reference/leak-types/). |
| `component` | string | The component that should have been freed. |
| `componentPath` | string | Its place in the React tree, joined with ` > `. |
| `screen` | string or null | The screen it closed with (the screen with the most held instances). |
| `screens` | array | Per screen: `screen`, `held`, `closed`. |
| `held` | string | `"several"`: more than one closed instance is held on one screen. `"latest-only"`: closed more than once, only the last one is held. `"single"`: closed once; whether it builds up is unknown. |
| `heldOnScreen` | number | Held instances on that screen. |
| `closed` | number | Closed instances on that screen. |
| `instances` | number | Held instances in all. |
| `visits` | number | Visits of this check. |
| `grows` | boolean | True when `instances >= visits` and `visits > 1`: one more held each visit. |
| `retainedBytes` | number | Memory freed if the leak's references went away (from a dominator tree). |
| `bytesPerVisit` | number | `retainedBytes / visits`, rounded. |
| `culprit` | object | See [culprit](#culprit). |
| `signature` | string | `type:component@file:line` (without `:line` when there is none). Stable across runs and machines. |
| `path` | array | The retainer path from the GC root to the component. Each step has `kind` (`closure`, `bound`, `scope`, or the heap node type) and, when known, `name`, `file`, `line`, `via` (the edge name) and `module`. |
| `stack` | array | Only with `--stacks`: where the leaked object was made, innermost frame first. Each frame has `function`, `file`, `line`, `column`, `kind` (`app`, `lib` or `react`) and, for libraries, `package`. |
| `hint` | string | A one-line fix hint. |

### culprit

| Field | Type | Meaning |
|---|---|---|
| `file` | string | The culprit file, relative to the project root when inside it. `(global)` for a property of the global object. |
| `line` | number or null | The line, from the source map. |
| `column` | number | The column, when known. |
| `what` | string | What happened, in words, for example `event listener was never removed`. |
| `library` | string | The package name, when the culprit is outside your app's folder. |
| `heldBy` | object | When code outside your app keeps your callback: `file`, `line`, `package`, `function`, `variable`. |

## notLeaks

| Field | Meaning |
|---|---|
| `keptByDevTools` | Held only by React DevTools (development builds only). Each: `componentPath`, `fibers`. |
| `reactTransient` | React internals, released on the next render. Each: `componentPath`, `fibers`. |
| `devBuildOnly` | Held only by references that a release build would not have (Hermes debug scopes, React development fields). Each: `componentPath`, `fibers`, `reason` (`hermes-debug-scope`, `react-dev-field` or `dev-only`), `variable`, `scopeLink`, `field`, `closure`. |
| `heldByWorklets` | Callbacks handed to a worklet (`scheduleOnRN`, `runOnJS`), by app code or a library, that the worklet runtime still keeps and that are no longer called. Each: `componentPath`, `fibers`, `file`, `line`, `what`. |

`devBuildOnly` is missing when nothing closed was still alive at the check.

## stats

| Field | Meaning |
|---|---|
| `snapshotBytes` | Size of the heap snapshot. 0 when no snapshot was needed. |
| `analyzeMs` | Time of the analysis. |
| `heapBytes` | JS heap after GC, just before the snapshot. |
| `snapshotMs` | Time to take and transfer the snapshot. |
| `appPause` | Measured in the app: `maxBlockMs` (longest block of the JS thread) and `blockedMs` (sum of blocks). |
| `settleMs` | Time spent waiting for closed components to settle. |
| `consoleCleared` | Whether the debugger's console history was cleared before judging. |
| `totalMs` | Time of the whole check. |
| `phasesMs` | Time per phase (settle, snapshot, source maps, analysis, …). |
| `targets` | How many closed components were judged. |
| `devOnly` | Counters of the development-only filter, or `{ "available": false, "reason": "..." }` when it could not run. |
| `snapshotRepair` | Whether the snapshot needed repair. When it is not `ok`, retainer paths may be wrong. |

When nothing closed is still alive, `stats` has fewer fields. Other `stats` fields are for leaktrail's own debugging.

## app

| Field | Meaning |
|---|---|
| `platform` | `ios` or `android`. |
| `os` | For example `Android 16 (API 36)` or `iOS 26.2`. |
| `reactNative` | React Native version, or null. |
| `device` | Device name (for an emulator, the AVD name when adb can tell). |
| `appId` | Bundle id or package name. |
| `app` | `Expo Go` or `development build`. |
| `target` | `simulator`, `emulator`, `device`, or null. |
| `label` | All of the above in one line. |

## growth

Present with a flow of 3+ visits. `leaktrail growth --json` writes an object with the same `growth` part, plus `memory`, `nativeHeap`, `visits` and `visitsGiven`.

| Field | Meaning |
|---|---|
| `steps` | Visits between the two snapshots. |
| `heapGrowthPerVisit` | JS heap after GC, bytes per visit, or null. |
| `grows` | Things that grew by at least one entry per visit. Each: `holder`, `kind`, `module`, `entriesBefore`, `entriesAfter`, `perVisit`, `bytesPerVisit`, `newObjects`, `newBytes`, `sample`, `wasEmpty`, `closedComponents`, `nativeObjects` (new JSI objects with native memory behind them, such as Skia images: `newBytes` counts their JS side only), `path`. |
| `devOnly` | The same, for holders that exist only in development builds. `devOnly` names the tool. |
| `workletHeld` | Only when it happens: growth in native code made only of callbacks a worklet keeps, the same ones the leak check lists under `notLeaks.heldByWorklets`. Not growth to fix. Each item also has `fns`, where the functions were made. |

## memory

| Field | Meaning |
|---|---|
| `platform` | `android` or `ios`. |
| `source` | `dumpsys meminfo (PSS)` or `footprint (dirty memory)`. |
| `visits` | Number of readings. |
| `samples` | The readings, in KB: `totalKB`, `nativeKB`, `graphicsKB`, `javaKB`, `codeKB`, `bitmapsKB`, `jsKB`, with a time `at`. A kind the platform does not give is null. |
| `perVisitKB` | Change per visit for each kind. |
| `grows` | Kinds that went up after every visit. |
| `rough` | True when there were only two readings (`growth`, MCP growth tools). |

## nativeHeap

One of:

- `{ "skipped": "<reason>" }`: not recorded, with the reason.
- Android: `visits`, `source`, `groups` (owners; each has `kind`, `label`, `perVisit`, `bytes`, `owner`, `site`, `stack`), `devOnly`, `emulatorOnly`, `heldBytes`, `allocatedBytes`, `samplingBytes`, `symbols`.
- iOS simulator (`--ios-classes`): `platform: "ios"`, `visits`, `classes` (each has `cls`, `type`, `binary`, `countBefore`, `countAfter`, `perVisitCount`, `perVisit`), `scanMs`, `raw`.

## Using it as a baseline

`--fail-on-new --baseline old.json` reads `leaks[].signature` from the baseline. A single report written with `--json` works as a baseline.

:::caution
An `e2e` file with several checks is an array. The current code reads `leaks` from the top level of the baseline only, so with such a file every leak counts as new. Use a report from a single check as the baseline.
:::

See [Baselines](/e2e/overview/#baselines).
