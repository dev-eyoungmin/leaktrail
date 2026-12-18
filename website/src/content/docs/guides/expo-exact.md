---
title: Expo Exact (experimental)
description: Finding leaks in apps built with Expo Exact. Experimental, being tested.
sidebar:
  label: Expo Exact
  order: 9
  badge:
    text: Experimental
    variant: caution
---

:::caution[Experimental]
Support for Expo Exact is experimental and paused for now: the checks below were measured by hand on test apps and are not in leaktrail's commands yet. A check below is marked **works** only after it has been measured on an Exact app on that platform. Until then it says **testing** or **not possible yet**.
:::

[Expo Exact](https://github.com/expo/exact) builds apps without React: the interface is declared in Contract, a Rust scene keeps every screen's nodes, TypeScript runs on Expo's own engine (`ibex3`), and packages are written in Kotlin and Swift. A React Native leak (a closed screen kept by a callback) cannot happen the same way, because app code cannot hold the interface. Leaks still can, in other places. leaktrail judges an Exact app with its own rules and reports it in Exact's words: screens, nodes, packages and sessions.

## What leaktrail checks

| Check | What it finds | iOS simulator | Android |
|---|---|---|---|
| Memory per visit | The app's memory after opening and closing a screen many times | testing | testing |
| Memory while idle | Memory that keeps growing with no input | testing | testing |
| Native memory owners | Native allocations still held after the visits, with their stack (Rust, Swift, Kotlin, C++) | testing (development builds; the app is relaunched once) | testing (needs a profileable build, see below) |
| Packages that keep memory | A Swift or Kotlin package that keeps memory or its `ExactModuleContext` after the screen closed | not possible yet | testing (app memory only) |
| Native views that outlive their node | A view Exact removed that something still holds | testing | testing |
| Nodes left after Back | A closed screen's nodes still in the Rust scene | not possible yet | not possible yet |
| TypeScript memory | Data that grows in TypeScript code | not possible yet | not possible yet |

## What has been measured so far

These were measured by hand on two small test apps, with the method leaktrail will use. They are not in leaktrail's commands yet.

| Test | iOS simulator (development build) | Android emulator (`app-drop` build) |
|---|---|---|
| A clean screen opened and closed 30 to 60 times | A few allocations stay every visit (about 6.5 KB per visit), most from development-build features | Nothing grows with the number of visits: what stays is bounded caches |
| A screen that adds 40 strings to app state every visit | Found: 40 allocations per visit, named `concat` in Exact's evaluator | Found: 40 allocations per visit (Exact's string values) |
| A package that keeps 256 KB every call | Not tested (see below) | Found as app memory (+350 KB per visit). Who keeps it: not possible yet |

Telling "grows every visit" from a cache that fills up: leaktrail compares how much stays after N visits with how much stays after 2N. A cache stays the same; a leak doubles.

## Not possible yet, and why

- **Android native memory owners in a normal build.** Exact's Android builds are neither debuggable nor profileable, so the platform profiler cannot attach. The measurements above used a profileable build made with a local change to Exact. App memory works in any build.
- **Who called a Rust allocation on Android.** Exact builds its Android library without unwind tables to keep it small, so only the function that allocated is named, not its callers.
- **iOS packages.** An Exact checkout cannot add an app's own Swift package to the iOS development build, and the simulator build of a package needs Exact's packed toolchain.

- **Nodes left after Back.** The Rust scene counts its live nodes, but the count is not available outside the app. It needs a read-only query from Exact.
- **TypeScript memory.** Exact's TypeScript engine has no debugger connection or heap snapshot yet.

These would need changes in Exact. They are not requested yet.

## Requirements

- A clone of Exact with the `exact` command installed (Rust and Bun; see Exact's README).
- An iOS simulator, or an Android emulator with a debug build of the app.

How to run the checks on an Exact app is added here once they work.
