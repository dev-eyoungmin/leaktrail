---
title: Cost
description: How much leaktrail slows the app, as measured on simulators and emulators, and where each number comes from.
sidebar:
  order: 2
---

leaktrail runs code in your app and sometimes pauses it. This page lists what was **measured**, and where.

:::caution[Simulators and emulators only]
Every number on this page was measured on iOS simulators or Android emulators, on the computer that runs Metro. **Physical devices have not been measured.** Phones can be slower or faster.
:::

## Summary

| Action | What blocks | Measured | Where |
|---|---|---|---|
| Watching | JS, per commit | Well under 1 ms per commit; background steps about 0.5 ms (longest 0.57 ms) | iOS simulator, one real app |
| Check now / auto check | JS thread, one full GC | About 10–100 ms | Simulators and emulators |
| Confirm, ~21 MB heap | JS thread, heap snapshot | About 1–2 s (46 MB snapshot); whole check 4–6 s | Small app, simulator/emulator |
| Confirm, ~72 MB heap | JS thread, heap snapshot | 4.5–4.6 s (160 MB snapshot); whole check 10.5 s | A larger production app in development mode, simulator |
| Android native heap dump at Confirm | The whole app | About 1–1.5 s | Android emulator, debug build |
| Native memory owners (Android) | Recording on the device | 1.40 s → 1.43 s for one screen visit | Android emulator, 2,000-row screen |
| `--ios-classes` scan | Nothing in the app (scan on the Mac) | 8–15 s per scan; longest JS timer gap 113 ms | iOS simulator, Expo Go |
| App memory every 10 s | Nothing in the app | — | Read from outside the app |

## Watching

- Well under 1 ms of JS per React commit.
- Background steps are sliced to about 0.5 ms. The longest step was 0.57 ms, on one real app on an iOS simulator.
- Steps over 1 ms happened only when the engine ran a GC inside them.
- Watching never forces a GC. `leaktrail watch --cost` prints leaktrail's own cost once a minute.

## Check now and auto check

- One full GC. The JS thread blocks for about 10–100 ms.
- The UI thread keeps drawing.
- Auto check runs only when nobody has used the app for 1 s. See [Auto check](/guides/dashboard/#auto-check).

## Confirm

The JS thread blocks for the heap snapshot. The time grows with the heap:

| Heap (after GC) | Snapshot size | JS blocked | Whole check | App |
|---|---|---|---|---|
| ~21 MB | 46 MB | About 1–2 s | 4–6 s | Small app |
| ~72 MB | 160 MB | 4.5–4.6 s | 10.5 s | A larger production app in development mode |

Most of the whole check runs on your computer, not in the app.

The dashboard now loads the source maps and the running script text right after it connects. On the large app this took about 4 s, and delayed the app's JS by at most about 12 ms over that time. A Confirm then spends its time on the snapshot.

:::note[Expected, not measured]
Because of this early loading, the 10.5 s case is **expected** to drop by about 4 s. It has **not been re-measured** on that app.
:::

### The pause estimate

Before a Confirm, leaktrail shows an **estimate** of the pause: a straight line through the two apps above (about 0.3 s + 0.059 s per MB of heap). It is labelled "estimated" until the first Confirm measures the real pause. See [The pause estimate](/guides/dashboard/#the-pause-estimate-on-confirm).

### Android debug builds

Confirm also takes a native heap dump for native views and pictures. This pauses the app for about 1–1.5 s more. Skip it with `--no-native`.

## Native memory owners (Android)

Measured on an Android emulator:

- Recording samples one allocation in every 64 KB, and every allocation of 64 KB or more.
- Opening and closing a 2,000-row screen took **1.40 s without** recording and **1.43 s with** it (median of 8 runs).
- At a 4 KB interval it took 11.7 s. This is why the interval is not lower.
- Starting takes about 1.2 s. Stopping takes about 2 s (two Java GCs, each a pause of about 50 µs). The analysis takes well under 2 s.

## Native objects by class (iOS simulator)

With `--ios-classes`, each macOS `heap` scan took 8–15 s on the Mac, for Expo Go. The app kept running. The longest gap of a JS timer during a scan was 113 ms.

## Growth checks

From the README's command table (simulator/emulator):

| Command | Pause |
|---|---|
| `leaktrail growth` | About 1 s per snapshot (two snapshots). Android debug builds: +1 s at the start, +2 s at the end. `--ios-classes`: +8–15 s per scan. |
| `leaktrail run --flow` | About 1–2 s for the check, plus about 1 s for the growth baseline (3+ visits). |

## What is not measured

- Physical iPhones and Android phones.
- A large set of apps. So far leaktrail has been verified on the repository's test app, two real apps, and the React Navigation example app.
