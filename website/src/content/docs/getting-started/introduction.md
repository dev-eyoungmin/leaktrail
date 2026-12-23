---
title: Introduction
description: What leaktrail is, what it finds, who it is for, and what it is not.
sidebar:
  order: 1
---

leaktrail finds memory leaks in React Native **development builds**. It works with apps that run on Hermes and are served by Metro.

You use your app as usual, or you run your E2E tests. leaktrail notices screens that were closed but are still in memory. Then it confirms each one with a heap snapshot and tells you who holds it, down to `file:line`.

:::caution[Status]
leaktrail is version **0.1.x**, an early release. Install it from npm: `npm i -D leaktrail`. See [Install](/getting-started/install/).

It works on iOS simulators and Android emulators with Hermes development builds. It has been checked on real apps, but not on physical devices and not on a large set of apps. See [Limitations](/concepts/limitations/).
:::

## How you use it

leaktrail is a command-line tool. It attaches to your app through Metro's debugger, the same connection React Native DevTools uses. You do not add code, a native module or a library to your app, and you do not rebuild it.

It gives you:

- a live **dashboard** in the browser and a **terminal UI**;
- **heap-snapshot confirmation** with the retainer path and the culprit `file:line`;
- checks for memory that **grows every visit**, for the **whole app's memory**, and for **native memory**;
- an **E2E wrapper** that works with any test runner;
- an **MCP server** for coding agents.

## What it finds

| Finding | What it means |
|---|---|
| Leak suspect | A closed component that is still alive after the app's own garbage collection (GC). A signal, not proof. |
| Leak | A suspect that a heap snapshot confirmed. It has a type, a culprit `file:line`, a retainer path, a retained size and a stable signature. |
| Work after close | A closed screen that keeps running: a repeating timer created again on every visit, or `setState` sent to unmounted components. |
| Grows every visit | Memory that gets bigger each time you open and close a screen, without a closed screen being kept (for example a cache, list, Map or listener array). Observed, not proven. |
| App memory | The whole app's memory, read from outside the app every 10 s (native heap, graphics, bitmaps, JS heap). |
| Native views | Native views that React Native deleted but something still holds (iOS simulator; Android debug builds at Confirm). |
| Native memory owners | Native allocations made during the visits and still held, grouped by the code nearest the allocation (Android debug builds, Android 10+). |
| Pictures | Bitmaps held by deleted views or static fields, and pictures decoded much larger than they are drawn (Android debug builds). |

Each leak gets one of these types: `timer`, `subscription`, `event-listener`, `global-reference`, `navigation`, `animation`, `library` or `unknown`. See [Leak types](/reference/leak-types/).

## Who it is for

- **People.** Open the dashboard, use the app, and press **Confirm now** when something looks wrong. See [Quick start](/getting-started/quick-start/).
- **CI.** Wrap your E2E command with `leaktrail e2e`. It exits with 1 when it finds leaks, and it can fail only on new leaks against a baseline. See [E2E tests and CI](/e2e/overview/).
- **Coding agents.** `leaktrail init` writes an agent skill and registers the MCP server. The agent can read suspects, confirm leaks and run growth checks. See [Agents and MCP](/guides/agents-mcp/).

## What it is not

- **Not for release builds.** Release builds have no debugger connection, so leaktrail cannot attach to them. It also adds nothing to them.
- **Not production monitoring.** leaktrail runs on the same computer as Metro, while you develop or test. It does not collect data from users' devices.
- **Not a general memory profiler.** It looks for closed screens that stay in memory and for memory that grows per visit. For other questions, use your platform's profiling tools.

The idea comes from LeakCanary for Android; leaktrail shares no code with it.
