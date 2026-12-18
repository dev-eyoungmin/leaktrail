---
title: リークを受け入れる
description: 意図したリークを理由とともに leaktrail.config.json に記録し、そのファイルをチームで共有します。
sidebar:
  order: 8
---

メモリに残ることが意図されているオブジェクトもあります。アプリ全体のキャッシュ、シングルトンの画面、アプリが動いている間ずっと動くティッカーなどです。こうしたリークは理由を添えて**受け入れる**ことができます。すると leaktrail はそれをリークとして報告しなくなり、代わりに **ignored**（無視）として一覧に出します。

## シグネチャ {#signatures}

すべてのリークには**シグネチャ**があります。

```
type:Component@file:line
```

例:

```
timer:TimerScreen@src/TimerScreen.tsx:12
subscription:Feed@src/feed/cache.ts:18
```

- `type` は[リークの種類](/ja/reference/leak-types/)です。
- `Component` は解放されるべきだったコンポーネントです。
- `file:line` はソースマップから得た原因箇所です。グローバル変数の場合、ファイルは `(global)` で、行番号はありません。

シグネチャは、実行、マシン、リークの id（`L1`、`L2`、…）に左右されません。原因箇所の行が移動すると変わります。

シグネチャは次の場所で確認できます。

- テキストレポートの `id` 行
- ダッシュボードのリークのページ
- JSON レポートの `leaks[].signature`
- MCP ツールの応答

## リークを受け入れる {#accept-a-leak}

### コマンドラインから {#from-the-command-line}

```sh
leaktrail ignore "subscription:Feed@src/feed/cache.ts:18" --reason "feed cache is kept on purpose"
```

- `--reason` は必須です。指定しないと `give the reason this leak is accepted` と表示されます。
- シグネチャの代わりに、1 つのコンポーネントのすべてのリークを受け入れることもできます: `leaktrail ignore --component Feed --reason "..."`。
- `--root <folder>` で、ファイルを探す場所を選びます。

### ダッシュボードから {#from-the-dashboard}

リークを開いて **Ignore…** を押します。なぜ意図したものなのかを入力します。内容は `leaktrail.config.json` に保存され、次回以降のチェックから除外されます。

### エージェントから {#from-an-agent}

MCP ツール `leaktrail_ignore` は `signature` と `reason` を受け取ります。これは、**人**が受け入れると決めたリークを、その人の理由とともに記録するためのものです。エージェントがチェックを通すためにこれを使ってはいけません。

## ファイル {#the-file}

```json
{
  "ignore": [
    { "signature": "subscription:Feed@src/feed/cache.ts:18", "reason": "feed cache is kept on purpose" },
    { "component": "AppTicker", "reason": "app-wide ticker, by design" }
  ]
}
```

各エントリーには次のフィールドがあります。

| フィールド | 意味 |
|---|---|
| `signature` | このシグネチャと完全に一致するリークを受け入れます。 |
| `component` | または、この名前と完全に一致するコンポーネントのすべてのリークを受け入れます。 |
| `reason` | 受け入れる理由。 |

### leaktrail がファイルを探す場所 {#where-leaktrail-looks-for-it}

leaktrail はプロジェクトのフォルダー（カレントフォルダー、または `--root`）で `leaktrail.config.json` を探し、次に親フォルダーを順に最上位まで探します。見つからなければ、`leaktrail ignore` がプロジェクトのフォルダーに作成します。

### チームで共有する {#share-it-with-the-team}

`leaktrail.config.json` をリポジトリにコミットします。そうすれば、全員と CI が同じルールを使います。

ルールを削除するには、ファイルからそのエントリーを消します。

## 無視したリークの報告のされ方 {#how-ignored-leaks-are-reported}

無視したリークはリークの一覧から外されます。

- テキストレポートでは、理由とともに `IGNORED (N, leaktrail.config.json)` の下に表示されます。
- JSON レポートでは `ignored` に一覧され、`configFile` に使われたファイルが示されます。
- 終了コードには影響しません。

## 無視ルールとベースラインのどちらを使うか {#ignore-rules-or-baselines}

| | 無視ルール | ベースライン |
|---|---|---|
| 目的 | 意図したリーク | まだ直していない既知のリーク |
| 理由を持つ | はい | いいえ |
| レポートでの表示 | 「ignored」として | リークとして。ただし新しいリークとしては数えない |
| 使うもの | すべてのコマンド | `--fail-on-new --baseline` |

[ベースライン](/ja/e2e/overview/#baselines)を参照してください。
