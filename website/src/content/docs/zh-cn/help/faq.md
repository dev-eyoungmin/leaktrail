---
title: 常见问题
description: 关于 leaktrail 的常见问题的简短回答。
sidebar:
  order: 2
---

## 它会改动我的应用吗？ {#does-it-change-my-app}

不改代码，不加原生模块，不需要重新构建。leaktrail 通过 Metro 的调试器连接应用，并把它的小型运行时注入到正在运行的 JavaScript 中。应用重新加载时运行时会消失，leaktrail 会再次注入。

有两个原生工具会多做一点，而且只在你使用它们时：

- **iOS 模拟器原生视图：** `leaktrail native --launch` 会在加载一个库后重新启动应用。不会向你的项目添加任何东西。
- **Android：** **Confirm**（确认）通过 `adb` 获取 Java 堆转储（debug 构建）。原生内存持有者使用 Android 的堆分析器。

## 它能用于发布构建吗？ {#does-it-work-in-release-builds}

不能。发布构建没有调试器连接，所以 leaktrail 无法连接。它也不会向发布构建添加任何东西。

leaktrail 会尝试告诉你某个引用在发布构建中是否存在：它用同一个 `hermesc` 以 `-O` 编译该模块，并比较闭包作用域。这是编译期的比较，并不是运行发布构建。参见[工作原理](/zh-cn/concepts/how-it-works/#4-development-only-references)。

## 它会拖慢我的应用吗？ {#will-it-slow-my-app-down}

监视的开销是每次 React commit 远低于 1 ms 的 JS 时间，并且从不强制 GC。只有在你要求检查时，leaktrail 才会暂停应用：

- **Check now** / 自动检查：一次 GC，约 10–100 ms。
- **Confirm**：一次堆快照，约 21 MB 的堆约需 1–2 秒，约 72 MB 的堆需 4.5–4.6 秒。

这些数字是在模拟器上实测的。参见[开销](/zh-cn/concepts/cost/)。

## 疑似泄漏和泄漏有什么区别？ {#how-is-a-suspect-different-from-a-leak}

- **疑似泄漏**是指一个已关闭的组件在 GC 之后仍然存活，或仍在接收 `setState`。leaktrail 在监视时就能看到它，不需要快照。它是一个信号，不是证据。
- **泄漏**是经堆快照确认的疑似泄漏。它有保留路径、根源位置 `file:line`、类型、大小和签名。只被工具持有的引用会被排除。

很多疑似泄漏在 Confirm 时就消失了。这是正常的。

## 误报怎么办？ {#what-about-false-positives}

leaktrail 会排除只被工具持有的引用：React DevTools、React 自身的簿记数据，以及只存在于开发构建中的 Hermes 调试作用域。这些会被列为**非泄漏**。

不过，它只在四个应用上验证过：仓库中的测试应用、两个真实应用，以及 React Navigation 示例应用。尚未在更多应用上测试以界定误报的范围。另外，“每次访问都增长”是观察结果，不是证明：一个仍在填充中的缓存看起来也是一样的。

如果某个泄漏是有意为之（缓存、单例），请附上理由[接受它](/zh-cn/guides/accepting-leaks/)。

## 它能在真机上使用吗？ {#does-it-work-on-physical-devices}

leaktrail **尚未在真机上测试或实测**。到目前为止的所有结果都来自 iOS 模拟器和 Android 模拟器。已知有些功能在 iPhone 真机上无法使用：原生视图、按类统计原生对象，以及应用内存。

## 它能用于 Expo Go 吗？ {#does-it-work-with-expo-go}

JavaScript 检查可以在 Expo Go 中使用（泄漏、疑似泄漏、增长）。部分原生工具不行：

- Android 原生视图、图片和原生内存持有者需要你的应用的 debug 构建（`npx expo run:android`）。
- 在 iOS 模拟器上，`leaktrail native --launch` 默认使用 Expo Go。

参见[原生内存](/zh-cn/guides/native-memory/)。

## 为什么不直接用 React Native DevTools 的 Memory 标签页？ {#why-not-just-use-the-memory-tab-in-react-native-devtools}

可以用，而且 leaktrail 使用的是同一个调试器连接。区别在于围绕快照所做的工作：

- leaktrail 监视卸载，所以它知道**哪些**对象应该已经消失：已关闭的组件。
- 它找出从 GC 根到每个对象的路径，并**排除**只被 React DevTools、React 内部实现和仅开发环境的 Hermes 作用域持有的路径。
- 它把路径映射到你的代码（`file:line`），给出**类型**和修复提示，以及一个**稳定的签名**。
- 它可以**在你不在场时**运行：在 CI 中配合退出码和基线、在 E2E 测试内部，或由编码智能体 调用。
- 它还会检查 JS 堆看不到的东西：原生视图、原生内存和图片（部分平台）。

## 它在 npm 上吗？ {#is-it-on-npm}

是的。用 `npm i -D leaktrail` 安装，用 `npx leaktrail` 运行。参见[安装](/zh-cn/getting-started/install/)。
