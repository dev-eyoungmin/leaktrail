---
title: Growth and app memory
description: Find memory that grows every visit with `leaktrail growth`, and read the whole app's memory every 10 s.
sidebar:
  order: 6
---

Some memory grows without keeping a closed screen. A cache, a list, a `Map` or a listener array only gets bigger each time you open a screen. The leak check does not see this, because no closed component stays alive. leaktrail has two tools for it:

- **Grows every visit:** two heap snapshots, before and after several visits of a screen.
- **App memory:** the whole app's memory, read from outside the app.

:::caution[Observed, not proven]
Both tools report what they **observed**. A cache that is still filling up looks the same as a leak. leaktrail reports these results apart from leaks.
:::

## `leaktrail growth`

```sh
leaktrail growth --visits 3
```

Steps:

1. **Before you start**, open the screen once. Caches fill on the first visit.
2. Run `leaktrail growth`. It takes the first heap snapshot.
3. Open and close the screen you suspect **3 or more times**. Do not reload the app.
4. Press Enter. If you did not pass `--visits`, it asks how many times you opened and closed the screen.
5. It takes the second snapshot and prints the results.

Options:

| Option | Meaning |
|---|---|
| `--visits N` | How many times you opened and closed the screen. |
| `--json [file]` | Also write the result as JSON (default file: `leaktrail-growth.json`). |
| `--no-native-heap` | Android debug builds: do not record who keeps native memory. |
| `--ios-classes` | iOS simulator: also list native objects by class, before and after (each scan takes 8–15 s). |
| `--port`, `--device`, `--serial`, `--udid` | Which Metro and which app. |

The same check is in the dashboard (**Grows every visit**: Start, then Check), in the terminal UI (key `g`), and in the MCP tools `leaktrail_growth_start` / `leaktrail_growth_check`. `leaktrail run --flow` with 3 or more visits does it on its own.

If the app reloads between the two snapshots, the check stops with:

```
the app reloaded since the growth check started (object ids start over): start it again
```

### What it reports

The text report has a **GROWS EVERY VISIT** section. Its first line gives the number of visits between the two snapshots and how much the JS heap (after a GC) grew per visit. Then, for each thing that grew, leaktrail lists:

| Field | Meaning |
|---|---|
| Kind | `array`, `map`, `set`, `scope` (a closure or module scope) or `object`. |
| Module file | The file whose module scope holds it, when known. |
| Entries before → after | Entries in the first and the second snapshot. |
| `+N/visit` | Entries added per visit. |
| Bytes per visit | New memory under it, divided by the visits. |
| Sample entry | One of the new entries. |
| Path | How it is reached from a GC root. |

Extra notes on a line:

- **was empty at the start**: a cache that is still filling up looks the same. Visit more times.
- **holds closed screens (see LEAKS)**: the leak check reports these screens too.

Things that exist only in development builds are listed apart, as **development build only**: React DevTools, LogBox, Fast Refresh, dev logging and Expo dev tools. Hermes' own tables are left out.

### How it works

- Hermes keeps object ids between two snapshots of one runtime. So leaktrail knows exactly which objects are new in the second snapshot.
- A **holder** is an object from the first snapshot that points at new objects.
- A holder **grows** when it has at least one more entry per visit than in the first snapshot: an array's elements, a `Map`'s or an object's keys, a `Set`'s values.
- A cache that evicts old entries keeps its size, so it is not reported.

### Limits

- **Observed, not proven.** A cache that is still filling looks the same. leaktrail marks entries that were empty at the start.
- Open the screen **once before** the first snapshot, and visit **3 or more** times. With only one visit between the snapshots, the report says "grew", not "grows every visit".
- Check **one screen at a time.** If several screens close between the snapshots, their per-visit numbers mix. The dashboard and the terminal warn you.
- Do not reload the app between the snapshots.

## App memory

leaktrail reads the **whole app's memory** from outside the app. That covers the native heap, graphics, bitmaps and the JS heap. Nothing runs in the app for this, and the app never pauses for it.

| Platform | Source | Kinds |
|---|---|---|
| Android | `adb` + `dumpsys meminfo` | whole app, Java heap, native heap, graphics, code, bitmaps |
| iOS simulator | `footprint` on the app's Mac process | whole app, native, graphics |
| Physical iPhone | not available | — |

leaktrail has not been tested on physical devices.

### Where you see it

- **Dashboard and terminal UI:** read every 10 s. The dashboard shows a chart, and the terminal a **Memory** row.
- **`leaktrail run --flow` with 3+ visits:** read after every visit, together with the JS heap after a GC.
- **`leaktrail growth` and the MCP growth tools:** two readings, at the start and at the end. These are rough: the app's memory moves by several MB on its own.

### "Goes up after every visit"

The dashboard flags a kind of memory when, for one screen:

- the screen closed at least 4 times, and
- the reading after each of the last 4 closes went up every time, and
- by at least 256 KB per visit on average.

(These are the defaults in the code.)

Then:

- If the **JS heap also grows**, look at [Grows every visit](#leaktrail-growth).
- If the **JS heap stays flat**, the cause is native code or pictures. See [Native memory](/guides/native-memory/).

### Limits

- The check uses **screen closes**. Screens with no component that leaktrail follows are not counted.
- Simulator and emulator numbers differ from phones.
- Caches fill during the first visits.
- Turn the 10 s reading off with `LEAKTRAIL_MEMORY=0`.
