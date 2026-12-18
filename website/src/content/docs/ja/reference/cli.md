---
title: CLI
description: leaktrail のすべてのコマンドとフラグ。デフォルト値と終了コードも載せています。
tableOfContents:
  maxHeadingLevel: 2
sidebar:
  order: 1
---

このページの短い版は `leaktrail --help` で表示できます。アプリのプロジェクトでは、`leaktrail` を `npx leaktrail` と入力してください。[インストール](/ja/getting-started/install/)を参照してください。

:::note
**例** の出力は実際の形式ですが、中の値（デバイス名、サイズ、時間）は説明用です。1 回の実行を記録したものではありません。
:::

以下のコマンドはどれも同じ項目で構成されています。使い方、オプション、出力、例、アプリの一時停止、対応状況、補足です。「(not in `--help`)」と付いたオプションは動作しますが、`--help` には表示されません。

## コマンド一覧 {#overview}

| コマンド | 何をするか | アプリを一時停止するか |
|---|---|---|
| [`leaktrail ui`](#leaktrail-ui) | ブラウザーのライブダッシュボードとターミナル UI。`leaktrail` だけでも同じです。 | Check now、auto check、Confirm のときだけ |
| [`leaktrail watch`](#leaktrail-watch) | ターミナルにリアルタイムで疑わしい箇所を表示します。 | しない |
| [`leaktrail status`](#leaktrail-status) | watch モードがこれまでに見たものを JSON で出します。 | アプリがアイドルになってから GC 1 回（数十 ms） |
| [`leaktrail check`](#leaktrail-check) | これまでに閉じたものすべてをヒープスナップショットで判定します。 | ヒープスナップショット: 約 1〜5 秒 |
| [`leaktrail run`](#leaktrail-run) | スクリプト化したフローを N 回実行してから判定します。 | ヒープスナップショット、増加チェック用にもう 1 回（3 回以上の訪問） |
| [`leaktrail growth`](#leaktrail-growth) | スナップショット、あなたが画面を開いて閉じる、スナップショット。 | ヒープスナップショット 2 回 |
| [`leaktrail e2e`](#leaktrail-e2e) | 任意の E2E ランナーを leaktrail の監視下で実行します。 | チェックのときだけ |
| [`leaktrail native`](#leaktrail-native) | iOS シミュレーター: 削除後も残っているネイティブビュー。 | しない |
| [`leaktrail html`](#leaktrail-html) | 保存した JSON レポートを、ダッシュボードの HTML ファイル 1 つにします。 | 止めない |
| [`leaktrail ignore`](#leaktrail-ignore) | `leaktrail.config.json` でリークを許容します。 | — |
| [`leaktrail mcp`](#leaktrail-mcp) | stdio で動く MCP サーバー。 | — |
| [`leaktrail init`](#leaktrail-init) | エージェントスキルを書き出し、MCP サーバーを登録します。 | — |
| `leaktrail --help` | 使い方を表示します。`help`、`-h` も同じです。 | — |
| `leaktrail --version` | バージョンを表示します。`version`、`-v` も同じです。 | — |

一時停止の時間はシミュレーターとエミュレーターで実測したもので、実機では測っていません。[コスト](/ja/concepts/cost/)を参照してください。

1 つの Metro に複数のアプリがある場合は、`--device`、`--serial`、`--udid` で 1 つを選びます。[複数のデバイス](/ja/guides/several-devices/)を参照してください。Android アプリでは、接続するコマンドが `adb reverse tcp:<port>` がなければ追加します。

## `leaktrail ui` {#leaktrail-ui}

ブラウザーのライブダッシュボードとターミナル UI です。コマンドなし、またはオプションだけで `leaktrail` を実行すると `ui` が動きます。

### 使い方 {#usage}

```sh
leaktrail ui [--port 8081] [--ui-port 4410] [--no-open] [--ios-classes]
```

### オプション {#options}

| 名前 | 型 | デフォルト | 説明 |
|---|---|---|---|
| `--port` | 数値またはリスト | `8081` | Metro のポート。カンマ区切りのリストで複数の Metro サーバーを監視します: `--port 8081,8082`。 |
| `--ui-port` | 数値 | `4410` | `127.0.0.1` 上のダッシュボードページのポート。 |
| `--no-open` | フラグ | オフ | ブラウザーを開きません。 |
| `--ios-classes` | フラグ | オフ | iOS シミュレーター: 増加チェックでネイティブオブジェクトをクラス別に一覧にします。スキャン 1 回につき約 10 秒増えます。 |
| `--stacks` | フラグ | オフ | 接続中にオブジェクトが作られた場所を記録し、Check now で見つけたリークにスタックを表示します。アプリのメモリ割り当てが遅くなります（割り当ての多いループで 2–6 倍を測定）。接続前に作られたオブジェクトにはスタックがありません。 |
| `--toast` | flag | オフ | Confirm でリークが見つかったら、アプリの画面に 1 行表示します。開発ビルドのみ。iOS は `leaktrail native --launch` で起動したシミュレーターのみ。[アプリ内の通知](/ja/guides/dashboard/#in-app-notice)を参照。 |
| `--device` | 文字列 | — | 1 つのアプリだけに接続します。デバイス名の一部、AVD 名、アプリ ID、adb シリアル、シミュレーターの UDID、Metro のデバイス ID のいずれか。 |
| `--serial` | 文字列 | — | adb シリアルで 1 台の Android デバイスに接続します。 |
| `--udid` | 文字列 | — | 1 台の iOS シミュレーターに接続します。 |

`--device`、`--serial`、`--udid` がなければ、そのポート上のすべてのアプリに接続します。

### 出力 {#output}

`http://127.0.0.1:4410` のダッシュボードと、ターミナル UI（出力がターミナルでない場合は普通の行）です。Ctrl+C で止めるまで動き続けます。

### 例 {#example}

```sh
leaktrail --port 8081,8082 --no-open
```

### アプリの一時停止 {#pauses-the-app}

Check now と auto check（アプリがアイドルになってから GC 1 回、数十 ms）と Confirm（ヒープスナップショット、ヒープに応じて約 1〜5 秒）のときだけです。一時停止するのは、それを実行したアプリだけです。

### 対応状況 {#support}

| iOS シミュレーター | Android エミュレーター | 実機 | Expo Go | リリースビルド |
|---|---|---|---|---|
| はい | はい | 未テスト | はい（JS の機能） | いいえ |

### 補足 {#notes}

- アプリのメモリは 10 秒ごとにアプリの外から読み取ります。Android では `dumpsys meminfo`、iOS シミュレーターでは `footprint` を使います。実機の iPhone では読み取りません。
- Android のネイティブビュー（Confirm 時）とネイティブメモリの所有者には、Expo Go ではなくデバッグビルドが必要です。ネイティブメモリの所有者には Android 10 以上も必要です。
- auto check は最初からオンです。オフで始めるには `LEAKTRAIL_AUTO_CHECK=0` を設定します。
- ガイド: [ダッシュボード](/ja/guides/dashboard/)、[ターミナル](/ja/guides/terminal/)。

## `leaktrail watch` {#leaktrail-watch}

アプリ自身の GC をもとに、ターミナルにリアルタイムで疑わしい箇所を表示します。

### 使い方 {#usage-1}

```sh
leaktrail watch [--port 8081] [--cost]
```

### オプション {#options-1}

| 名前 | 型 | デフォルト | 説明 |
|---|---|---|---|
| `--port` | 数値 | `8081` | Metro のポート。 |
| `--cost` | フラグ | オフ | 1 分に 1 回、アプリ内での leaktrail 自身のコストを表示します。 |
| `--interval` | ms | `5000` | 疑わしい箇所を読み取る間隔。(not in `--help`) |
| `--root` | フォルダー | 現在のフォルダー | プロジェクトのルート。動き続けるタイマーのファイルパスに使います。(not in `--help`) |
| `--device`, `--serial`, `--udid` | 文字列 | — | 複数のアプリが Metro を共有しているときに、どのアプリかを指定します。 |

### 出力 {#output-1}

イベントごとに時刻付きで 1 行出します。接続、疑わしい箇所、"still growing"、画面を閉じた後も動いている setInterval、React DevTools が保持しているコンポーネント、リロードと再接続です。止めるまで動き続けます。

終了コード: Metro に複数のアプリがあり、どれも選ばれていないときは 2。それ以外は動き続けます。

### 例 {#example-1}

```sh
$ leaktrail watch
[10:42:03] attached to iPhone 16 · iOS 18.2 · simulator · development build · RN 0.81.4 (runtime injected, nothing installed in the app)
           watching every stateful component that unmounts; no forced GC, no snapshot, nothing drawn in the app
[10:42:38] suspect: TimerScreen — 2 of 2 unmounted instances still receive setState (a timer or subscription is still wired to them)
           where App > TimerScreen
```

### アプリの一時停止 {#pauses-the-app-1}

しません。GC を強制することも、スナップショットを取ることもありません。

### 対応状況 {#support-1}

| iOS シミュレーター | Android エミュレーター | 実機 | Expo Go | リリースビルド |
|---|---|---|---|---|
| はい | はい | 未テスト | はい | いいえ |

### 補足 {#notes-1}

リロードの後に再接続します。`--device` で選んだアプリがまだいない場合は、現れるまで待ちます。

## `leaktrail status` {#leaktrail-status}

watch モードがこれまでに見たものを JSON で出します。`leaktrail suspects` も同じコマンドです。

### 使い方 {#usage-2}

```sh
leaktrail status [--port 8081]
```

### オプション {#options-2}

| 名前 | 型 | デフォルト | 説明 |
|---|---|---|---|
| `--port` | 数値 | `8081` | Metro のポート。 |
| `--udid` | 文字列 | — | iOS シミュレーター。複数のシミュレーターが起動しているときのネイティブビューのレポートに使います。アプリの選択も兼ねます。 |
| `--device`, `--serial` | 文字列 | — | 複数のアプリが Metro を共有しているときに、どのアプリかを指定します。 |

### 出力 {#output-2}

次を含む JSON です: `app`、`runtime`、`checkNow`（`ranGC`、`jsBlockedMs`、`waitedForIdleMs`、または `reason`）、`unmounted`、`collected`、`suspects`（それぞれ `component`、`screen`、`path`、`unmounted`、`stillReceivingSetState`、`aliveAfterGC`）、`keptByDevTools`、`native`（iOS シミュレーター）、`work`、`cost`。

終了コード: 0。leaktrail が失敗したときは 2。

### 例 {#example-2}

```sh
leaktrail status --device "Pixel" > status.json
```

### アプリの一時停止 {#pauses-the-app-2}

アプリがアイドルになってから GC 1 回（数十 ms）。

### 対応状況 {#support-2}

| iOS シミュレーター | Android エミュレーター | 実機 | Expo Go | リリースビルド |
|---|---|---|---|---|
| はい | はい | 未テスト | はい | いいえ |

### 補足 {#notes-2}

<details><summary>なぜ GC が実行されなかったのか</summary>

`status` はまずアプリがアイドルになるまで最大 4 秒待ち、それから GC を 1 回実行して閉じたコンポーネントを判定します。アプリがビジーのままなら GC は実行されません。leaktrail がランタイムをアプリに送り込んだ直後も GC は実行されません。監視はそこから始まるからです。何が起きたかは `checkNow` フィールドに書かれます。

</details>

疑わしい箇所は確定したリークではありません。テスト用インスタンスで [`check`](#leaktrail-check) を使って確かめてください。

## `leaktrail check` {#leaktrail-check}

leaktrail が接続してから閉じたものすべてを判定します。GC、ヒープスナップショット、そしてレポートの順です。自分で操作した後、テスト用インスタンスで使います。

### 使い方 {#usage-3}

```sh
leaktrail check [--json out.json] [--visits N]
                [--fail-on-new --baseline old.json]
                [--no-native] [--keep-dump f.hprof]
                [--html report.html]
```

### オプション {#options-3}

| 名前 | 型 | デフォルト | 説明 |
|---|---|---|---|
| `--json` | ファイル | ファイル名がなければ `leaktrail-report.json` | レポートを JSON でも書き出します。[レポート JSON](/ja/reference/report-json/) を参照してください。 |
| `--html` | ファイル | ファイル未指定なら `leaktrail-report.html` | ダッシュボードを HTML ファイル 1 つとしても書き出します。[`leaktrail html`](#leaktrail-html) を参照。 |
| `--visits` | 数値 | 指定なし | 訪問した回数。指定しないと、レポートには "visits not given" と表示され、訪問ごとの数値は出ません。 |
| `--fail-on-new` | フラグ | オフ | シグネチャがベースラインにないリークがあるときだけ終了コード 1 にします。 |
| `--baseline` | ファイル | — | 比較対象のレポート。ファイルがなければ空として扱います。 |
| `--no-native` | フラグ | オフ | Android のデバッグビルド: ネイティブビュー用のヒープダンプを省きます。 |
| `--keep-dump` | ファイル | — | Android のデバッグビルド: ヒープダンプを保存します。 |
| `--settle` | ms | `3000` | スナップショットの前に、閉じたコンポーネントが落ち着くのを待つ最長時間。(not in `--help`) |
| `--keep-snapshot` | ファイル | — | JS のヒープスナップショットを保存します。(not in `--help`) |
| `--root` | フォルダー | 現在のフォルダー | ファイルパスと `leaktrail.config.json` のためのプロジェクトルート。(not in `--help`) |
| `--port` | 数値 | `8081` | Metro のポート。 |
| `--device`, `--serial`, `--udid` | 文字列 | — | 複数のアプリが Metro を共有しているときに、どのアプリかを指定します。 |

### 出力 {#output-3}

スナップショットの前に、予想される一時停止時間を stderr に出します。続いてレポートです。要約行、アプリ、`LEAKS`（それぞれ ID、コンポーネント、種類、サイズ、保持されている数、場所、原因箇所、パス、シグネチャ）、`NOT LEAKS`、注記、`IGNORED`、Android のネイティブビューの順です。

終了コード: リークがなければ（`--fail-on-new` なら新しいリークがなければ）0、あれば 1、leaktrail が失敗したときは 2。

### 例 {#example-3}

```sh
$ leaktrail check --visits 3 --json
leaktrail: taking a heap snapshot — the app's JS thread pauses about 1.5 s (estimated from its 21 MB heap)
leaktrail — check · 3 visit(s) · snapshot 46.2 MB · analyzed in 2140 ms
app       iPhone 16 · iOS 18.2 · simulator · development build · RN 0.81.4

LEAKS (1)
  L1  TimerScreen            timer                3.0 KB  (1.0 KB/visit)  3/3 visits — grows every visit
      where    App > TimerScreen
      culprit  src/TimerScreen.tsx:12 — setInterval callback is still scheduled (never cleared)
      path     fn src/TimerScreen.tsx:12 → TimerScreen
      id       timer:TimerScreen@src/TimerScreen.tsx:12
```

### アプリの一時停止 {#pauses-the-app-3}

ヒープスナップショット: ヒープに応じて約 1〜5 秒。Android のデバッグビルドでは、これに加えて約 1〜1.5 秒のヒープダンプがあります（`--no-native` で省けます）。

### 対応状況 {#support-3}

| iOS シミュレーター | Android エミュレーター | 実機 | Expo Go | リリースビルド |
|---|---|---|---|---|
| はい | はい。ネイティブビュー: デバッグビルド | 未テスト | はい（Android のネイティブビューを除く） | いいえ |

### 補足 {#notes-3}

<details><summary>なぜテスト用インスタンスを使うのか</summary>

ヒープスナップショットはアプリの JS スレッドを数秒ブロックします。またチェックは、leaktrail が接続してから閉じたものすべてを判定します。誰かが作業中のセッションではなく、そのためにあなたやテストが操作したアプリで実行してください。

</details>

## `leaktrail run` {#leaktrail-run}

テスト用インスタンスでフローを N 回実行してから判定します。

### 使い方 {#usage-4}

```sh
leaktrail run --flow flow.json [--visits 3] [--no-growth] [--no-native-heap] [--ios-classes]
```

### オプション {#options-4}

| 名前 | 型 | デフォルト | 説明 |
|---|---|---|---|
| `--flow` | ファイル | 必須 | フローの JSON ファイル。[フローファイルの形式](/ja/e2e/scripted-flows/#the-flow-file)を参照してください。 |
| `--visits` | 数値 | フローの `visits`、なければ 3 | フローの `visit` ステップを実行する回数。 |
| `--no-growth` | フラグ | オフ | 「訪問ごとに増える」チェックとアプリのメモリのチェックを省きます。これらは 3 回以上の訪問で実行されます。 |
| `--no-native-heap` | フラグ | オフ | Android のデバッグビルド: ネイティブメモリを誰が保持しているかを記録しません。 |
| `--ios-classes` | フラグ | オフ | iOS シミュレーター: 前後のネイティブオブジェクトをクラス別に出します。スキャン 1 回につき約 10 秒増えます。 |
| `--stacks` | フラグ | オフ | 最初の訪問から、リークしたオブジェクトが作られた場所も記録します。実行中はアプリのメモリ割り当てが遅くなります。[レポート JSON](/ja/reference/report-json/) を参照。 |
| `--toast` | flag | オフ | 実行でリークが見つかったら、アプリの画面に 1 行表示します。[アプリ内の通知](/ja/guides/dashboard/#in-app-notice)を参照。 |
| `--json` | ファイル | ファイル名がなければ `leaktrail-report.json` | レポートを JSON でも書き出します。 |
| `--html` | ファイル | ファイル未指定なら `leaktrail-report.html` | ダッシュボードを HTML ファイル 1 つとしても書き出します。[`leaktrail html`](#leaktrail-html) を参照。 |
| `--fail-on-new` | フラグ | オフ | `check` と同じ。 |
| `--baseline` | ファイル | — | `check` と同じ。 |
| `--no-native` | フラグ | オフ | `check` と同じ。 |
| `--keep-dump` | ファイル | — | `check` と同じ。 |
| `--settle` | ms | `3000` | `check` と同じ。(not in `--help`) |
| `--keep-snapshot` | ファイル | — | `check` と同じ。(not in `--help`) |
| `--root` | フォルダー | 現在のフォルダー | `check` と同じ。(not in `--help`) |
| `--port` | 数値 | `8081` | Metro のポート。 |
| `--udid` | 文字列 | — | iOS シミュレーター。区別できないときに、アプリのメモリと `--ios-classes` に使います。アプリの選択も兼ねます。 |
| `--device`, `--serial` | 文字列 | — | 複数のアプリが Metro を共有しているときに、どのアプリかを指定します。 |

### 出力 {#output-4}

`check` と同じレポートです。3 回以上の訪問では `GROWS EVERY VISIT`、`APP MEMORY`、そして `NATIVE MEMORY OWNERS`（Android）または `NATIVE OBJECTS BY CLASS`（`--ios-classes`）が加わります。

終了コード: `check` と同じ。フローファイルがないときも 2。

### 例 {#example-4}

```sh
leaktrail run --flow flows/timer.json --visits 5 --json report.json
```

### アプリの一時停止 {#pauses-the-app-4}

ヒープスナップショット（ヒープに応じて約 1〜5 秒）。3 回以上の訪問では、各訪問の後に GC 1 回と、最初の訪問の後にもう 1 回のヒープスナップショット（小さなヒープで約 1 秒）があります。

### 対応状況 {#support-4}

| iOS シミュレーター | Android エミュレーター | 実機 | Expo Go | リリースビルド |
|---|---|---|---|---|
| はい | はい。ネイティブビューとネイティブメモリの所有者: デバッグビルド。所有者には Android 10 以上が必要 | 未テスト | はい（Android のネイティブビューとネイティブメモリの所有者を除く） | いいえ |

### 補足 {#notes-4}

<details><summary>なぜフローにはアプリを操作する独自の手段が必要なのか</summary>

各ステップの `eval` は、デバッガー経由でアプリの中で実行される JavaScript です。アプリには、画面を開いて離れるために呼び出せる関数が必要です。そうした関数がなければ、代わりに E2E ランナーと [`leaktrail e2e`](#leaktrail-e2e) を使ってください。

</details>

アプリのメモリ: Android では `dumpsys meminfo`、iOS シミュレーターでは `footprint`。

## `leaktrail growth` {#leaktrail-growth}

訪問ごとに増えるメモリを調べます。最初のスナップショットを取り、あなたが画面を開いて閉じて Enter を押し、2 回目のスナップショットを取ります。

### 使い方 {#usage-5}

```sh
leaktrail growth [--visits N] [--json out.json] [--no-native-heap] [--ios-classes]
```

### オプション {#options-5}

| 名前 | 型 | デフォルト | 説明 |
|---|---|---|---|
| `--visits` | 数値 | Enter を押した後に尋ねる | 画面を開いて閉じた回数。 |
| `--json` | ファイル | ファイル名がなければ `leaktrail-growth.json` | 結果を JSON でも書き出します（メモリの生の読み取り値は含みません）。 |
| `--no-native-heap` | フラグ | オフ | Android のデバッグビルド: ネイティブメモリの所有者を記録しません。 |
| `--ios-classes` | フラグ | オフ | iOS シミュレーター: ネイティブオブジェクトをクラス別に出します。スキャン 1 回に 8〜15 秒かかります。 |
| `--port` | 数値 | `8081` | Metro のポート。 |
| `--udid` | 文字列 | — | iOS シミュレーター。区別できないときに、アプリのメモリに使います。アプリの選択も兼ねます。 |
| `--device`, `--serial` | 文字列 | — | 複数のアプリが Metro を共有しているときに、どのアプリかを指定します。 |

### 出力 {#output-5}

`GROWS EVERY VISIT`、続いて `APP MEMORY`（2 つの読み取り値、目安と明記）、そして実行された場合は `NATIVE MEMORY OWNERS` または `NATIVE OBJECTS BY CLASS`。

終了コード: 0。leaktrail が失敗したとき、たとえば 2 回のスナップショットの間にアプリがリロードされたときは 2。

### 例 {#example-5}

```sh
$ leaktrail growth --visits 3
leaktrail growth: open the screen once before this (caches fill on the first visit). Taking the first snapshot…
leaktrail growth: first snapshot taken (1.1 s).
Open and close the screen you suspect 3 or more times, then press Enter (do not reload the app).
```

### アプリの一時停止 {#pauses-the-app-5}

ヒープスナップショット 2 回。最初と最後に 1 回ずつで、小さなヒープでそれぞれ約 1 秒、大きなヒープではもっとかかります。Android での記録と `--ios-classes` のスキャンは時間を延ばしますが、その間もアプリは動き続けます。

### 対応状況 {#support-5}

| iOS シミュレーター | Android エミュレーター | 実機 | Expo Go | リリースビルド |
|---|---|---|---|---|
| はい | はい。ネイティブメモリの所有者: デバッグビルド、Android 10 以上 | 未テスト | はい（ネイティブメモリの所有者を除く） | いいえ |

### 補足 {#notes-5}

- ターミナルから Enter を読み取るので、CI には向きません。CI では [`run`](#leaktrail-run) か MCP の増加チェックツールを使ってください。
- 始める前に一度画面を開いてください。最初の訪問でキャッシュが埋まるためです。
- [増加とアプリのメモリ](/ja/guides/growth-and-app-memory/)を参照してください。

## `leaktrail e2e` {#leaktrail-e2e}

E2E のコマンドを leaktrail の監視下で実行し、その後に判定します。

### 使い方 {#usage-6}

```sh
leaktrail e2e [options] -- <E2E command>
```

### オプション {#options-6}

| 名前 | 型 | デフォルト | 説明 |
|---|---|---|---|
| `--visits` | 数値 | — | 訪問回数。訪問ごとの数値のために使います。 |
| `--ctl-port` | 数値 | `4420` | テスト内チェック用のコントロールエンドポイント。ランナーには `LEAKTRAIL_URL` として渡されます。 |
| `--no-final-check` | フラグ | オフ | コマンドの終了後にチェックしません。 |
| `--json` | ファイル | ファイル名がなければ `leaktrail-report.json` | レポートを書き出します。チェックが 1 回ならオブジェクト、複数なら配列です。 |
| `--html` | ファイル | ファイル未指定なら `leaktrail-report.html` | ダッシュボードを HTML ファイル 1 つとしても書き出します。[`leaktrail html`](#leaktrail-html) を参照。 |
| `--stacks` | フラグ | オフ | 実行中にオブジェクトが作られた場所を記録します。アプリのメモリ割り当てが遅くなります。 |
| `--toast` | flag | オフ | チェックでリークが見つかったら、アプリの画面に 1 行表示します。[アプリ内の通知](/ja/guides/dashboard/#in-app-notice)を参照。 |
| `--fail-on-new` | フラグ | オフ | `check` と同じ。 |
| `--baseline` | ファイル | — | `check` と同じ。 |
| `--no-native` | フラグ | オフ | `check` と同じ。 |
| `--ui-port` | 数値 | `4410` | ダッシュボードのポート。 |
| `--no-open` | フラグ | オフ | ブラウザーを開きません。`CI` が設定されているときも開きません。 |
| `--no-ui` | フラグ | オフ | ダッシュボードを出しません。 |
| `--settle` | ms | `3000` | `check` と同じ。(not in `--help`) |
| `--root` | フォルダー | 現在のフォルダー | `check` と同じ。(not in `--help`) |
| `--port` | 数値 | `8081` | Metro のポート。 |
| `--device`, `--serial`, `--udid` | 文字列 | — | 複数のアプリが Metro を共有しているときに、どのアプリかを指定します。 |

### 出力 {#output-6}

stderr に `[leaktrail]` で始まる行を出します。ダッシュボードの URL、コントロールエンドポイント、そして各チェックのレポートです。ランナー自身の出力はそのまま流れます。

コントロールエンドポイントには `POST /check`（ボディ `{ "name", "visits" }`、どちらも省略可）、`POST /reset`（ボディ `{ "name" }`）、`GET /status` があります。

終了コード: ランナーが失敗したときはランナーの終了コード（起動できなかったときは `127`）。それ以外は、リーク（`--fail-on-new` なら新しいリーク）が見つかれば 1、なければ 0。

### 例 {#example-6}

```sh
leaktrail e2e --visits 3 --json leaktrail-report.json -- maestro test flows/
```

### アプリの一時停止 {#pauses-the-app-6}

実行中は一時停止しません。各チェックは [`check`](#leaktrail-check) と同じように一時停止します: ヒープスナップショット、約 1〜5 秒。

### 対応状況 {#support-6}

| iOS シミュレーター | Android エミュレーター | 実機 | Expo Go | リリースビルド |
|---|---|---|---|---|
| はい | はい。ネイティブビュー: デバッグビルド | 未テスト | はい（Android のネイティブビューを除く） | いいえ |

### 補足 {#notes-6}

<details><summary>なぜテストの中からチェックを呼ぶのか</summary>

最後のチェックには、アプリがまだ動いていることが必要です。多くのランナーは終了時にアプリを閉じるので、最後のチェックでは判定するものが見つかりません。ランナーがアプリを閉じる前に、テストから `POST $LEAKTRAIL_URL/check` を呼んでください。[E2E テストと CI](/ja/e2e/overview/) を参照してください。

</details>

## `leaktrail native` {#leaktrail-native}

iOS シミュレーター: React Native が削除したのに、ネイティブコードのどこかがまだ保持しているネイティブビュー。

### 使い方 {#usage-7}

```sh
leaktrail native [--launch] [--bundle id]
```

### オプション {#options-7}

| 名前 | 型 | デフォルト | 説明 |
|---|---|---|---|
| `--launch` | フラグ | オフ | ネイティブライブラリを読み込んだ状態でアプリを再起動します。 |
| `--bundle` | 文字列 | `host.exp.Exponent`（Expo Go） | アプリのバンドル ID。 |
| `--udid` | 文字列 | 起動中のシミュレーター | 複数のシミュレーターが起動しているときに必要です。 |
| `--port` | 数値 | `8081` | Metro のポート。`--launch` の後の Expo Go の URL に使います。 |
| `--url` | URL | Expo Go では `exp://127.0.0.1:<port>` | `--launch` の後に開く URL。(not in `--help`) |
| `--json` | フラグ | オフ | レポートを JSON で出します。(not in `--help`) |

### 出力 {#output-7}

`--launch` あり: ネイティブ層付きでアプリを起動したという 1 行。

`--launch` なし: ライブラリの最新のレポート。削除された、再利用のためにプールされた、解放された、まだ解放されていないビューの数を並べ、続いて疑わしい箇所ごとにクラス、`testID`、`nativeID`、数、経過時間を出します。アプリがライブラリ付きで起動されていなければ "not watching" と表示します。

終了コード: `--launch` なしの場合、ネイティブの疑わしい箇所が見つかれば 1、なければ 0。leaktrail が失敗したとき、たとえば起動中のシミュレーターがないときは 2。

### 例 {#example-7}

```sh
leaktrail native --launch --bundle com.example.app
leaktrail native
```

### アプリの一時停止 {#pauses-the-app-7}

しません。`--launch` はアプリを再起動します。

### 対応状況 {#support-7}

| iOS シミュレーター | Android エミュレーター | 実機 | Expo Go | リリースビルド |
|---|---|---|---|---|
| はい | いいえ | いいえ（シミュレーターが必要） | はい | 未テスト |

### 補足 {#notes-7}

<details><summary>なぜ iOS シミュレーターだけなのか</summary>

このライブラリはシミュレーター用の dylib で、起動時に `simctl` で `DYLD_INSERT_LIBRARIES` を通して読み込まれます。プロジェクトには何も追加されません。実機の iPhone はこの方法では読み込めません。Android では、ネイティブビューは Confirm と [`check`](#leaktrail-check) のヒープダンプから得ます。

</details>

先に dylib をビルドしておく必要があります。[ネイティブメモリ](/ja/guides/native-memory/#ios-simulator)を参照してください。

## `leaktrail ignore` {#leaktrail-ignore}

リークを許容し、以後レポートしないようにします。

### 使い方 {#usage-8}

```sh
leaktrail ignore <signature> --reason "..."
```

### オプション {#options-8}

| 名前 | 型 | デフォルト | 説明 |
|---|---|---|---|
| `<signature>` | 文字列 | — | リークのシグネチャ。たとえば `timer:Clock@src/Clock.tsx:12`。 |
| `--reason` | 文字列 | 必須 | リークを許容する理由。 |
| `--component` | 文字列 | — | シグネチャの代わりに、このコンポーネントのリークをすべて許容します。(not in `--help`) |
| `--root` | フォルダー | 現在のフォルダー | `leaktrail.config.json` を探す場所。(not in `--help`) |

### 出力 {#output-8}

`added to <file> (N entries)`。同じシグネチャやコンポーネントは二重に追加されません。

終了コード: 0。理由がない、またはシグネチャもコンポーネントもないときは 2。

### 例 {#example-8}

```sh
leaktrail ignore "timer:Clock@src/Clock.tsx:12" --reason "app-wide ticker, by design"
```

### アプリの一時停止 {#pauses-the-app-8}

—

### 対応状況 {#support-8}

—

### 補足 {#notes-8}

ルートフォルダーとその親フォルダーで `leaktrail.config.json` を探します。なければルートフォルダーに作ります。チームで共有できるようにコミットしてください。[リークの許容](/ja/guides/accepting-leaks/)を参照してください。

## `leaktrail mcp` {#leaktrail-mcp}

stdio で MCP サーバーを起動します。

### 使い方 {#usage-9}

```sh
leaktrail mcp
```

### 出力 {#output-9}

stderr に `leaktrail MCP server <version> on stdio`、続いて stdout に改行区切りの JSON-RPC 2.0。stdin が閉じると終了します。

### 例 {#example-9}

```json
{ "mcpServers": { "leaktrail": { "command": "npx", "args": ["leaktrail", "mcp"] } } }
```

### アプリの一時停止 {#pauses-the-app-9}

—

### 対応状況 {#support-9}

—

### 補足 {#notes-9}

ツールは呼び出されたときにアプリに接続します。環境変数 `LEAKTRAIL_METRO_PORT` で、ツールのデフォルトの Metro ポートを設定できます。[MCP ツール](/ja/reference/mcp-tools/)を参照してください。

## `leaktrail init` {#leaktrail-init}

エージェントスキルを書き出し、プロジェクトに MCP サーバーを登録します。

### 使い方 {#usage-10}

```sh
leaktrail init [--root <folder>]
```

### オプション {#options-9}

| 名前 | 型 | デフォルト | 説明 |
|---|---|---|---|
| `--root` | フォルダー | 現在のフォルダー | 書き込み先のプロジェクト。 |

### 出力 {#output-10}

ファイルごとに 1 行: `.claude/skills/leaktrail/SKILL.md`、`.agents/skills/leaktrail/SKILL.md`、`.mcp.json`。続いて次の手順を出します。

終了コード: 0。leaktrail が失敗したときは 2。

### 例 {#example-10}

```sh
cd my-app && leaktrail init
```

### アプリの一時停止 {#pauses-the-app-10}

—

### 対応状況 {#support-10}

—

### 補足 {#notes-10}

2 つの `SKILL.md` ファイルは毎回上書きされます。`.mcp.json` は、まだ `leaktrail` サーバーがないときだけ変更されます。アプリのコードには何も追加されません。[エージェントと MCP](/ja/guides/agents-mcp/) を参照してください。

## `leaktrail html` {#leaktrail-html}

`check`、`run`、`e2e` が `--json` で書いたレポートを、ダッシュボードの HTML ファイル 1 つにします。`check`、`run`、`e2e` は `--html` で直接書き出すこともできます。

### 使い方 {#usage-11}

```sh
leaktrail html <report.json> [--out report.html]
```

### オプション {#options-10}

| 名前 | 型 | 既定値 | 説明 |
|---|---|---|---|
| `--out` | ファイル | レポート名に `.html` | 書き出す場所。 |

### 出力 {#output-11}

書き出したファイルのパス。ファイルはライブのダッシュボードと同じページで、レポートがその中に入っています。ディスクから直接開け、ネットワークも実行中の leaktrail も要らないので、CI の成果物として残せます。ページ名は Live ではなく **Report** で、サイドバーの下に保存した時刻が出ます。アプリに何かを頼むボタン（Check now、Confirm、Auto check、Ignore）は表示されません。

終了コード：0。leaktrail が失敗したら 2。

### 例 {#example-11}

```sh
$ leaktrail check --json r.json
$ leaktrail html r.json
r.html
```

### アプリの一時停止 {#pauses-the-app-11}

止めません。ファイルを読むだけです。

### 対応状況 {#support-11}

—

### 補足 {#notes-11}

`leaktrail ui`（または `leaktrail e2e`）の実行中は、ダッシュボードのアドレスに `/report.html` を付けると、セッション全体を同じ形で取得できます。例：`http://127.0.0.1:4410/report.html?download`。ファイル内の時刻は保存した時点のまま表示されます。

## 終了コード {#exit-codes}

| コード | いつ |
|---|---|
| `0` | 成功。リークなし（または新しいリークなし）。 |
| `1` | `check`、`run`、`e2e`: リークが見つかった（`--fail-on-new` なら新しいリーク）。`native`: ネイティブの疑わしい箇所が見つかった。 |
| `2` | leaktrail が失敗した（エラーは `leaktrail: <message>` として表示されます）、不明なコマンド、または `watch` が複数のアプリを見つけ、どれも選ばれていない。 |
| その他 | `e2e`: ランナーが失敗したときはランナー自身の終了コード。起動できなかったときは `127`。 |
