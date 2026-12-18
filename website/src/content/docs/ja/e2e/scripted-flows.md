---
title: スクリプト化したフロー（ランナーなし）
description: leaktrail run --flow は小さな JSON のフローでアプリを操作し、その後にチェックします。E2E ランナーのないプロジェクト向けです。
sidebar:
  order: 6
---


`leaktrail run` はフローを N 回実行してからチェックします。GC を強制し、ヒープスナップショットを取るので、**テスト用インスタンス**で実行します。

```sh
leaktrail run --flow examples/timer.flow.json --visits 3
```

## フローファイル {#the-flow-file}

```json
{
  "name": "timer screen",
  "visits": 3,
  "setup": [{ "eval": "__spike_nav('home')", "wait": 300 }],
  "visit": [
    { "eval": "__spike_nav('timer')", "wait": 400 },
    { "eval": "__spike_nav('home')", "wait": 300 }
  ]
}
```

| フィールド | 意味 |
|---|---|
| `name` | レポートに使う名前。デフォルト: ファイル名。 |
| `visits` | `visit` を実行する回数。`--visits` で上書きできます。デフォルト: 3。 |
| `setup` | 訪問の前に 1 回だけ実行するステップ。省略可。 |
| `visit` | 1 回の訪問のステップ。画面を開き、それから離れます。 |
| ステップの `eval` | デバッガー経由で**アプリの中で**評価される JavaScript の式。 |
| ステップの `wait` | ステップの後に待つミリ秒数。 |

:::note[注記]
サンプルのフローは `__spike_nav(...)` を呼んでいます。これはリポジトリのテストアプリが `globalThis` に置いている関数です。あなたのアプリには、JavaScript から操作するための独自の手段が必要です。それがなければ、代わりに E2E ランナーと `leaktrail e2e` を使ってください。
:::

## 実行で何が起きるか {#what-a-run-does}

1. `setup` を実行し、それまでに閉じたものをすべて忘れます。
2. `visit` を N 回実行します。
3. **3 回以上の訪問**では、[訪問ごとに増えるもの](/ja/guides/growth-and-app-memory/)と、各訪問の後のアプリのメモリもチェックします。訪問 1 の後に 1 回目のヒープスナップショットを取ります（約 1 秒増えます）。Android のデバッグビルドでは、[誰がネイティブメモリを保持しているか](/ja/guides/native-memory/)も記録します。`--no-growth` と `--no-native-heap` でこれらをオフにできます。
4. 閉じたコンポーネントが落ち着くまで待ち（最大 3 秒）、GC を実行し、ヒープスナップショットを取ってレポートを表示します。

終了コード: リーク（`--fail-on-new` なら新しいリーク）が見つかれば 1、なければ 0。leaktrail 自身が失敗したときは 2。
