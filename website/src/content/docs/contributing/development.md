---
title: Development
description: Repository layout, how to run the tests and the type check, and how to rebuild the in-app runtime.
sidebar:
  order: 1
---

This page is for people who work on leaktrail itself.

## Repository layout

```
packages/cli        CLI, analyzer, dashboard (ui/index.html + src/ui/app.ts), MCP server, E2E helpers
packages/runtime    the in-app runtime (TypeScript → dist/inject.js, sent over the debugger)
packages/native-ios iOS simulator dylib for native views
skills/leaktrail    agent skill written by `leaktrail init`
```

Inside `packages/cli`:

| Path | What it is |
|---|---|
| `src/bin/leaktrail.ts` | The CLI entry point and argument parsing. |
| `src/lib/` | Everything else: Metro/CDP connection, analyzer, growth, app memory, native tools, dashboard server, terminal UI, MCP server, E2E wrapper. |
| `ui/` | The dashboard page (`index.html`, `src/ui/app.ts`). |
| `e2e-client.cjs`, `src/e2e-client.ts`, `e2e/` | Helpers for checks from inside tests (Jest, Detox, Maestro). |
| `test/` | Tests (no device needed). |

## Set up

```sh
npm install          # at the repo root: react + react-test-renderer for the runtime tests
```

Also run `npm install` in `packages/cli` for the CLI's own dependencies. See [Install](/getting-started/install/).

## Run the tests

```sh
npm test             # node --test, no device needed (about 20 s)
```

The tests do not use a device:

| File | What it covers |
|---|---|
| `packages/cli/test/analyze.test.ts` | The analyzer, on heap snapshots built in Hermes' format (`test/helpers/heap.ts`): what is not a leak (only the probe, React DevTools, weak refs), timer / module variable / library leaks with `file:line` from a source map, callbacks a library handed to a worklet (not a leak when no longer called, an `animation` leak when still called), growth over visits, a missing marker |
| `packages/cli/test/snapshot.test.ts` | The streaming snapshot parser against `JSON.parse` at any chunk size, truncated transfers, repair of stray Hermes edges |
| `packages/cli/test/config.test.ts` | Signatures, `leaktrail.config.json` lookup, ignore entries, baselines |
| `packages/cli/test/format.test.ts` | Report text |
| `packages/cli/test/native-heap.test.ts` | Native memory owners on a heapprofd trace built in the test (owner, freed and one-off memory left out, debug-only kinds), and the iOS `heap` class diff |
| `packages/cli/test/device.test.ts` | Choosing one app when several share Metro |
| `packages/cli/test/devices.test.ts` | Several apps in one dashboard: one session per app on a fake Metro, the idle port, per-app requests, the page and its script (`/app.js`); the terminal's tagged lines and leak links |
| `packages/cli/test/errors.test.ts` | `asError`: whatever a catch block receives becomes an Error with a readable message, keeping `code` and `targets` |
| `packages/cli/test/analyze-pool.test.ts` | Confirm's analysis in a worker thread: same result as on the main thread, two at once, the snapshot's arrays moved rather than copied |
| `packages/cli/test/cli.test.ts` | The CLI as a process: help, `e2e` exit codes and control endpoint, the in-test client, the MCP server over stdio |
| `packages/runtime/test/runtime.test.mjs` | The runtime inside a real React renderer, with a stand-in for Hermes' GC counter: leaking components become suspects after a GC, a clean one is freed, `collect()` / `release()` |

The `packages/cli/test/` folder also has `choose-text.test.ts`, `core.test.ts`, `format-nosnapshot.test.ts`, `growth.test.ts`, `memory.test.ts`, `newest-pages.test.ts` and `terminal.test.ts`, which the table above does not describe yet. In all: 67 tests (2026-12-17).

## Type check

```sh
npm run typecheck
```

It checks the CLI's TypeScript sources (`packages/cli/src`), the dashboard page's script (`src/ui/app.ts`) and the tests in `strict` mode, without writing files. `npm run build:cli` compiles `src/` to `dist/`, which is what the npm package ships. The tests run the `.ts` files directly (Node.js 22.18 or newer strips the types).

## Rebuild the runtime

The in-app runtime is written in TypeScript in `packages/runtime/src/index.ts`. leaktrail sends the built file, `packages/runtime/dist/inject.js`, into the app.

```sh
npm run build:runtime  # after editing packages/runtime/src/index.ts
```

An app that still runs the old runtime prints a version warning. Reload the app to load the new one.

## The iOS native library

The iOS simulator library for native views is in `packages/native-ios`. Build it with `packages/native-ios/build.sh`. `leaktrail native --launch` loads `packages/native-ios/dist/leaktrail-native.dylib`.

## CI

`.github/workflows/ci.yml` runs, on Linux and macOS with Node 22 and 24:

- `npm ci` (repository and `packages/cli`), `npm run build:runtime`, then a check that the built runtime in the repository matches its source;
- `npm test` and `npm run typecheck`;
- on macOS only: `packages/native-ios/build.sh`, then `npm pack --dry-run` in `packages/cli` and a check that the package has the CLI, the runtime, the dylib and the skill;
- the docs site build (`website/`).

The workflow has not run on GitHub yet. Its steps were run by hand on a clean copy of the repository (macOS, Node 22, 2026-12-17): 67 tests passed, no type errors, 42 files in the package, the site built. Linux and Node 24 were not tried. Device checks are not in CI: they need a simulator or emulator with the app and Metro running.

## Translations

The docs are in English, Korean, Japanese and Simplified Chinese. English pages are the source; each translation has the same file name under `ko/`, `ja/` or `zh-cn/`. CLI output, the terminal UI and the dashboard stay in English, so text the tool prints is kept in English in every language.

When you change an English page, change the three translations in the same commit. Two scripts check them (both run in CI):

- `node scripts/check-i18n.mjs` (in `website/`): every page exists in each language, the frontmatter is valid, headings match and keep the English id (`## 제목 {#english-id}`, so `#anchor` links work in every language), code blocks are the same, and links stay in the page's language.
- `node scripts/check-rendered.mjs` after `npm run build`: no `**` shows as text. A closing `**` right after punctuation and before a letter (`**Ignore…**를`) does not render as bold.

The translations were made on 2026-12-17 with an AI model and checked with these scripts. A person fluent in each language has not reviewed them yet.

## On-device checks

On-device checks (attach, Confirm on Hermes, Android heap dumps, the dashboard) are **manual** for now. The scripts for them are in `bench/`.
