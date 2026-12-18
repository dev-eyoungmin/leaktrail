---
title: 工作原理
description: 连接、观察、确认，以及过滤仅在开发构建中存在的引用。
sidebar:
  order: 1
---

leaktrail 分四步工作。只有第三步会拍摄堆快照。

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

## 1. 连接 {#1-attach}

leaktrail 通过 **Metro 的 inspector 代理**（`/json/list`，Chrome DevTools Protocol）连接到应用的 Hermes 运行时。这与 React Native DevTools 使用的是同一个连接。

- 如果应用中还没有 leaktrail 的运行时，leaktrail 会通过调试器把它**求值注入**进去。你的项目中不会安装任何东西，也不需要重新构建。
- 它会等到空闲时刻再发送脚本，这样解析脚本不会落在繁忙的帧里。
- 运行时会挂接 React 的 DevTools 全局钩子（`__REACT_DEVTOOLS_GLOBAL_HOOK__`）：提交和卸载。这个钩子只存在于开发构建中。没有它时，leaktrail 会停止并显示 `React DevTools hook not found: is this a development build?`。
- 应用重新加载时，运行时就没有了。leaktrail 会注意到，并再次把它发送进去。

## 2. 观察 {#2-watch}

对于每个已关闭的组件，运行时都会保留指向该组件 fiber 及其状态队列的**弱引用**（`WeakRef`）。它从不保留强引用，因此观察不会让任何东西保持存活。

在一次 GC 之后，任何仍然存活的东西都会成为**疑似泄漏**。leaktrail 从 Hermes 的插桩统计数据中读取 GC。观察从不强制触发 GC。

观察期间的其他信号：

- 对已关闭组件调用 `setState`；
- 页面关闭后仍在运行的重复定时器。

后台工作被切分成小步（每步约 0.5 ms）。参见[开销](/zh-cn/concepts/cost/)。

## 3. 确认 {#3-confirm}

Confirm 把疑似泄漏变成泄漏，或者清除它们。

1. leaktrail 等待已关闭的组件稳定下来（默认最多 3 s）。
2. 它清除调试器的控制台历史。调试器会保留传给 `console.log` 的每个对象，仅这一点就可能让已关闭的页面保持存活。
3. 它把存活的疑似泄漏**固定**在一个标记对象下，运行一次 GC，然后把**堆快照以流的方式传输**到你的电脑。拍摄快照期间，应用的 JS 线程被阻塞。
4. 在你的电脑上，它从 GC 根到每个疑似泄漏运行一次**广度优先搜索**。由工具持有的引用以及 React 自身记录用的引用会被屏蔽，因此它找到的路径是由你的应用（或某个库）持有的。
5. 它构建一棵**支配树**来得到保留大小。
6. 它通过 **source map** 映射闭包位置，得到 `file:line`。
7. 它选出[类型](/zh-cn/reference/leak-types/)和根源位置，按组件、类型和根源位置对泄漏分组，并为每个泄漏生成签名。

在 Android 调试构建上，Confirm 还会为[原生视图和图片](/zh-cn/guides/native-memory/)拍摄一个 Java 堆转储。

## 4. 仅在开发构建中存在的引用 {#4-development-only-references}

Hermes 调试构建会让一些变量保持存活，而发布构建会丢弃它们。开发构建中的闭包可能保留其整个外层作用域，甚至包括它从未使用的变量。

<details>
<summary>为什么不把这些报告为泄漏？</summary>

你的用户运行的是发布构建。仅仅因为调试编译器保留了整个作用域而存在的路径，对他们来说并不存在，所以修复它不会改变他们看到的任何东西。leaktrail 仍然会单独显示这类路径，因为它们会让开发中的应用占用更多内存，并且可能把真正的泄漏藏在后面。

</details>

为了区分这些情况，leaktrail 用**同一个 `hermesc`**（你项目中的 Hermes 编译器）以 `-O` 重新编译该模块，并比较闭包作用域。如果某条路径只因为这样的作用域而存在，该泄漏会被报告为 **development build only**（仅开发构建），而不是应用的泄漏。React 仅在开发时使用的字段也以同样的方式处理。

- 这是**编译时比较**，并不是运行发布构建。仪表盘把它显示为 “kept (inferred)”。
- 它需要你的项目中有 `hermesc`（`hermes-compiler` 或 `react-native/sdks/hermesc`），并且与应用来自同一个 Hermes 版本。没有它时，报告会显示：`Development-only references were not filtered (<reason>): a path may exist only in development builds.`

## 增长检查 {#growth-checks}

增长检查与泄漏检查是分开的。它拍摄**两个**堆快照，分别在多次访问之前和之后，然后比较它们。Hermes 在同一个运行时的快照之间保留对象 id，因此 leaktrail 能准确知道哪些对象是新的。参见[增长与应用内存](/zh-cn/guides/growth-and-app-memory/#how-it-works)。

## 工作在哪里进行 {#where-the-work-happens}

| 步骤 | 在应用中 | 在你的电脑上 |
|---|---|---|
| 观察 | 弱引用，后台小步执行 | 读取疑似泄漏 |
| Check now / 自动检查 | 一次 GC（几十 ms） | — |
| Confirm | GC + 堆快照（1–5 s） | 快照解析、搜索、支配树、source map、`hermesc`（在 worker 线程中） |
| 应用内存 | 无 | 每 10 s 运行一次 `adb dumpsys meminfo` 或 `footprint` |
