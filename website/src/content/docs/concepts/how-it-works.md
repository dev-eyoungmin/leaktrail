---
title: How it works
description: Attach, watch, confirm, and filter development-only references.
sidebar:
  order: 1
---

leaktrail works in four steps. Only the third step takes a heap snapshot.

```
  your computer                                    simulator / emulator
 ┌───────────────────────────┐                   ┌───────────────────────┐
 │ leaktrail CLI             │                   │ your app (Hermes,     │
 │  dashboard · terminal ·   │   Metro inspector │ development build)    │
 │  MCP · e2e                │◄─────────────────►│                       │
 │                           │   proxy (CDP)     │  leaktrail runtime    │
 │  analyzer (heap snapshot, │                   │  (sent in over the    │
 │  source maps, hermesc)    │                   │   debugger)           │
 └───────────────────────────┘                   └───────────────────────┘

 1. Attach  →  2. Watch  →  3. Confirm  →  4. Filter development-only references
   (no GC)       (no GC)      (GC + heap      (compile-time comparison,
                              snapshot)        on your computer)
```

## 1. Attach

leaktrail connects to the app's Hermes runtime through **Metro's inspector proxy** (`/json/list`, Chrome DevTools Protocol). This is the same connection React Native DevTools uses.

- If leaktrail's runtime is not in the app yet, leaktrail **evaluates it in** over the debugger. Nothing is installed in your project and nothing is rebuilt.
- It waits for an idle moment before it sends the script, so parsing it does not land in a busy frame.
- The runtime hooks React's DevTools global hook (`__REACT_DEVTOOLS_GLOBAL_HOOK__`): commits and unmounts. This hook exists only in development builds. Without it, leaktrail stops with `React DevTools hook not found: is this a development build?`.
- When the app reloads, the runtime is gone. leaktrail notices and sends it in again.

## 2. Watch

For each closed component, the runtime keeps **weak references** (`WeakRef`) to the component's fiber and its state queues. It never keeps a strong reference, so watching does not keep anything alive.

After a GC, anything still alive becomes a **suspect**. leaktrail reads GCs from Hermes' instrumented stats. Watching never forces a GC.

Other signals while watching:

- `setState` on a closed component;
- repeating timers that are still running after their screen closed.

Background work is sliced into small steps (about 0.5 ms each). See [Cost](/concepts/cost/).

## 3. Confirm

Confirm turns suspects into leaks, or clears them.

1. leaktrail waits until closed components settle (at most 3 s by default).
2. It clears the debugger's console history. The debugger keeps every object passed to `console.log`, and that alone can keep closed screens alive.
3. It **pins** the live suspects under one marker object, runs a GC, and **streams a heap snapshot** to your computer. The app's JS thread is blocked during the snapshot.
4. On your computer, it runs a **breadth-first search** from the GC roots to each suspect. References owned by tools and by React's own bookkeeping are blocked, so the path it finds is one your app (or a library) holds.
5. It builds a **dominator tree** to get the retained size.
6. It maps closure locations through the **source map** to get `file:line`.
7. It picks the [type](/reference/leak-types/) and the culprit, groups leaks by component, type and culprit, and gives each a signature.

On Android debug builds, Confirm also takes a Java heap dump for [native views and pictures](/guides/native-memory/).

## 4. Development-only references

Hermes debug builds keep variables alive that a release build would drop. A closure in a development build can keep its whole enclosing scope, even variables it never uses.

<details>
<summary>Why not report these as leaks?</summary>

Your users run the release build. A path that exists only because the debug compiler kept a whole scope would not exist for them, so fixing it would change nothing they see. leaktrail still shows such paths, apart, because they make the development app use more memory and can hide a real leak behind them.

</details>

To tell these apart, leaktrail compiles the module again with the **same `hermesc`** (the Hermes compiler from your project) at `-O`, and compares the closure scopes. If a path exists only because of such a scope, the leak is reported as **development build only** and not as an app leak. React's development-only fields are treated the same way.

- This is a **compile-time comparison**, not a run of the release build. The dashboard shows it as "kept (inferred)".
- It needs `hermesc` in your project (`hermes-compiler` or `react-native/sdks/hermesc`), from the same Hermes release as the app. Without it, the report says: `Development-only references were not filtered (<reason>): a path may exist only in development builds.`

## Growth checks

The growth check is separate from the leak check. It takes **two** heap snapshots, before and after several visits, and compares them. Hermes keeps object ids between snapshots of one runtime, so leaktrail knows exactly which objects are new. See [Growth and app memory](/guides/growth-and-app-memory/#how-it-works).

## Where the work happens

| Step | In the app | On your computer |
|---|---|---|
| Watch | Weak references, small background steps | Reading suspects |
| Check now / auto check | One GC (tens of ms) | — |
| Confirm | GC + heap snapshot (1–5 s) | Snapshot parsing, search, dominator tree, source maps, `hermesc` (in a worker thread) |
| App memory | Nothing | `adb dumpsys meminfo` or `footprint` every 10 s |
