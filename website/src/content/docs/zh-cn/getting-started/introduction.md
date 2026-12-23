---
title: 简介
description: leaktrail 是什么、能发现什么、适合谁，以及它不是什么。
sidebar:
  order: 1
---

leaktrail 在 React Native **开发构建**中查找内存泄漏。它适用于运行在 Hermes 上、由 Metro 提供服务的应用。

你像平常一样使用应用，或者运行 E2E 测试。leaktrail 会注意到已经关闭但仍留在内存中的页面。然后它用堆快照逐一确认，并告诉你是谁持有它，精确到 `file:line`。

:::caution[状态]
leaktrail 的版本是 **0.1.x**，是早期版本。用 `npm i -D leaktrail` 从 npm 安装。参见[安装](/zh-cn/getting-started/install/)。

它可以在使用 Hermes 开发构建的 iOS 模拟器和 Android 模拟器上工作。它已在真实应用上检验过，但没有在真机上检验，也没有在大量应用上检验。参见[限制](/zh-cn/concepts/limitations/)。
:::

## 使用方式 {#how-you-use-it}

leaktrail 是一个命令行工具。它通过 Metro 的调试器连接到你的应用，也就是 React Native DevTools 使用的同一个连接。你不需要在应用中添加代码、原生模块或库，也不需要重新构建应用。

它为你提供：

- 浏览器中的实时**仪表盘**和**终端 UI**；
- **堆快照确认**，给出保留路径和根源位置 `file:line`；
- 检查**每次访问都增长**的内存、**整个应用的内存**以及**原生内存**；
- 一个适用于任何测试运行器的 **E2E 包装器**；
- 一个面向编码智能体的 **MCP 服务器**。

## 能发现什么 {#what-it-finds}

| 发现 | 含义 |
|---|---|
| 疑似泄漏 | 在应用自身的垃圾回收（GC）之后仍然存活的已关闭组件。这是一个信号，不是证据。 |
| 泄漏 | 经堆快照确认的疑似泄漏。它有类型、根源位置 `file:line`、保留路径、保留大小和一个稳定的签名。 |
| 关闭后仍在运行 | 已关闭的页面仍在运行：每次访问都会重新创建的重复定时器，或者向已卸载组件发送的 `setState`。 |
| 每次访问都增长 | 每次打开并关闭一个页面时都会变大的内存，但并没有已关闭的页面被保留（例如缓存、列表、Map 或监听器数组）。这是观察结果，不是证明。 |
| 应用内存 | 整个应用的内存，每 10 s 从应用外部读取一次（原生堆、图形、位图、JS 堆）。 |
| 原生视图 | React Native 已删除但仍被某处持有的原生视图（iOS 模拟器；Android 调试构建在 Confirm 时）。 |
| 原生内存的持有者 | 在访问期间分配且仍被持有的原生内存，按离分配点最近的代码分组（Android 调试构建，Android 10+）。 |
| 图片 | 被已删除的视图或静态字段持有的位图，以及解码尺寸远大于绘制尺寸的图片（Android 调试构建）。 |

每个泄漏都会被归为以下类型之一：`timer`、`subscription`、`event-listener`、`global-reference`、`navigation`、`animation`、`library` 或 `unknown`。参见[泄漏类型](/zh-cn/reference/leak-types/)。

## 适合谁 {#who-it-is-for}

- **开发者。** 打开仪表盘，使用应用，觉得不对劲时按 **Confirm now**。参见[快速开始](/zh-cn/getting-started/quick-start/)。
- **CI。** 用 `leaktrail e2e` 包装你的 E2E 命令。发现泄漏时它以 1 退出，并且可以对照基线只在出现新泄漏时失败。参见[E2E 测试与 CI](/zh-cn/e2e/overview/)。
- **编码智能体。** `leaktrail init` 会写入一个智能体技能并注册 MCP 服务器。智能体可以读取疑似泄漏、确认泄漏并运行增长检查。参见[智能体与 MCP](/zh-cn/guides/agents-mcp/)。

## 它不是什么 {#what-it-is-not}

- **不适用于发布构建。** 发布构建没有调试器连接，因此 leaktrail 无法连接到它们。它也不会向发布构建添加任何东西。
- **不是生产环境监控。** leaktrail 在你开发或测试时，运行在与 Metro 相同的电脑上。它不从用户的设备收集数据。
- **不是通用的内存分析器。** 它查找留在内存中的已关闭页面，以及每次访问都增长的内存。其他问题请使用你所在平台的性能分析工具。

这个想法来自 Android 的 LeakCanary；leaktrail 与它没有共享任何代码。
