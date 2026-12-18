---
title: Several devices
description: Watch several apps on one or more Metro ports, and pick one app with --device, --serial or --udid.
sidebar:
  order: 3
---

You can run more than one app against Metro at the same time. For example, an iOS simulator and an Android emulator on one Metro, or two projects on two Metro ports.

## The dashboard attaches to every app

`leaktrail` (or `leaktrail ui`) attaches to **every app** on the Metro ports it watches. Each app gets its own debugger connection.

```sh
leaktrail                        # every app on Metro :8081
leaktrail --port 8081,8082       # every app on two Metro servers
```

- `--port` takes a comma-separated list for `ui` only. Other commands use the first port in the list.
- An app keeps its place in the list when it reloads.
- A port with no app yet shows as a "waiting" row. A port where Metro is not running says so.

### Checks are per app

**Check now**, **Confirm** and auto check run on one app at a time. Confirm pauses only the app it runs on.

### In the dashboard

- The sidebar shows a **Devices** list ("Devices 2 of 3": connected of all). Each row has a dot (green when connected) and a red count of open suspects and leaks.
- Pick a device to see its Live page, timeline, leaks and memory. Every page switches to that device.
- **All devices** compares them in one table (app, device, OS, state).

The same app on two devices is checked twice. A leak that shows on one device only often comes from platform code, such as a native module or a view.

### In the terminal

The terminal UI shows one row per device, with:

- `▸` on the selected device,
- a dot (`●` connected, `○` waiting),
- a number and a short **tag**, such as `pixel9` or `iphone17`. If two apps run on one device, the tag is taken from the app id instead.

Every event line starts with the tag of the app it belongs to. Leak links include the device, for example `http://127.0.0.1:4410/?dev=d2#/leak/L1`.

Press `1`–`9` to pick the app that `c` (check now), `s` (confirm), `a` (copy for agent) and `g` (growth) act on.

## Pick one app

Use one of these options to keep leaktrail to one app:

| Option | What it matches |
|---|---|
| `--device "<text>"` | Part of the device name (for example `"iPhone 17"` or `"Pixel"`). Also: an emulator's AVD name, an exact app id, an adb serial, a simulator UDID, or Metro's device id. |
| `--serial <adb serial>` | One Android device by its adb serial (for example `emulator-5554`). `adb reverse` is then added on that device only. |
| `--udid <udid>` | One iOS simulator. The UDID is also used for the simulator's native layer and app memory. |

```sh
leaktrail --device "iPhone 17"
leaktrail check --serial emulator-5554
leaktrail watch --udid 1A2B3C4D-...
```

Two apps on one device (for example Expo Go and a development build)? Pick by app id: `--device host.exp.exponent`.

With `--device`, the dashboard attaches to that one app only. If the text matches more than one app, or none, the terminal lists the apps and asks you to press a number.

### Other commands need a choice

`watch`, `status`, `check`, `run`, `growth`, `e2e` and the MCP tools attach to one app. If several apps are on Metro and you did not pick one, they stop and list the apps:

```
2 apps on Metro :8081: "iPhone 17" (iOS, com.example.app), "Pixel 9" (Android, com.example.app).
Pick one: device "<part of the name>" (CLI: --device, or --serial for adb, --udid for an iOS simulator; MCP: the device argument).
```

leaktrail never picks an app silently. In MCP tools, pass the `device` argument. See [Troubleshooting](/help/troubleshooting/#several-apps-on-metro-ambiguous).

## Device ids

The dashboard names apps `d1`, `d2`, … in the order it finds them. These ids belong to one run of leaktrail. They start again at `d1` every time leaktrail starts. A dashboard tab or a link from an earlier run can name an id that the current run does not have: the answer is `no device dN`. Reload the dashboard page.
