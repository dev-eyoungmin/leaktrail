---
title: 仕組み
description: アタッチ、監視、確認、そして開発ビルド専用の参照の除外。
sidebar:
  order: 1
---

leaktrail は 4 つのステップで動きます。ヒープスナップショットを取るのは 3 つ目のステップだけです。

```
  your computer                                    simulator / emulator
 ┌───────────────────────────┐                   ┌───────────────────────┐
 │ leaktrail CLI             │                   │ your app (Hermes,     │
 │  dashboard · terminal ·   │   Metro inspector │ development build)    │
 │  MCP · e2e                │◄─────────────────►│                       │
 │                           │   proxy (CDP)     │  leaktrail runtime    │
 │  analyzer (heap snapshot, │                   │  (sent in over the    │
 │  source maps, hermesc)    │                   │   debugger)           │
 └───────────────────────────┘                   └───────────────────────┘

 1. Attach  →  2. Watch  →  3. Confirm  →  4. Filter development-only references
   (no GC)       (no GC)      (GC + heap      (compile-time comparison,
                              snapshot)        on your computer)
```

## 1. アタッチ {#1-attach}

leaktrail は **Metro のインスペクタープロキシ**（`/json/list`、Chrome DevTools Protocol）を通じて、アプリの Hermes ランタイムに接続します。React Native DevTools が使うのと同じ接続です。

- leaktrail のランタイムがまだアプリにない場合、leaktrail はデバッガーを通じてそれを**評価して送り込みます**。プロジェクトには何もインストールされず、何も再ビルドされません。
- スクリプトを送る前にアイドルの瞬間を待つので、そのパースが忙しいフレームに重なることはありません。
- ランタイムは React の DevTools グローバルフック（`__REACT_DEVTOOLS_GLOBAL_HOOK__`）にフックし、コミットとアンマウントを受け取ります。このフックは開発ビルドにしか存在しません。フックがないと、leaktrail は `React DevTools hook not found: is this a development build?` で停止します。
- アプリがリロードされると、ランタイムは消えます。leaktrail はそれに気づき、もう一度送り込みます。

## 2. 監視 {#2-watch}

閉じたコンポーネントごとに、ランタイムはそのコンポーネントの fiber と state のキューへの**弱参照**（`WeakRef`）を持ちます。強参照は決して持たないので、監視によって何かが生き残ることはありません。

GC の後もまだ生きているものは**疑わしい箇所**になります。leaktrail は Hermes の計測用の統計から GC を読み取ります。監視中に GC を強制することはありません。

監視中のほかのシグナル:

- 閉じたコンポーネントへの `setState`
- 画面が閉じた後も動き続けている繰り返しタイマー

バックグラウンドの処理は小さなステップ（1 回あたり約 0.5 ms）に分けて行います。[コスト](/ja/concepts/cost/)を参照してください。

## 3. 確認 {#3-confirm}

Confirm は、疑わしい箇所をリークに変えるか、疑いを晴らします。

1. leaktrail は、閉じたコンポーネントが落ち着くまで待ちます（デフォルトでは最大 3 秒）。
2. デバッガーのコンソール履歴をクリアします。デバッガーは `console.log` に渡されたすべてのオブジェクトを保持しており、それだけで閉じた画面が生き残ることがあります。
3. ライブの疑わしい箇所を 1 つのマーカーオブジェクトの下に**ピン留め**し、GC を実行し、**ヒープスナップショットをストリーミング**であなたのコンピューターに送ります。スナップショットの間、アプリの JS スレッドはブロックされます。
4. あなたのコンピューター上で、GC ルートから各疑わしい箇所への**幅優先探索**を行います。ツールや React 自身の管理用データが持つ参照はたどらないので、見つかるパスは、アプリ（またはライブラリ）が保持しているものです。
5. **支配木**を作って保持サイズを求めます。
6. クロージャーの位置を**ソースマップ**で対応付け、`file:line` を得ます。
7. [種類](/ja/reference/leak-types/)と原因箇所を選び、コンポーネント、種類、原因箇所ごとにリークをまとめ、それぞれにシグネチャを付けます。

Android デバッグビルドでは、Confirm は[ネイティブビューと画像](/ja/guides/native-memory/)のために Java ヒープダンプも取得します。

## 4. 開発ビルド専用の参照 {#4-development-only-references}

Hermes のデバッグビルドは、リリースビルドなら捨てるはずの変数を生かしておきます。開発ビルドのクロージャーは、使っていない変数も含めて、それを囲むスコープ全体を保持することがあります。

<details>
<summary>なぜこれらをリークとして報告しないのですか？</summary>

ユーザーが使うのはリリースビルドです。デバッグ用のコンパイラーがスコープ全体を残したためだけに存在するパスは、ユーザーの環境には存在しないので、それを直してもユーザーに見えるものは何も変わりません。それでも leaktrail はそうしたパスを別に表示します。開発中のアプリのメモリ使用量を増やし、その陰に本当のリークを隠すことがあるからです。

</details>

これらを見分けるため、leaktrail は**同じ `hermesc`**（プロジェクトの Hermes コンパイラー）でモジュールを `-O` で再コンパイルし、クロージャーのスコープを比較します。そうしたスコープのためだけにパスが存在する場合、そのリークはアプリのリークではなく **development build only** として報告されます。React の開発ビルド専用のフィールドも同じように扱います。

- これは**コンパイル時の比較**であり、リリースビルドを実行するわけではありません。ダッシュボードでは「kept (inferred)」と表示されます。
- アプリと同じ Hermes のリリースの `hermesc`（`hermes-compiler` または `react-native/sdks/hermesc`）がプロジェクトに必要です。ない場合、レポートには次のように表示されます: `Development-only references were not filtered (<reason>): a path may exist only in development builds.`

## 増加チェック {#growth-checks}

増加チェックはリークチェックとは別物です。何回かの訪問の前と後に **2 つ**のヒープスナップショットを取り、比較します。Hermes は同じランタイムのスナップショットの間でオブジェクト id を維持するので、leaktrail はどのオブジェクトが新しいかを正確に把握できます。[増加とアプリメモリ](/ja/guides/growth-and-app-memory/#how-it-works)を参照してください。

## 処理が行われる場所 {#where-the-work-happens}

| ステップ | アプリ内 | あなたのコンピューター上 |
|---|---|---|
| 監視 | 弱参照、小さなバックグラウンドのステップ | 疑わしい箇所の読み取り |
| Check now / auto check | GC 1 回（数十 ms） | — |
| Confirm | GC + ヒープスナップショット（1〜5 秒） | スナップショットのパース、探索、支配木、ソースマップ、`hermesc`（ワーカースレッドで実行） |
| アプリメモリ | なし | 10 秒ごとに `adb dumpsys meminfo` または `footprint` |
