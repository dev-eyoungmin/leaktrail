---
title: 開発
description: リポジトリの構成、テストと型チェックの実行方法、アプリ内ランタイムの再ビルド方法。
sidebar:
  order: 1
---

このページは、leaktrail 自体の開発に携わる人向けです。

## リポジトリの構成 {#repository-layout}

```
packages/cli        CLI, analyzer, dashboard (ui/index.html + src/ui/app.ts), MCP server, E2E helpers
packages/runtime    the in-app runtime (TypeScript → dist/inject.js, sent over the debugger)
packages/native-ios iOS simulator dylib for native views
skills/leaktrail    agent skill written by `leaktrail init`
```

`packages/cli` の中身:

| パス | 内容 |
|---|---|
| `src/bin/leaktrail.ts` | CLI のエントリーポイントと引数の解析。 |
| `src/lib/` | それ以外のすべて: Metro/CDP 接続、アナライザー、増加チェック、アプリメモリ、ネイティブ向けツール、ダッシュボードのサーバー、ターミナル UI、MCP サーバー、E2E ラッパー。 |
| `ui/` | ダッシュボードのページ（`index.html`、`src/ui/app.ts`）。 |
| `e2e-client.cjs`、`src/e2e-client.ts`、`e2e/` | テスト内からチェックするためのヘルパー（Jest、Detox、Maestro）。 |
| `test/` | テスト（デバイス不要）。 |

## セットアップ {#set-up}

```sh
npm install          # at the repo root: react + react-test-renderer for the runtime tests
```

CLI 自身の依存関係のために、`packages/cli` でも `npm install` を実行します。[インストール](/ja/getting-started/install/)を参照してください。

## テストを実行する {#run-the-tests}

```sh
npm test             # node --test, no device needed (about 20 s)
```

テストはデバイスを使いません。

| ファイル | 対象 |
|---|---|
| `packages/cli/test/analyze.test.ts` | Hermes の形式で組み立てたヒープスナップショット（`test/helpers/heap.ts`）に対するアナライザー: リークではないもの（プローブだけ、React DevTools、弱参照）、ソースマップから得た `file:line` 付きの timer / モジュール変数 / library のリーク、ライブラリが worklet に渡したコールバック（もう呼ばれていなければリークではなく、まだ呼ばれていれば `animation` のリーク）、訪問を通じた増加、マーカーがない場合 |
| `packages/cli/test/snapshot.test.ts` | 任意のチャンクサイズでの `JSON.parse` と比べたストリーミングのスナップショットパーサー、途中で切れた転送、はみ出した Hermes のエッジの修復 |
| `packages/cli/test/config.test.ts` | シグネチャ、`leaktrail.config.json` の探索、無視エントリー、ベースライン |
| `packages/cli/test/format.test.ts` | レポートのテキスト |
| `packages/cli/test/native-heap.test.ts` | テスト内で組み立てた heapprofd のトレースに対するネイティブメモリの所有者（所有者、解放済みと一度きりのメモリの除外、デバッグ専用の種類）と、iOS の `heap` のクラスの差分 |
| `packages/cli/test/device.test.ts` | 複数のアプリが Metro を共有しているときに 1 つのアプリを選ぶこと |
| `packages/cli/test/devices.test.ts` | 1 つのダッシュボードでの複数のアプリ: 偽の Metro 上でのアプリごとのセッション、アイドルのポート、アプリごとのリクエスト、ページとそのスクリプト（`/app.js`）、ターミナルのタグ付きの行とリークのリンク |
| `packages/cli/test/errors.test.ts` | `asError`: catch ブロックが受け取ったものが何であれ、`code` と `targets` を保ったまま、読みやすいメッセージを持つ Error になること |
| `packages/cli/test/analyze-pool.test.ts` | ワーカースレッドでの Confirm の分析: メインスレッドと同じ結果、2 つ同時の実行、スナップショットの配列がコピーではなく移動されること |
| `packages/cli/test/cli.test.ts` | プロセスとしての CLI: ヘルプ、`e2e` の終了コードとコントロールエンドポイント、テスト内クライアント、stdio 経由の MCP サーバー |
| `packages/runtime/test/runtime.test.mjs` | Hermes の GC カウンターの代わりを使った、本物の React レンダラー内でのランタイム: リークするコンポーネントが GC の後に疑わしい箇所になること、問題のないものが解放されること、`collect()` / `release()` |

`packages/cli/test/` フォルダーには、`choose-text.test.ts`、`core.test.ts`、`format-nosnapshot.test.ts`、`growth.test.ts`、`memory.test.ts`、`newest-pages.test.ts`、`terminal.test.ts` もありますが、上の表ではまだ説明していません。全部で 67 個のテストです（2026-12-17）。

## 型チェック {#type-check}

```sh
npm run typecheck
```

CLI の TypeScript ソース（`packages/cli/src`）、ダッシュボードのページのスクリプト（`src/ui/app.ts`）、テストを `strict` モードでチェックします。ファイルは出力しません。`npm run build:cli` は `src/` を `dist/` にコンパイルし、npm パッケージにはその結果が入ります。テストは `.ts` ファイルを直接実行します（Node.js 22.18 以降が型を取り除きます）。

## ランタイムを再ビルドする {#rebuild-the-runtime}

アプリ内ランタイムは、`packages/runtime/src/index.ts` に TypeScript で書かれています。leaktrail は、ビルドされたファイル `packages/runtime/dist/inject.js` をアプリに送り込みます。

```sh
npm run build:runtime  # after editing packages/runtime/src/index.ts
```

古いランタイムのまま動いているアプリは、バージョンの警告を出力します。新しいランタイムを読み込むには、アプリをリロードしてください。

## iOS のネイティブライブラリ {#the-ios-native-library}

ネイティブビュー用の iOS シミュレーター向けライブラリは `packages/native-ios` にあります。`packages/native-ios/build.sh` でビルドします。`leaktrail native --launch` は `packages/native-ios/dist/leaktrail-native.dylib` を読み込みます。

## CI {#ci}

`.github/workflows/ci.yml` は、Linux と macOS で、Node 22 と 24 を使って次のことを実行します。

- `npm ci`（リポジトリと `packages/cli`）、`npm run build:runtime`、そしてリポジトリ内のビルド済みランタイムがソースと一致するかのチェック
- `npm test` と `npm run typecheck`
- macOS のみ: `packages/native-ios/build.sh`、続いて `packages/cli` での `npm pack --dry-run` と、パッケージに CLI、ランタイム、dylib、スキルが含まれているかのチェック
- ドキュメントサイトのビルド（`website/`）

このワークフローは、まだ GitHub 上で実行されたことがありません。各ステップは、リポジトリのクリーンなコピー上で手作業で実行しました（macOS、Node 22、2026-12-17）。67 個のテストが合格し、型エラーはなく、パッケージには 42 個のファイルが含まれ、サイトはビルドできました。Linux と Node 24 は試していません。デバイスでのチェックは CI に入っていません。アプリと Metro を動かしたシミュレーターかエミュレーターが必要だからです。

## 翻訳 {#translations}

ドキュメントは英語、韓国語、日本語、簡体字中国語で提供しています。原文は英語のページで、翻訳は `ko/`、`ja/`、`zh-cn/` の下に同じファイル名で置いています。CLI の出力、ターミナル UI、ダッシュボードは英語のみなので、ツールが出力する文字列はどの言語でも英語のままにします。

英語のページを変更したら、同じコミットで 3 つの翻訳も更新します。2 つのスクリプトで確認します（どちらも CI で実行されます）。

- `node scripts/check-i18n.mjs`（`website/` で実行）：すべてのページが各言語にあるか、frontmatter が正しいか、見出しが一致して英語の id を保っているか（`## 見出し {#english-id}`。これで `#anchor` リンクがどの言語でも動きます）、コードブロックが同じか、リンクがそのページの言語のままか。
- `npm run build` の後に `node scripts/check-rendered.mjs`：`**` が文字として表示されていないか。閉じる `**` が句読点の直後にあり、すぐ後に文字が続くと（`**Ignore…**を`）太字になりません。

翻訳は 2026-12-17 に AI モデルで作成し、これらのスクリプトで確認しました。各言語に堪能な人によるレビューはまだです。

## デバイス上でのチェック {#on-device-checks}

デバイス上でのチェック（アタッチ、Hermes での Confirm、Android のヒープダンプ、ダッシュボード）は、今のところ**手作業**です。そのためのスクリプトは `bench/` にあります。
