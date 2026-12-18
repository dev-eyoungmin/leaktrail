---
title: Accepting leaks
description: Mark leaks that are intended in leaktrail.config.json, with a reason, and share the file with your team.
sidebar:
  order: 8
---

Some objects are meant to stay in memory: an app-wide cache, a singleton screen, a ticker that runs for the whole app. You can **accept** such a leak with a reason. leaktrail then stops reporting it as a leak and lists it as **ignored** instead.

## Signatures

Every leak has a **signature**:

```
type:Component@file:line
```

For example:

```
timer:TimerScreen@src/TimerScreen.tsx:12
subscription:Feed@src/feed/cache.ts:18
```

- `type` is the [leak type](/reference/leak-types/).
- `Component` is the component that should have been freed.
- `file:line` is the culprit, from the source map. For a global variable the file is `(global)` and there is no line.

The signature does not depend on the run, the machine or the leak id (`L1`, `L2`, …). It changes when the culprit line moves.

You find it:

- in the text report, on the `id` line;
- on the leak's page in the dashboard;
- in the JSON report, in `leaks[].signature`;
- in the MCP tools' answers.

## Accept a leak

### From the command line

```sh
leaktrail ignore "subscription:Feed@src/feed/cache.ts:18" --reason "feed cache is kept on purpose"
```

- `--reason` is required. Without it: `give the reason this leak is accepted`.
- Instead of a signature, you can accept every leak of one component: `leaktrail ignore --component Feed --reason "..."`.
- `--root <folder>` chooses where to look for the file.

### From the dashboard

Open the leak and press **Ignore…**. Type why it is intended. It is saved to `leaktrail.config.json` and left out of the next checks.

### From an agent

The MCP tool `leaktrail_ignore` takes `signature` and `reason`. It is meant for leaks a **person** decided to accept, with their reason. An agent should never use it to make a check pass.

## The file

```json
{
  "ignore": [
    { "signature": "subscription:Feed@src/feed/cache.ts:18", "reason": "feed cache is kept on purpose" },
    { "component": "AppTicker", "reason": "app-wide ticker, by design" }
  ]
}
```

Each entry has:

| Field | Meaning |
|---|---|
| `signature` | Accept the leak with exactly this signature. |
| `component` | Or: accept every leak of the component with exactly this name. |
| `reason` | Why it is accepted. |

### Where leaktrail looks for it

leaktrail looks for `leaktrail.config.json` in the project folder (the current folder, or `--root`), then in each parent folder, up to the top. If it finds none, `leaktrail ignore` creates it in the project folder.

### Share it with the team

Commit `leaktrail.config.json` to your repository. Then everyone, and CI, uses the same rules.

To remove a rule, delete its entry from the file.

## How ignored leaks are reported

Ignored leaks are moved out of the leak list:

- The text report shows them under `IGNORED (N, leaktrail.config.json)` with their reasons.
- The JSON report lists them in `ignored`, and `configFile` gives the file used.
- They do not count for exit codes.

## Ignore rules or baselines?

| | Ignore rules | Baseline |
|---|---|---|
| Purpose | A leak that is intended | Known leaks you have not fixed yet |
| Has a reason | Yes | No |
| Shown in reports | As "ignored" | As leaks, but not counted as new |
| Used by | Every command | `--fail-on-new --baseline` |

See [Baselines](/e2e/overview/#baselines).
