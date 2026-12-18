---
title: Agents and MCP
description: Connect a coding agent to leaktrail with `leaktrail init` and the MCP server, and the usual agent loop.
sidebar:
  order: 5
---

Coding agents can use leaktrail through its **MCP server**. The agent can read live suspects, confirm leaks with a heap snapshot, look at one leak in full, run growth checks, and record accepted leaks.

## Set up with `leaktrail init`

Run it in your app's project folder:

```sh
leaktrail init
```

It writes three files. Nothing is added to your app's code.

| File | What it is |
|---|---|
| `.claude/skills/leaktrail/SKILL.md` | The agent skill, for Claude Code. |
| `.agents/skills/leaktrail/SKILL.md` | The same skill, for other agents. |
| `.mcp.json` | Registers an MCP server named `leaktrail`. |

When leaktrail is installed in the project, the `.mcp.json` entry runs it with `npx`:

```json
{
  "mcpServers": {
    "leaktrail": { "command": "npx", "args": ["leaktrail", "mcp"] }
  }
}
```

From a checkout of the repository, the entry uses `node` and the full path to `src/bin/leaktrail.ts` instead.

- If `.mcp.json` already has a `leaktrail` server, `init` leaves it as it is.
- The skill files are copied again each time you run `init`.
- `--root <folder>` writes into another folder instead of the current one.

The skill tells the agent when to run leaktrail, how to report leaks (where, type, size, evidence), and to change code only when you ask.

## Other MCP clients

Run the server over stdio:

```sh
npx leaktrail mcp
```

It speaks newline-delimited JSON-RPC 2.0 and has no extra dependencies.

## The tools

The server has six tools. See [MCP tools](/reference/mcp-tools/) for every input and what each returns.

| Tool | What it does | Pauses the app? |
|---|---|---|
| `leaktrail_status` | Live suspects and work after close. | By default one GC when the app is idle (tens of ms); `checkNow: false` only reads. |
| `leaktrail_check` | Heap snapshot and report: leaks with where, type, size and path. | Yes, 1–5 s |
| `leaktrail_get_leak` | One leak from the last check, with every step of its path. | No |
| `leaktrail_ignore` | Accept a leak, with a reason, in `leaktrail.config.json`. | No |
| `leaktrail_growth_start` | First snapshot of a growth check. | Yes, one snapshot |
| `leaktrail_growth_check` | Second snapshot: what grows every visit, and the app's memory per visit. | Yes, one snapshot |

All tools that talk to the app take `port` (default 8081) and `device` (when several apps share Metro). Without `device` and with several apps, the call fails and lists them.

## A typical agent loop

1. **Make sure the app runs on Metro.** A development build on a simulator or emulator. On Android, leaktrail adds `adb reverse` itself.
2. **Quick look:** call `leaktrail_status`. It lists suspects. Suspects are not proof.
3. **Drive the screen.** Open the screen, use it, go back. Do it 3 times, for example with a device-automation tool or your E2E tool.
4. **Confirm:** call `leaktrail_check`. Use a test instance, because the app pauses for seconds. A leak that grows with every visit is the strongest evidence. You can also pass a `flow` file and let the tool drive the visits.
5. **Details:** call `leaktrail_get_leak` with an id such as `"L1"` for the full path and the hint.
6. **Report to the person:** where (component, screen, culprit `file:line`), type, size, and the shortened path.
7. **Fix only when asked.** After a fix, run the same flow again and check that the signature is gone.

For memory that grows without a closed screen being kept:

1. Open the screen once (caches fill on the first visit).
2. Call `leaktrail_growth_start`.
3. Open and close the screen 3 or more times. Do not reload the app.
4. Call `leaktrail_growth_check` with `visits` set to that number.

Report growth as "grows every visit (observed)", apart from leaks. A cache that is still filling up looks the same.

:::caution[Ignore rules need a person]
`leaktrail_ignore` is for leaks a person has decided to accept, with their reason. An agent should never add an ignore rule to make a check pass.
:::

## Copy for agent

In the dashboard (**Copy for agent**) and the terminal UI (`a`), leaktrail copies a text summary of the session: confirmed leaks with signatures, live suspects, and memory that grows every visit. Paste it into your agent. It ends with: "Report each leak to me (where, type, size, evidence). Do not change code unless I ask."
