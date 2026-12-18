---
title: 設定
description: leaktrail.config.json ファイルと、leaktrail が読む環境変数。
sidebar:
  order: 5
---

leaktrail は設定なしで動きます。許容したリーク用のプロジェクトファイルが 1 つと、いくつかの環境変数があるだけです。

## `leaktrail.config.json` {#leaktrailconfigjson}

このファイルには**無視リスト**、つまりチームが意図して許容したリークが入っています。全員で共有できるよう、プロジェクトと一緒にコミットしてください。

```json
{
  "ignore": [
    { "signature": "timer:Clock@src/Clock.tsx:12", "reason": "app-wide ticker, by design" },
    { "component": "FeedCache", "reason": "kept on purpose" }
  ]
}
```

| フィールド | 型 | 意味 |
|---|---|---|
| `ignore` | array | 許容したリーク。leaktrail がこのファイルから読む唯一のフィールドです。 |
| `ignore[].signature` | string | このシグネチャ（`type:Component@file:line`）と完全に一致するリークを許容します。 |
| `ignore[].component` | string | `signature` の代わりに、この名前と完全に一致するコンポーネントのリークをすべて許容します。 |
| `ignore[].reason` | string | 許容する理由。`leaktrail ignore` と `leaktrail_ignore` では必須です。 |

**どこから見つけるか。** leaktrail はプロジェクトフォルダー（現在のフォルダー、または `--root` や MCP の `root` 入力）から始め、ファイルが見つかるまで親フォルダーをたどります。見つからなければ、`leaktrail ignore` がプロジェクトフォルダーに作ります。

**どう編集するか。** `leaktrail ignore`、ダッシュボードの **Ignore…** ボタン、MCP ツール `leaktrail_ignore` を使うか、JSON を手で編集します。ルールを消すには、そのエントリーを削除します。

[リークの許容](/ja/guides/accepting-leaks/)を参照してください。

## leaktrail が書き出すほかのファイル {#other-files-leaktrail-writes}

| ファイル | 書き出すもの | 意味 |
|---|---|---|
| `leaktrail-report.json` | ファイル名なしの `--json` を付けた `check`、`run`、`e2e` | レポート。[レポート JSON](/ja/reference/report-json/) を参照。 |
| `leaktrail-growth.json` | ファイル名なしの `--json` を付けた `growth` | 増加チェックの結果。 |
| `.leaktrail/last-report.json` | MCP の `leaktrail_check` | 前回のレポート。`leaktrail_get_leak` が使います。 |
| `.claude/skills/leaktrail/SKILL.md`、`.agents/skills/leaktrail/SKILL.md`、`.mcp.json` | `leaktrail init` | エージェントスキルと MCP の登録。 |

## 環境変数 {#environment-variables}

### 通常の利用 {#for-normal-use}

| 変数 | 読むもの | 意味 |
|---|---|---|
| `LEAKTRAIL_URL` | テスト内クライアント（`e2e-client`） | `leaktrail e2e` のコントロールエンドポイント。`leaktrail e2e` がランナーに設定します（デフォルト `http://127.0.0.1:4420`）。設定されていなければ、クライアントの呼び出しは何もしません。 |
| `LEAKTRAIL_METRO_PORT` | MCP サーバー | 呼び出しに `port` がないときの、MCP ツールのデフォルトの Metro ポート。デフォルトは 8081。 |
| `LEAKTRAIL_CTL_PORT` | Maestro のスクリプト（`maestro-check.js`、`maestro-reset.js`） | `leaktrail e2e` の**コントロール**ポート（デフォルト 4420）。`--ctl-port` を変えたときは `runScript` の `env` で渡します。 |
| `LEAKTRAIL_AUTO_CHECK=0` | ダッシュボード | [auto check](/ja/guides/dashboard/#auto-check) をオフで始めます。 |
| `LEAKTRAIL_MEMORY=0` | ダッシュボード | 10 秒ごとのアプリのメモリの読み取りをしません。 |
| `CI` | `e2e` | 設定されていると、ダッシュボードのページをブラウザーで開きません。 |
| `NO_COLOR` | ターミナル UI、`init` | 色を付けません。 |
| `TERM=dumb` | ターミナル UI | 普通の行で出し、キー操作やアニメーションはありません。 |
| `ANDROID_HOME`、`ANDROID_SDK_ROOT` | ネイティブメモリの所有者 | アプリ自身のライブラリの関数名を解決するための Android NDK（`llvm-symbolizer`）の場所。デフォルトは `~/Library/Android/sdk`。 |
| `WAYLAND_DISPLAY` | ターミナル UI | Linux で、"copy for agent" に `xclip` ではなく `wl-copy` を使います。 |


### leaktrail 自身のデバッグ用 {#for-debugging-leaktrail-itself}

これらは leaktrail の内部の動きを変えます。通常の利用では必要ありません。

| 変数 | 意味 |
|---|---|
| `LEAKTRAIL_NO_WARM` | ダッシュボードが接続直後にソースマップとスクリプトのテキストを読み込みません。その場合は Confirm がこの処理を自分で行います。 |
| `LEAKTRAIL_NO_DEVONLY` | 開発ビルド専用の参照フィルターをオフにします。レポートには "turned off (LEAKTRAIL_NO_DEVONLY)" と表示されます。 |
| `LEAKTRAIL_NO_WORKER` | Confirm の解析をワーカースレッドではなくメインスレッドで実行します。 |
| `LEAKTRAIL_SAVE_INPUTS=<folder>` | 解析器をオフラインで再実行するのに必要なものをすべて保存します。 |
| `LEAKTRAIL_DEBUG_DEVONLY`、`LEAKTRAIL_DEBUG_TOOLPATH`、`LEAKTRAIL_DEBUG_PATHS` | 解析器の追加のデバッグ出力。`LEAKTRAIL_DEBUG_PATHS` はレポートの各リークに `raw` のパスを加えます。 |

## ポート {#ports}

| ポート | デフォルト | 変更方法 |
|---|---|---|
| Metro | 8081 | `--port` |
| ダッシュボード | 4410 | `--ui-port` |
| E2E のコントロールエンドポイント | 4420 | `--ctl-port` |

ダッシュボードとコントロールエンドポイントは `127.0.0.1` でだけ待ち受けます。
