---
title: Detox
description: Detox のテストを leaktrail の下で実行し、Jest のフックから leaktrailCheck() でリークを判定します。実際の Android での実行に使ったセットアップも紹介します。
sidebar:
  order: 3
---

**leaktrail と一緒に実行したか:** はい。2026-12-16（Detox 20.51.4 + Jest 29、Android エミュレーター）と 2026-12-17（iOS シミュレーター、iPhone 18 Pro、iOS 27.0）に、リポジトリのテストアプリの開発ビルドで実行しました。

**Detox の公式ドキュメント:**
- [Getting started](https://wix.github.io/Detox/docs/introduction/getting-started/) と [Project setup](https://wix.github.io/Detox/docs/introduction/project-setup/)（Android と iOS のネイティブのセットアップ）
- [Device configuration](https://wix.github.io/Detox/docs/config/devices/): すでに動いているエミュレーター向けの `android.attached`
- [`device` API](https://wix.github.io/Detox/docs/api/device/): `launchApp`、`disableSynchronization`
- [Synchronization troubleshooting](https://wix.github.io/Detox/docs/troubleshooting/synchronization/)

## テストを leaktrail の下で実行する {#run-your-tests-under-leaktrail}

アプリのプロジェクトのフォルダーで実行します。

```sh
leaktrail e2e -- npx detox test -c android.emu.debug
```

Metro を動かした状態で、**debug** の構成を使ってください。leaktrail はリリースビルドを読めません。

## テストから判定する {#judge-from-the-test}

```js
const { leaktrailCheck, leaktrailReset } = require('leaktrail/e2e-client');

test('chat screen', async () => {
  await leaktrailReset();                          // forget screens from earlier tests
  for (let i = 0; i < 3; i++) {
    await element(by.text('Chat')).tap();
    await element(by.id('back')).tap();
  }
  await leaktrailCheck({ name: 'chat screen', visits: 3 });   // throws on leaks
});
```

- `leaktrailCheck()` は、アプリがまだ動いている間、`device.terminateApp()` やスイートの終わりより前に呼び出してください。
- `leaktrail e2e` なしでは `LEAKTRAIL_URL` が設定されないので、どちらのヘルパーも何もしません。テストはこれまでどおり動きます。
- オプションと結果は[概要](/ja/e2e/overview/#the-in-test-client-node-runners)にあります。

## 実際の実行で出力された内容 {#what-a-real-run-printed}

テストファイルはリポジトリの `examples/fixture-app/e2e/leaks.test.js` です。2 つのテストがあります。問題のない画面を 3 回、次にタイマー画面を 3 回です。

| 実行 | 結果 |
|---|---|
| `npx detox test` 単体 | 2 件合格。ヘルパーは何もしませんでした。終了コード 0、23 秒。 |
| `leaktrail e2e` の下 | 「clean screen」は合格。「timer screen」はタイマーのリークで失敗。終了コード 1、約 30 秒。4 回中 3 回で同じ結果でした。下の注記を参照してください。 |
| `leaktrail e2e` の下、iOS シミュレーター（2026-12-17、構成 `ios.sim.debug`） | 同じ結果。終了コード 1、25 秒。実行は 1 回。 |

```text
  ✓ clean screen (5424 ms)
  ✕ timer screen (6174 ms)

  ● timer screen

    leaktrail: 1 leak(s) — TickerBadge (timer) held by App.tsx:10

[leaktrail] 1 leak(s): TickerBadge
[leaktrail] E2E command failed (exit 1), including a leaktrail check called from the test
```

:::note
`leaktrail e2e` の下での 4 回の実行のうち、セットアップ直後の 1 回目は、Detox の出力がないまま 10 秒後に終了しました。原因は見つけられていません。続く 3 回の実行では上の結果になりました。
:::

## iOS で使ったセットアップ {#setup-we-used-on-ios}

`examples/fixture-app/.detoxrc.js` の iOS の構成は、`npx expo run:ios --port 8092` で作ったシミュレーター向けの Debug ビルドを指しています。Detox はアプリの起動時に自身のフレームワークを追加するので、Detox のためにアプリを新しくビルドする必要はありませんでした。Detox の要件どおり、`applesimutils` を（Homebrew で）インストールしました。

```js
apps: { 'ios.debug': { type: 'ios.app', binaryPath: 'ios/build/Build/Products/Debug-iphonesimulator/app.app' } },
devices: { simulator: { type: 'ios.simulator', device: { type: 'iPhone 18 Pro' } } },
configurations: { 'ios.sim.debug': { device: 'simulator', app: 'ios.debug' } },
```

## 使ったセットアップ（Android、`android/` フォルダーのある Expo プロジェクト） {#setup-we-used-android-expo-project-with-an-android-folder}

上の実行に必要だったものです。自分のアプリでは[公式のプロジェクトセットアップ](https://wix.github.io/Detox/docs/introduction/project-setup/)に従ってください。手順は同じです。

1. `npm i -D detox jest@29`
2. `android/build.gradle` の `allprojects.repositories` に:
   ```groovy
   maven { url "$rootDir/../node_modules/detox/Detox-android" }
   ```
3. `android/app/build.gradle`:
   ```groovy
   defaultConfig {
       testBuildType System.getProperty("testBuildType", "debug")
       testInstrumentationRunner "androidx.test.runner.AndroidJUnitRunner"
   }
   dependencies {
       androidTestImplementation("com.wix:detox:+")
   }
   ```
4. `android/app/src/androidTest/java/<your package>/DetoxTest.java`（公式のセットアップどおり）。
5. `.detoxrc.js` と `e2e/jest.config.js`。私たちのものは `examples/fixture-app/` にあります。

<details>
<summary>テストで Detox の同期をオフにしたのはなぜですか？</summary>

Detox は、JavaScript のタイマーも含めて、アプリがアイドルになるまで待ちます。テストアプリのタイマー画面は意図的に `setInterval` をリークさせていて、そのタイマーは画面が閉じた後も動き続けます。そのため、テストは `device.disableSynchronization()` を呼び、代わりに `waitFor(...)` で要素を待ちます。同期をオンにした実行は試していません。アプリにリークしたタイマーがあると、Detox がそれを待ってしまうこともあります。leaktrail はそのタイマーを特定します。

</details>

## 注意点 {#notes}

- **Expo:** `npx expo prebuild --clean` は `android/` を書き換え、上の編集を消してしまいます。コミュニティの config plugin [`@config-plugins/detox`](https://www.npmjs.com/package/@config-plugins/detox) を使うと、代わりに prebuild 中にこれらの編集を行います。これはテストしていません。
- **ポート:** Metro が 8081 にない場合は、`-PreactNativeDevServerPort=<port>` を付けてビルドし、leaktrail に `--port <port>` を渡します。
- **エミュレーターの空き容量:** `android.attached` では、Detox がアプリをアンインストールして再インストールします。私たちの 145 MB のデバッグ APK（4 種類の CPU 向け）は、空きが 440 MB のエミュレーターに入りませんでした。エミュレーターの種類だけをビルドする（`-PreactNativeArchitectures=arm64-v8a`）と 47 MB になりました。
- クラウドのデバイスファームからは、あなたのコンピューター上の Metro に届きません。
