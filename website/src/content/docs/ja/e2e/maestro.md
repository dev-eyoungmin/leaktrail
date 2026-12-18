---
title: Maestro
description: Maestro のフローを leaktrail の下で実行し、runScript でフロー内からリークを判定します。実際の実行で出力された内容も紹介します。
sidebar:
  order: 2
---

**leaktrail と一緒に実行したか:** はい。2026-12-16（Maestro 2.10.0、Android エミュレーター）と 2026-12-17（iOS シミュレーター、iPhone 18 Pro、iOS 27.0）に、リポジトリのテストアプリの開発ビルドで実行しました。

**Maestro の公式ドキュメント:**
- [Maestro のドキュメント](https://docs.maestro.dev/)と[クイックスタート](https://docs.maestro.dev/get-started/quickstart)（インストール）
- [`runScript`](https://docs.maestro.dev/reference/commands-available/runscript): 以下の leaktrail のスクリプトを実行します
- [HTTP リクエストを送る](https://docs.maestro.dev/maestro-flows/javascript/make-http-requests): スクリプトが使う `http.post`
- [`launchApp`](https://docs.maestro.dev/reference/commands-available/launchapp): `stopApp` / `clearState` でアプリを再起動します

## フローを leaktrail の下で実行する {#run-your-flows-under-leaktrail}

アプリのプロジェクトのフォルダーで実行します。

```sh
leaktrail e2e --visits 3 -- maestro test .maestro/
```

ほかに何もしなければ、leaktrail は Maestro の終了後に 1 回、アプリがまだ動いている場合に判定します。

## フロー内で判定する {#judge-inside-the-flow}

Maestro の JavaScript はあなたのコンピューター上で動くので、`127.0.0.1` で leaktrail に届きます。leaktrail には 2 つのスクリプトが付属しています。

| スクリプト | 内容 | アプリを一時停止させるか |
|---|---|---|
| `node_modules/leaktrail/e2e/maestro-reset.js` | この時点より前に閉じた画面を忘れます。動いているアプリを使い回すフローの最初に置きます。`env` で省略可能な `NAME` を指定すると、ダッシュボード上のラベルになります。 | いいえ |
| `node_modules/leaktrail/e2e/maestro-check.js` | 今すぐ判定します。リークが見つかるとステップが失敗します。 | はい: GC 1 回 + ヒープスナップショット |

```yaml
appId: com.example.app
---
- launchApp
- runScript: ../node_modules/leaktrail/e2e/maestro-reset.js
- repeat:
    times: 3
    commands:
      - tapOn: "Chat"
      - back
- runScript:
    file: ../node_modules/leaktrail/e2e/maestro-check.js
    env:
      NAME: chat flow
      VISITS: 3
```

- `runScript` のパスは、フローファイルからの相対パスです。上のパスは、プロジェクトの `.maestro/` フォルダーにあるフローの場合です。
- `NAME` はレポート内でのチェックの名前です。`VISITS` はフローが画面を開いた回数です。
- `--ctl-port` を変更した場合は、`env` で `LEAKTRAIL_CTL_PORT` も渡します。
- スクリプトは結果を `output.leaktrail` に入れるので、後のステップで読めます。
- その後にアプリが閉じられる場合は、`stopApp` や `clearState` を伴う `launchApp` の**前**、またはフローの終わりの前にチェックを置いてください。

## 実際の実行で出力された内容 {#what-a-real-run-printed}

テストアプリに対する 3 つのフローです。リポジトリの `examples/e2e/maestro/` にあり、アプリのフォルダーから実行しました。

| フロー | 内容 | 結果 |
|---|---|---|
| `timer-leak.yaml` | タイマー画面を 3 回開き、その後 `maestro-check.js` | ステップはタイマーのリークで失敗しました。終了コード 1、全体で 40 秒。 |
| `clean.yaml` | `maestro-reset.js`、問題のない画面を 3 回、その後 `maestro-check.js` | 合格: GC の後に保持されている閉じたものはありませんでした。終了コード 0。 |
| iOS シミュレーターでの `timer-leak.yaml`、`clean.yaml`（2026-12-17） | 同じフローを `maestro --device <udid> test …` で実行 | 同じ結果: タイマーのリークで終了コード 1、問題のない画面で終了コード 0。 |
| `relaunch.yaml` | `launchApp: stopApp: true`、リスナー画面を 2 回、フロー内にチェックなし | 再起動後に leaktrail がアタッチし直しました。実行後のチェックでリスナーのリーク（`AppStateBadge`、`App.tsx:66`）が見つかりました。終了コード 1。 |

`timer-leak.yaml` の失敗したステップ:

```text
Run ../../examples/e2e/maestro/timer-leak.yaml...
[leaktrail] LEAKS (1)
[leaktrail]   L1  TickerBadge   timer   3.9 KB  (1.3 KB/visit)  3/3 visits — grows every visit
[leaktrail]       culprit  App.tsx:10 — setInterval callback is still scheduled (never cleared)
maestro.js.JsEvaluationException: leaktrail: TickerBadge (timer) held by App.tsx:10
[leaktrail] 1 leak(s): TickerBadge
```

<details>
<summary>最初の実行で、同じリークが「library」と表示されたのはなぜですか？</summary>

最初の実行は、アプリのフォルダーではなく `examples/e2e/maestro/` から起動していました。そのため leaktrail は `app/App.tsx` がアプリ自身のファイルだと判断できず、「no code of your app is on the path」付きの `library` として報告しました。アプリのフォルダーから（または `--root <app folder>` を付けて）実行すると、種類と理由は正しく出ました。[アプリのフォルダーから実行する](/ja/e2e/overview/#leaktrail-e2e)を参照してください。

</details>

## 注意点 {#notes}

- Metro 上の開発ビルドのみで、シミュレーター、エミュレーター、または `adb reverse` を使った USB デバイスで動きます。Maestro Cloud やほかのデバイスファームからは、あなたのコンピューター上の Metro に届きません。
- チェックのたびに、ヒープスナップショットのためにアプリの JS スレッドが一時停止します。Android デバッグビルドでは、ネイティブのヒープダンプもアプリ全体を約 1〜2 秒一時停止させます。`--no-native` で省略できます。[コスト](/ja/concepts/cost/)を参照してください。
