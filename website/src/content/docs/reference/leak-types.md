---
title: Leak types
description: The eight leak types, how leaktrail recognises each one from the retainer path, and the typical fix.
sidebar:
  order: 4
---

Every confirmed leak gets one **type**. leaktrail picks it from the retainer path in the heap snapshot: the chain of references from a GC root to the closed component.

## How the type is chosen

First, leaktrail looks for the **culprit**: the last function of **your app** on the path, closest to the component. "Your app" means files inside the project folder. Files in `node_modules`, in other workspace packages, in React itself and in development tools count as outside it.

Then it checks these rules **in this order**. The first rule that matches wins.

**When the path has a function of your app:**

| Order | Type | Rule |
|---|---|---|
| 1 | `timer` | The culprit function is a registered interval callback, or it is held directly by the native side (React Native's timer table). If that function was handed to a worklet (`scheduleOnRN(fn)` or `runOnJS(fn)`, by your code or a library), it is listed under [Not leaks](#not-leaks) instead, unless it is still being called (see `animation`). |
| 2 | `event-listener` | Before the culprit, the path goes through an event emitter: files like `EventEmitter`, `NativeEventEmitter`, `AppState`, `Keyboard`, `Dimensions`, `Linking`, or objects named `EventEmitter` / `EventSubscription`. |
| 3 | `navigation` | Before the culprit, the path goes through `@react-navigation/*` or `expo-router`. |
| 4 | `animation` | Before the culprit, the path goes through `react-native-reanimated`, `react-native-worklets` or React Native's `Animated`. Also: a callback handed to a worklet that is **still being called** after the screen closed: 10 or more state updates wait on the closed component (for example a listener on an app-wide shared value that was never removed). |
| 5 | `subscription` | The culprit function is kept in a collection: a `Set`, `Map`, array or `WeakMap`. |
| 6 | `global-reference` | The culprit function is kept by a variable in a closure scope. |
| 7 | `unknown` | The culprit function is held directly by an engine-internal node that is not a timer. |
| 8 | `subscription` | Anything else that holds the culprit function. |

If a **module-level variable** of one of your files holds the component's data, that variable is the culprit, and the type is `global-reference`.

**When the path has no function of your app:**

| Type | Rule |
|---|---|
| `global-reference` | A property of the global object (`globalThis.x = ...`) points to it, and no library is on the path. The culprit file is `(global)`. |
| `navigation` | A navigation library is on the path. |
| `animation` | An animation library is on the path. |
| `library` | Only other library code is on the path. |

## The types

### `timer`

A repeating timer was not cleared: `setInterval`, a `setTimeout` that schedules itself again, or a loop with `requestAnimationFrame`.

- Culprit text: `setInterval callback is still scheduled (never cleared)`, or `callback is held by native code: most likely a setInterval never cleared (started before leaktrail attached), or a native module`.
- **Fix:** clear the interval in the effect cleanup: `return () => clearInterval(id)`.

```tsx
useEffect(() => {
  const id = setInterval(tick, 1000);
  return () => clearInterval(id);
}, []);
```

### `subscription`

A store or library subscription was not removed. The path usually goes: a module `Set` / `Map` / array → your callback → the component.

- Culprit text: `callback is still registered in <name> (<kind>, <file>:<line>)`.
- **Fix:** call the unsubscribe function in the effect cleanup.

```tsx
useEffect(() => store.subscribe(onChange), []);   // subscribe returns the unsubscribe function
```

### `event-listener`

A React Native or native event listener was not removed: `AppState`, `Keyboard`, `Dimensions`, `Linking`, `DeviceEventEmitter`, `NativeEventEmitter`.

- Culprit text: `event listener was never removed`.
- **Fix:** call `subscription.remove()` in the effect cleanup.

```tsx
useEffect(() => {
  const sub = AppState.addEventListener('change', onChange);
  return () => sub.remove();
}, []);
```

### `global-reference`

A module variable, a closure variable or a global points at the component's data.

- Culprit text: ``module variable `name` still points to it``, ``variable `name` keeps this callback``, or ``global variable `name` still points to it``.
- **Fix:** clear the module variable on unmount, or keep the value in a ref or context instead.

### `navigation`

Navigation state, params or listeners hold the component. The path goes through `@react-navigation/*` or `expo-router`.

- **Fix:** remove the navigation listener, or do not pass the component's state in params.

### `animation`

An `Animated` or Reanimated listener or loop was not stopped.

- **Fix:** stop the animation and remove its listener on unmount.

### `library`

Only library code is on the path. No code of your app holds the component.

- Culprit text: `held inside <package>; no code of your app is on the path`.
- **Fix:** check whether a newer version of the library fixes it, or report it to the library with the path. Some libraries have a dispose or cleanup API.

### `unknown`

None of the rules above matched.

- **Fix:** follow the retainer path to the first reference your code owns.

## When a library keeps your callback

If a library handed your callback to a worklet (for example a drawer that calls back from a gesture worklet), leaktrail lists it under [Not leaks](#not-leaks) when it is no longer called, and as an `animation` leak when it is still being called. If a library-only path starts at other native code, the culprit text adds `held from native code (a native module, or a callback handed to a worklet, …)`.


For `subscription`, `navigation`, `animation` and `unknown` leaks that have a culprit function, leaktrail also looks for the nearest library function on the path between the root and your callback. When it finds one, the culprit text names it:

```
your callback is kept by <package> (<file>:<line> <function>, via `<variable>`) after the screen closed
```

In the JSON report this is `culprit.heldBy`.

## Not leaks

These are not reported as leaks. They appear under **NOT LEAKS** (text) or `notLeaks` (JSON):

| Group | Meaning |
|---|---|
| Kept only by React DevTools | React DevTools keeps some closed components in development builds. Not your code. |
| React internal | Released on React's next render. |
| Kept by the worklet runtime | A callback handed to a worklet (`scheduleOnRN(fn)`, `runOnJS(fn)`) by your code or a library, that is no longer called. The worklet (UI) runtime keeps it until that runtime collects garbage, and that can take a long time. There is nothing to clean up in your code. If the callback is still being called, it is a leak instead (`animation`). The memory is still counted under **GROWS EVERY VISIT**. |
| Development build only | Kept by a reference that a release build would not have: a Hermes debug scope, or a React development field. See [How it works](/concepts/how-it-works/#4-development-only-references). |

## Signatures

Each leak's signature is `type:Component@file:line`. The type is part of it, so the same component can have two leaks with different types. See [Accepting leaks](/guides/accepting-leaks/#signatures).
