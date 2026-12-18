---
title: FAQ
description: Short answers to common questions about leaktrail.
sidebar:
  order: 2
---

## Does it change my app?

No code change, no native module, no rebuild. leaktrail attaches through Metro's debugger and sends its small runtime into the running JavaScript. The runtime is gone when the app reloads, and leaktrail sends it in again.

Two native tools go a little further, and only when you use them:

- **iOS simulator native views:** `leaktrail native --launch` relaunches the app with a library loaded. Nothing is added to your project.
- **Android:** Confirm takes a Java heap dump through `adb` (debug builds). Native memory owners use Android's heap profiler.

## Does it work in release builds?

No. Release builds have no debugger connection, so leaktrail cannot attach. It also adds nothing to them.

leaktrail does try to tell you whether a reference would exist in a release build: it compiles the module with the same `hermesc` at `-O` and compares closure scopes. This is a compile-time comparison, not a run of the release build. See [How it works](/concepts/how-it-works/#4-development-only-references).

## Will it slow my app down?

Watching costs well under 1 ms of JS per React commit, and never forces a GC. leaktrail pauses the app only when you ask it to check:

- **Check now** / auto check: one GC, about 10–100 ms.
- **Confirm**: a heap snapshot, about 1–2 s for a ~21 MB heap and 4.5–4.6 s for a ~72 MB heap.

These numbers were measured on simulators and emulators. See [Cost](/concepts/cost/).

## How is a suspect different from a leak?

- A **suspect** is a closed component that is still alive after a GC, or still receives `setState`. leaktrail sees it while watching, without a snapshot. It is a signal, not proof.
- A **leak** is a suspect that a heap snapshot confirmed. It has a retainer path, a culprit `file:line`, a type, a size and a signature. References held only by tools are left out.

Many suspects go away at Confirm. That is expected.

## What about false positives?

leaktrail leaves out references that only tools hold: React DevTools, React's own bookkeeping, and Hermes debug scopes that exist only in development builds. These are listed as **not leaks**.

Still, it has been verified on four apps only: the repository's test app, two real apps, and the React Navigation example app. A larger set of apps, to bound false positives, has not been tested. Also, "grows every visit" is observed, not proven: a cache that is still filling up looks the same.

If a leak is intended (a cache, a singleton), [accept it](/guides/accepting-leaks/) with a reason.

## Does it work on physical devices?

leaktrail has **not been tested or measured on physical devices**. All results so far are from iOS simulators and Android emulators. Some features are known not to work on physical iPhones: native views, native objects by class, and app memory.

## Does it work with Expo Go?

The JavaScript checks work in Expo Go (leaks, suspects, growth). Some native tools do not:

- Android native views, pictures and native memory owners need a debug build of your app (`npx expo run:android`).
- On the iOS simulator, `leaktrail native --launch` uses Expo Go by default.

See [Native memory](/guides/native-memory/).

## Why not just use the Memory tab in React Native DevTools?

You can, and leaktrail uses the same debugger connection. The difference is the work around the snapshot:

- leaktrail watches unmounts, so it knows **which** objects should be gone: closed components.
- It finds the path from the GC roots to each one, and **leaves out** paths held only by React DevTools, React internals and development-only Hermes scopes.
- It maps the path to your code (`file:line`), gives a **type** and a fix hint, and a **stable signature**.
- It runs **without you**: in CI with exit codes and baselines, inside E2E tests, or from a coding agent.
- It also checks things the JS heap does not show: native views, native memory and pictures (on some platforms).

## Is it on npm?

Yes. Install it with `npm i -D leaktrail` and run it with `npx leaktrail`. See [Install](/getting-started/install/).
