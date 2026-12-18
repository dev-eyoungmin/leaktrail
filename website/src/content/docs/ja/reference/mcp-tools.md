---
title: MCP ツール
description: leaktrail MCP サーバーの 6 つのツール、その入力、それぞれが返すもの。
tableOfContents:
  maxHeadingLevel: 2
sidebar:
  order: 3
---

`leaktrail mcp` は stdio で MCP サーバーを起動します（改行区切りの JSON-RPC 2.0）。`leaktrail init` はそれをプロジェクトに登録します。[エージェントと MCP](/ja/guides/agents-mcp/) を参照してください。

:::note
**例** の出力は実際の形式ですが、中の値（デバイス名、サイズ、時間）は説明用です。1 回の実行を記録したものではありません。
:::

以下のツールはどれも同じ項目で構成されています。使い方、入力、出力、例、アプリの一時停止、対応状況、補足です。

## ツール一覧 {#overview}

| ツール | 何をするか | アプリを一時停止するか |
|---|---|---|
| [`leaktrail_status`](#leaktrail_status) | 実行中のアプリで leaktrail がこれまでに見たもの。 | アプリがアイドルになってから GC 1 回（数十 ms）。`checkNow: false` ならしない |
| [`leaktrail_check`](#leaktrail_check) | ヒープスナップショットでリークを確定します。 | ヒープスナップショット: 約 1〜5 秒 |
| [`leaktrail_get_leak`](#leaktrail_get_leak) | 前回のチェックの 1 件のリークの詳細。 | しない |
| [`leaktrail_ignore`](#leaktrail_ignore) | `leaktrail.config.json` でリークを許容します。 | — |
| [`leaktrail_growth_start`](#leaktrail_growth_start) | 増加チェックを始めます: 1 回目のヒープスナップショット。 | ヒープスナップショット: 約 1〜5 秒 |
| [`leaktrail_growth_check`](#leaktrail_growth_check) | 増加チェックを終えます: 2 回目のヒープスナップショット。 | ヒープスナップショット: 約 1〜5 秒 |

一時停止の時間はシミュレーターとエミュレーターで実測したもので、実機では測っていません。[コスト](/ja/concepts/cost/)を参照してください。

## すべてのツールが返すもの {#what-every-tool-returns}

- エージェント向けの短い**テキスト**: 要約行、続いて場所・種類・サイズ・根拠。
- 同じデータを持つ**構造化コンテンツ**（JSON）。

エラーのときは、答えに `isError: true` が付き、テキストは `leaktrail: ` で始まります。

`port` のデフォルトはサーバーの環境変数 `LEAKTRAIL_METRO_PORT`、なければ `8081` です。`root` のデフォルトはサーバーの現在のフォルダーです。Android では、接続するツールが `adb reverse tcp:<port>` がなければ追加します。

## `leaktrail_status` {#leaktrail_status}

実行中の開発アプリで leaktrail がこれまでに見たものを返します。アプリには何もインストールしません。

### 使い方 {#usage}

```json
{ "name": "leaktrail_status", "arguments": { "port": 8081, "checkNow": true } }
```

### 入力 {#input}

| 名前 | 型 | デフォルト | 説明 |
|---|---|---|---|
| `port` | number | `8081` | アプリの Metro ポート。 |
| `device` | string | — | 複数のアプリが Metro を共有しているときにどのアプリか。デバイス名の一部（たとえば `"iPhone 16"`、`"Pixel"`）、adb シリアル、iOS シミュレーターの UDID のいずれか。指定がなく複数のアプリがあると、呼び出しは失敗し、それらを一覧にします。 |
| `checkNow` | boolean | `true` | まず GC を 1 回実行し、これまでに閉じたものすべてを判定します。`false`: 読み取りのみで、アプリを一時停止しません。 |
| `udid` | string | — | iOS シミュレーターの UDID。複数のシミュレーターが起動しているときのネイティブ層に使います。 |

### 出力 {#output}

テキスト: アンマウントされたコンポーネントと回収されたコンポーネント、続いて疑わしい箇所（アンマウント後も `setState` を受け取っている、または GC 後も生きているコンポーネント）、閉じた後の処理、ネイティブビュー、React DevTools が保持しているコンポーネント、leaktrail 自身のコスト。

構造化コンテンツ: `app`、`runtime`、`checkNow`（`ranGC`、`jsBlockedMs`、`waitedForIdleMs`、または `reason`）、`unmounted`、`collected`、`suspects`（それぞれ `component`、`screen`、`path`、`unmounted`、`stillReceivingSetState`、`aliveAfterGC`）、`keptByDevTools`、`native`、`work`、`cost`。

### 例 {#example}

```
iPhone 16 · iOS 18.2 · simulator · development build · RN 0.81.4: 14 components unmounted, 11 collected; leaktrail already watching. Ran one GC to judge them while the app was idle (app JS thread blocked 38 ms).
1 suspect (not confirmed; confirm with leaktrail_check on a test instance):
  TimerScreen: 3 still receive setState after unmount of 3 — App > TimerScreen
Native layer: not running (iOS simulator only: `leaktrail native --launch`).
leaktrail cost: 4.2 ms during commits, 1.3 ms background (max slice 0.5 ms), forced GCs 1.
```

### アプリの一時停止 {#pauses-the-app}

アプリがアイドルになってから GC 1 回（数十 ms）。`checkNow: false` ならしません。

### 対応状況 {#support}

| iOS シミュレーター | Android エミュレーター | 実機 | Expo Go | リリースビルド |
|---|---|---|---|---|
| はい | はい | 未テスト | はい | いいえ |

### 補足 {#notes}

<details><summary>なぜ GC が実行されなかったのか</summary>

`checkNow`（デフォルト）では、ツールはまず誰もアプリを使っていない状態になるまで最大 4 秒待ち、それから GC を 1 回実行します。アプリがビジーのままなら GC は実行されません。leaktrail がランタイムをアプリに送り込んだ直後も GC は実行されません。監視はそこから始まるからです。どちらだったかは `checkNow.reason` に書かれます。

</details>

疑わしい箇所は確定したリークではありません。テスト用インスタンスで `leaktrail_check` を使って確かめてください。

## `leaktrail_check` {#leaktrail_check}

ヒープスナップショットでリークを確定します。

### 使い方 {#usage-1}

```json
{ "name": "leaktrail_check", "arguments": { "flow": "flows/timer.json", "visits": 3 } }
```

### 入力 {#input-1}

| 名前 | 型 | デフォルト | 説明 |
|---|---|---|---|
| `port` | number | `8081` | アプリの Metro ポート。 |
| `device` | string | — | どのアプリか。`leaktrail_status` と同じ。 |
| `flow` | string | — | フロー JSON（`{ name, visits, setup: [{eval, wait}], visit: [{eval, wait}] }`）へのパス。`root` からの相対パスです。フローがあると、ツール自身が訪問を実行します。 |
| `visits` | number | フローの `visits`、なければ 3 | フローあり: `visit` ステップを実行する回数。フローなし: あなたが訪問した回数。訪問ごとの数値のために使います。 |
| `native` | boolean | `true` | Android のデバッグビルド: Java ヒープもダンプし、まだ保持されているネイティブビューを探します。 |
| `root` | string | サーバーの現在のフォルダー | ファイルパスと `leaktrail.config.json` のためのプロジェクトルート。 |
| `toast` | boolean | `false` | リークが見つかったら、アプリの画面にも 1 行出し、デバイスを見ている人に知らせます。開発ビルドのみ。iOS は `leaktrail native --launch` で起動したシミュレーターのみ。[アプリ内の通知](/ja/guides/dashboard/#in-app-notice)を参照。 |
| `udid` | string | — | 起動中の iOS シミュレーターが複数あるときの UDID（`toast` 用）。 |

### 出力 {#output-1}

テキスト: 要約行、続いてリークごとに ID、コンポーネント、種類、サイズ、保持されている数、`where`（コンポーネントのパスと原因箇所の `file:line`）、`path`、`signature`。その後に、アプリのリークではないもの、警告、増加とメモリの部分（3 回以上の訪問のフローの場合）、Android のネイティブビュー、無視したリーク。

構造化コンテンツ: `leaks`（[レポート JSON](/ja/reference/report-json/#leak) と同じ。`path` は除く）、`notLeaks`、`ignored`、そして `toast` をオンにしたときは `toast`（`shown`、`text`、`why`）。

`stats.appPause` に実測の一時停止時間を含む完全なレポートは、`<root>/.leaktrail/last-report.json` に保存されます。

### 例 {#example-1}

```
app: iPhone 16 · iOS 18.2 · simulator · development build · RN 0.81.4
1 leak (timer.json, 3 visits)

L1 TimerScreen — timer, 3.0 KB, 3/3 visits — grows every visit
  where: App > TimerScreen — culprit src/TimerScreen.tsx:12 (setInterval callback is still scheduled (never cleared))
  path: fn src/TimerScreen.tsx:12 → TimerScreen
  signature: timer:TimerScreen@src/TimerScreen.tsx:12
```

### アプリの一時停止 {#pauses-the-app-1}

ヒープスナップショット: ヒープに応じて約 1〜5 秒（シミュレーターで 72 MB のとき約 4.5 秒）。Android のデバッグビルドでは、これに加えて約 1〜1.5 秒のヒープダンプがあります（`native: false` で省けます）。3 回以上の訪問のフローでは、各訪問の後に GC 1 回と、最初の訪問の後にもう 1 回のヒープスナップショットもあります。

### 対応状況 {#support-1}

| iOS シミュレーター | Android エミュレーター | 実機 | Expo Go | リリースビルド |
|---|---|---|---|---|
| はい | はい。ネイティブビュー: デバッグビルド。ネイティブメモリの所有者: デバッグビルド、Android 10 以上 | 未テスト | はい（Android のネイティブビューとネイティブメモリの所有者を除く） | いいえ |

### 補足 {#notes-1}

<details><summary>なぜ先に画面を操作するのか</summary>

フローがない場合、ツールは leaktrail が接続してから閉じたものすべてを判定します。画面を開いて閉じてから（たとえば 3 回）呼び出してください。誰かが作業中のセッションではなく、テスト用インスタンスを使ってください。スナップショットはアプリの JS スレッドを数秒ブロックします。

</details>

## `leaktrail_get_leak` {#leaktrail_get_leak}

前回の `leaktrail_check` の 1 件のリークの詳細です。

### 使い方 {#usage-2}

```json
{ "name": "leaktrail_get_leak", "arguments": { "id": "L1" } }
```

### 入力 {#input-2}

| 名前 | 型 | デフォルト | 説明 |
|---|---|---|---|
| `id` | string | 必須 | `leaktrail_check` のリーク ID。たとえば `"L1"`。 |

### 出力 {#output-2}

テキスト: ID、コンポーネント、種類。場所。サイズと保持されている数。シグネチャ。1 行のヒント。続いて GC ルートからコンポーネントまでのパスの各ステップを番号付きで。

構造化コンテンツ: `path` を含むリークのオブジェクト全体。

エラー: `run leaktrail_check first`、または `no leak L9 in the last check (L1, L2)`。

### 例 {#example-2}

```
L1 TimerScreen — timer
where: App > TimerScreen — culprit src/TimerScreen.tsx:12 (setInterval callback is still scheduled (never cleared))
size: 3.0 KB retained; 3/3 visits — grows every visit
signature: timer:TimerScreen@src/TimerScreen.tsx:12
hint: Clear the interval in the effect cleanup (return () => clearInterval(id)).
path from the GC root to the component:
  1. function at src/TimerScreen.tsx:12
  2. TimerScreen (component fiber)
```

### アプリの一時停止 {#pauses-the-app-2}

しません。前回のレポートを読むだけで、アプリには触れません。

### 対応状況 {#support-2}

—

### 補足 {#notes-2}

サーバーのメモリにチェック結果がない場合（たとえば再起動の後）、サーバーの現在のフォルダーから `.leaktrail/last-report.json` を読みます。`leaktrail_check` はこのファイルを自分の `root` に保存するので、両者が一致するのは `root` がサーバーのフォルダーのときだけです。

## `leaktrail_ignore` {#leaktrail_ignore}

リークを許容し、以後レポートしないようにします。チームでコミットする `leaktrail.config.json` に書き込みます。

### 使い方 {#usage-3}

```json
{ "name": "leaktrail_ignore", "arguments": { "signature": "timer:Clock@src/Clock.tsx:12", "reason": "app-wide ticker, by design" } }
```

### 入力 {#input-3}

| 名前 | 型 | デフォルト | 説明 |
|---|---|---|---|
| `signature` | string | 必須 | `leaktrail_check` のリークのシグネチャ。たとえば `"timer:Clock@src/Clock.tsx:12"`。 |
| `reason` | string | 必須 | 許容する理由。本人の言葉で書きます。 |
| `root` | string | サーバーの現在のフォルダー | プロジェクトルート。 |

### 出力 {#output-3}

テキスト: `Accepted <signature> in <file> (N entries). Commit it so the team shares it.`

構造化コンテンツ: `{ file }`。

### 例 {#example-3}

```
Accepted timer:Clock@src/Clock.tsx:12 in /path/to/app/leaktrail.config.json (1 entries). Commit it so the team shares it.
```

### アプリの一時停止 {#pauses-the-app-3}

—

### 対応状況 {#support-3}

—

### 補足 {#notes-3}

人がそのリークを意図したものだと判断し、理由を述べたときだけ使ってください。チェックを通すために使ってはいけません。設定ファイルは `root` かその親フォルダーで探します。なければ `root` に作ります。

## `leaktrail_growth_start` {#leaktrail_growth_start}

増加チェックを始めます。閉じた画面が生き残っているわけではないのに、画面を開いて閉じるたびに大きくなるメモリを調べます。

### 使い方 {#usage-4}

```json
{ "name": "leaktrail_growth_start", "arguments": { "port": 8081 } }
```

### 入力 {#input-4}

| 名前 | 型 | デフォルト | 説明 |
|---|---|---|---|
| `port` | number | `8081` | アプリの Metro ポート。 |
| `device` | string | — | どのアプリか。`leaktrail_status` と同じ。 |
| `udid` | string | — | iOS シミュレーターの UDID。複数が起動しているときに使います（アプリ全体のメモリのため）。 |
| `iosClasses` | boolean | `false` | iOS シミュレーター: 前後のネイティブオブジェクトもクラス別に一覧にします。スキャン 1 回につき約 10 秒増えます。その間もアプリは動き続けます。 |

### 出力 {#output-4}

テキスト: 1 回目のスナップショットの時間とアプリのメモリ、続いて "Open and close the screen 3 or more times, then call leaktrail_growth_check with that number."

構造化コンテンツ: `{ startedAt }`。

### 例 {#example-4}

```
Growth check started (first snapshot taken in 1.1 s; app memory 212 MB). Open and close the screen 3 or more times, then call leaktrail_growth_check with that number.
```

### アプリの一時停止 {#pauses-the-app-4}

ヒープスナップショット: ヒープに応じて約 1〜5 秒。

### 対応状況 {#support-4}

| iOS シミュレーター | Android エミュレーター | 実機 | Expo Go | リリースビルド |
|---|---|---|---|---|
| はい | はい。ネイティブメモリの所有者: デバッグビルド、Android 10 以上 | 未テスト | はい（ネイティブメモリの所有者を除く） | いいえ |

### 補足 {#notes-4}

- `leaktrail_growth_check` の前にアプリをリロードしないでください。
- Android のデバッグビルドでは、ネイティブメモリの所有者を常に記録します。これをオフにする入力はありません。
- アプリのメモリ: Android では `dumpsys meminfo`、iOS シミュレーターでは `footprint`。

## `leaktrail_growth_check` {#leaktrail_growth_check}

`leaktrail_growth_start` で始めた増加チェックを、同じ `port` と `device` で終えます。

### 使い方 {#usage-5}

```json
{ "name": "leaktrail_growth_check", "arguments": { "visits": 3 } }
```

### 入力 {#input-5}

| 名前 | 型 | デフォルト | 説明 |
|---|---|---|---|
| `visits` | number | 必須 | `leaktrail_growth_start` 以降に画面を開いて閉じた回数（「訪問ごと」と言えるのは 3 回以上）。 |
| `port` | number | `8081` | アプリの Metro ポート。`leaktrail_growth_start` と同じにします。 |
| `device` | string | — | どのアプリか。`leaktrail_growth_start` と同じにします。 |
| `root` | string | サーバーの現在のフォルダー | プロジェクトルート。Android のビルドフォルダーから、アプリ自身のネイティブライブラリの関数名を解決するために使います。 |

### 出力 {#output-5}

テキスト: [増加の結果](/ja/guides/growth-and-app-memory/)のうち GROWS EVERY VISIT、APP MEMORY、ネイティブの部分。

構造化コンテンツ: `growth`、`memory`（2 つの読み取り値、`rough` と明記）、`nativeHeap`、`visits`、`visitsGiven`。

エラー: `call leaktrail_growth_start first (same port and device)`、または `the app reloaded since the growth check started (object ids start over): start it again`。

### 例 {#example-5}

```
GROWS EVERY VISIT (JS heap, 3 visit(s) between two snapshots · heap after GC +1.2 KB/visit)
  nothing grew by at least one entry per visit

APP MEMORY (Android, dumpsys meminfo (PSS), 2 readings over 3 visit(s)): per visit whole app +2.1 MB · native heap +1.9 MB · graphics +0 KB · bitmaps +0 KB · Java heap +12 KB · JS heap (after GC) +1 KB
  two readings (start and end): rough, the app's memory moves by several MB on its own; `leaktrail run --flow` reads it after every visit
  observed, not proof: caches may still be filling; simulator and emulator numbers differ from phones

NATIVE MEMORY OWNERS: not recorded (Expo Go cannot be recorded: use a debug build (npx expo run:android))
```

### アプリの一時停止 {#pauses-the-app-5}

ヒープスナップショット: ヒープに応じて約 1〜5 秒。

### 対応状況 {#support-5}

| iOS シミュレーター | Android エミュレーター | 実機 | Expo Go | リリースビルド |
|---|---|---|---|---|
| はい | はい。ネイティブメモリの所有者: デバッグビルド、Android 10 以上 | 未テスト | はい（ネイティブメモリの所有者を除く） | いいえ |

### 補足 {#notes-5}

<details><summary>なぜ増加はリークとしてレポートされないのか</summary>

増加は観察であって証拠ではありません。まだ埋まりつつあるキャッシュも同じように見えます。リークとは分けて、「訪問ごとに増える」としてレポートしてください。

</details>

1 回目のスナップショットはサーバーのメモリに保持されるので、サーバーを再起動すると失われます。
