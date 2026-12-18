---
title: Expo Exact（实验性）
description: 在用 Expo Exact 构建的应用中查找泄漏。实验性功能，正在测试中。
sidebar:
  label: Expo Exact
  order: 9
  badge:
    text: 实验性
    variant: caution
---

:::caution[实验性]
对 Expo Exact 的支持是实验性的，目前已暂停：下面的检查是在测试应用上手动测量的，还没有加入 leaktrail 的命令。只有在某个平台的 Exact 应用上测量过之后，下面的检查才会标为 **works**（可用）。在此之前，它会标为 **testing**（测试中）或 **not possible yet**（暂不可行）。
:::

[Expo Exact](https://github.com/expo/exact) 不使用 React 构建应用：界面用 Contract 声明，一个 Rust 场景保存每个页面的节点，TypeScript 运行在 Expo 自己的引擎（`ibex3`）上，包用 Kotlin 和 Swift 编写。React Native 那样的泄漏（已关闭的页面被某个回调保留）不会以同样的方式发生，因为应用代码无法持有界面。但泄漏仍然可能出现在其他地方。leaktrail 用一套专门的规则判定 Exact 应用，并用 Exact 的术语报告：页面、节点、包和会话。

## leaktrail 检查什么 {#what-leaktrail-checks}

| 检查 | 能发现什么 | iOS 模拟器 | Android |
|---|---|---|---|
| 每次访问的内存 | 多次打开并关闭一个页面之后应用的内存 | testing | testing |
| 空闲时的内存 | 没有任何输入时仍在持续增长的内存 | testing | testing |
| 原生内存的持有者 | 访问之后仍被持有的原生内存分配，附带其调用栈（Rust、Swift、Kotlin、C++） | testing（开发构建；应用会被重新启动一次） | testing（需要 profileable 构建，见下文） |
| 保留内存的包 | 页面关闭后仍保留内存或其 `ExactModuleContext` 的 Swift 或 Kotlin 包 | not possible yet | testing（仅应用内存） |
| 比节点存活更久的原生视图 | Exact 已移除但仍被某处持有的视图 | testing | testing |
| 返回后残留的节点 | 已关闭页面仍留在 Rust 场景中的节点 | not possible yet | not possible yet |
| TypeScript 内存 | 在 TypeScript 代码中增长的数据 | not possible yet | not possible yet |

## 目前已测量的内容 {#what-has-been-measured-so-far}

以下内容是在两个小型测试应用上手动测量的，使用的是 leaktrail 将来会采用的方法。它们还没有加入 leaktrail 的命令。

| 测试 | iOS 模拟器（开发构建） | Android 模拟器（`app-drop` 构建） |
|---|---|---|
| 一个干净的页面打开并关闭 30 到 60 次 | 每次访问都会留下少量分配（每次访问约 6.5 KB），大多来自开发构建的功能 | 没有任何内容随访问次数增长：留下的是有上限的缓存 |
| 一个每次访问都向应用状态添加 40 个字符串的页面 | 已发现：每次访问 40 个分配，在 Exact 的求值器中名为 `concat` | 已发现：每次访问 40 个分配（Exact 的字符串值） |
| 一个每次调用都保留 256 KB 的包 | 未测试（见下文） | 作为应用内存发现（每次访问 +350 KB）。是谁保留的：暂不可行 |

区分“每次访问都增长”与逐渐填满的缓存：leaktrail 比较 N 次访问后留下的量与 2N 次访问后留下的量。缓存保持不变；泄漏会翻倍。

## 暂不可行的部分及原因 {#not-possible-yet-and-why}

- **普通构建中的 Android 原生内存持有者。** Exact 的 Android 构建既不是 debuggable 也不是 profileable，因此平台的性能分析器无法连接。上面的测量使用的是对 Exact 做了本地修改后生成的 profileable 构建。应用内存在任何构建中都可用。
- **在 Android 上是谁调用了某个 Rust 分配。** 为了减小体积，Exact 构建其 Android 库时没有包含展开表（unwind tables），因此只能给出执行分配的函数，而无法给出它的调用者。
- **iOS 上的包。** Exact 的检出副本无法把应用自己的 Swift 包加入 iOS 开发构建，而且包的模拟器构建需要 Exact 打包好的工具链。

- **返回后残留的节点。** Rust 场景会统计它的存活节点，但这个数量在应用外部无法获取。这需要 Exact 提供一个只读查询。
- **TypeScript 内存。** Exact 的 TypeScript 引擎还没有调试器连接或堆快照。

这些都需要 Exact 做出修改。目前还没有向 Exact 提出请求。

## 要求 {#requirements}

- 一份 Exact 的克隆，并已安装 `exact` 命令（需要 Rust 和 Bun；参见 Exact 的 README）。
- 一个 iOS 模拟器，或一个运行应用调试构建的 Android 模拟器。

等这些检查可用之后，会在这里补充如何在 Exact 应用上运行它们。
