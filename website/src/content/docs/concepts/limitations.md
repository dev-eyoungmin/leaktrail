---
title: Limitations
description: What leaktrail does not do yet, and where its results need care.
sidebar:
  order: 3
---

leaktrail is version 0.1.x, an early release. This page lists its known limits.

## Where it runs

- **Development builds only**, on the **same computer as Metro**. Release builds have no debugger connection, so leaktrail cannot attach to them.
- **Not measured on physical devices yet.** All checks and measurements so far were on iOS simulators and Android emulators.
- **Verified so far** on the repository's test app, two real apps, and the React Navigation example app. A larger set of apps, to bound false positives, has not been tested yet.

## Native views

- **iOS:** simulator only.
- **Android:** debug builds, at Confirm only (from a heap dump). Not Expo Go.

## Grows every visit

- It is **observed, not proven.** A cache that is still filling up looks the same. leaktrail marks entries that were empty at the start.
- Open the screen once before the first snapshot, and visit 3 or more times.

## App memory

- Android emulators and devices (read over adb; no physical device has been measured), and the iOS simulator. **Not physical iPhones.**
- The "goes up every visit" check uses screen closes. Screens with no component that leaktrail follows are not counted.
- Two readings (MCP growth tools, `leaktrail growth`) are rough: the app's memory moves by several MB on its own.

## Native memory owners

- **Android debug builds on Android 10+.** Not release builds, not Expo Go.
- Allocations under 64 KB are sampled, so their sizes are estimates. In the test app, 2,000 × 64 B per visit came out as 112–160 KB, against a real 125 KB. Allocations of 64 KB or more are exact.
- Memory that a cache would free later counts as held.
- Functions in prebuilt libraries without symbols (for example Hermes from Maven) show as `?`.
- **iOS:** simulator only, classes only, no call stacks. An average over the visits.

## Pictures

- Sizes are estimates (width × height × 4 bytes).
- Android debug builds only.

## Watching and React DevTools

While watching, a closed component under a closed parent that React DevTools keeps is **not shown as a suspect**. DevTools keeps the whole subtree reachable, so watching cannot tell it apart. Confirm still checks it.

## The pause estimate

The estimate before a Confirm is a straight line through two apps on simulators/emulators. It is labelled "estimated" until the first Confirm measures the real pause.

## E2E runners

Maestro, Detox and e2e.com were run for real on the Android emulator (2026-12-16). All three were also run on the iOS simulator (2026-12-17), with the same results. Appium and WebdriverIO were not run, and no E2E run has been done in CI.

## Worklets

A callback handed to a worklet (`scheduleOnRN`, `runOnJS`) is kept by the worklet runtime until that runtime collects garbage. leaktrail finds such callbacks in the heap: react-native-worklets keeps each one as a key of a WeakMap in one of its own modules. This works when your code made the call and when a library did (for example React Navigation's drawer). A callback that is no longer called is listed under **NOT LEAKS**. If it is still being called after the screen closed (10 or more state updates wait on the closed component), it is a leak (`animation`). In our tests the worklet runtime did not free these callbacks after 60 visits to other screens (React Navigation's drawer, Android emulator, development build); when it frees them is not known.

The WeakMap is found by the react-native-worklets file of its module, measured with react-native-worklets 0.13.1. If a later version keeps the callbacks another way, they show in **LEAKS** again with the note `held from native code`.

leaktrail does not take a snapshot of the worklet (UI) runtime. A value kept only there (for example a large object captured by a worklet) is not seen, unless the app's JS side also keeps something.

## Skia and other native objects

A Skia image, path or surface is a small JS object; its pixels and data are native memory. leaktrail sees such objects in three places:

- **GROWS EVERY VISIT:** a JS collection that keeps them is reported, marked "its entries own native objects". The size shown is the JS side only (about 90 bytes per Skia image).
- **NATIVE MEMORY OWNERS (Android debug builds):** the native allocation with its stack, for example `SkData` from Skia's `fromBytes`, 4 MB per visit. The app's own line is not on that stack.
- **iOS simulator:** the app's memory per visit, and with `--ios-classes` memory blocks without a class. iOS has no allocation stacks, so the owner is not named.

GPU memory (textures, surfaces drawn on the GPU) is not measured on either platform. An image that is not disposed but no longer referenced is freed when the JS engine collects it; leaktrail forces that collection before it judges, so such an image is expected not to be reported (not measured).

## See also

- [Cost](/concepts/cost/): what was measured, and where.
- [FAQ](/help/faq/)
