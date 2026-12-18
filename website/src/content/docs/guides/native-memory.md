---
title: Native memory
description: Native views that outlive React Native's delete, who keeps native memory, native objects by class, and pictures.
sidebar:
  order: 7
---

Not every leak is in JavaScript. A native view, a native module or a picture can keep memory after a screen closes. When the [app memory](/guides/growth-and-app-memory/#app-memory) goes up every visit but the JS heap stays flat, look here.

leaktrail has four native tools. Each one works on some platforms only.

| Tool | iOS simulator | Android | When it runs |
|---|---|---|---|
| [Native views](#native-views) | Yes, with `leaktrail native --launch` | Debug builds, not Expo Go | iOS: all the time. Android: at Confirm. |
| [Native memory owners](#native-memory-owners-android) | — | Debug builds on Android 10+, not Expo Go | During a growth check or `run --flow` |
| [Native objects by class](#native-objects-by-class-ios-simulator) | Yes, with `--ios-classes` | — | During a growth check or `run --flow` |
| [Pictures](#pictures-bitmaps) | — | Debug builds | At Confirm |

None of these works on physical iPhones. leaktrail has not been tested on physical devices.

## Native views

A native view **leaks** when React Native deleted it, but something in native code still holds it. Views that React Native keeps in a pool for reuse are by design and are never reported.

### iOS simulator

On the iOS simulator, leaktrail loads a small library (a dylib) into the app when it launches. Nothing is added to your project.

```sh
leaktrail native --launch                          # Expo Go (default bundle id host.exp.Exponent)
leaktrail native --launch --bundle com.example.app # your development build
leaktrail native                                   # read the current report
```

- `--launch` relaunches the app on the booted simulator with the library loaded (through `DYLD_INSERT_LIBRARIES`). For Expo Go it then opens `exp://127.0.0.1:<port>`.
- Without `--launch`, it prints the library's last report and exits with 1 if it found native suspects.
- With several booted simulators, pass `--udid`.
- The library must be built first. If it is missing, leaktrail says `build the dylib first: <path to packages/native-ios/build.sh>`.

The report lists views deleted, pooled for reuse, freed, and not freed yet. Each suspect has its class, `testID`, `nativeID`, how many, and the age of the oldest. The library writes its report every 2 s. The dashboard's **Native views** page and the MCP tool `leaktrail_status` show it too.

### Android debug builds

On Android, leaktrail takes a **Java heap dump** at Confirm (dashboard Confirm, `check`, `run`, `e2e`, MCP `leaktrail_check`). It lists native views React Native deleted that native code still holds, with:

- the holder: a static field, a listener list (yours or Android's, such as the window's `ViewTreeObserver`), a queued `Handler` message, or a running thread (named);
- the component that rendered the view, and its `testID`;
- the reference path and the retained size.

Nothing runs in the app between Confirms. The dump pauses the app (README: about 1–1.5 s).

| Option | Meaning |
|---|---|
| `--no-native` | Skip the heap dump. |
| `--keep-dump f.hprof` | Keep the dump file. |

It does not work in Expo Go or release builds. The report then says why, for example:

```
native (Android): not checked — Expo Go: native views need a debug build of the app (npx expo run:android)
```

**Typical fix:** in native code. Clear the list, unregister the listener, call `removeCallbacks`, or stop the thread when the view is dropped. If the holder's class belongs to a library, the fix is probably in that library.

## Native memory owners (Android)

During a growth check (`leaktrail growth`, the dashboard's **Grows every visit**, MCP growth tools) and `leaktrail run --flow` with 3+ visits, leaktrail records native allocations with Android's own heap profiler, **heapprofd**, through `adb`.

It lists memory **allocated during the visits and still held after a Java GC**, grouped by the app code nearest the allocation:

- a C/C++ function in the app's own `.so`, named from the unstripped copy in the build folder, with `file:line`. This needs the Android NDK (`llvm-symbolizer`), found through `ANDROID_HOME` or `ANDROID_SDK_ROOT`;
- or a Java/Kotlin method, for example the field that holds a `Bitmap`.

Each owner has its size per visit, where it was "called from", and a short stack. These are listed apart as not your app: React Native's debug-only `LeakChecker`, React Native DevTools, and the emulator's graphics driver.

The dashboard shows the owners under each checked screen in **Grows every visit**. The terminal adds a `native` line per owner. The text report has a **NATIVE MEMORY OWNERS** section.

### Requirements and limits

- Android **debug builds** on **Android 10 (API 29)** or newer. Not release builds, not Expo Go.
- Allocations under 64 KB are **sampled** (one in every 64 KB), so their sizes are estimates. In the test app, 2,000 × 64 B per visit came out as 112–160 KB, against a real 125 KB. Allocations of 64 KB or more are exact.
- Memory that a cache would free later (on low memory) counts as held. A line that says "a cache on the stack" may stop growing at its limit: visit more times.
- Functions in prebuilt libraries without symbols (for example Hermes from Maven) show as `?`.
- Owners that keep less than 32 KB per visit are not listed.
- Turn recording off with `--no-native-heap`.

Measured cost (Android emulator): see [Cost](/concepts/cost/#native-memory-owners-android).

## Native objects by class (iOS simulator)

On the iOS simulator there are no allocation stacks. Instead, with `--ios-classes`, leaktrail runs macOS `heap` on the app before and after the visits. It lists classes that gained instances per visit, with the binary they come from:

- Objective-C, Swift, and C++ classes with a vtable;
- only classes that gained 16 KB or more per visit on average.

```sh
leaktrail growth --ios-classes
leaktrail run --flow my.flow.json --ios-classes
leaktrail ui --ios-classes
```

In MCP, pass `iosClasses: true` to `leaktrail_growth_start`.

Limits:

- Simulator only, classes only, no call stacks. Memory blocks without a class have **no owner** here.
- It is an average over the visits, not proof that every visit adds. A cache that is still filling counts too.
- Each scan took 8–15 s on the Mac for Expo Go. The app kept running (longest JS timer gap 113 ms during a scan).

It is off by default because of the scan time. Without the flag, the growth result says: `iOS simulator: off by default, each scan adds about 10 s; add --ios-classes (MCP: iosClasses) for objects by class`.

## Pictures (bitmaps)

On Android debug builds, the heap dump taken at Confirm also lists pictures:

- bitmaps held by **deleted views**;
- bitmaps in **static fields** (nothing removes them);
- pictures **decoded far larger than they are drawn**: over twice the drawn size in both width and height, and 256 KB or more.

The dashboard shows them under **Native views** as **Pictures (bitmaps)**. The text report has `IMAGE` and `LARGE` lines.

Sizes are **estimates**: width × height × 4 bytes.

**Typical fix** for a large picture: resize it before you show it, or use `resizeMethod="resize"`.
