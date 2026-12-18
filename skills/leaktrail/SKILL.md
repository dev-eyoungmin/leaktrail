---
name: leaktrail
description: Find and explain memory leaks in a React Native development app with leaktrail (JS layer; Hermes, Fabric). Use after changing screens, subscriptions, timers, listeners or effects, when someone mentions memory growth, OOM crashes or "it gets slow after a while", or before merging a screen change. Diagnoses and reports; changes code only when asked.
---

# leaktrail

leaktrail watches every stateful React component that unmounts in a development app on Metro and tells you which ones stay in memory, why, and where in the code. Nothing is installed in the app: it attaches over the debugger connection. Tools come from the `leaktrail` MCP server (`leaktrail mcp`), or the same commands on the CLI.

## When to run it

- After you add or change a screen, a subscription (store, event emitter, AppState, Keyboard, navigation listener), a timer, an animation loop or an effect cleanup.
- When the person mentions memory growing, OOM, the app getting slower over time, or a screen that "remembers" old data.
- Not on release builds: it needs a development build (React DevTools hook, Hermes debugger).

## How

1. Make sure the app is running on Metro (default port 8081; pass `port` otherwise).
   - iOS and Android both work (JS layer). If several apps share Metro (say an iOS simulator and an Android emulator), the call fails and lists them: pass `device` with part of the device name (`"iPhone 16"`, `"Pixel"` matches an emulator's AVD name), an adb serial, a simulator UDID, or the app id when two apps run on one device (e.g. Expo Go and a debug build). Ask the person which one when it is not obvious.
   - Android: leaktrail adds `adb reverse tcp:<port>` itself. Open Expo Go at `exp://127.0.0.1:<port>`; a LAN address breaks on reload.
2. Quick look, never pauses the app: `leaktrail_status`. It lists suspects. Suspects are not proof.
3. To confirm, use a **test instance** (a simulator the person is not using: the check pauses the app for about a second):
   - drive the flow 3 times (open the screen, use it, go back), for example with argent or your E2E tool;
   - then call `leaktrail_check`. Leaks that grow with every visit are the strongest evidence.
4. For one leak's full path: `leaktrail_get_leak` with its id.
5. Memory that grows every visit without a closed screen being kept (a cache, list, Map or listener array that only grows; native memory or images): open the screen once, call `leaktrail_growth_start`, open and close the screen 3+ times, then `leaktrail_growth_check` with that number. It lists what gained at least one entry per visit (kind, module file, entries before → after, bytes per visit, a sample entry, the path) and the app's whole memory per visit by kind (whole app, native heap, graphics, bitmaps, JS heap). `leaktrail_check` with a flow of 3+ visits does the same on its own.
6. Inside an E2E run (Maestro, Detox, e2e.com, any runner): wrap it, `leaktrail e2e --port <metro> -- <E2E command>`. Nothing is forced during the run; it judges after the run (or from the test: `maestro-check.js` / `leaktrailCheck()` before the runner closes the app) and exits 1 on leaks. Development builds on Metro only.

## What to tell the person

Your default job is a diagnosis report. For every LEAK give:

- **where**: the component, the screen it closed with, and the culprit `file:line` (the last app code that registered something and did not undo it);
- **what**: the type (below) in plain words;
- **how much**: retained size, size per visit, whether it grows;
- **evidence**: the path from the GC root to the component, shortened.

Report "GROWS EVERY VISIT" and "APP MEMORY" apart from leaks, as "grows every visit (observed)": a cache that is still filling up looks the same, so say how many entries it had at the start and suggest more visits when it says "was empty at the start". "Development build only" growth (React DevTools, LogBox) is not the app's. When the whole app or the native heap goes up every visit but the JS heap does not, the cause is native code or images: on Android debug builds `leaktrail_check` lists the pictures (bitmaps) kept by deleted views or static fields, and pictures decoded far larger than they are drawn (fix: resize before showing, or `resizeMethod="resize"`). Image sizes are "about" (width x height x 4 bytes).

Report only LEAKS as leaks. Results under "kept only by React DevTools" or "React internal" are **not app leaks**: mention them once as "held by dev tools / React internals, not your code", or leave them out. "Kept by the worklet runtime" is not an app leak either: a callback handed to a worklet (by the app or a library, e.g. a drawer) that is no longer called; do not suggest a fix. Suspects from `leaktrail_status` that `leaktrail_check` does not confirm are not leaks either.

## Types

| type | what happened | what to look for in the path |
|---|---|---|
| `timer` | a repeating timer (setInterval, self-rescheduling setTimeout or rAF) was not cleared | the culprit is the callback registered at the reported line |
| `subscription` | a store or library subscription was not removed | a module Set/Map/array → callback → component |
| `event-listener` | an RN or native event listener (AppState, Keyboard, DeviceEventEmitter, NativeEventEmitter) was not removed | an emitter registry → callback |
| `global-reference` | a module variable or global cache points at component data | module scope → object, no callback |
| `navigation` | navigation state, params or listeners hold it | react-navigation / expo-router internals |
| `animation` | an Animated/Reanimated listener or loop was not stopped | animation library internals → callback |
| `library` | only node_modules code is on the path | the library and version; often a known issue |
| `unknown` | none of the above | show the path as is |

## Fixing

- Only when the person asks. Explain the fix first (e.g. "return a cleanup from the effect that calls `subscription.remove()`").
- After a fix, run the same flow again and confirm the leak is gone (0 for that signature).
- Never: change code without being asked, delete a feature to make a leak go away, or add an entry to the ignore list on your own. `leaktrail_ignore` is for leaks the person has decided to accept, with their reason.

## Good to know

- One leftover instance that does not grow may be a cache; a count that grows with every visit is a leak.
- In development, React DevTools itself keeps some unmounted components alive (a known react-devtools-core bug). leaktrail separates these; do not report them.
- Native views (iOS simulator): if the app was launched with `leaktrail native --launch`, `leaktrail_status` also lists native views React Native deleted but something in native code still holds (class, testID, nativeID, count). Views pooled by React Native for reuse are by design and never reported. Report these as `native-view` leaks; the fix is in native code or a library, so name the library if the class tells you (e.g. `ExpoImage.ImageView` → expo-image).
- Native views (Android debug builds, not Expo Go): `leaktrail_check` also dumps the Java heap (the app pauses about 1-5 s) and lists native views React Native deleted that native code still holds, with the holder (a static field, a listener list, a queued `Handler` message), the component that rendered the view and the reference path. Pass `native: false` to skip the dump. The fix is in native code: clear the list, unregister the listener, or `removeCallbacks` when the view is dropped. If the holder's class belongs to a library, name the library. In Expo Go the report says native views were not checked: suggest `npx expo run:android`.
- Who keeps native memory (growth check or a 3+ visit flow): on Android debug builds (Android 10+, not Expo Go) the output has "NATIVE MEMORY OWNERS": memory allocated during the visits and still held after a Java GC, per owner: the app's C/C++ function (`file:line` when the build folder has symbols) or the Java/Kotlin method, "called from" the module that started it, and a short stack. Report each as "native memory kept every visit (observed)", with the owner and KB per visit; a line saying "a cache on the stack" may stop at its limit, so suggest more visits. Lines under "development build only" (React Native's debug LeakChecker, DevTools) and "emulator only" are not the app's. Allocations under 64 KB are sampled: give their sizes as "about". On the iOS simulator this needs `iosClasses: true` on `leaktrail_growth_start` (each scan adds about 10 s): "NATIVE OBJECTS BY CLASS" lists classes that gained instances, with their binary; blocks without a class have no owner on iOS, do not guess one.
- Physical iPhones and release builds: no native layer; say so if asked, do not guess.
