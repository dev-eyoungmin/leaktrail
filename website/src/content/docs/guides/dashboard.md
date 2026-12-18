---
title: The live dashboard
description: What the browser dashboard shows, how auto check works, and how the pause estimate on Confirm is made.
sidebar:
  order: 1
---

The dashboard is a local web page. It shows what leaktrail sees in your running app, live.

## Open it

```sh
leaktrail                 # same as: leaktrail ui
leaktrail ui --ui-port 4410 --port 8081
leaktrail --no-open       # do not open the browser; the terminal shows the address
```

- The page runs at `http://127.0.0.1:4410` by default (`--ui-port` changes it).
- The [terminal UI](/guides/terminal/) runs in the same terminal and follows the same events. Press `o` there to open the page.
- `leaktrail e2e` runs the same dashboard during a test run. See [E2E tests and CI](/e2e/overview/).

Nothing is drawn in your app. The page talks only to leaktrail on your computer.

### From `expo start`

In an Expo app (SDK 58 tested), add leaktrail as a dev dependency:

```sh
npm i -D leaktrail
```

Then press `shift+m` in `expo start` and pick `leaktrail`:

- **Open the leaktrail dashboard** starts the dashboard for this Metro, or gives the address of one that already runs. It stops when `expo start` stops.
- **leaktrail: leak suspects so far** lists closed components still held after a GC. It does not pause the app. To judge them, use Check now in the dashboard.

Both commands are also offered to agents through Expo's MCP server. Nothing is added to the app: the package only declares a `devtools` module, which only the Expo CLI reads, so the iOS and Android builds do not change. Expo stops a command after 10 s. With several apps on one Metro, the suspects command asks you to use the dashboard.

## The sidebar

| Item | What it shows |
|---|---|
| App box (or **Devices** list) | The attached app: app id, device, OS. With several apps, a list of devices. See [Several devices](/guides/several-devices/). |
| **Live** | The main page, described below. |
| **Timeline** | Everything that happened in this session, in order: screen closes, GCs, checks, leaks. During `leaktrail e2e` it is called **E2E run**. |
| **Leaks** | Confirmed leaks from the last Confirm. |
| **Suspects** | Closed components that are still held. |
| **Still working** | Closed screens that keep running (timers, `setState`). |
| **Native views** | Native views React Native deleted but something still holds. |
| **Ignore rules** | Leaks the team accepted, from `leaktrail.config.json`. |

## The Live page

![The Live page: closed components, GCs, suspects, confirmed leaks, the chart and app memory](../../../assets/dashboard-live.png)

### Buttons

| Button | What it does | Pause |
|---|---|---|
| **Copy for agent** | Copies a text summary (leaks, suspects, growth) that you can paste to a coding agent. | None |
| **Check now** | Runs one full GC in the app and judges every closed component now. | Tens of ms (JS thread) |
| **Confirm now** | Takes a heap snapshot and finds who holds each suspect. | 1–5 s (JS thread), depending on heap size |

The switches **App GCs** and **Screen closes** show or hide those marks on the chart. The **Auto check** switch is described [below](#auto-check).

Under the buttons, a cost line says what leaktrail is doing to the app right now: auto check on or off, and how long a Confirm blocks the JS thread.

### The numbers

| Number | Meaning |
|---|---|
| **Closed** | Components that unmounted, and how many screens. |
| **Freed by GC** | The share of closed components that the GC freed. |
| **Suspects** | Closed components still held: held after a GC, or still receiving `setState`. |
| **Confirmed leaks** | Leaks from the last Confirm, and the time of that check. |
| **App paused by leaktrail** | The total time leaktrail blocked the app's JS thread with its GCs and snapshots, measured in the app (plus the Android native heap dump). "Never so far" until you run a check. |

### Still in memory after a GC (chart)

The chart shows closed components over time:

- **Red**: nothing but your app explains why they are still held. These are suspects.
- **Gray**: React DevTools keeps them. This happens in development builds only. It is not your app.
- **Light**: closed, but no GC has run since. This is normal; most go at the app's next GC.

You can pick a time window or drag to select a range. Long idle gaps are folded.

### App memory

The whole app's memory, read from outside the app every 10 s:

- Android: `dumpsys meminfo` (whole app, native heap, graphics, bitmaps, Java heap).
- iOS simulator: `footprint`.

Nothing runs in the app for this, and it never pauses. A small chart shows each kind against its first reading, with screen closes as dashed lines.

When one kind goes up after every visit of a screen, a row appears under **Goes up after every visit**. If the JS heap stays flat, the likely cause is native code or pictures.

This is an observation, not proof. See [Growth and app memory](/guides/growth-and-app-memory/).

### Leak suspects

One row per closed component that is still held: its name, the screen it closed with, how many were closed, and how many are still held.

- A suspect is a signal while you use the app. It is not proof.
- If React DevTools also keeps a component, the page says so. Only Confirm can tell those apart.

### Checks and Leaks

![A confirmed leak: the type, the counts, and who holds it, from the GC roots to the culprit line](../../../assets/dashboard-leak.png)

- **Checks** lists every Check now and Confirm, with its timing, and leaktrail's own cost in the app.
- **Leaks** lists confirmed leaks. Each one opens a detail page with:
  - the retainer path (you can copy it),
  - the culprit `file:line` and the hint under **How to fix**,
  - **made at**, with `--stacks`: where the leaked object was created (your frames first, React's folded), or one short line when that is the culprit line itself,
  - the signature and an **Ignore…** button,
  - a **Breakdown** of the path, and a **Release build** field: whether a release build would keep the same reference ("kept (inferred)" or "not checked"). This is a compile-time comparison, not a run of the release build. See [How it works](/concepts/how-it-works/).
- Under the leaks, the page lists what is **not** an app leak: references only in development builds, references held only by React DevTools, and React internals released on the next render.

### Grows every visit

A growth check for memory that grows without a closed screen being kept.

1. Open the screen once (caches fill on the first visit).
2. Press **Start**. leaktrail takes the first heap snapshot.
3. Open and close the screen 3 or more times.
4. Press **Check**. Enter the number in **Visits**, or leave it on "auto" if leaktrail counted the screen closes.

Each check stays in the list, one screen per check. Use **Check another screen** for the next one. If more than one screen closed between the snapshots, the page warns you that the per-visit numbers mix.

On Android debug builds the card also shows **who keeps native memory**. On the iOS simulator, with `--ios-classes`, it shows **native objects by class**. See [Native memory](/guides/native-memory/).

### Closed screens still working

Closed screens that still do work: `setState` calls after close, and `setInterval` timers created again on each visit. These cost CPU and battery even when the memory is small.

### Native views

- **iOS simulator:** views React Native deleted but something still holds. This needs the app launched with `leaktrail native --launch`.
- **Android debug builds:** from a heap dump taken at Confirm. The card also has **Pictures (bitmaps)**: pictures kept by deleted views or static fields, and pictures decoded much larger than they are drawn. Sizes are estimates (width × height × 4 bytes).

See [Native memory](/guides/native-memory/).

### Ignore rules

The entries from `leaktrail.config.json`. To add one, open a leak and press **Ignore…**, then give a reason. To remove one, delete it from the file. See [Accepting leaks](/guides/accepting-leaks/).

## Auto check

When **Auto check** is on, the dashboard runs one GC by itself when two things are true:

- closed components are waiting to be judged, and
- nobody is using the app: no React commit, no JS activity (scrolling, touches) and no animation frame for 1 s.

The GC blocks the app's JS thread for tens of ms, at a moment when nothing waits on it. The screen keeps drawing.

- It is on by default in `leaktrail` / `leaktrail ui`.
- Turn it off with the switch on the Live page, or start with `LEAKTRAIL_AUTO_CHECK=0`.
- It is always off during `leaktrail e2e`: E2E mode never forces a GC while the tests run.
- `leaktrail watch` never forces a GC.

When auto check is on and the app is busy, the chart card says how many closed components are waiting. When auto check is off, an idle app may not run a GC for a long time; press **Check now**.

## In-app notice

With `--toast` (`leaktrail ui --toast`, also `run` and `e2e`), a Confirm that finds leaks shows one line in the app for a few seconds: the first leak, its type and its `file:line`, and how many more. It is off by default. The report says whether it was shown, and why not.

- **Android:** the system toast. Debug builds and Expo Go.
- **iOS simulator:** a small bar at the bottom, drawn by leaktrail's simulator library. Launch the app with [`leaktrail native --launch`](/guides/native-memory/#ios-simulator) first. It does not take touches. Not on physical iPhones.
- **Never in production builds.** leaktrail reaches the app only through Metro's debugger, and release builds have none. The code that shows the notice also checks `__DEV__` in the app. Nothing is added to your project.

## The pause estimate on Confirm

Confirm blocks the app's JS thread for the heap snapshot. The time grows with the heap. Before you press it, the button and the cost line show how long this app will pause:

1. **Before the first Confirm:** an estimate from the heap left after the last GC. leaktrail uses a straight line through two apps measured on simulators/emulators (about 1–2 s for a ~21 MB heap, about 4.5 s for a ~72 MB heap). In code: about 0.3 s + 0.059 s per MB of heap. The page labels it "estimated".
2. **After a Confirm:** the pause that was measured at this app's last Confirm.
3. **No heap reading yet:** "1–5 s depending on the heap size".

The CLI (`leaktrail check`, `leaktrail run`) prints the estimate just before the snapshot.

:::caution
The estimate comes from two apps on simulators/emulators. Other apps and physical devices can differ. Trust the measured number after the first Confirm.
:::

Android debug builds also pause for the native heap dump at Confirm (README: about 1–1.5 s). See [Cost](/concepts/cost/).
