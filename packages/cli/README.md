<p align="center">
  <a href="https://dev-eyoungmin.github.io/leaktrail/">
    <img src="https://dev-eyoungmin.github.io/leaktrail/og.png" alt="leaktrail: find the line that keeps your screen alive. A leak path from the GC roots to App.tsx:66." width="720">
  </a>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/leaktrail"><img src="https://img.shields.io/npm/v/leaktrail?color=e5484d&label=npm" alt="npm version"></a>
  <a href="https://github.com/dev-eyoungmin/leaktrail/actions/workflows/ci.yml"><img src="https://github.com/dev-eyoungmin/leaktrail/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <img src="https://img.shields.io/node/v/leaktrail?color=3c873a" alt="Node.js 22 or newer">
  <a href="https://github.com/dev-eyoungmin/leaktrail/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/leaktrail?color=lightgrey" alt="MIT license"></a>
</p>

<p align="center">
  <a href="https://dev-eyoungmin.github.io/leaktrail/"><b>Documentation</b></a> ·
  <a href="https://dev-eyoungmin.github.io/leaktrail/getting-started/quick-start/">Quick start</a> ·
  <a href="https://dev-eyoungmin.github.io/leaktrail/reference/cli/">CLI reference</a> ·
  <a href="https://github.com/dev-eyoungmin/leaktrail">GitHub</a> ·
  <a href="https://github.com/dev-eyoungmin/leaktrail/releases">Releases</a>
</p>

---

**leaktrail finds the screens your React Native app never lets go of.** Use your app, or run your E2E tests, as usual. When a closed screen stays in memory, leaktrail confirms it with a Hermes heap snapshot and shows the path that holds it, down to the culprit `file:line`.

- **Nothing to install in the app.** It attaches through Metro's debugger, the same connection React Native DevTools uses. No code change, no native module, no rebuild.
- **Evidence, not guesses.** Every confirmed leak comes with the path from the GC roots, the retained size, a leak type and a stable signature for CI.
- **For people, CI and agents.** A live dashboard, a terminal UI, a CLI with exit codes and baselines, an E2E wrapper for any runner, and an MCP server.

> **Early release (0.1.x).** Works with Hermes development builds on iOS simulators and Android emulators. Checked on real apps, but not yet on physical devices or on a large set of apps. See [Limitations](#limitations).

## Contents

- [Quick start](#quick-start)
- [What you see](#what-you-see)
- [How it works](#how-it-works)
- [What it finds](#what-it-finds)
- [Requirements](#requirements)
- [Commands](#commands)
- [E2E tests and CI](#e2e-tests-and-ci)
- [Accepting a leak](#accepting-a-leak)
- [Coding agents (MCP)](#coding-agents-mcp)
- [Limitations](#limitations)
- [Documentation](#documentation)

## Quick start

In your app's project, with the app running on Metro (`npx expo start`, `npx react-native start`):

```sh
npm i -D leaktrail
npx leaktrail          # opens the live dashboard and the terminal UI
```

1. **Open and close a few screens.** Closed components that are still held after a GC show up under *Leak suspects*.
2. **Check now** judges every closed component at once. One GC; the JS thread pauses for tens of ms.
3. **Confirm now** takes a heap snapshot and opens each leak with its path and culprit line. The app pauses for about 1–5 s, and the dashboard shows the measured pause before you press it.

No install needed to try it once: `npx leaktrail` works on its own.

## What you see

<p align="center">
  <img src="https://raw.githubusercontent.com/dev-eyoungmin/leaktrail/main/docs/img/dashboard-leak.png" alt="The leaktrail dashboard: a confirmed event-listener leak with the path from the GC roots and the culprit line" width="760">
  <br><sub>The dashboard: a confirmed leak, who holds it, and the culprit line.</sub>
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/dev-eyoungmin/leaktrail/main/docs/img/terminal-leak-wide.png" alt="The leaktrail terminal UI: connected, closed, checked, suspect, confirm, then a leak at app/_layout.tsx:18" width="760">
  <br><sub>The terminal UI: from suspect to confirmed leak in a few seconds.</sub>
</p>

The same report as text, ready for CI logs:

```
LEAKS (1)
  L1  TimerScreen            timer                3.0 KB  (1.0 KB/visit)  3/3 visits — grows every visit
      where    App > TimerScreen
      culprit  src/TimerScreen.tsx:12 — setInterval callback is still scheduled (never cleared)
      path     fn src/TimerScreen.tsx:12 → TimerScreen
      id       timer:TimerScreen@src/TimerScreen.tsx:12
```

## How it works

| Step | What happens | Cost to the app |
|---|---|---|
| **Watch** | leaktrail sends a small runtime in over Metro's debugger. It hooks React's DevTools hook and keeps a weak reference to every component that closes. | Small background steps (about 0.5 ms each). Watching never forces a GC. |
| **Suspect** | A closed component that is still alive after the app's own GC becomes a *suspect*. | None, or one GC (tens of ms) when you press Check now. |
| **Confirm** | A Hermes heap snapshot gives the shortest path from the GC roots to the component. The source map turns the last function of your app on that path into the culprit `file:line`. Paths held only by development tools are left out. | About 1–5 s, once per Confirm. |

More in [How it works](https://dev-eyoungmin.github.io/leaktrail/concepts/how-it-works/) and [Cost](https://dev-eyoungmin.github.io/leaktrail/concepts/cost/).

## What it finds

Every confirmed leak gets a type, picked from the retainer path:

| Type | Typical cause | Typical fix |
|---|---|---|
| `timer` | `setInterval`, or a `setTimeout` / `requestAnimationFrame` loop, never cleared | `return () => clearInterval(id)` |
| `event-listener` | `AppState`, `Keyboard`, `Dimensions`, `Linking` or a native emitter listener never removed | `return () => sub.remove()` |
| `subscription` | A store or library subscription never unsubscribed | Return the unsubscribe function from the effect |
| `global-reference` | A module-level variable or `globalThis` property keeps the component's data | Clear it on unmount, or keep the value in a ref or context |
| `navigation` | The path goes through React Navigation or Expo Router | Remove the navigation listener, or don't pass the component's state in params |
| `animation` | Reanimated, Worklets or `Animated` keep a callback that is still being called | Stop the animation and remove its listener on unmount |
| `library` | Only library code is on the path | Try a newer version, use its cleanup API, or report it with the path |
| `unknown` | An engine-internal node holds the culprit | Follow the path to the first reference your code owns |

Beyond closed screens, leaktrail also reports:

- **Work that keeps running** after a screen closed: timers that still fire, `setState` on unmounted components.
- **Memory that grows on every visit**, with the size per visit (`leaktrail growth`).
- **The whole app's memory**: JS heap, native heap, bitmaps and graphics.
- **Native views that outlive their delete** (iOS simulator; Android debug builds at Confirm).
- **Who keeps native memory** on Android, through `heapprofd`.
- **Oversized bitmaps**: an image decoded far larger than it is drawn.

## Requirements

- **Node.js 22 or newer**, on the computer that runs Metro.
- A React Native app with **Hermes**, in a **development build** (or Expo Go), served by Metro.
- An **iOS simulator** or an **Android emulator**. Android apps reach Metro through `adb reverse`; leaktrail adds it if it is missing.

## Commands

The commands are written as `leaktrail ...`. In a project, type `npx leaktrail ...`.

| Command | What it does | Pauses the app? |
|---|---|---|
| `leaktrail` / `leaktrail ui` | Live dashboard for every app on the Metro ports | Only for Check now, Confirm and auto check |
| `leaktrail watch` | Live suspects in the terminal | Never |
| `leaktrail status` | JSON of what watch mode has seen | One GC once the app is idle (tens of ms) |
| `leaktrail check` | Judge everything closed so far with a heap snapshot (`--json out.json` to save it) | About 1–2 s |
| `leaktrail run` | Drive a scripted flow (`--flow flow.json`) N times, then check | About 1–2 s |
| `leaktrail growth` | What grows on every visit, memory per visit, who keeps native memory | About 1 s per snapshot |
| `leaktrail e2e -- <cmd>` | Run any E2E runner with leaktrail watching | Only at checks |
| `leaktrail native` | iOS simulator: native views that outlive their delete | Never |
| `leaktrail html` | A saved report (`report.json`) as the dashboard in one HTML file | Never |
| `leaktrail ignore` | Accept a leak, with a reason, in `leaktrail.config.json` | — |
| `leaktrail mcp` | MCP server over stdio | — |
| `leaktrail init` | Write the agent skill and register the MCP server | — |

Several apps on one Metro? Choose one with `--device "<part of the name>"`, `--serial <adb serial>` or `--udid <simulator>`, or attach to several with `leaktrail ui --port 8081,8082`. Every flag: `leaktrail --help` or the [CLI reference](https://dev-eyoungmin.github.io/leaktrail/reference/cli/).

## E2E tests and CI

Wrap your existing test command. leaktrail watches the app for the whole run and confirms while the app is still running:

```sh
npx leaktrail e2e --visits 3 -- maestro test .maestro/
npx leaktrail e2e -- npx detox test -c android.emu.debug
npx leaktrail e2e -- npx e2e run
```

**Exit code:** the runner's if it failed; otherwise `1` when leaks were found, else `0`.

**Fail only on new leaks.** Save a baseline once, then compare later runs with it. Leaks are matched by their signature, `type:Component@file:line`, which stays the same across runs and machines.

```sh
npx leaktrail e2e --json leaktrail-baseline.json -- maestro test flows/
npx leaktrail e2e --fail-on-new --baseline leaktrail-baseline.json -- maestro test flows/
```

**Check from inside a test.** Inside `leaktrail e2e`, tests can reset and check at the points they choose:

```js
const { leaktrailCheck, leaktrailReset } = require('leaktrail/e2e-client');

// forget screens from earlier tests
beforeAll(() => leaktrailReset());

// confirm with a heap snapshot; throws when leaks are found
afterAll(() => leaktrailCheck({ name: 'chat flow', visits: 3 }));
```

ES modules can `import` from `leaktrail/e2e-client` too. Outside `leaktrail e2e` both calls return `{ skipped: true }`. Maestro flows use a `runScript` instead.

Run with [Maestro](https://docs.maestro.dev/), [Detox](https://wix.github.io/Detox/) and [e2e.com](https://e2e.com/docs) on the Android emulator and the iOS simulator: a clean screen passed and a leaked-timer screen failed with its culprit line. Appium and WebdriverIO were not run.

Guides: [E2E overview](https://dev-eyoungmin.github.io/leaktrail/e2e/overview/) · [Maestro](https://dev-eyoungmin.github.io/leaktrail/e2e/maestro/) · [Detox](https://dev-eyoungmin.github.io/leaktrail/e2e/detox/) · [e2e.com](https://dev-eyoungmin.github.io/leaktrail/e2e/e2e-com/) · [CI](https://dev-eyoungmin.github.io/leaktrail/e2e/ci/)

## Accepting a leak

Some objects are kept on purpose. Accept them with a reason, and commit `leaktrail.config.json` so the team and CI share the rule:

```sh
npx leaktrail ignore "subscription:Feed@src/feed/cache.ts:18" \
  --reason "feed cache is kept on purpose"
```

Ignored leaks move out of the leak list and are shown with their reasons. The dashboard has the same action under **Ignore…**. More in [Accepting leaks](https://dev-eyoungmin.github.io/leaktrail/guides/accepting-leaks/).

## Coding agents (MCP)

```sh
npx leaktrail init     # writes the agent skill and .mcp.json for this project
```

Six tools let an agent drive the app, check, and report where each leak is and why:

| Tool | Use |
|---|---|
| `leaktrail_status` | What watch mode has seen so far |
| `leaktrail_check` | Confirm leaks with a heap snapshot |
| `leaktrail_get_leak` | Full detail of one leak from the last check |
| `leaktrail_ignore` | Accept a leak a person decided to keep, with their reason |
| `leaktrail_growth_start` / `leaktrail_growth_check` | Measure what grows on every visit |

The dashboard and the terminal UI also have **Copy for agent**: a text summary of leaks, suspects and growth to paste to any coding agent. More in [Coding agents](https://dev-eyoungmin.github.io/leaktrail/guides/agents-mcp/).

## Limitations

- **Development builds only**, on the same computer as Metro. Release builds have no debugger connection, and leaktrail adds nothing to them.
- **Not measured on physical devices yet.** iOS native views and app memory: simulator only.
- **"Grows every visit" is observed, not proven:** a cache that is still filling up looks the same.
- Native views on Android: debug builds, at Confirm only. Native memory owners: Android 10+ debug builds, not Expo Go.
- Verified on the repository's test app, two real apps, the React Navigation example app and two test apps with Expo libraries (Reanimated, Skia, Gesture Handler and others). A larger set of apps to bound false positives has not been run yet.

The full list is in [Limitations](https://dev-eyoungmin.github.io/leaktrail/concepts/limitations/).

## Documentation

**[dev-eyoungmin.github.io/leaktrail](https://dev-eyoungmin.github.io/leaktrail/)**, also in [한국어](https://dev-eyoungmin.github.io/leaktrail/ko/), [日本語](https://dev-eyoungmin.github.io/leaktrail/ja/) and [简体中文](https://dev-eyoungmin.github.io/leaktrail/zh-cn/).

| Getting started | Guides | Reference and concepts |
|---|---|---|
| [Introduction](https://dev-eyoungmin.github.io/leaktrail/getting-started/introduction/) | [Live dashboard](https://dev-eyoungmin.github.io/leaktrail/guides/dashboard/) | [CLI](https://dev-eyoungmin.github.io/leaktrail/reference/cli/) |
| [Install](https://dev-eyoungmin.github.io/leaktrail/getting-started/install/) | [Terminal](https://dev-eyoungmin.github.io/leaktrail/guides/terminal/) | [Report JSON](https://dev-eyoungmin.github.io/leaktrail/reference/report-json/) |
| [Quick start](https://dev-eyoungmin.github.io/leaktrail/getting-started/quick-start/) | [Growth and app memory](https://dev-eyoungmin.github.io/leaktrail/guides/growth-and-app-memory/) | [Leak types](https://dev-eyoungmin.github.io/leaktrail/reference/leak-types/) |
| [Troubleshooting](https://dev-eyoungmin.github.io/leaktrail/help/troubleshooting/) | [Native memory](https://dev-eyoungmin.github.io/leaktrail/guides/native-memory/) | [How it works](https://dev-eyoungmin.github.io/leaktrail/concepts/how-it-works/) |

## License

[MIT](https://github.com/dev-eyoungmin/leaktrail/blob/main/LICENSE). The idea comes from [LeakCanary](https://square.github.io/leakcanary/) for Android; leaktrail shares no code with it.

Found a leak leaktrail missed, or a false positive? [Open an issue](https://github.com/dev-eyoungmin/leaktrail/issues).
