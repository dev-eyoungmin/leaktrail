# E2E examples (run with leaktrail: Android emulator 2026-12-16, iOS simulator 2026-12-17)

All three drive the repository's test app (`examples/fixture-app`, Metro on 8092). In each,
the clean screen passes and the timer screen fails with the TickerBadge timer leak
(`App.tsx:10`). Run leaktrail from the app folder, or pass `--root` to it.

| Runner | Files | Command |
|---|---|---|
| Maestro 2.10.0 | `maestro/*.yaml` | `cd examples/fixture-app && leaktrail e2e --port 8092 --visits 3 -- maestro test ../../examples/e2e/maestro/timer-leak.yaml` (iOS: `maestro --device <udid> test …`) |
| Detox 20.51.4 + Jest 29 | `examples/fixture-app/.detoxrc.js`, `examples/fixture-app/e2e/` (needs the native setup in `examples/fixture-app/android`) | `cd examples/fixture-app && npx detox build -c android.att.debug && leaktrail e2e --port 8092 -- npx detox test -c android.att.debug` (iOS: `-c ios.sim.debug`, the Debug build from `npx expo run:ios --port 8092`) |
| e2e 0.26.1 + @e2e-dev/mobile 0.13.1 | `e2e-com/` | `cd examples/e2e/e2e-com && npm i && leaktrail e2e --port 8092 --root ../../fixture-app -- npx e2e run --target android` (iOS: `--target ios`, with `FIXTURE_IOS_UDID`) |

Docs: website/src/content/docs/e2e/.
