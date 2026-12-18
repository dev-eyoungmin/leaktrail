# leaktrail

Memory leak detection for React Native development builds (Hermes, Metro). Use your app as
usual; leaktrail confirms each leak with a heap snapshot and shows the line that holds it.
Nothing is added to your app.

```sh
npm i -D leaktrail
npx leaktrail            # live dashboard + terminal UI, attached through Metro
```

- Requires Node.js 22 or newer.
- Development builds on iOS simulators and Android emulators. Not measured on physical devices yet.
- E2E: `npx leaktrail e2e -- <your test command>` (Maestro, Detox, e2e.com and others).
- Coding agents: `npx leaktrail init` writes the skill and registers the MCP server.

This is an early release (0.1.0). It has been checked on real apps, but not yet on physical
devices or on a large set of apps. See
[Limitations](https://dev-eyoungmin.github.io/leaktrail/concepts/limitations/).

- Documentation: https://dev-eyoungmin.github.io/leaktrail/
- Repository: https://github.com/dev-eyoungmin/leaktrail
- License: MIT
