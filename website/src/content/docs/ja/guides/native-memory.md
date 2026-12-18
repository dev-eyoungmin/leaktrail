---
title: ネイティブメモリ
description: React Native が削除した後も残るネイティブビュー、ネイティブメモリを誰が保持しているか、クラス別のネイティブオブジェクト、画像。
sidebar:
  order: 7
---

すべてのリークが JavaScript にあるわけではありません。ネイティブビュー、ネイティブモジュール、画像が、画面が閉じた後もメモリを保持することがあります。[アプリメモリ](/ja/guides/growth-and-app-memory/#app-memory)が訪問のたびに上がるのに JS ヒープが横ばいのときは、ここを見てください。

leaktrail にはネイティブ向けのツールが 4 つあります。どれも一部のプラットフォームでしか動きません。

| ツール | iOS シミュレーター | Android | 実行されるタイミング |
|---|---|---|---|
| [ネイティブビュー](#native-views) | はい（`leaktrail native --launch` で） | デバッグビルド（Expo Go は不可） | iOS: 常時。Android: Confirm 時。 |
| [ネイティブメモリの所有者](#native-memory-owners-android) | — | Android 10 以降のデバッグビルド（Expo Go は不可） | 増加チェック中または `run --flow` 中 |
| [クラス別のネイティブオブジェクト](#native-objects-by-class-ios-simulator) | はい（`--ios-classes` で） | — | 増加チェック中または `run --flow` 中 |
| [画像](#pictures-bitmaps) | — | デバッグビルド | Confirm 時 |

どれも実機の iPhone では動きません。leaktrail は実機ではテストしていません。

## ネイティブビュー {#native-views}

ネイティブビューが**リーク**しているとは、React Native がそれを削除したのに、ネイティブコードの何かがまだ保持している状態です。React Native が再利用のためにプールに置いているビューは設計どおりのもので、報告されることはありません。

### iOS シミュレーター {#ios-simulator}

iOS シミュレーターでは、leaktrail はアプリの起動時に小さなライブラリ（dylib）をアプリに読み込ませます。プロジェクトには何も追加されません。

```sh
leaktrail native --launch                          # Expo Go (default bundle id host.exp.Exponent)
leaktrail native --launch --bundle com.example.app # your development build
leaktrail native                                   # read the current report
```

- `--launch` は、起動中のシミュレーターでライブラリを読み込んだ状態（`DYLD_INSERT_LIBRARIES` を使用）でアプリを再起動します。Expo Go の場合は、その後 `exp://127.0.0.1:<port>` を開きます。
- `--launch` なしでは、ライブラリの最新のレポートを表示し、ネイティブの疑わしい箇所が見つかった場合は終了コード 1 で終了します。
- 起動中のシミュレーターが複数ある場合は `--udid` を渡します。
- ライブラリは先にビルドしておく必要があります。ない場合、leaktrail は `build the dylib first: <path to packages/native-ios/build.sh>` と表示します。

レポートには、削除されたビュー、再利用のためにプールされたビュー、解放されたビュー、まだ解放されていないビューが一覧されます。各疑わしい箇所には、クラス、`testID`、`nativeID`、数、最も古いものの経過時間が示されます。ライブラリは 2 秒ごとにレポートを書き出します。ダッシュボードの **Native views** ページと MCP ツール `leaktrail_status` にも表示されます。

### Android デバッグビルド {#android-debug-builds}

Android では、leaktrail は Confirm 時（ダッシュボードの Confirm、`check`、`run`、`e2e`、MCP の `leaktrail_check`）に **Java ヒープダンプ**を取得します。React Native が削除したのにネイティブコードがまだ保持しているネイティブビューを、次の情報とともに一覧します。

- ホルダー: static フィールド、リスナーのリスト（自前のもの、またはウィンドウの `ViewTreeObserver` など Android のもの）、キューに入った `Handler` メッセージ、または実行中のスレッド（名前つき）
- そのビューを描画したコンポーネントと、その `testID`
- 参照パスと保持サイズ

Confirm と Confirm の間に、アプリ内で何かが動くことはありません。ダンプはアプリを一時停止させます（README: 約 1〜1.5 秒）。

| オプション | 意味 |
|---|---|
| `--no-native` | ヒープダンプを省略します。 |
| `--keep-dump f.hprof` | ダンプファイルを残します。 |

Expo Go やリリースビルドでは動きません。その場合、レポートに理由が表示されます。例:

```
native (Android): not checked — Expo Go: native views need a debug build of the app (npx expo run:android)
```

**典型的な修正:** ネイティブコード側で行います。ビューが破棄されるときに、リストをクリアする、リスナーの登録を解除する、`removeCallbacks` を呼ぶ、またはスレッドを止めます。ホルダーのクラスがライブラリに属している場合、修正はおそらくそのライブラリ側で必要です。

## ネイティブメモリの所有者（Android） {#native-memory-owners-android}

増加チェック（`leaktrail growth`、ダッシュボードの **Grows every visit**、MCP の増加ツール）と、訪問が 3 回以上の `leaktrail run --flow` の間、leaktrail は Android 自身のヒーププロファイラーである **heapprofd** を使い、`adb` 経由でネイティブの割り当てを記録します。

**訪問中に割り当てられ、Java の GC の後もまだ保持されている**メモリを、割り当てに最も近いアプリのコードごとにまとめて一覧します。

- アプリ自身の `.so` 内の C/C++ 関数。ビルドフォルダーにあるストリップされていないコピーから名前を求め、`file:line` を付けます。これには Android NDK（`llvm-symbolizer`）が必要で、`ANDROID_HOME` または `ANDROID_SDK_ROOT` から見つけます。
- または Java/Kotlin のメソッド。たとえば `Bitmap` を保持しているフィールドです。

各所有者には、訪問あたりのサイズ、どこから「呼ばれた」か（called from）、短いスタックが示されます。次のものは、あなたのアプリではないものとして別に一覧されます: React Native のデバッグ専用の `LeakChecker`、React Native DevTools、エミュレーターのグラフィックスドライバー。

ダッシュボードでは、**Grows every visit** でチェックした各画面の下に所有者が表示されます。ターミナルでは所有者ごとに `native` の行が追加されます。テキストレポートには **NATIVE MEMORY OWNERS** セクションがあります。

### 必要なものと制限 {#requirements-and-limits}

- **Android 10**（API 29）以降の Android **デバッグビルド**。リリースビルドと Expo Go は不可です。
- 64 KB 未満の割り当ては**サンプリング**される（64 KB ごとに 1 回）ため、そのサイズは推定値です。テストアプリでは、訪問あたり 2,000 × 64 B（実際は 125 KB）が 112〜160 KB として出ました。64 KB 以上の割り当ては正確です。
- キャッシュが後で（メモリ不足時に）解放するメモリも、保持されているものとして数えます。「a cache on the stack」と表示される行は、上限に達すると増えなくなることがあります。訪問の回数を増やしてください。
- シンボルのないビルド済みライブラリ（たとえば Maven から取得した Hermes）内の関数は `?` と表示されます。
- 訪問あたりの保持量が 32 KB 未満の所有者は一覧されません。
- 記録をオフにするには `--no-native-heap` を使います。

実測したコスト（Android エミュレーター）: [コスト](/ja/concepts/cost/#native-memory-owners-android)を参照してください。

## クラス別のネイティブオブジェクト（iOS シミュレーター） {#native-objects-by-class-ios-simulator}

iOS シミュレーターでは割り当てのスタックが得られません。代わりに `--ios-classes` を指定すると、leaktrail は訪問の前と後にアプリに対して macOS の `heap` を実行します。訪問あたりインスタンスが増えたクラスを、それが含まれるバイナリとともに一覧します。

- Objective-C、Swift、vtable を持つ C++ のクラス
- 訪問あたり平均 16 KB 以上増えたクラスのみ

```sh
leaktrail growth --ios-classes
leaktrail run --flow my.flow.json --ios-classes
leaktrail ui --ios-classes
```

MCP では、`leaktrail_growth_start` に `iosClasses: true` を渡します。

制限:

- シミュレーターのみ、クラスのみで、コールスタックはありません。クラスを持たないメモリブロックには、ここでは**所有者がありません**。
- 訪問全体の平均であり、すべての訪問で増えていることの証明ではありません。まだ埋まりつつあるキャッシュも数えられます。
- Expo Go では、スキャン 1 回に Mac 上で 8〜15 秒かかりました。その間もアプリは動き続けました（スキャン中の JS タイマーの最大の間隔は 113 ms）。

スキャンに時間がかかるため、デフォルトではオフです。フラグなしの場合、増加の結果には次のように表示されます: `iOS simulator: off by default, each scan adds about 10 s; add --ios-classes (MCP: iosClasses) for objects by class`。

## 画像（ビットマップ） {#pictures-bitmaps}

Android デバッグビルドでは、Confirm 時に取得するヒープダンプで画像も一覧します。

- **削除されたビュー**が保持しているビットマップ
- **static フィールド**にあるビットマップ（何も削除しません）
- **描画サイズよりずっと大きくデコードされた**画像: 幅と高さの両方が描画サイズの 2 倍を超え、かつ 256 KB 以上のもの

ダッシュボードでは、**Native views** の下に **Pictures (bitmaps)** として表示されます。テキストレポートには `IMAGE` と `LARGE` の行があります。

サイズは**推定値**です: 幅 × 高さ × 4 バイト。

大きな画像の**典型的な修正:** 表示する前にリサイズするか、`resizeMethod="resize"` を使います。
