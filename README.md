<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/leaktrail-logo-dark.png">
  <img src="brand/leaktrail-logo-light.png" alt="leaktrail" height="56">
</picture>

### Find the screens your React Native app never lets go of

Use your app, or run your E2E tests, as usual.<br>
leaktrail confirms each leak with a heap snapshot and shows the line that holds it.

[![npm](https://img.shields.io/npm/v/leaktrail?color=1b6fe0&label=npm)](https://www.npmjs.com/package/leaktrail)
[![CI](https://github.com/dev-eyoungmin/leaktrail/actions/workflows/ci.yml/badge.svg)](https://github.com/dev-eyoungmin/leaktrail/actions/workflows/ci.yml)
[![Node](https://img.shields.io/badge/node-%E2%89%A522-3c873a)](#requirements)
[![License: MIT](https://img.shields.io/badge/license-MIT-lightgrey)](LICENSE)

[**Documentation**](https://dev-eyoungmin.github.io/leaktrail/) · [Quick start](#quick-start) · [Commands](#commands) · [E2E and CI](#e2e-tests-and-ci) · [Limitations](#limitations)

**English** · [한국어](README.ko.md) · [日本語](README.ja.md) · [简体中文](README.zh-CN.md)

<br>

<img src="docs/img/dashboard-leak.png" alt="The leaktrail dashboard: a confirmed leak, an event listener that was never removed, with the path from the GC roots and the culprit line" width="760">

</div>

<br>

> [!NOTE]
> **0.1.0 is an early release.** It works with Hermes development builds on iOS simulators and Android emulators. It has been checked on real apps, but not yet on physical devices or on a large set of apps. See [Limitations](#limitations).

## Quick start

In your app's project, with the app running on Metro (`npx expo start`, `npx react-native start`):

```sh
npm i -D leaktrail
npx leaktrail          # opens the live dashboard
```

1. **Open and close a few screens.** Closed components that are still held after a GC appear under *Leak suspects*.
2. **Check now** judges every closed component at once (one GC; the JS thread pauses for tens of ms).
3. **Confirm now** takes a heap snapshot and opens each leak with its path and culprit line (a pause of about 1–5 s, shown before you press it).

The same report in the terminal, ready for CI:

```
LEAKS (1)
  L1  TimerScreen            timer                3.0 KB  (1.0 KB/visit)  3/3 visits — grows every visit
      where    App > TimerScreen
      culprit  src/TimerScreen.tsx:12 — setInterval callback is still scheduled (never cleared)
      path     fn src/TimerScreen.tsx:12 → TimerScreen
      id       timer:TimerScreen@src/TimerScreen.tsx:12
```

## What it does

| | |
|---|---|
| **Nothing to install in the app** | Attaches through Metro's debugger, the same connection React Native DevTools uses. No code change, no native module, no rebuild. Release builds get nothing added. |
| **Watches while you use the app** | A closed component that is still alive after the app's own GC becomes a *suspect*. Watching never forces a GC. |
| **Confirms with evidence** | A Hermes heap snapshot gives the shortest path from the GC roots, the culprit `file:line` from the source map, the retained size, a leak type and a stable signature for CI baselines. Paths held only by development tools are left out. |
| **Finds more than closed screens** | Work that keeps running after close (timers, `setState` on unmounted components), memory that grows on every visit, the whole app's memory, native views that outlive their delete, who keeps native memory (Android, `heapprofd`) and oversized bitmaps. |
| **For people, CI and agents** | A live dashboard and terminal UI, a CLI with exit codes and baselines, an E2E wrapper for any runner, and an MCP server. |

Leak types: `timer`, `subscription`, `event-listener`, `global-reference`, `navigation`, `animation`, `library`, `unknown`.

## Requirements

- **Node.js 22 or newer**, on the computer that runs Metro.
- A React Native app with **Hermes**, in a **development build** (or Expo Go), served by Metro.
- An **iOS simulator** or an **Android emulator**. Android apps reach Metro through `adb reverse`; leaktrail adds it if it is missing.

`npx leaktrail` also works without installing first. The commands below are written as `leaktrail ...`; in a project, type `npx leaktrail ...`.

## Commands

| Command | What it does | Pauses the app? |
|---|---|---|
| `leaktrail` / `leaktrail ui` | Live dashboard for every app on the Metro ports | Only for Check now, Confirm and auto check |
| `leaktrail watch` | Live suspects in the terminal | Never |
| `leaktrail status` | JSON of what watch mode has seen | One GC once the app is idle (tens of ms) |
| `leaktrail check [--json out.json]` | Judge everything closed so far with a heap snapshot | About 1–2 s |
| `leaktrail run --flow flow.json` | Drive a scripted flow N times, then check | About 1–2 s |
| `leaktrail growth [--visits N]` | What grows on every visit, memory per visit, who keeps native memory | About 1 s per snapshot |
| `leaktrail e2e -- <command>` | Run any E2E runner with leaktrail watching | Only at checks |
| `leaktrail native` | iOS simulator: native views that outlive their delete | Never |
| `leaktrail html <report.json>` | A saved report as the dashboard in one HTML file | Never |
| `leaktrail ignore <signature> --reason "..."` | Accept a leak in `leaktrail.config.json` | — |
| `leaktrail mcp` | MCP server over stdio | — |
| `leaktrail init` | Write the agent skill and register the MCP server | — |

Several apps on one Metro? Choose one with `--device "<part of the name>"`, `--serial <adb serial>` or `--udid <simulator>`, or attach to several with `leaktrail ui --port 8081,8082`. Every flag: `leaktrail --help` or the [CLI reference](https://dev-eyoungmin.github.io/leaktrail/reference/cli/).

## E2E tests and CI

Wrap your existing test command. leaktrail watches the app for the whole run and confirms while the app is still running:

```sh
leaktrail e2e --visits 3 -- maestro test .maestro/
leaktrail e2e -- npx detox test -c android.emu.debug
leaktrail e2e -- npx e2e run
```

- The exit code is the runner's if it failed; otherwise 1 when leaks were found, else 0.
- `--fail-on-new --baseline <file>` fails only on leaks that are not in the baseline.
- Tests can judge from inside with `leaktrailCheck()` / `leaktrailReset()` from `leaktrail/e2e-client`, or with a Maestro `runScript`.
- Run with [Maestro](https://docs.maestro.dev/), [Detox](https://wix.github.io/Detox/) and [e2e.com](https://e2e.com/docs) on the Android emulator and the iOS simulator: a clean screen passed and the leaked-timer screen failed with `App.tsx:10`. Appium and WebdriverIO were not run. Examples in [`examples/e2e/`](examples/e2e/).

More: [E2E overview](https://dev-eyoungmin.github.io/leaktrail/e2e/overview/) · [Maestro](https://dev-eyoungmin.github.io/leaktrail/e2e/maestro/) · [Detox](https://dev-eyoungmin.github.io/leaktrail/e2e/detox/) · [e2e.com](https://dev-eyoungmin.github.io/leaktrail/e2e/e2e-com/) · [CI](https://dev-eyoungmin.github.io/leaktrail/e2e/ci/)

## Coding agents (MCP)

```sh
leaktrail init         # writes the agent skill and .mcp.json for this project
```

Six tools — `leaktrail_status`, `leaktrail_check`, `leaktrail_get_leak`, `leaktrail_ignore`, `leaktrail_growth_start`, `leaktrail_growth_check` — let an agent drive the app, check, and report where each leak is and why. More in [Coding agents](https://dev-eyoungmin.github.io/leaktrail/guides/agents-mcp/).

## Expo Exact (experimental)

leaktrail is being extended to apps built with [Expo Exact](https://github.com/expo/exact), Expo's React-free framework. The checks were measured by hand on test apps and are not in leaktrail's commands yet. Exact apps get their own checks and wording (screens, nodes, packages, sessions). See [Expo Exact](https://dev-eyoungmin.github.io/leaktrail/guides/expo-exact/).

## Limitations

- Development builds only, on the same computer as Metro. Release builds have no debugger connection.
- Not measured on physical devices yet. iOS native views and app memory: simulator only.
- "Grows every visit" is observed, not proven: a cache that is still filling up looks the same.

<details>
<summary>More limitations</summary>

<br>

- Native views on Android: debug builds, at Confirm only. Native memory owners: Android 10+ debug builds, not Expo Go. Allocations under 64 KB are sampled, so their sizes are estimates.
- While watching, a closed component under a closed parent that React DevTools keeps is not shown as a suspect. Confirm still checks it.
- Callbacks handed to a worklet (`scheduleOnRN`, `runOnJS`, by your code or a library) are kept by the worklet runtime; leaktrail lists them as not leaks unless they are still being called. Found by how react-native-worklets 0.13.1 keeps them.
- Verified so far on the repository's test app, two real apps, the React Navigation example app and two test apps with Expo libraries (Reanimated, Skia, Gesture Handler and others). A larger set of apps to bound false positives has not been run yet.

</details>

The full list is in [Limitations](https://dev-eyoungmin.github.io/leaktrail/concepts/limitations/), and measured costs in [Cost](https://dev-eyoungmin.github.io/leaktrail/concepts/cost/).

## Documentation

**https://dev-eyoungmin.github.io/leaktrail/** — also in [한국어](https://dev-eyoungmin.github.io/leaktrail/ko/), [日本語](https://dev-eyoungmin.github.io/leaktrail/ja/) and [简体中文](https://dev-eyoungmin.github.io/leaktrail/zh-cn/).

| Getting started | Guides | Reference and concepts |
|---|---|---|
| [Introduction](https://dev-eyoungmin.github.io/leaktrail/getting-started/introduction/) | [Live dashboard](https://dev-eyoungmin.github.io/leaktrail/guides/dashboard/) | [CLI](https://dev-eyoungmin.github.io/leaktrail/reference/cli/) |
| [Install](https://dev-eyoungmin.github.io/leaktrail/getting-started/install/) | [Terminal](https://dev-eyoungmin.github.io/leaktrail/guides/terminal/) | [Report JSON](https://dev-eyoungmin.github.io/leaktrail/reference/report-json/) |
| [Quick start](https://dev-eyoungmin.github.io/leaktrail/getting-started/quick-start/) | [Growth and app memory](https://dev-eyoungmin.github.io/leaktrail/guides/growth-and-app-memory/) | [Leak types](https://dev-eyoungmin.github.io/leaktrail/reference/leak-types/) |
| [Troubleshooting](https://dev-eyoungmin.github.io/leaktrail/help/troubleshooting/) | [Native memory](https://dev-eyoungmin.github.io/leaktrail/guides/native-memory/) | [How it works](https://dev-eyoungmin.github.io/leaktrail/concepts/how-it-works/) |

## Development

```sh
npm install             # at the repo root
npm test                # node --test, no device needed
npm run build:cli       # compile packages/cli/src to dist/ (what the npm package ships)
npm run typecheck       # TypeScript strict on the CLI, the dashboard script and the tests
npm run build:runtime   # after editing packages/runtime/src/index.ts
```

```
packages/cli         CLI, analyzer, dashboard (ui/), MCP server, E2E helpers, tests
packages/runtime     the in-app runtime (TypeScript → dist/inject.js, sent over the debugger)
packages/native-ios  iOS simulator dylib for native views
skills/leaktrail     agent skill written by `leaktrail init`
website/             documentation site (Astro + Starlight): cd website && npm install && npm run dev
```

CI runs the tests, the type check, a package check and the docs site build on Linux and macOS. On-device checks are manual for now; the scripts for them are in `bench/`. More in [Development](https://dev-eyoungmin.github.io/leaktrail/contributing/development/).

## Acknowledgements and license

The idea comes from [LeakCanary](https://square.github.io/leakcanary/) for Android. leaktrail shares no code with it.

[MIT](LICENSE)
