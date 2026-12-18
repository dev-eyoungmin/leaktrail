---
title: 概要
description: E2E ランナー（Maestro、Detox、e2e.com、Appium、任意のコマンド）を leaktrail で包んで実行し、テスト内から呼び出し、新しいリークで CI を失敗させます。
sidebar:
  order: 1
---

leaktrail は、E2E テストがアプリを操作している間アプリを監視し、アプリが動いている間にリークを判定できます。特定のランナーには縛られません。テストコマンドを包み、テストは HTTP で leaktrail と通信します。

| ランナー | ページ | leaktrail と一緒に実行したか |
|---|---|---|
| [Maestro](https://docs.maestro.dev/) | [Maestro](/ja/e2e/maestro/) | **はい**: Maestro 2.10.0、Android エミュレーター（2026-12-16）と iOS シミュレーター（2026-12-17） |
| [Detox](https://wix.github.io/Detox/) | [Detox](/ja/e2e/detox/) | **はい**: Detox 20.51.4 + Jest 29、Android エミュレーター（2026-12-16）と iOS シミュレーター（2026-12-17） |
| [e2e.com](https://e2e.com/docs) | [e2e.com](/ja/e2e/e2e-com/) | **はい**: e2e 0.26.1 + @e2e-dev/mobile 0.13.1、Android エミュレーター（2026-12-16）と iOS シミュレーター（2026-12-17） |
| [Appium](https://appium.io/docs/en/latest/)、[WebdriverIO](https://webdriver.io/docs/gettingstarted)、独自のスクリプト | [その他のランナー](/ja/e2e/other-runners/) | いいえ。同じ HTTP 呼び出しを使うことになります |

どの実行でも、問題のない画面はテストに合格し、タイマーがリークする画面はリークとその行を示してテストに失敗しました。実行には、リポジトリのテストアプリ（Metro 上の開発ビルド）を使い、Android エミュレーターと iOS シミュレーターで実行しました。

E2E で leaktrail を使う方法は 2 つあります。

| 方法 | 使う場面 |
|---|---|
| [`leaktrail e2e -- <command>`](#leaktrail-e2e) | すでに E2E テストがある場合。leaktrail がコマンドを包みます。 |
| [`leaktrail run --flow flow.json`](/ja/e2e/scripted-flows/) | ランナーがない場合。leaktrail が小さな JSON のフローでアプリを自分で操作します。 |

どちらも、leaktrail と同じコンピューター上の、Metro で動く開発ビルドが必要です。

## `leaktrail e2e` {#leaktrail-e2e}

既存のコマンドを包みます。`--` より後ろはすべてランナーのコマンドです。

```sh
cd my-app        # your app's project folder
leaktrail e2e --visits 3 -- maestro test .maestro/
leaktrail e2e -- npx detox test -c android.emu.debug
```

何が起こるか:

1. leaktrail はアプリにアタッチし、実行の間ずっとアタッチしたままにします。ランナーがアプリを再起動またはリロードすると、leaktrail はランタイムを入れ直します。
2. **テストの実行中に GC を強制することも、スナップショットを取ることもありません。** テストがアプリを操作している間、アプリは一時停止しません。
3. 判定（GC 1 回 + ヒープスナップショット。`leaktrail check` と同じ）は次のときに実行されます。
   - テスト内から、テストが求めたとき（[コントロールエンドポイント](#from-inside-a-test)を参照）
   - またはコマンドの終了後に 1 回、アプリがまだ動いている場合

:::caution[アプリのフォルダーから実行する]
leaktrail は、カレントフォルダー（または `--root`）を使って、あなたのコードとライブラリを区別します。別のフォルダーから起動すると、あなた自身のファイルにあるリークが「no code of your app is on the path」付きの `library` として報告されます。最初の Maestro の実行では、フローのフォルダーから起動したためにこれが起こりました。アプリのフォルダーから起動すると、同じリークが正しい理由付きの `timer` として報告されました。
:::

:::caution[ランナーがアプリを閉じる前にチェックする]
多くのランナーは最後にアプリを閉じます。実行後にアプリがなくなっていると、チェックは実行できません。ランナーがアプリを閉じる前に、テスト内からチェックを呼び出してください。
:::

### オプション {#options}

| オプション | デフォルト | 意味 |
|---|---|---|
| `--visits N` | — | テストが画面を開いて閉じた回数。「訪問あたり」の数値に使います。 |
| `--json [file]` | ファイルを指定しない場合は `leaktrail-report.json` | レポートを書き出します。チェックが 1 回ならレポートのオブジェクト 1 つ、複数回ならレポートの配列です。 |
| `--fail-on-new --baseline old.json` | — | シグネチャがベースラインにないリークがあるときだけ失敗します。[ベースライン](#baselines)を参照してください。 |
| `--no-native` | — | Android デバッグビルド: ネイティブのヒープダンプを省略します。 |
| `--no-final-check` | — | コマンドの終了後にチェックしません。 |
| `--ctl-port 4420` | `4420` | テスト内チェック用のコントロールエンドポイントのポート。 |
| `--ui-port 4410` | `4410` | ライブのダッシュボードのポート。 |
| `--no-open` | — | ブラウザでダッシュボードを開きません。 |
| `--no-ui` | — | ヘッドレスで実行します。ダッシュボードはありません。 |
| `--root <folder>` | カレントフォルダー | アプリのプロジェクトのフォルダー。上の注意を参照してください。 |
| `--port`、`--device`、`--serial`、`--udid` | `8081` | どの Metro のどのアプリか。 |

`CI` 環境変数が設定されているか `--no-open` を渡さない限り、実行中にライブのダッシュボードが開きます。`--no-ui` では、ダッシュボード自体が動きません。

### 終了コード {#exit-codes}

| コード | 意味 |
|---|---|
| ランナーのコード | ランナーが失敗しました。ランナーの終了コードが優先されます。 |
| `1` | ランナーは成功し、leaktrail がリーク（`--fail-on-new` の場合は新しいリーク）を見つけました。 |
| `0` | ランナーは成功し、リーク（または新しいリーク）は見つかりませんでした。 |
| `127` | ランナーのコマンドを起動できませんでした。 |
| `2` | leaktrail 自体が失敗しました（たとえば、コントロールポートがすでに使われていた）。 |

### テスト内から {#from-inside-a-test}

ランナーには環境変数 `LEAKTRAIL_URL`（デフォルトは `http://127.0.0.1:4420`）が渡されます。テストはこれを呼び出して、適切なタイミング、たとえばランナーがアプリを閉じる前に判定できます。

コントロールエンドポイントには 3 つのルートがあります。

| ルート | 内容 |
|---|---|
| `POST $LEAKTRAIL_URL/check` | 今すぐ判定します。ボディ: `{ "name": "...", "visits": 3 }`。スナップショットのためにアプリを一時停止させます。 |
| `POST $LEAKTRAIL_URL/reset` | この時点より前に閉じたコンポーネントを忘れ、次のチェックがこのテストだけを対象にするようにします。一時停止はありません。 |
| `GET $LEAKTRAIL_URL/status` | `{ attached, app, dashboard }`。 |

### テスト内クライアント（Node のランナー） {#the-in-test-client-node-runners}

テスト内クライアントを使います。テストが `leaktrail e2e` の下で動いていない場合、どの呼び出しも何もしないので、テストは leaktrail なしでもそのまま動きます。

```js
const { leaktrailCheck, leaktrailReset } = require('leaktrail/e2e-client');

beforeAll(() => leaktrailReset());                                   // forget screens from earlier tests
afterAll(() => leaktrailCheck({ name: 'chat flow', visits: 3 }));    // throws on leaks
```

`leaktrailCheck(options)`:

| オプション | デフォルト | 意味 |
|---|---|---|
| `name` | — | レポート内でのこのチェックの名前。 |
| `visits` | — | テストが行った訪問の回数。 |
| `fail` | `true` | リーク（または新しいリーク）が見つかったときにエラーを投げます。結果だけを受け取るには `false` にします。 |
| `timeoutMs` | `120000` | この時間が過ぎたらあきらめます。 |
| `url` | `LEAKTRAIL_URL` | コントロールエンドポイント。 |

戻り値は `{ ok, againstBaseline, leaks, notLeaks, native, text }` です。各リークには `id`、`component`、`type`、`retainedBytes`、`held`、`closed`、`culprit`、`signature`、`isNew` があります。`leaktrail e2e` の外では `{ skipped: true, reason }` を返します。

`leaktrailReset({ name })` は `{ ok }` を返し、`leaktrail e2e` の外では `{ skipped: true }` を返します。省略可能な `name` は、ダッシュボードに「start of <name>」として表示されます。ES モジュールでも `leaktrail/e2e-client` から `import` できます。

Maestro では、代わりに [Maestro のページ](/ja/e2e/maestro/)にある 2 つのスクリプトを使ってください。

## ベースライン {#baselines}

ベースラインを使うと、既知のリークではなく**新しい**リークがあるときだけ CI を失敗させられます。

1. レポートをベースラインとして保存します。
   ```sh
   leaktrail e2e --json leaktrail-baseline.json -- maestro test flows/
   ```
2. 以降の実行はそれと比較します。
   ```sh
   leaktrail e2e --fail-on-new --baseline leaktrail-baseline.json -- maestro test flows/
   ```

リークは**シグネチャ**で照合されます。たとえば `timer:TimerScreen@src/TimerScreen.tsx:12` です。シグネチャは `type:Component@file:line` の形です。原因箇所の行が移動しない限り、実行やマシンが変わっても同じです。

- ベースラインのファイルが存在しない場合、すべてのリークが新しいものとして数えられます。
- ベースラインには、**1 回**のチェックのレポートを使ってください。`e2e` が複数回チェックした場合、その `--json` ファイルは配列になり、現在のコードはその中にリークを見つけられないため、すべてのリークが新しいものとして数えられます。
- `leaktrail check` と `leaktrail run` も同じ 2 つのフラグを受け取ります。

意図して受け入れるリークには、[無視ルール](/ja/guides/accepting-leaks/)を使うほうがよいでしょう。理由を持ち、チームで共有できます。
