---
title: リークの種類
description: 8 つのリークの種類、leaktrail が保持パスからそれぞれをどう見分けるか、そして典型的な修正方法。
sidebar:
  order: 4
---

確認済みのリークには、それぞれ 1 つの**種類**が付きます。leaktrail はヒープスナップショット内の保持パス、つまり GC ルートから閉じたコンポーネントまでの参照の連鎖から種類を選びます。

## 種類の選び方 {#how-the-type-is-chosen}

まず、leaktrail は**原因箇所**を探します。パス上にある**あなたのアプリ**の関数のうち、コンポーネントに最も近い最後の関数です。「あなたのアプリ」とは、プロジェクトのフォルダー内のファイルを指します。`node_modules` 内のファイル、ワークスペースのほかのパッケージ、React 自体、開発ツールのファイルは外側として扱います。

次に、以下のルールを**この順番で**確認します。最初に一致したルールが採用されます。

**パスにあなたのアプリの関数がある場合:**

| 順番 | 種類 | ルール |
|---|---|---|
| 1 | `timer` | 原因箇所の関数が登録済みの interval コールバックであるか、ネイティブ側（React Native のタイマーテーブル）に直接保持されています。その関数が（あなたのコードまたはライブラリによって）worklet に渡されていた場合（`scheduleOnRN(fn)` または `runOnJS(fn)`）は、まだ呼ばれ続けていない限り（`animation` を参照）、代わりに[リークではないもの](#not-leaks)に一覧されます。 |
| 2 | `event-listener` | 原因箇所の手前で、パスがイベントエミッターを通っています。`EventEmitter`、`NativeEventEmitter`、`AppState`、`Keyboard`、`Dimensions`、`Linking` のようなファイルや、`EventEmitter` / `EventSubscription` という名前のオブジェクトです。 |
| 3 | `navigation` | 原因箇所の手前で、パスが `@react-navigation/*` または `expo-router` を通っています。 |
| 4 | `animation` | 原因箇所の手前で、パスが `react-native-reanimated`、`react-native-worklets`、または React Native の `Animated` を通っています。ほかに、画面が閉じた後も**まだ呼ばれ続けている**、worklet に渡したコールバックもこれに当たります。閉じたコンポーネントに対して 10 回以上の state 更新が待っている場合です（たとえば、アプリ全体の shared value に付けたまま削除していないリスナー）。 |
| 5 | `subscription` | 原因箇所の関数がコレクション（`Set`、`Map`、配列、`WeakMap`）に保持されています。 |
| 6 | `global-reference` | 原因箇所の関数がクロージャースコープ内の変数に保持されています。 |
| 7 | `unknown` | 原因箇所の関数が、タイマーではないエンジン内部のノードに直接保持されています。 |
| 8 | `subscription` | 原因箇所の関数を保持しているそのほかのすべて。 |

あなたのファイルの**モジュールレベルの変数**がコンポーネントのデータを保持している場合は、その変数が原因箇所になり、種類は `global-reference` です。

**パスにあなたのアプリの関数がない場合:**

| 種類 | ルール |
|---|---|
| `global-reference` | グローバルオブジェクトのプロパティ（`globalThis.x = ...`）がそれを指していて、パス上にライブラリがありません。原因箇所のファイルは `(global)` です。 |
| `navigation` | パス上にナビゲーションライブラリがあります。 |
| `animation` | パス上にアニメーションライブラリがあります。 |
| `library` | パス上にあるのはほかのライブラリのコードだけです。 |

## 種類 {#the-types}

### `timer` {#timer}

繰り返しタイマーがクリアされていません。`setInterval`、自分自身を再びスケジュールする `setTimeout`、`requestAnimationFrame` によるループなどです。

- 原因箇所のテキスト: `setInterval callback is still scheduled (never cleared)`、または `callback is held by native code: most likely a setInterval never cleared (started before leaktrail attached), or a native module`。
- **修正:** effect のクリーンアップで interval をクリアします: `return () => clearInterval(id)`。

```tsx
useEffect(() => {
  const id = setInterval(tick, 1000);
  return () => clearInterval(id);
}, []);
```

### `subscription` {#subscription}

ストアやライブラリの購読が解除されていません。パスはたいてい、モジュールの `Set` / `Map` / 配列 → あなたのコールバック → コンポーネント、という形になります。

- 原因箇所のテキスト: `callback is still registered in <name> (<kind>, <file>:<line>)`。
- **修正:** effect のクリーンアップで購読解除の関数を呼びます。

```tsx
useEffect(() => store.subscribe(onChange), []);   // subscribe returns the unsubscribe function
```

### `event-listener` {#event-listener}

React Native またはネイティブのイベントリスナーが削除されていません。`AppState`、`Keyboard`、`Dimensions`、`Linking`、`DeviceEventEmitter`、`NativeEventEmitter` などです。

- 原因箇所のテキスト: `event listener was never removed`。
- **修正:** effect のクリーンアップで `subscription.remove()` を呼びます。

```tsx
useEffect(() => {
  const sub = AppState.addEventListener('change', onChange);
  return () => sub.remove();
}, []);
```

### `global-reference` {#global-reference}

モジュール変数、クロージャー変数、またはグローバルが、コンポーネントのデータを指しています。

- 原因箇所のテキスト: ``module variable `name` still points to it``、``variable `name` keeps this callback``、または ``global variable `name` still points to it``。
- **修正:** アンマウント時にモジュール変数をクリアするか、代わりに値を ref や context に持たせます。

### `navigation` {#navigation}

ナビゲーションの state、params、リスナーがコンポーネントを保持しています。パスは `@react-navigation/*` または `expo-router` を通ります。

- **修正:** ナビゲーションのリスナーを削除するか、コンポーネントの state を params で渡さないようにします。

### `animation` {#animation}

`Animated` または Reanimated のリスナーやループが止められていません。

- **修正:** アンマウント時にアニメーションを止め、そのリスナーを削除します。

### `library` {#library}

パス上にあるのはライブラリのコードだけです。あなたのアプリのコードはコンポーネントを保持していません。

- 原因箇所のテキスト: `held inside <package>; no code of your app is on the path`。
- **修正:** ライブラリの新しいバージョンで直っていないか確認するか、パスを添えてライブラリに報告します。dispose やクリーンアップの API を持つライブラリもあります。

### `unknown` {#unknown}

上のどのルールにも一致しませんでした。

- **修正:** 保持パスをたどり、あなたのコードが持っている最初の参照を探します。

## ライブラリがあなたのコールバックを保持している場合 {#when-a-library-keeps-your-callback}

ライブラリがあなたのコールバックを worklet に渡した場合（たとえば、ジェスチャーの worklet からコールバックを呼ぶ drawer）、leaktrail は、もう呼ばれていなければ[リークではないもの](#not-leaks)に、まだ呼ばれていれば `animation` のリークとして一覧します。ライブラリだけのパスがほかのネイティブコードから始まっている場合、原因箇所のテキストに `held from native code (a native module, or a callback handed to a worklet, …)` が加わります。


原因箇所の関数を持つ `subscription`、`navigation`、`animation`、`unknown` のリークについては、leaktrail はルートとあなたのコールバックの間のパス上で、最も近いライブラリの関数も探します。見つかった場合、原因箇所のテキストにその名前が入ります。

```
your callback is kept by <package> (<file>:<line> <function>, via `<variable>`) after the screen closed
```

JSON レポートでは、これは `culprit.heldBy` です。

## リークではないもの {#not-leaks}

以下はリークとして報告されません。**NOT LEAKS**（テキスト）または `notLeaks`（JSON）に表示されます。

| グループ | 意味 |
|---|---|
| React DevTools だけが保持 | 開発ビルドでは、React DevTools が一部の閉じたコンポーネントを保持します。あなたのコードの問題ではありません。 |
| React の内部 | React の次のレンダーで解放されます。 |
| worklet ランタイムが保持 | あなたのコードまたはライブラリが worklet に渡した（`scheduleOnRN(fn)`、`runOnJS(fn)`）コールバックで、もう呼ばれていないもの。worklet（UI）ランタイムは、自分がガベージコレクションを行うまでそれを保持し、それには長い時間がかかることがあります。あなたのコードで片付けるべきものはありません。コールバックがまだ呼ばれている場合は、代わりにリーク（`animation`）になります。メモリは引き続き **GROWS EVERY VISIT** で数えられます。 |
| 開発ビルドのみ | リリースビルドにはない参照（Hermes のデバッグ用スコープや React の開発用フィールド）によって保持されています。[仕組み](/ja/concepts/how-it-works/#4-development-only-references)を参照してください。 |

## シグネチャ {#signatures}

各リークのシグネチャは `type:Component@file:line` です。種類がその一部なので、同じコンポーネントが種類の異なる 2 つのリークを持つことがあります。[リークを受け入れる](/ja/guides/accepting-leaks/#signatures)を参照してください。
