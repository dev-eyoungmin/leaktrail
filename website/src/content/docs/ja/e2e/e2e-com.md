---
title: e2e.com
description: e2e.com のデバイステストを leaktrail の下で実行し、leaktrailCheck() でリークを判定します。実際の Android での実行の設定と結果も紹介します。
sidebar:
  order: 4
---

**leaktrail と一緒に実行したか:** はい。2026-12-16（e2e 0.26.1 + @e2e-dev/mobile 0.13.1、Android エミュレーター）と 2026-12-17（iOS シミュレーター、iPhone 18 Pro、iOS 27.0）に、リポジトリのテストアプリの開発ビルドで実行しました。テストは完全一致のロケーターだけを使ったので、モデルもログインも不要でした。

**e2e.com の公式ドキュメント:**
- [Introduction](https://e2e.com/docs) と [Quickstart](https://e2e.com/docs/quickstart)
- [Mobile](https://e2e.com/docs/mobile): iOS シミュレーター、Android エミュレーター、Expo の開発ビルド
- [Core concepts](https://e2e.com/docs/core-concepts): エージェントのステップと完全一致のロケーター（モデルの呼び出しなし）の違い
- [`test` リファレンス](https://e2e.com/docs/reference/test)（フック）と [`e2e.config.ts` リファレンス](https://e2e.com/docs/reference/config)

## テストを leaktrail の下で実行する {#run-your-tests-under-leaktrail}

アプリのプロジェクトのフォルダーで実行します。

```sh
leaktrail e2e -- npx e2e run
```

e2e.com のプロジェクトが別のフォルダーにある場合は、そこで実行し、`--root` で leaktrail にアプリの場所を伝えます。

```sh
leaktrail e2e --root ../my-app -- npx e2e run
```

## テストから判定する {#judge-from-the-test}

e2e.com のテストは Node のコードなので、Detox と同じヘルパーが使えます。

```ts
import { expect, test } from 'e2e';
import { leaktrailCheck, leaktrailReset } from 'leaktrail/e2e-client';

test('timer screen', async ({ screen }) => {
  await leaktrailReset();
  for (let i = 0; i < 3; i++) {
    await screen.getByText('timer', { exact: true }).first().tap();
    await expect(screen.getByText('Timer leak', { exact: true })).toBeVisible();
    await screen.getByText('home', { exact: true }).first().tap();
  }
  await leaktrailCheck({ name: 'timer screen', visits: 3 });   // throws on leaks
});
```

アプリは直前のテストが終えた状態のまま残るので、単独で判定したいテストでは、それぞれの最初に `leaktrailReset()` を呼び出してください。

## 実際の実行で出力された内容 {#what-a-real-run-printed}

例はリポジトリの `examples/e2e/e2e-com/` にあります（`e2e.config.ts`、`tests/leaks.e2e.ts`）。そのフォルダーから `--root ../../../spike0/app` を付けて実行しました。

| 実行 | 結果 |
|---|---|
| `npx e2e run` 単体 | 2 件合格。ヘルパーは何もしませんでした。終了コード 0、17 秒。 |
| `leaktrail e2e` の下 | 「clean screen」は合格。「timer screen」はタイマーのリークで失敗。終了コード 1、約 28 秒。2 回中 2 回で同じ結果でした。 |
| `leaktrail e2e` の下、iOS シミュレーター（2026-12-17、`npx e2e run --target ios`） | 同じ結果。終了コード 1。デバイスエンジンの準備に 42 秒かかった後、テストに 22 秒かかりました。実行は 1 回。 |

```text
   ✓ |android| tests/leaks.e2e.ts > clean screen 8.78s
[leaktrail]   L1  TickerBadge   timer   3.0 KB  (1013 B/visit)  3/3 visits — grows every visit
[leaktrail]       culprit  App.tsx:10 — setInterval callback is still scheduled (never cleared)
   × |android| tests/leaks.e2e.ts > timer screen 7.45s
     → leaktrail: 1 leak(s) — TickerBadge (timer) held by App.tsx:10
      Tests  1 failed | 1 passed (2)
[leaktrail] E2E command failed (exit 1), including a leaktrail check called from the test
```

使った設定:

```ts
import type { E2EConfig } from 'e2e';
import { mobile } from '@e2e-dev/mobile';

export default {
  targets: [{ name: 'android', engine: mobile({ platform: 'android', device: 'emulator-5554' }), app: { bundleId: 'dev.leaktrail.spike0' } }],
  workers: 1,
} satisfies E2EConfig;
```

## 注意点 {#notes}

- Metro から配信される開発ビルドを使ってください。e2e.com の [Expo development builds](https://e2e.com/docs/mobile) のセクションに、`app.command` で開発サーバーを起動する方法があります。リリースビルド（たとえば `e2e init --ci` で作る CI パイプラインがビルドするもの）は leaktrail では読めません。
- ホスト型のデバイス（Limrun、BrowserStack など）からは、あなたのコンピューター上の Metro に届かないため、leaktrail はアタッチできません。
- ワーカーが複数ある場合、各チェックは 1 つのアプリを判定します。私たちは 1 台のエミュレーターで 1 つのワーカーを実行しました。
