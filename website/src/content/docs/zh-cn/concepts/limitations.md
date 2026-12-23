---
title: 限制
description: leaktrail 目前还做不到什么，以及哪些结果需要谨慎看待。
sidebar:
  order: 3
---

leaktrail 的版本是 0.1.x，是早期版本。本页列出它已知的限制。

## 运行环境 {#where-it-runs}

- **仅限开发构建**，并且在**与 Metro 相同的电脑上**。发布构建没有调试器连接，因此 leaktrail 无法连接到它们。
- **尚未在真机上测量。** 到目前为止，所有检查和测量都是在 iOS 模拟器和 Android 模拟器上进行的。
- **目前已验证**的有：仓库中的测试应用、两个真实应用，以及 React Navigation 的示例应用。用于界定误报范围的更大规模应用集合尚未测试。

## 原生视图 {#native-views}

- **iOS：** 仅限模拟器。
- **Android：** 调试构建，仅在 Confirm 时（通过堆转储）。不支持 Expo Go。

## 每次访问都增长 {#grows-every-visit}

- 这是**观察结果，不是证明。** 仍在填充中的缓存看起来是一样的。leaktrail 会标记开始时为空的条目。
- 在第一个快照之前先打开页面一次，并访问 3 次或更多次。

## 应用内存 {#app-memory}

- Android 模拟器和设备（通过 adb 读取；尚未在任何真机上测量过），以及 iOS 模拟器。**不支持 iPhone 真机。**
- “每次访问都上升”的检查依据的是页面关闭。没有 leaktrail 跟踪的组件的页面不会被计入。
- 两次读数（MCP 增长工具、`leaktrail growth`）比较粗略：应用的内存本身就会变动几个 MB。

## 原生内存的持有者 {#native-memory-owners}

- **Android 10+ 上的 Android 调试构建。** 不支持发布构建，也不支持 Expo Go。
- 64 KB 以下的分配是采样的，因此它们的大小是估算值。在测试应用中，每次访问 2,000 × 64 B 的分配显示为 112–160 KB，而实际是 125 KB。64 KB 及以上的分配是精确的。
- 缓存之后会释放的内存也算作被持有。
- 没有符号的预构建库中的函数（例如来自 Maven 的 Hermes）显示为 `?`。
- **iOS：** 仅限模拟器，仅限类，没有调用栈。是多次访问的平均值。

## 图片 {#pictures}

- 大小是估算值（宽 × 高 × 4 字节）。
- 仅限 Android 调试构建。

## 观察与 React DevTools {#watching-and-react-devtools}

观察期间，如果一个已关闭的组件位于被 React DevTools 保留的已关闭父组件之下，它**不会显示为疑似泄漏**。DevTools 让整个子树保持可达，因此观察无法把它区分出来。Confirm 仍然会检查它。

## 暂停时间估算 {#the-pause-estimate}

Confirm 之前的估算是一条穿过两个应用（在模拟器上）数据点的直线。在第一次 Confirm 测得真实的暂停时间之前，它都标为 “estimated”（估算）。

## E2E 运行器 {#e2e-runners}

Maestro、Detox 和 e2e.com 已在 Android 模拟器上实际运行过（2026-12-16）。这三个也都在 iOS 模拟器上运行过（2026-12-17），结果相同。Appium 和 WebdriverIO 没有运行过，也没有在 CI 中运行过任何 E2E。

## Worklet {#worklets}

交给 worklet 的回调（`scheduleOnRN`、`runOnJS`）会被 worklet 运行时保留，直到该运行时进行垃圾回收。leaktrail 能在堆中找到这类回调：react-native-worklets 把每个回调作为其某个模块中一个 WeakMap 的键来保留。无论是你的代码发起的调用，还是某个库发起的调用（例如 React Navigation 的 drawer），这都适用。不再被调用的回调会列在 **NOT LEAKS** 下。如果页面关闭后它仍在被调用（有 10 次或更多状态更新在等待已关闭的组件），它就是一个泄漏（`animation`）。在我们的测试中，访问其他页面 60 次之后，worklet 运行时仍没有释放这些回调（React Navigation 的 drawer，Android 模拟器，开发构建）；它何时释放这些回调尚不清楚。

该 WeakMap 是通过其所在模块的 react-native-worklets 文件找到的，在 react-native-worklets 0.13.1 上实测。如果之后的版本用其他方式保留这些回调，它们会再次出现在 **LEAKS** 中，并附带说明 `held from native code`。

leaktrail 不会对 worklet（UI）运行时拍摄快照。只保留在那里的值（例如被 worklet 捕获的大对象）是看不到的，除非应用的 JS 一侧也保留了某些东西。

## Skia 和其他原生对象 {#skia-and-other-native-objects}

Skia 的图像、路径或 surface 是一个小的 JS 对象；它的像素和数据是原生内存。leaktrail 在三个地方能看到这类对象：

- **GROWS EVERY VISIT：** 保留它们的 JS 集合会被报告，并标为 “its entries own native objects”（其条目拥有原生对象）。显示的大小只是 JS 一侧的（每个 Skia 图像约 90 字节）。
- **NATIVE MEMORY OWNERS（Android 调试构建）：** 带调用栈的原生分配，例如来自 Skia `fromBytes` 的 `SkData`，每次访问 4 MB。应用自己的代码行不在这个调用栈上。
- **iOS 模拟器：** 每次访问的应用内存，以及使用 `--ios-classes` 时没有类的内存块。iOS 没有分配调用栈，因此无法给出持有者。

两个平台都不测量 GPU 内存（纹理、在 GPU 上绘制的 surface）。没有被 dispose 但已不再被引用的图像，会在 JS 引擎回收它时被释放；leaktrail 在判定之前会强制进行这次回收，因此预计这样的图像不会被报告（未测量）。

## 另请参阅 {#see-also}

- [开销](/zh-cn/concepts/cost/)：测量了什么，以及在哪里测量的。
- [常见问题](/zh-cn/help/faq/)
