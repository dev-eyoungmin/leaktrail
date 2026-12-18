---
title: 泄漏类型
description: 八种泄漏类型、leaktrail 如何从保留路径识别每一种，以及典型的修复方法。
sidebar:
  order: 4
---

每个已确认的泄漏都会被归为一种**类型**。leaktrail 根据堆快照中的保留路径选择类型：也就是从 GC 根到已关闭组件的引用链。

## 如何选择类型 {#how-the-type-is-chosen}

首先，leaktrail 查找**根源位置**：路径上离组件最近的、**你的应用**的最后一个函数。“你的应用”指项目文件夹内的文件。`node_modules` 中的文件、其他 workspace 包中的文件、React 本身以及开发工具中的文件都算作在外部。

然后它**按以下顺序**检查这些规则。第一条匹配的规则胜出。

**当路径上有你的应用的函数时：**

| 顺序 | 类型 | 规则 |
|---|---|---|
| 1 | `timer` | 根源函数是一个已注册的 interval 回调，或者被原生一侧直接持有（React Native 的定时器表）。如果该函数被交给了 worklet（`scheduleOnRN(fn)` 或 `runOnJS(fn)`，由你的代码或某个库发起），它会改为列在[不是泄漏](#not-leaks)下，除非它仍在被调用（参见 `animation`）。 |
| 2 | `event-listener` | 在根源位置之前，路径经过一个事件发射器：例如 `EventEmitter`、`NativeEventEmitter`、`AppState`、`Keyboard`、`Dimensions`、`Linking` 这样的文件，或者名为 `EventEmitter` / `EventSubscription` 的对象。 |
| 3 | `navigation` | 在根源位置之前，路径经过 `@react-navigation/*` 或 `expo-router`。 |
| 4 | `animation` | 在根源位置之前，路径经过 `react-native-reanimated`、`react-native-worklets` 或 React Native 的 `Animated`。另外：交给 worklet 的回调在页面关闭后**仍在被调用**：有 10 次或更多状态更新在等待已关闭的组件（例如一个从未移除的、挂在全应用范围共享值上的监听器）。 |
| 5 | `subscription` | 根源函数被保存在一个集合中：`Set`、`Map`、数组或 `WeakMap`。 |
| 6 | `global-reference` | 根源函数被闭包作用域中的一个变量保留。 |
| 7 | `unknown` | 根源函数被一个不是定时器的引擎内部节点直接持有。 |
| 8 | `subscription` | 其他任何持有根源函数的情况。 |

如果你某个文件中的**模块级变量**持有该组件的数据，那么这个变量就是根源位置，类型为 `global-reference`。

**当路径上没有你的应用的函数时：**

| 类型 | 规则 |
|---|---|
| `global-reference` | 全局对象的一个属性（`globalThis.x = ...`）指向它，并且路径上没有库。根源位置的文件为 `(global)`。 |
| `navigation` | 路径上有导航库。 |
| `animation` | 路径上有动画库。 |
| `library` | 路径上只有其他库的代码。 |

## 各种类型 {#the-types}

### `timer` {#timer}

一个重复执行的定时器没有被清除：`setInterval`、会再次调度自己的 `setTimeout`，或者用 `requestAnimationFrame` 实现的循环。

- 根源位置文字：`setInterval callback is still scheduled (never cleared)`，或者 `callback is held by native code: most likely a setInterval never cleared (started before leaktrail attached), or a native module`。
- **修复：** 在 effect 的清理函数中清除 interval：`return () => clearInterval(id)`。

```tsx
useEffect(() => {
  const id = setInterval(tick, 1000);
  return () => clearInterval(id);
}, []);
```

### `subscription` {#subscription}

store 或库的订阅没有被移除。路径通常是：模块中的 `Set` / `Map` / 数组 → 你的回调 → 组件。

- 根源位置文字：`callback is still registered in <name> (<kind>, <file>:<line>)`。
- **修复：** 在 effect 的清理函数中调用取消订阅的函数。

```tsx
useEffect(() => store.subscribe(onChange), []);   // subscribe returns the unsubscribe function
```

### `event-listener` {#event-listener}

React Native 或原生的事件监听器没有被移除：`AppState`、`Keyboard`、`Dimensions`、`Linking`、`DeviceEventEmitter`、`NativeEventEmitter`。

- 根源位置文字：`event listener was never removed`。
- **修复：** 在 effect 的清理函数中调用 `subscription.remove()`。

```tsx
useEffect(() => {
  const sub = AppState.addEventListener('change', onChange);
  return () => sub.remove();
}, []);
```

### `global-reference` {#global-reference}

模块变量、闭包变量或全局变量指向该组件的数据。

- 根源位置文字：``module variable `name` still points to it``、``variable `name` keeps this callback`` 或 ``global variable `name` still points to it``。
- **修复：** 在卸载时清空模块变量，或者改为把值保存在 ref 或 context 中。

### `navigation` {#navigation}

导航状态、参数或监听器持有该组件。路径经过 `@react-navigation/*` 或 `expo-router`。

- **修复：** 移除导航监听器，或者不要在参数中传递组件的状态。

### `animation` {#animation}

`Animated` 或 Reanimated 的监听器或循环没有被停止。

- **修复：** 在卸载时停止动画并移除它的监听器。

### `library` {#library}

路径上只有库的代码。你的应用中没有任何代码持有该组件。

- 根源位置文字：`held inside <package>; no code of your app is on the path`。
- **修复：** 检查该库的新版本是否已经修复了它，或者附上路径向该库报告。有些库提供 dispose 或清理 API。

### `unknown` {#unknown}

上面的规则都不匹配。

- **修复：** 沿着保留路径找到第一个由你的代码拥有的引用。

## 当库保留了你的回调时 {#when-a-library-keeps-your-callback}

如果某个库把你的回调交给了 worklet（例如一个从手势 worklet 中回调的 drawer），当它不再被调用时，leaktrail 会把它列在[不是泄漏](#not-leaks)下；当它仍在被调用时，则列为 `animation` 泄漏。如果一条只有库代码的路径从其他原生代码开始，根源位置文字会加上 `held from native code (a native module, or a callback handed to a worklet, …)`。


对于有根源函数的 `subscription`、`navigation`、`animation` 和 `unknown` 泄漏，leaktrail 还会在根和你的回调之间的路径上查找最近的库函数。找到时，根源位置文字会指出它：

```
your callback is kept by <package> (<file>:<line> <function>, via `<variable>`) after the screen closed
```

在 JSON 报告中，这是 `culprit.heldBy`。

## 不是泄漏 {#not-leaks}

以下内容不会被报告为泄漏。它们出现在 **NOT LEAKS**（文本）或 `notLeaks`（JSON）下：

| 分组 | 含义 |
|---|---|
| 仅被 React DevTools 保留 | React DevTools 在开发构建中会保留一些已关闭的组件。不是你的代码的问题。 |
| React 内部 | 在 React 的下一次渲染时释放。 |
| 被 worklet 运行时保留 | 由你的代码或某个库交给 worklet（`scheduleOnRN(fn)`、`runOnJS(fn)`）、且不再被调用的回调。worklet（UI）运行时会保留它，直到该运行时进行垃圾回收，这可能需要很长时间。你的代码中没有需要清理的东西。如果该回调仍在被调用，它就是一个泄漏（`animation`）。这部分内存仍会计入 **GROWS EVERY VISIT**。 |
| 仅开发构建 | 被发布构建中不会存在的引用保留：Hermes 的调试作用域，或 React 的开发字段。参见[工作原理](/zh-cn/concepts/how-it-works/#4-development-only-references)。 |

## 签名 {#signatures}

每个泄漏的签名是 `type:Component@file:line`。类型是签名的一部分，因此同一个组件可能有两个类型不同的泄漏。参见[接受泄漏](/zh-cn/guides/accepting-leaks/#signatures)。
