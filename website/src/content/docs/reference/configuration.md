---
title: Configuration
description: The leaktrail.config.json file and the environment variables leaktrail reads.
sidebar:
  order: 5
---

leaktrail needs no configuration to run. It has one project file for accepted leaks, and a few environment variables.

## `leaktrail.config.json`

The file holds the **ignore list**: leaks the team accepted on purpose. Commit it with your project so everyone shares it.

```json
{
  "ignore": [
    { "signature": "timer:Clock@src/Clock.tsx:12", "reason": "app-wide ticker, by design" },
    { "component": "FeedCache", "reason": "kept on purpose" }
  ]
}
```

| Field | Type | Meaning |
|---|---|---|
| `ignore` | array | The accepted leaks. The only field leaktrail reads from this file. |
| `ignore[].signature` | string | Accept the leak with exactly this signature (`type:Component@file:line`). |
| `ignore[].component` | string | Instead of `signature`: accept every leak of the component with exactly this name. |
| `ignore[].reason` | string | Why it is accepted. `leaktrail ignore` and `leaktrail_ignore` require it. |

**Where it is found.** leaktrail starts in the project folder (the current folder, or `--root` / the MCP `root` input) and walks up through the parent folders until it finds the file. If there is none, `leaktrail ignore` creates it in the project folder.

**How to edit it.** Use `leaktrail ignore`, the dashboard's **Ignore…** button, the MCP tool `leaktrail_ignore`, or edit the JSON by hand. To remove a rule, delete its entry.

See [Accepting leaks](/guides/accepting-leaks/).

## Other files leaktrail writes

| File | Written by | Meaning |
|---|---|---|
| `leaktrail-report.json` | `check`, `run`, `e2e` with a bare `--json` | The report. See [Report JSON](/reference/report-json/). |
| `leaktrail-growth.json` | `growth` with a bare `--json` | The growth result. |
| `.leaktrail/last-report.json` | MCP `leaktrail_check` | The last report, for `leaktrail_get_leak`. |
| `.claude/skills/leaktrail/SKILL.md`, `.agents/skills/leaktrail/SKILL.md`, `.mcp.json` | `leaktrail init` | Agent skill and MCP registration. |

## Environment variables

### For normal use

| Variable | Read by | Meaning |
|---|---|---|
| `LEAKTRAIL_URL` | in-test client (`e2e-client`) | The control endpoint of `leaktrail e2e`. `leaktrail e2e` sets it for the runner (default `http://127.0.0.1:4420`). When it is not set, the client's calls do nothing. |
| `LEAKTRAIL_METRO_PORT` | MCP server | Default Metro port for the MCP tools, when a call gives no `port`. Default 8081. |
| `LEAKTRAIL_CTL_PORT` | Maestro scripts (`maestro-check.js`, `maestro-reset.js`) | The **control** port of `leaktrail e2e` (default 4420). Pass it in the `runScript` `env` when you change `--ctl-port`. |
| `LEAKTRAIL_AUTO_CHECK=0` | dashboard | Start with [auto check](/guides/dashboard/#auto-check) off. |
| `LEAKTRAIL_MEMORY=0` | dashboard | Do not read the app's memory every 10 s. |
| `CI` | `e2e` | When set, the dashboard page is not opened in the browser. |
| `NO_COLOR` | terminal UI, `init` | No colors. |
| `TERM=dumb` | terminal UI | Plain lines, no keys or animation. |
| `ANDROID_HOME`, `ANDROID_SDK_ROOT` | native memory owners | Where to find the Android NDK (`llvm-symbolizer`) to name functions in the app's own libraries. Default `~/Library/Android/sdk`. |
| `WAYLAND_DISPLAY` | terminal UI | On Linux, use `wl-copy` instead of `xclip` for "copy for agent". |


### For debugging leaktrail itself

These change how leaktrail works inside. You do not need them for normal use.

| Variable | Meaning |
|---|---|
| `LEAKTRAIL_NO_WARM` | The dashboard does not load source maps and script text right after it connects. Confirm then does this work itself. |
| `LEAKTRAIL_NO_DEVONLY` | Turn off the development-only reference filter. The report says "turned off (LEAKTRAIL_NO_DEVONLY)". |
| `LEAKTRAIL_NO_WORKER` | Run Confirm's analysis on the main thread instead of a worker thread. |
| `LEAKTRAIL_SAVE_INPUTS=<folder>` | Save everything the analyzer needs to re-run it offline. |
| `LEAKTRAIL_DEBUG_DEVONLY`, `LEAKTRAIL_DEBUG_TOOLPATH`, `LEAKTRAIL_DEBUG_PATHS` | Extra debugging output from the analyzer. `LEAKTRAIL_DEBUG_PATHS` adds a `raw` path to each leak in the report. |

## Ports

| Port | Default | Change with |
|---|---|---|
| Metro | 8081 | `--port` |
| Dashboard | 4410 | `--ui-port` |
| E2E control endpoint | 4420 | `--ctl-port` |

The dashboard and the control endpoint listen on `127.0.0.1` only.
