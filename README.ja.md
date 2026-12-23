<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/leaktrail-logo-dark.png">
  <img src="brand/leaktrail-logo-light.png" alt="leaktrail" height="56">
</picture>

### React Native アプリが手放さない画面を見つけます

いつもどおりアプリを使うか、E2E テストを実行するだけです。<br>
leaktrail はヒープスナップショットでリークを 1 件ずつ確定し、それを保持している行を示します。

[![npm](https://img.shields.io/npm/v/leaktrail?color=1b6fe0&label=npm)](https://www.npmjs.com/package/leaktrail)
[![CI](https://github.com/dev-eyoungmin/leaktrail/actions/workflows/ci.yml/badge.svg)](https://github.com/dev-eyoungmin/leaktrail/actions/workflows/ci.yml)
[![Node](https://img.shields.io/badge/node-%E2%89%A522-3c873a)](#必要な環境)
[![License: MIT](https://img.shields.io/badge/license-MIT-lightgrey)](LICENSE)

[**ドキュメント**](https://dev-eyoungmin.github.io/leaktrail/ja/) · [クイックスタート](#クイックスタート) · [コマンド](#コマンド) · [E2E と CI](#e2e-テストと-ci) · [制限事項](#制限事項)

[English](README.md) · [한국어](README.ko.md) · **日本語** · [简体中文](README.zh-CN.md)

<br>

<img src="docs/img/dashboard-leak.png" alt="leaktrail のダッシュボード: 確定したリーク（削除されなかったイベントリスナー）と、GC ルートからのパスと原因箇所の行" width="760">

</div>

<br>

> [!NOTE]
> **0.1.x は初期リリースです。** iOS シミュレーターと Android エミュレーター上の Hermes 開発ビルドで動きます。実際のアプリで確認していますが、実機や多数のアプリではまだ確認していません。[制限事項](#制限事項)を参照してください。

## クイックスタート

Metro でアプリを動かした状態で（`npx expo start`、`npx react-native start`）、アプリのプロジェクトで実行します。

```sh
npm i -D leaktrail
npx leaktrail          # opens the live dashboard
```

1. **いくつかの画面を開いて閉じます。** GC の後もまだ保持されている閉じたコンポーネントが *Leak suspects* の下に現れます。
2. **Check now** は、閉じたコンポーネントすべてを一度に判定します（GC 1 回。JS スレッドが数十 ms 一時停止します）。
3. **Confirm now** は、ヒープスナップショットを取り、各リークをパスと原因箇所の行とともに開きます（約 1〜5 秒の一時停止。押す前に表示されます）。

同じレポートはターミナルにも出せて、そのまま CI で使えます。

```
LEAKS (1)
  L1  TimerScreen            timer                3.0 KB  (1.0 KB/visit)  3/3 visits — grows every visit
      where    App > TimerScreen
      culprit  src/TimerScreen.tsx:12 — setInterval callback is still scheduled (never cleared)
      path     fn src/TimerScreen.tsx:12 → TimerScreen
      id       timer:TimerScreen@src/TimerScreen.tsx:12
```

## 何をするか

| | |
|---|---|
| **アプリに何もインストールしません** | Metro のデバッガーを通して接続します。React Native DevTools が使うのと同じ接続です。コードの変更も、ネイティブモジュールも、再ビルドも不要です。リリースビルドには何も追加されません。 |
| **アプリを使っている間に監視します** | アプリ自身の GC の後も生きている閉じたコンポーネントは、*疑わしい箇所*になります。監視が GC を強制することはありません。 |
| **証拠で確定します** | Hermes のヒープスナップショットから、GC ルートからの最短パス、ソースマップから得た原因箇所の `file:line`、保持サイズ、リークの種類、CI のベースラインに使える変わらないシグネチャが得られます。開発ツールだけが保持しているパスは除外します。 |
| **閉じた画面以外も見つけます** | 閉じた後も動き続ける処理（タイマー、アンマウントされたコンポーネントへの `setState`）、訪問ごとに増えるメモリ、アプリ全体のメモリ、削除後も残っているネイティブビュー、誰がネイティブメモリを保持しているか（Android、`heapprofd`）、大きすぎるビットマップ。 |
| **人にも、CI にも、エージェントにも** | ライブダッシュボードとターミナル UI、終了コードとベースラインを持つ CLI、どのランナーにも使える E2E ラッパー、そして MCP サーバー。 |

リークの種類: `timer`、`subscription`、`event-listener`、`global-reference`、`navigation`、`animation`、`library`、`unknown`。

## 必要な環境

- Metro を動かすコンピューターに **Node.js 22 以上**。
- **Hermes** を使う React Native アプリの**開発ビルド**（または Expo Go）で、Metro から配信されていること。
- **iOS シミュレーター**または **Android エミュレーター**。Android アプリは `adb reverse` を通して Metro に届きます。leaktrail はこれがなければ追加します。

`npx leaktrail` は、先にインストールしなくても動きます。以下のコマンドは `leaktrail ...` と書いています。プロジェクトでは `npx leaktrail ...` と入力してください。

## コマンド

| コマンド | 何をするか | アプリを一時停止するか |
|---|---|---|
| `leaktrail` / `leaktrail ui` | Metro のポート上のすべてのアプリのライブダッシュボード | Check now、Confirm、auto check のときだけ |
| `leaktrail watch` | ターミナルにリアルタイムで疑わしい箇所を表示 | しない |
| `leaktrail status` | watch モードが見たものを JSON で出力 | アプリがアイドルになってから GC 1 回（数十 ms） |
| `leaktrail check [--json out.json]` | これまでに閉じたものすべてをヒープスナップショットで判定 | 約 1〜2 秒 |
| `leaktrail run --flow flow.json` | スクリプト化したフローを N 回実行してから判定 | 約 1〜2 秒 |
| `leaktrail growth [--visits N]` | 訪問ごとに増えるもの、訪問ごとのメモリ、誰がネイティブメモリを保持しているか | スナップショット 1 回につき約 1 秒 |
| `leaktrail e2e -- <command>` | 任意の E2E ランナーを leaktrail の監視下で実行 | チェックのときだけ |
| `leaktrail native` | iOS シミュレーター: 削除後も残っているネイティブビュー | しない |
| `leaktrail html <report.json>` | 保存したレポートをダッシュボードの HTML ファイル 1 つに | しない |
| `leaktrail ignore <signature> --reason "..."` | `leaktrail.config.json` でリークを許容 | — |
| `leaktrail mcp` | stdio で動く MCP サーバー | — |
| `leaktrail init` | エージェントスキルを書き出し、MCP サーバーを登録 | — |

1 つの Metro に複数のアプリがある場合は、`--device "<part of the name>"`、`--serial <adb serial>`、`--udid <simulator>` で 1 つを選ぶか、`leaktrail ui --port 8081,8082` で複数に接続します。すべてのフラグは `leaktrail --help` か [CLI リファレンス](https://dev-eyoungmin.github.io/leaktrail/ja/reference/cli/)にあります。

## E2E テストと CI

既存のテストコマンドを包みます。leaktrail は実行中ずっとアプリを監視し、アプリがまだ動いている間に確定します。

```sh
leaktrail e2e --visits 3 -- maestro test .maestro/
leaktrail e2e -- npx detox test -c android.emu.debug
leaktrail e2e -- npx e2e run
```

- ランナーが失敗した場合、終了コードはランナーのものです。それ以外は、リークが見つかれば 1、なければ 0 です。
- `--fail-on-new --baseline <file>` を付けると、ベースラインにないリークだけで失敗します。
- テストの中から、`leaktrail/e2e-client` の `leaktrailCheck()` / `leaktrailReset()`、または Maestro の `runScript` で判定することもできます。
- Android エミュレーターと iOS シミュレーターで、[Maestro](https://docs.maestro.dev/)、[Detox](https://wix.github.io/Detox/)、[e2e.com](https://e2e.com/docs) と組み合わせて実行しました。クリーンな画面は通り、タイマーがリークする画面は `App.tsx:10` で失敗しました。Appium と WebdriverIO は実行していません。例は [`examples/e2e/`](examples/e2e/) にあります。

詳しくは: [E2E の概要](https://dev-eyoungmin.github.io/leaktrail/ja/e2e/overview/) · [Maestro](https://dev-eyoungmin.github.io/leaktrail/ja/e2e/maestro/) · [Detox](https://dev-eyoungmin.github.io/leaktrail/ja/e2e/detox/) · [e2e.com](https://dev-eyoungmin.github.io/leaktrail/ja/e2e/e2e-com/) · [CI](https://dev-eyoungmin.github.io/leaktrail/ja/e2e/ci/)

## コーディングエージェント（MCP）

```sh
leaktrail init         # writes the agent skill and .mcp.json for this project
```

6 つのツール（`leaktrail_status`、`leaktrail_check`、`leaktrail_get_leak`、`leaktrail_ignore`、`leaktrail_growth_start`、`leaktrail_growth_check`）で、エージェントはアプリを操作し、チェックし、各リークがどこにあり、なぜ起きているかを報告できます。詳しくは[コーディングエージェント](https://dev-eyoungmin.github.io/leaktrail/ja/guides/agents-mcp/)へ。

## Expo Exact（実験的）

leaktrail は、Expo の React を使わないフレームワーク [Expo Exact](https://github.com/expo/exact) で作ったアプリへの対応を進めています。チェックはテストアプリで手作業で実測したもので、まだ leaktrail のコマンドには入っていません。Exact のアプリには、独自のチェックと独自の用語（画面、ノード、パッケージ、セッション）があります。[Expo Exact](https://dev-eyoungmin.github.io/leaktrail/ja/guides/expo-exact/) を参照してください。

## 制限事項

- 開発ビルドのみで、Metro と同じコンピューター上で動かします。リリースビルドにはデバッガー接続がありません。
- 実機ではまだ実測していません。iOS のネイティブビューとアプリのメモリ: シミュレーターのみ。
- 「訪問ごとに増える」は観察であって、証明ではありません。まだ埋まりつつあるキャッシュも同じように見えます。

<details>
<summary>そのほかの制限事項</summary>

<br>

- Android のネイティブビュー: デバッグビルドで、Confirm のときだけ。ネイティブメモリの所有者: Android 10 以上のデバッグビルド、Expo Go 不可。64 KB 未満の割り当てはサンプリングされるので、そのサイズは推定値です。
- 監視中、React DevTools が保持している閉じた親の下にある閉じたコンポーネントは、疑わしい箇所として表示されません。Confirm ではそれもチェックします。
- worklet に渡されたコールバック（`scheduleOnRN`、`runOnJS`。あなたのコードでもライブラリでも）は worklet ランタイムが保持します。leaktrail は、まだ呼ばれていない限り、それらをリークではないものとして一覧にします。react-native-worklets 0.13.1 がそれらを保持する仕組みから見つけたものです。
- これまでに検証したのは、リポジトリのテストアプリ、実際のアプリ 2 つ、React Navigation のサンプルアプリ、そして Expo のライブラリ（Reanimated、Skia、Gesture Handler など）を使う 2 つのテストアプリです。誤検知の範囲を見極めるための、より多くのアプリではまだ実行していません。

</details>

完全な一覧は[制限事項](https://dev-eyoungmin.github.io/leaktrail/ja/concepts/limitations/)に、実測したコストは[コスト](https://dev-eyoungmin.github.io/leaktrail/ja/concepts/cost/)にあります。

## ドキュメント

**https://dev-eyoungmin.github.io/leaktrail/ja/** — [English](https://dev-eyoungmin.github.io/leaktrail/)、[한국어](https://dev-eyoungmin.github.io/leaktrail/ko/)、[简体中文](https://dev-eyoungmin.github.io/leaktrail/zh-cn/) でも読めます。

| はじめに | ガイド | リファレンスとコンセプト |
|---|---|---|
| [イントロダクション](https://dev-eyoungmin.github.io/leaktrail/ja/getting-started/introduction/) | [ライブダッシュボード](https://dev-eyoungmin.github.io/leaktrail/ja/guides/dashboard/) | [CLI](https://dev-eyoungmin.github.io/leaktrail/ja/reference/cli/) |
| [インストール](https://dev-eyoungmin.github.io/leaktrail/ja/getting-started/install/) | [ターミナル](https://dev-eyoungmin.github.io/leaktrail/ja/guides/terminal/) | [レポート JSON](https://dev-eyoungmin.github.io/leaktrail/ja/reference/report-json/) |
| [クイックスタート](https://dev-eyoungmin.github.io/leaktrail/ja/getting-started/quick-start/) | [増加とアプリのメモリ](https://dev-eyoungmin.github.io/leaktrail/ja/guides/growth-and-app-memory/) | [リークの種類](https://dev-eyoungmin.github.io/leaktrail/ja/reference/leak-types/) |
| [トラブルシューティング](https://dev-eyoungmin.github.io/leaktrail/ja/help/troubleshooting/) | [ネイティブメモリ](https://dev-eyoungmin.github.io/leaktrail/ja/guides/native-memory/) | [仕組み](https://dev-eyoungmin.github.io/leaktrail/ja/concepts/how-it-works/) |

## 開発

```sh
npm install             # at the repo root
npm test                # node --test, no device needed
npm run build:cli       # compile packages/cli/src to dist/ (what the npm package ships)
npm run typecheck       # TypeScript strict on the CLI, the dashboard script and the tests
npm run build:runtime   # after editing packages/runtime/src/index.ts
```

```
packages/cli         CLI, analyzer, dashboard (ui/), MCP server, E2E helpers, tests
packages/runtime     the in-app runtime (TypeScript → dist/inject.js, sent over the debugger)
packages/native-ios  iOS simulator dylib for native views
skills/leaktrail     agent skill written by `leaktrail init`
website/             documentation site (Astro + Starlight): cd website && npm install && npm run dev
```

CI は Linux と macOS で、テスト、型チェック、パッケージのチェック、ドキュメントサイトのビルドを実行します。デバイス上のチェックは今のところ手作業で、そのスクリプトは `bench/` にあります。詳しくは[開発](https://dev-eyoungmin.github.io/leaktrail/ja/contributing/development/)へ。

## 謝辞とライセンス

アイデアは Android 向けの [LeakCanary](https://square.github.io/leakcanary/) から来ています。leaktrail は LeakCanary とコードを共有していません。

[MIT](LICENSE)
