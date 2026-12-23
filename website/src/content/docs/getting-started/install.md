---
title: Install
description: Requirements and how to install leaktrail from npm.
sidebar:
  order: 2
---

## Requirements

- **Node.js 22 or newer** on the computer that runs Metro.
- A **React Native app with Hermes**, in a **development build** (or Expo Go), served by **Metro**.
- An **iOS simulator** or an **Android emulator**.
  - Android apps reach Metro through `adb reverse`. leaktrail adds it if it is missing (this needs `adb` on your `PATH`).

leaktrail must run on the same computer as Metro.

Some features need more. See the guide for each:

| Feature | Extra requirement |
|---|---|
| Native views, iOS | iOS simulator; the app is relaunched with a library loaded (`leaktrail native --launch`) |
| Native views, Android | A debug build of the app (not Expo Go) |
| Native memory owners, Android | A debug build on Android 10 (API 29) or newer, not Expo Go |
| Native objects by class, iOS | iOS simulator, `--ios-classes` |
| Pictures (bitmaps) | Android debug build |
| Development-only filter | The `hermesc` compiler from your project (`hermes-compiler` or `react-native/sdks/hermesc`), same Hermes release as the app |

:::note
leaktrail has not been tested on physical devices. See [Limitations](/concepts/limitations/).
:::

## Install with npm

In your app's project folder, add leaktrail as a dev dependency:

```sh
npm i -D leaktrail
```

Then run it with `npx`:

```sh
npx leaktrail
```

- `npx leaktrail` also works without installing it first. npx downloads the package.
- These docs write commands as `leaktrail ...`. In your project, type `npx leaktrail ...`, or put the command in a `package.json` script.

## From source

To work on leaktrail itself, run it from a checkout of the repository:

```sh
git clone https://github.com/dev-eyoungmin/leaktrail.git
cd leaktrail/packages/cli && npm install && npm run build
node dist/bin/leaktrail.js --help
```

See [Development](/contributing/development/).

## Check the install

```sh
npx leaktrail --version     # prints the version, e.g. 0.1.1
npx leaktrail --help        # lists every command and flag
```

## Next

- [Quick start](/getting-started/quick-start/): find your first leak.
- [CLI reference](/reference/cli/): every command and flag.
