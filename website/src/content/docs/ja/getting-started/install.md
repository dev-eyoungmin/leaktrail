---
title: インストール
description: 必要な環境と、npm から leaktrail をインストールする方法。
sidebar:
  order: 2
---

## 必要な環境 {#requirements}

- Metro を動かすコンピューターに **Node.js 22 以上**。
- **Hermes を使う React Native アプリ**の**開発ビルド**（または Expo Go）で、**Metro** から配信されていること。
- **iOS シミュレーター**または **Android エミュレーター**。
  - Android アプリは `adb reverse` を通して Metro に届きます。leaktrail はこれがなければ追加します（`PATH` に `adb` が必要です）。

leaktrail は Metro と同じコンピューターで動かす必要があります。

一部の機能にはさらに条件があります。それぞれのガイドを参照してください。

| 機能 | 追加の条件 |
|---|---|
| ネイティブビュー（iOS） | iOS シミュレーター。アプリはライブラリを読み込んだ状態で再起動されます（`leaktrail native --launch`） |
| ネイティブビュー（Android） | アプリのデバッグビルド（Expo Go 不可） |
| ネイティブメモリの所有者（Android） | Android 10（API 29）以上のデバッグビルド。Expo Go 不可 |
| クラス別のネイティブオブジェクト（iOS） | iOS シミュレーター、`--ios-classes` |
| 画像（ビットマップ） | Android のデバッグビルド |
| 開発ビルド専用フィルター | プロジェクトの `hermesc` コンパイラー（`hermes-compiler` または `react-native/sdks/hermesc`）。アプリと同じ Hermes のリリースであること |

:::note[注記]
leaktrail は実機ではテストしていません。[制限事項](/ja/concepts/limitations/)を参照してください。
:::

## npm でインストールする {#install-with-npm}

アプリのプロジェクトのフォルダーで、leaktrail を開発依存として追加します。

```sh
npm i -D leaktrail
```

その後、`npx` で実行します。

```sh
npx leaktrail
```

- `npx leaktrail` は、先にインストールしなくても動きます。npx がパッケージをダウンロードします。
- このドキュメントでは、コマンドを `leaktrail ...` と書きます。プロジェクトでは `npx leaktrail ...` と入力するか、コマンドを `package.json` のスクリプトに書いてください。

## ソースから実行する {#from-source}

leaktrail 自体を開発するときは、リポジトリのチェックアウトから実行します。

```sh
git clone https://github.com/dev-eyoungmin/leaktrail.git
cd leaktrail/packages/cli && npm install && npm run build
node dist/bin/leaktrail.js --help
```

[開発](/ja/contributing/development/)を参照してください。

## インストールを確認する {#check-the-install}

```sh
npx leaktrail --version     # prints the version, e.g. 0.1.1
npx leaktrail --help        # lists every command and flag
```

## 次へ {#next}

- [クイックスタート](/ja/getting-started/quick-start/): 最初のリークを見つけます。
- [CLI リファレンス](/ja/reference/cli/): すべてのコマンドとフラグ。
