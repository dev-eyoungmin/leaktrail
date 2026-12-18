---
title: CI
description: A sketch of a CI job that runs E2E tests under leaktrail and fails on new leaks. Not tested.
sidebar:
  order: 7
---


:::caution[Sketch only]
This example has **not been run**. The E2E runners were run with leaktrail by hand (Android emulator and iOS simulator), not in CI. Treat it as a starting point and adjust every step to your project. leaktrail's own CI (tests, type check, package, docs site) is described in [Development](/contributing/development/#ci).
:::

```yaml
# .github/workflows/leaks.yml — SKETCH, NOT TESTED
name: leaks
on: [pull_request]
jobs:
  leaks:
    runs-on: macos-latest
    steps:
      - uses: actions/checkout@v4

      # your app (with leaktrail in devDependencies): install, build a
      # development build, boot a simulator, install the app,
      # start Metro in the background (project-specific)
      - run: npm ci
      - run: ./scripts/build-and-start-dev-app.sh   # placeholder

      - name: E2E with leaktrail
        run: >
          npx leaktrail e2e
          --no-ui --visits 3
          --json leaktrail-report.json
          --fail-on-new --baseline leaktrail-baseline.json
          -- maestro test flows/

      - if: always()
        uses: actions/upload-artifact@v4
        with:
          name: leaktrail-report
          path: leaktrail-report.json
```

Notes for a real setup:

- The app must be a **development build** served by Metro, on the same machine as leaktrail.
- Commit `leaktrail-baseline.json` and `leaktrail.config.json` to the repository.
- Call the check from inside the flow (Maestro `runScript`, or `leaktrailCheck()`) if your runner closes the app at the end.
- To fail only on new leaks, save a baseline first: see [Baselines](/e2e/overview/#baselines).
