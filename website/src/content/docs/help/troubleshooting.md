---
title: Troubleshooting
description: Common problems and the exact messages leaktrail prints for them.
sidebar:
  order: 1
---

The messages below are copied from leaktrail's code. Parts in `<angle brackets>` change with your setup. The CLI prints errors as `leaktrail: <message>` and exits with code 2.

## Metro is not running

**Terminal UI:**

```
✕ Metro      not running on :8081
             start your app first: npx expo start  or  npx react-native start
             Metro on another port: npx leaktrail --port 8082
             leaktrail keeps waiting and connects when Metro starts
```

**What to do:**

- Start Metro (`npx expo start` or `npx react-native start`).
- If Metro runs on another port, pass `--port`.

The dashboard and `leaktrail watch` keep waiting. One-shot commands (`check`, `run`, `status`, `growth`) fail with a connection error when Metro does not answer.

## No app on Metro

```
no debuggable app on Metro :8081
```

`leaktrail watch` prints this instead, and keeps trying:

```
waiting for a development app on Metro :8081 ...
```

**Causes and fixes:**

- The app is not open. Open it in the simulator or emulator.
- The app is a **release build**. Release builds have no debugger connection. Use a development build.
- **Android:** the app cannot reach Metro. See [adb reverse](#android-adb-reverse).
- Metro runs on another port: pass `--port`.

## Several apps on Metro (AMBIGUOUS)

```
2 apps on Metro :8081: "<device>" (iOS, <app id>), "<device>" (Android, <app id>).
Pick one: device "<part of the name>" (CLI: --device, or --serial for adb, --udid for an iOS simulator; MCP: the device argument).
```

leaktrail never picks an app on its own. Choose one:

```sh
leaktrail check --device "iPhone 17"
leaktrail check --serial emulator-5554
leaktrail check --udid <simulator udid>
```

In MCP tools, pass the `device` argument. The dashboard (`leaktrail` / `leaktrail ui`) does not need this: it attaches to every app. See [Several devices](/guides/several-devices/).

Related messages:

| Message | Meaning |
|---|---|
| `"<text>" matches 2 apps on Metro :8081: ...` | Your `--device` text is too short. Use more of the name. |
| `no app on Metro :8081 matches "<text>". Apps: ...` | No app matches. The message lists the apps. |
| `2 apps on <serial> use Metro :8081: <app ids>. Pick one by app id: device "<app id>"` | Two apps on one Android device (for example Expo Go and a debug build). Pass the app id. |

## No JS bundle with a source map

```
the app has no JS bundle with a source map: leaktrail needs a development build served by Metro
```

leaktrail found the app on Metro, but no loaded script has a source map. This usually means the JS is not served by Metro in development mode, for example a release bundle. Use a development build served by Metro.

A similar message comes from the attach step:

```
React DevTools hook not found: is this a development build?
```

leaktrail needs the React DevTools hook, which exists only in development builds.

## Android: adb reverse

Android apps reach Metro on your computer through `adb reverse`. leaktrail adds it when it is missing, and says so:

```
adb reverse tcp:8081 on emulator-5554 (Expo Go: open exp://127.0.0.1:8081)
```

If the Android app still cannot reach Metro:

- Check that `adb` is on your `PATH` and that `adb devices` lists the device as `device`.
- Add it by hand: `adb reverse tcp:8081 tcp:8081`.
- **Expo Go:** open `exp://127.0.0.1:<port>`. A LAN address breaks on reload.
- With several Android devices, `--serial` limits `adb reverse` to one.

## Expo Go and native memory

The JS checks work in Expo Go. Some native tools do not:

| Message | Fix |
|---|---|
| `native (Android): not checked — Expo Go: native views need a debug build of the app (npx expo run:android)` | Build a debug build with `npx expo run:android`. |
| `NATIVE MEMORY OWNERS: not recorded (Expo Go cannot be recorded: use a debug build (npx expo run:android))` | Same. |
| `<package> is not a debuggable build: heap dumps need a debug build (npx expo run:android)` | The Android app is a release build. |
| `the app is a release build: native memory can be recorded in debug builds only` | Same, for native memory owners. |
| `Android <n> is too old (needs Android 10, API 29)` | Use an emulator image with Android 10 or newer. |
| `heapprofd recorded nothing: was the app restarted, or is it not a debug build?` | Run the growth check again without restarting the app, on a debug build. |
| `iOS simulator: off by default, each scan adds about 10 s; add --ios-classes (MCP: iosClasses) for objects by class` | On iOS, add `--ios-classes` if you want native objects by class. |

On the iOS simulator, `leaktrail native --launch` works with Expo Go (it is the default bundle id). See [Native memory](/guides/native-memory/).

## "no device dN"

```
no device d3
```

The dashboard names apps `d1`, `d2`, … in the order it finds them, for one run of leaktrail. The ids start again at `d1` each time leaktrail starts. A dashboard tab or a terminal link (`?dev=d3`) from an earlier run can name an id that this run does not have. Reload the dashboard page, or pick the device again.

## The app runs an older leaktrail runtime

```
leaktrail: the app runs leaktrail runtime <old>, this leaktrail has <new>. Reload the app (press r in Metro) to use the new one.
```

The runtime stays in the app until it reloads. Reload the app.

## Confirm and check problems

| Message | Meaning |
|---|---|
| `a check is already running` | Wait for the running check to finish. |
| `no app connected` | The dashboard has no connected app right now. |
| `Development-only references were not filtered (<reason>): a path may exist only in development builds.` | leaktrail could not run its [development-only filter](/concepts/how-it-works/#4-development-only-references). Reasons include `hermesc not found in the project (hermes-compiler / react-native/sdks/hermesc)` and `hermesc <version> does not match the app's Hermes <version>`. A reported path may exist only in development builds. |
| `The heap snapshot is inconsistent (<n> edges without a node, not located): retainer paths may be wrong. Run the check again.` | Run the check again. |

Checks get slower the longer a development build runs: React DevTools keeps closed screens, so the heap and the snapshot grow. In our tests, after more than 20 flow runs without restarting the app, the snapshot reached 272 MB and checks did not finish in 400 s; after a restart the same check took 18 s (snapshot 24–28 MB). Restart the app between long test series.

## Growth check problems

| Message | Meaning |
|---|---|
| `the app reloaded since the growth check started (object ids start over): start it again` | Start the growth check again, and do not reload in between. |
| `How many times did you open and close the screen? Enter it in Visits (leaktrail saw no screen close to count)` | Dashboard: type the number of visits. |
| `start the growth check first` | Dashboard: press Start before Check. |
| `call leaktrail_growth_start first (same port and device)` | MCP: call the start tool first, with the same `port` and `device`. |

## E2E problems

| Message | Meaning |
|---|---|
| `the app is not running on Metro (port <port>); call the check before the runner closes the app` | An in-test check ran when the app was gone. Call it earlier. |
| `no check ran: the app was not running after the E2E command. Call the check from inside the test (see leaktrail/e2e-client / e2e/maestro-check.js) before the runner closes the app.` | The runner closed the app at the end. Use the [in-test client](/e2e/overview/#from-inside-a-test). |
| `usage: leaktrail e2e [options] -- <E2E command>` | Put your runner's command after `--`. |

## iOS simulator native views

| Message | Meaning |
|---|---|
| `no booted iOS simulator` | Boot a simulator first. |
| `<n> simulators are booted; pass --udid:` | Pass `--udid` with one of the listed UDIDs. |
| `build the dylib first: <path>` | Build the native library with `packages/native-ios/build.sh`. |
| ``native: not watching (launch the app with `leaktrail native --launch`)`` | The app was not launched with the library, or its report is older than 15 s. |

## Other messages

| Message | Meaning |
|---|---|
| `give the reason this leak is accepted` | `leaktrail ignore` needs `--reason`. |
| `give a leak signature (or a component name)` | `leaktrail ignore` needs a signature or `--component`. |
| `no clipboard tool found (pbcopy, clip, wl-copy or xclip)` | "Copy for agent" in the terminal needs one of these tools. |
| `unknown command: <name>` | Check `leaktrail --help`. |

## A suspect that Confirm does not confirm

This is expected. A suspect is a signal while watching. Confirm leaves out references that only tools hold: React DevTools, React's own bookkeeping, and Hermes debug scopes. These are listed as **not leaks**.

An open React Native DevTools window can also keep objects that were passed to `console.log`. leaktrail clears the debugger's console history before it judges, but a DevTools window that is already open keeps what it shows.
