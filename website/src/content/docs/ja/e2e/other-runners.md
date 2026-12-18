---
title: ほかのランナー
description: Appium、WebdriverIO、Jest、自作のスクリプト。コマンドを leaktrail e2e で包み、コントロールエンドポイントを呼びます。
sidebar:
  order: 5
---

**leaktrail と組み合わせて実行したか:** いいえ。Appium と WebdriverIO は leaktrail と組み合わせて実行していません。これらは Maestro のスクリプトや Node のヘルパーと同じ 2 つの HTTP 呼び出しを使い、そちらは実行済みです（[Maestro](/ja/e2e/maestro/)、[Detox](/ja/e2e/detox/)、[e2e.com](/ja/e2e/e2e-com/) を参照）。

**公式ドキュメント:**
- [Appium](https://appium.io/docs/en/latest/) とその [Quickstart](https://appium.io/docs/en/latest/quickstart/)
- [WebdriverIO](https://webdriver.io/docs/gettingstarted) とその[設定ファイル](https://webdriver.io/docs/configurationfile)（`after` などのフック）
- [Jest のセットアップとティアダウン](https://jestjs.io/docs/setup-teardown)（`beforeAll`、`afterAll`）

## コマンドを包む {#wrap-the-command}

```sh
leaktrail e2e -- npx wdio run wdio.conf.js
leaktrail e2e -- ./scripts/my-e2e.sh
```

アプリのプロジェクトフォルダーから実行するか、`--root <app folder>` を渡します。

## コントロールエンドポイントを呼ぶ {#call-the-control-endpoint}

コマンドには `LEAKTRAIL_URL`（デフォルトは `http://127.0.0.1:4420`）が渡されます。

**Node から**（WebdriverIO、Jest、自作のスクリプト）は、ヘルパーを使います。

```js
const { leaktrailCheck, leaktrailReset } = require('leaktrail/e2e-client');

await leaktrailReset();                                   // start of a test
// ... drive the app ...
await leaktrailCheck({ name: 'checkout', visits: 3 });    // throws on leaks
```

**それ以外から**は、HTTP のルートを呼びます。

```sh
curl -s -X POST "$LEAKTRAIL_URL/reset"
curl -s -X POST "$LEAKTRAIL_URL/check" -H 'content-type: application/json' -d '{"name":"checkout","visits":3}'
curl -s "$LEAKTRAIL_URL/status"
```

`/check` は `{ "ok": false, "leaks": [...], "text": "..." }` を返します。`ok` が `false` ならテストを失敗させてください。ルートは[概要](/ja/e2e/overview/#from-inside-a-test)にあります。

## 補足 {#notes}

- アプリは、このコンピューター上の Metro につながった開発ビルドである必要があります。シミュレーター、エミュレーター、または `adb reverse` を使う USB 接続のデバイスです。デバイスクラウドからはここの Metro に届きません。
- ランナーがアプリを閉じる前にチェックを呼んでください。
