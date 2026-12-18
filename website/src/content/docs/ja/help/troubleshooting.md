---
title: トラブルシューティング
description: よくある問題と、そのとき leaktrail が出す正確なメッセージ。
sidebar:
  order: 1
---

以下のメッセージは leaktrail のコードからそのまま写したものです。`<山括弧>` の部分は環境によって変わります。CLI はエラーを `leaktrail: <message>` として表示し、終了コード 2 で終わります。

## Metro が動いていない {#metro-is-not-running}

**ターミナル UI:**

```
✕ Metro      not running on :8081
             start your app first: npx expo start  or  npx react-native start
             Metro on another port: npx leaktrail --port 8082
             leaktrail keeps waiting and connects when Metro starts
```

**対処:**

- Metro を起動します（`npx expo start` または `npx react-native start`）。
- Metro が別のポートで動いているなら `--port` を渡します。

ダッシュボードと `leaktrail watch` は待ち続けます。1 回で終わるコマンド（`check`、`run`、`status`、`growth`）は、Metro が応答しないと接続エラーで失敗します。

## Metro にアプリがない {#no-app-on-metro}

```
no debuggable app on Metro :8081
```

`leaktrail watch` は代わりに次を表示し、試し続けます。

```
waiting for a development app on Metro :8081 ...
```

**原因と対処:**

- アプリが開いていない。シミュレーターかエミュレーターでアプリを開いてください。
- アプリが**リリースビルド**。リリースビルドにはデバッガー接続がありません。開発ビルドを使ってください。
- **Android:** アプリから Metro に届かない。[adb reverse](#android-adb-reverse) を参照してください。
- Metro が別のポートで動いている: `--port` を渡してください。

## Metro に複数のアプリがある（AMBIGUOUS） {#several-apps-on-metro-ambiguous}

```
2 apps on Metro :8081: "<device>" (iOS, <app id>), "<device>" (Android, <app id>).
Pick one: device "<part of the name>" (CLI: --device, or --serial for adb, --udid for an iOS simulator; MCP: the device argument).
```

leaktrail が自分でアプリを選ぶことはありません。1 つを選んでください。

```sh
leaktrail check --device "iPhone 17"
leaktrail check --serial emulator-5554
leaktrail check --udid <simulator udid>
```

MCP ツールでは `device` 引数を渡します。ダッシュボード（`leaktrail` / `leaktrail ui`）ではこれは不要です。すべてのアプリに接続するからです。[複数のデバイス](/ja/guides/several-devices/)を参照してください。

関連するメッセージ:

| メッセージ | 意味 |
|---|---|
| `"<text>" matches 2 apps on Metro :8081: ...` | `--device` の文字列が短すぎます。名前をもっと長く指定してください。 |
| `no app on Metro :8081 matches "<text>". Apps: ...` | 一致するアプリがありません。メッセージにアプリの一覧が出ます。 |
| `2 apps on <serial> use Metro :8081: <app ids>. Pick one by app id: device "<app id>"` | 1 台の Android デバイスに 2 つのアプリがあります（たとえば Expo Go とデバッグビルド）。アプリ ID を渡してください。 |

## ソースマップ付きの JS バンドルがない {#no-js-bundle-with-a-source-map}

```
the app has no JS bundle with a source map: leaktrail needs a development build served by Metro
```

leaktrail は Metro 上にアプリを見つけましたが、読み込まれたスクリプトにソースマップがありません。たいていは、JS が開発モードの Metro から配信されていないことを意味します。たとえばリリース用のバンドルです。Metro から配信される開発ビルドを使ってください。

接続の段階でも似たメッセージが出ます。

```
React DevTools hook not found: is this a development build?
```

leaktrail には React DevTools のフックが必要で、これは開発ビルドにしかありません。

## Android: adb reverse {#android-adb-reverse}

Android アプリは `adb reverse` を通してコンピューター上の Metro に届きます。leaktrail はこれがなければ追加し、そのことを表示します。

```
adb reverse tcp:8081 on emulator-5554 (Expo Go: open exp://127.0.0.1:8081)
```

それでも Android アプリから Metro に届かない場合:

- `adb` が `PATH` にあること、`adb devices` がデバイスを `device` として表示することを確認します。
- 手で追加します: `adb reverse tcp:8081 tcp:8081`。
- **Expo Go:** `exp://127.0.0.1:<port>` を開きます。LAN のアドレスはリロードで壊れます。
- Android デバイスが複数あるときは、`--serial` で `adb reverse` を 1 台に限定できます。

## Expo Go とネイティブメモリ {#expo-go-and-native-memory}

JS のチェックは Expo Go で動きます。一部のネイティブのツールは動きません。

| メッセージ | 対処 |
|---|---|
| `native (Android): not checked — Expo Go: native views need a debug build of the app (npx expo run:android)` | `npx expo run:android` でデバッグビルドを作ります。 |
| `NATIVE MEMORY OWNERS: not recorded (Expo Go cannot be recorded: use a debug build (npx expo run:android))` | 同上。 |
| `<package> is not a debuggable build: heap dumps need a debug build (npx expo run:android)` | Android アプリがリリースビルドです。 |
| `the app is a release build: native memory can be recorded in debug builds only` | 同上（ネイティブメモリの所有者の場合）。 |
| `Android <n> is too old (needs Android 10, API 29)` | Android 10 以上のエミュレーターイメージを使ってください。 |
| `heapprofd recorded nothing: was the app restarted, or is it not a debug build?` | デバッグビルドで、アプリを再起動せずに増加チェックをやり直してください。 |
| `iOS simulator: off by default, each scan adds about 10 s; add --ios-classes (MCP: iosClasses) for objects by class` | iOS でクラス別のネイティブオブジェクトが欲しければ、`--ios-classes` を付けます。 |

iOS シミュレーターでは、`leaktrail native --launch` は Expo Go で動きます（デフォルトのバンドル ID です）。[ネイティブメモリ](/ja/guides/native-memory/)を参照してください。

## "no device dN" {#no-device-dn}

```
no device d3
```

ダッシュボードは、leaktrail の 1 回の実行の中で、見つけた順にアプリを `d1`、`d2`、… と名付けます。ID は leaktrail を起動するたびに `d1` からやり直しです。前回の実行のダッシュボードのタブやターミナルのリンク（`?dev=d3`）が、今回の実行にない ID を指すことがあります。ダッシュボードのページをリロードするか、デバイスを選び直してください。

## アプリが古い leaktrail ランタイムで動いている {#the-app-runs-an-older-leaktrail-runtime}

```
leaktrail: the app runs leaktrail runtime <old>, this leaktrail has <new>. Reload the app (press r in Metro) to use the new one.
```

ランタイムはアプリがリロードされるまでアプリ内に残ります。アプリをリロードしてください。

## Confirm と check の問題 {#confirm-and-check-problems}

| メッセージ | 意味 |
|---|---|
| `a check is already running` | 実行中のチェックが終わるのを待ってください。 |
| `no app connected` | 現在ダッシュボードに接続しているアプリがありません。 |
| `Development-only references were not filtered (<reason>): a path may exist only in development builds.` | leaktrail が[開発ビルド専用のフィルター](/ja/concepts/how-it-works/#4-development-only-references)を実行できませんでした。理由には `hermesc not found in the project (hermes-compiler / react-native/sdks/hermesc)` や `hermesc <version> does not match the app's Hermes <version>` があります。レポートされたパスが開発ビルドにしか存在しない可能性があります。 |
| `The heap snapshot is inconsistent (<n> edges without a node, not located): retainer paths may be wrong. Run the check again.` | チェックをやり直してください。 |

開発ビルドを長く動かすほど、チェックは遅くなります。React DevTools が閉じた画面を保持するので、ヒープとスナップショットが大きくなるためです。私たちのテストでは、アプリを再起動せずにフローを 20 回以上実行した後、スナップショットは 272 MB に達し、チェックは 400 秒以内に終わりませんでした。再起動の後、同じチェックは 18 秒でした（スナップショット 24〜28 MB）。長いテストを続けて実行するときは、間でアプリを再起動してください。

## 増加チェックの問題 {#growth-check-problems}

| メッセージ | 意味 |
|---|---|
| `the app reloaded since the growth check started (object ids start over): start it again` | 増加チェックをやり直し、途中でリロードしないでください。 |
| `How many times did you open and close the screen? Enter it in Visits (leaktrail saw no screen close to count)` | ダッシュボード: 訪問回数を入力してください。 |
| `start the growth check first` | ダッシュボード: Check の前に Start を押してください。 |
| `call leaktrail_growth_start first (same port and device)` | MCP: 同じ `port` と `device` で、先に開始用のツールを呼んでください。 |

## E2E の問題 {#e2e-problems}

| メッセージ | 意味 |
|---|---|
| `the app is not running on Metro (port <port>); call the check before the runner closes the app` | テスト内のチェックが、アプリがなくなった後に実行されました。もっと早く呼んでください。 |
| `no check ran: the app was not running after the E2E command. Call the check from inside the test (see leaktrail/e2e-client / e2e/maestro-check.js) before the runner closes the app.` | ランナーが最後にアプリを閉じました。[テスト内クライアント](/ja/e2e/overview/#from-inside-a-test)を使ってください。 |
| `usage: leaktrail e2e [options] -- <E2E command>` | ランナーのコマンドを `--` の後に置いてください。 |

## iOS シミュレーターのネイティブビュー {#ios-simulator-native-views}

| メッセージ | 意味 |
|---|---|
| `no booted iOS simulator` | 先にシミュレーターを起動してください。 |
| `<n> simulators are booted; pass --udid:` | 一覧にある UDID の 1 つを `--udid` で渡してください。 |
| `build the dylib first: <path>` | `packages/native-ios/build.sh` でネイティブライブラリをビルドしてください。 |
| ``native: not watching (launch the app with `leaktrail native --launch`)`` | アプリがライブラリ付きで起動されていないか、そのレポートが 15 秒より古くなっています。 |

## そのほかのメッセージ {#other-messages}

| メッセージ | 意味 |
|---|---|
| `give the reason this leak is accepted` | `leaktrail ignore` には `--reason` が必要です。 |
| `give a leak signature (or a component name)` | `leaktrail ignore` にはシグネチャか `--component` が必要です。 |
| `no clipboard tool found (pbcopy, clip, wl-copy or xclip)` | ターミナルの "Copy for agent" には、これらのツールのどれかが必要です。 |
| `unknown command: <name>` | `leaktrail --help` を確認してください。 |

## Confirm で確定しない疑わしい箇所 {#a-suspect-that-confirm-does-not-confirm}

これは想定どおりです。疑わしい箇所は、監視中のシグナルです。Confirm は、ツールだけが保持している参照を除外します。React DevTools、React 自身の管理用データ、Hermes のデバッグスコープです。これらは **not leaks**（リークではない）として一覧に出ます。

開いている React Native DevTools のウィンドウも、`console.log` に渡されたオブジェクトを保持することがあります。leaktrail は判定の前にデバッガーのコンソール履歴を消去しますが、すでに開いている DevTools のウィンドウは、表示しているものを保持し続けます。
