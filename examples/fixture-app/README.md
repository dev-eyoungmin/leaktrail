# Fixture app

An Expo (SDK 58, React Native 0.88) development app whose screens leak on purpose. leaktrail is
checked against it: every leak below must be found, with the right type and the right
`file:line`, and the clean screens must come back clean.

| What | Where |
|---|---|
| JS leaks: timers, subscriptions, event listeners, global references, a custom hook, Keyboard / Dimensions / Animated / Appearance / BackHandler listeners | `App.tsx`, `src/fixtures.tsx` |
| Screens that must not be reported (`clean`, `async`, `big`, `bigstate`) | `App.tsx` |
| Android native leaks: deleted views held by a static field, a listener, a Handler, a thread and a ViewTreeObserver; bitmaps; C++ memory | `modules/lt-native-leaks` (Android only) |
| The answer key: what leaktrail must report for each screen | `fixtures.json` |
| Flows that open and close one screen (`leaktrail run --flow`) | `flows/` |
| E2E examples that drive this app (Maestro, Detox, e2e.com) | `e2e/`, `.detoxrc.js`, [`../e2e`](../e2e) |

The app exposes `__spike_nav(screen)` so flows can switch screens without touching the UI.

## Run it

```sh
cd examples/fixture-app
npm ci
npx expo run:ios          # or: npx expo run:android
```

Then, with the app open on the simulator or emulator:

```sh
npx leaktrail run --flow flows/timer.json --visits 3
```

The report names `TickerBadge`, a `timer` leak, at `App.tsx:10`, as `fixtures.json` says.
Screen line numbers are part of the answer key: keep them stable when editing the fixtures.
