---
title: レポート JSON
description: '`check --json`、`run --json`、`e2e --json` が書き出す JSON レポートの形。'
sidebar:
  order: 2
---

`leaktrail check --json out.json` は完全なレポートを JSON で書き出します。`leaktrail run --json` も同じ形で書き出します。`leaktrail e2e --json` は、チェックが 1 回ならレポートを 1 つ、複数回ならレポートの**配列**を書き出します。

レポートには `"schemaVersion": 1` が入っています。leaktrail は初期リリース（0.1.x）なので、形はまだ変わる可能性があります。

:::note
このページは、現在のコード（`packages/cli/src/lib/analyze.ts`、`core.ts`、`growth.ts`、`memory.ts`、`native-heap.ts`）が組み立てるフィールドを載せています。leaktrail 自身のデバッグだけに使うフィールドは省いています。
:::

## 短い例 {#a-short-example}

以下の値は短くしてあります。README の例のリークに沿っています。`stats` の数値は例のために作ったもので、`path` のステップはアプリによって変わります。

```json
{
  "schemaVersion": 1,
  "leaks": [
    {
      "id": "L1",
      "held": "several",
      "heldOnScreen": 3,
      "closed": 3,
      "screen": "TimerScreen",
      "screens": [{ "screen": "TimerScreen", "held": 3, "closed": 3 }],
      "type": "timer",
      "component": "TimerScreen",
      "componentPath": "App > TimerScreen",
      "instances": 3,
      "visits": 3,
      "grows": true,
      "retainedBytes": 3072,
      "bytesPerVisit": 1024,
      "culprit": {
        "file": "src/TimerScreen.tsx",
        "line": 12,
        "what": "setInterval callback is still scheduled (never cleared)"
      },
      "signature": "timer:TimerScreen@src/TimerScreen.tsx:12",
      "path": [
        { "kind": "closure", "file": "src/TimerScreen.tsx", "line": 12 },
        { "name": "FiberNode" }
      ],
      "hint": "Clear the interval in the effect cleanup (return () => clearInterval(id))."
    }
  ],
  "notLeaks": { "keptByDevTools": [], "reactTransient": [], "devBuildOnly": [], "heldByWorklets": [] },
  "stats": { "snapshotBytes": 48234496, "analyzeMs": 1830, "heapBytes": 22020096, "appPause": { "maxBlockMs": 1450, "blockedMs": 1480 } },
  "flow": { "name": "timer screen", "visits": 3, "visitsKnown": true },
  "ignored": [],
  "configFile": null,
  "app": {
    "platform": "ios",
    "os": "iOS 26.2",
    "reactNative": "0.83.0",
    "device": "iPhone 17",
    "appId": "com.example.app",
    "app": "development build",
    "target": "simulator",
    "label": "iPhone 17 · iOS 26.2 · simulator · development build · RN 0.83.0"
  }
}
```

## トップレベル {#top-level}

| フィールド | 型 | 意味 |
|---|---|---|
| `schemaVersion` | number | `1`。 |
| `leaks` | array | [無視ルール](/ja/guides/accepting-leaks/)を適用した後の、確定したリーク。[Leak](#leak) を参照。 |
| `notLeaks` | object | 閉じた後もメモリに残っているが、アプリのリークではないコンポーネント。[notLeaks](#notleaks) を参照。 |
| `stats` | object | このチェックのサイズと時間。[stats](#stats) を参照。 |
| `flow` | object | `name`（フローの名前、または `"check"`）、`visits`、`visitsKnown`（フローも `--visits` もないときは false）。 |
| `stacks` | object | `--stacks` のときだけ：`recorded`（スタックのあるリーク数）、`of`（全リーク数）、`since`（記録を始めた時点）。 |
| `ignored` | array | `leaktrail.config.json` によって外されたリーク。それぞれ `id`、`signature`、`component`、`type`、`reason`。 |
| `configFile` | string または null | 使われた `leaktrail.config.json` のパス、または null。 |
| `app` | object | 接続したアプリ。[app](#app) を参照。 |
| `growth` | object | 3 回以上の訪問のフローのとき（`run`）だけ。訪問ごとに増えるもの。[growth](#growth) を参照。 |
| `memory` | object | 3 回以上の訪問のフローで、アプリのメモリを読み取れるときだけ。[memory](#memory) を参照。 |
| `nativeHeap` | object | 3 回以上の訪問のフローのときだけ。誰がネイティブメモリを保持しているか。[nativeHeap](#nativeheap) を参照。 |
| `native` | object または null | Android: ヒープダンプから得たネイティブビュー、または `{ "platform": "android", "skipped": "<reason>" }`。iOS では null。 |

## Leak {#leak}

| フィールド | 型 | 意味 |
|---|---|---|
| `id` | string | `L1`、`L2`、… このレポートの中だけで有効です。実行をまたいで同じとは限りません。 |
| `type` | string | `timer`、`subscription`、`event-listener`、`global-reference`、`navigation`、`animation`、`library`、`unknown` のいずれか。[リークの種類](/ja/reference/leak-types/)を参照。 |
| `component` | string | 解放されるべきだったコンポーネント。 |
| `componentPath` | string | React ツリー内の位置。` > ` でつないだもの。 |
| `screen` | string または null | 一緒に閉じた画面（保持されているインスタンスが最も多い画面）。 |
| `screens` | array | 画面ごとの `screen`、`held`、`closed`。 |
| `held` | string | `"several"`: 1 つの画面で、閉じたインスタンスが 2 つ以上保持されている。`"latest-only"`: 2 回以上閉じたが、保持されているのは最後の 1 つだけ。`"single"`: 1 回だけ閉じた。積み上がるかどうかは不明。 |
| `heldOnScreen` | number | その画面で保持されているインスタンスの数。 |
| `closed` | number | その画面で閉じたインスタンスの数。 |
| `instances` | number | 保持されているインスタンスの合計。 |
| `visits` | number | このチェックの訪問回数。 |
| `grows` | boolean | `instances >= visits` かつ `visits > 1` のとき true。訪問ごとに 1 つずつ多く保持されています。 |
| `retainedBytes` | number | リークの参照がなくなれば解放されるメモリ（支配木から計算）。 |
| `bytesPerVisit` | number | `retainedBytes / visits` を丸めたもの。 |
| `culprit` | object | [culprit](#culprit) を参照。 |
| `signature` | string | `type:component@file:line`（行がなければ `:line` なし）。実行やマシンをまたいでも変わりません。 |
| `path` | array | GC ルートからコンポーネントまでの保持パス。各ステップには `kind`（`closure`、`bound`、`scope`、またはヒープノードの種類）と、わかる場合は `name`、`file`、`line`、`via`（エッジの名前）、`module` があります。 |
| `stack` | array | `--stacks` のときだけ：リークしたオブジェクトが作られた場所、内側のフレームから。各フレームに `function`、`file`、`line`、`column`、`kind`（`app`、`lib`、`react`）、ライブラリなら `package` があります。 |
| `hint` | string | 1 行の修正のヒント。 |

### culprit {#culprit}

| フィールド | 型 | 意味 |
|---|---|---|
| `file` | string | 原因箇所のファイル。プロジェクトルートの中にあればルートからの相対パス。グローバルオブジェクトのプロパティなら `(global)`。 |
| `line` | number または null | ソースマップから得た行。 |
| `column` | number | わかる場合は列。 |
| `what` | string | 何が起きたかを言葉で。たとえば `event listener was never removed`。 |
| `library` | string | 原因箇所がアプリのフォルダーの外にあるときのパッケージ名。 |
| `heldBy` | object | アプリの外のコードがあなたのコールバックを保持しているとき: `file`、`line`、`package`、`function`、`variable`。 |

## notLeaks {#notleaks}

| フィールド | 意味 |
|---|---|
| `keptByDevTools` | React DevTools だけが保持しているもの（開発ビルドのみ）。それぞれ `componentPath`、`fibers`。 |
| `reactTransient` | 次のレンダーで解放される React の内部。それぞれ `componentPath`、`fibers`。 |
| `devBuildOnly` | リリースビルドには存在しない参照（Hermes のデバッグスコープ、React の開発用フィールド）だけが保持しているもの。それぞれ `componentPath`、`fibers`、`reason`（`hermes-debug-scope`、`react-dev-field`、`dev-only` のいずれか）、`variable`、`scopeLink`、`field`、`closure`。 |
| `heldByWorklets` | アプリのコードやライブラリが worklet に渡したコールバック（`scheduleOnRN`、`runOnJS`）のうち、worklet ランタイムがまだ保持していて、もう呼ばれないもの。それぞれ `componentPath`、`fibers`、`file`、`line`、`what`。 |

チェックの時点で、閉じたもののうち生きているものがなければ、`devBuildOnly` はありません。

## stats {#stats}

| フィールド | 意味 |
|---|---|
| `snapshotBytes` | ヒープスナップショットのサイズ。スナップショットが不要だったときは 0。 |
| `analyzeMs` | 解析にかかった時間。 |
| `heapBytes` | スナップショットの直前、GC 後の JS ヒープ。 |
| `snapshotMs` | スナップショットの取得と転送にかかった時間。 |
| `appPause` | アプリ内で実測した値: `maxBlockMs`（JS スレッドの最長のブロック）と `blockedMs`（ブロックの合計）。 |
| `settleMs` | 閉じたコンポーネントが落ち着くのを待った時間。 |
| `consoleCleared` | 判定の前にデバッガーのコンソール履歴を消去したかどうか。 |
| `totalMs` | チェック全体の時間。 |
| `phasesMs` | フェーズごとの時間（settle、snapshot、ソースマップ、解析、…）。 |
| `targets` | 判定した閉じたコンポーネントの数。 |
| `devOnly` | 開発ビルド専用フィルターのカウンター。実行できなかったときは `{ "available": false, "reason": "..." }`。 |
| `snapshotRepair` | スナップショットの修復が必要だったかどうか。`ok` でないときは、保持パスが正しくない可能性があります。 |

閉じたもののうち生きているものがなければ、`stats` のフィールドは少なくなります。そのほかの `stats` のフィールドは leaktrail 自身のデバッグ用です。

## app {#app}

| フィールド | 意味 |
|---|---|
| `platform` | `ios` または `android`。 |
| `os` | たとえば `Android 16 (API 36)` や `iOS 26.2`。 |
| `reactNative` | React Native のバージョン、または null。 |
| `device` | デバイス名（エミュレーターでは、adb でわかれば AVD 名）。 |
| `appId` | バンドル ID またはパッケージ名。 |
| `app` | `Expo Go` または `development build`。 |
| `target` | `simulator`、`emulator`、`device`、または null。 |
| `label` | 上のすべてを 1 行にしたもの。 |

## growth {#growth}

3 回以上の訪問のフローのときにあります。`leaktrail growth --json` は、同じ `growth` の部分に `memory`、`nativeHeap`、`visits`、`visitsGiven` を加えたオブジェクトを書き出します。

| フィールド | 意味 |
|---|---|
| `steps` | 2 回のスナップショットの間の訪問回数。 |
| `heapGrowthPerVisit` | GC 後の JS ヒープの、訪問ごとのバイト数、または null。 |
| `grows` | 訪問ごとに少なくとも 1 エントリずつ増えたもの。それぞれ `holder`、`kind`、`module`、`entriesBefore`、`entriesAfter`、`perVisit`、`bytesPerVisit`、`newObjects`、`newBytes`、`sample`、`wasEmpty`、`closedComponents`、`nativeObjects`（背後にネイティブメモリを持つ新しい JSI オブジェクト。Skia の画像など。`newBytes` が数えるのはその JS 側だけです）、`path`。 |
| `devOnly` | 同じものを、開発ビルドにだけ存在する保持元について。`devOnly` はそのツールの名前を挙げます。 |
| `workletHeld` | あるときだけ：ネイティブコード側の増加のうち、worklet が保持するコールバックだけからなるもの。リークチェックが `notLeaks.heldByWorklets` に挙げるのと同じコールバックです。直すべき増加ではありません。各項目には関数が作られた場所 `fns` もあります。 |

## memory {#memory}

| フィールド | 意味 |
|---|---|
| `platform` | `android` または `ios`。 |
| `source` | `dumpsys meminfo (PSS)` または `footprint (dirty memory)`。 |
| `visits` | 読み取りの回数。 |
| `samples` | KB 単位の読み取り値: `totalKB`、`nativeKB`、`graphicsKB`、`javaKB`、`codeKB`、`bitmapsKB`、`jsKB` と、時刻 `at`。プラットフォームが提供しない種類は null。 |
| `perVisitKB` | 種類ごとの訪問あたりの変化。 |
| `grows` | 毎回の訪問の後に増えた種類。 |
| `rough` | 読み取りが 2 回だけだったとき（`growth`、MCP の増加チェックツール）は true。 |

## nativeHeap {#nativeheap}

次のいずれかです。

- `{ "skipped": "<reason>" }`: 記録しなかった。理由付き。
- Android: `visits`、`source`、`groups`（所有者。それぞれ `kind`、`label`、`perVisit`、`bytes`、`owner`、`site`、`stack`）、`devOnly`、`emulatorOnly`、`heldBytes`、`allocatedBytes`、`samplingBytes`、`symbols`。
- iOS シミュレーター（`--ios-classes`）: `platform: "ios"`、`visits`、`classes`（それぞれ `cls`、`type`、`binary`、`countBefore`、`countAfter`、`perVisitCount`、`perVisit`）、`scanMs`、`raw`。

## ベースラインとして使う {#using-it-as-a-baseline}

`--fail-on-new --baseline old.json` は、ベースラインから `leaks[].signature` を読みます。`--json` で書き出した単一のレポートはベースラインとして使えます。

:::caution
複数のチェックを含む `e2e` のファイルは配列です。現在のコードはベースラインのトップレベルからしか `leaks` を読まないので、そうしたファイルでは、すべてのリークが新しいものとして扱われます。ベースラインには 1 回のチェックのレポートを使ってください。
:::

[ベースライン](/ja/e2e/overview/#baselines)を参照してください。
