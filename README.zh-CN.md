<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/leaktrail-logo-dark.png">
  <img src="brand/leaktrail-logo-light.png" alt="leaktrail" height="56">
</picture>

### 找出你的 React Native 应用始终不肯释放的页面

照常使用你的应用，或照常运行 E2E 测试。<br>
leaktrail 用堆快照确认每一处泄漏，并指出持有它的那一行代码。

[![npm](https://img.shields.io/npm/v/leaktrail?color=1b6fe0&label=npm)](https://www.npmjs.com/package/leaktrail)
[![CI](https://github.com/dev-eyoungmin/leaktrail/actions/workflows/ci.yml/badge.svg)](https://github.com/dev-eyoungmin/leaktrail/actions/workflows/ci.yml)
[![Node](https://img.shields.io/badge/node-%E2%89%A522-3c873a)](#环境要求)
[![License: MIT](https://img.shields.io/badge/license-MIT-lightgrey)](LICENSE)

[**文档**](https://dev-eyoungmin.github.io/leaktrail/zh-cn/) · [快速开始](#快速开始) · [命令](#命令) · [E2E 与 CI](#e2e-测试与-ci) · [限制](#限制)

[English](README.md) · [한국어](README.ko.md) · [日本語](README.ja.md) · **简体中文**

<br>

<img src="docs/img/dashboard-leak.png" alt="leaktrail 仪表盘：一个已确认的泄漏，一个从未移除的事件监听器，带有从 GC 根出发的路径和根源位置所在的行" width="760">

</div>

<br>

> [!NOTE]
> **0.1.0 是早期版本。** 它支持 iOS 模拟器和 Android 模拟器上的 Hermes 开发构建。它已在真实应用上验证过，但尚未在真机上、也尚未在大量应用上验证。参见[限制](#限制)。

## 快速开始

在 Metro 上运行着应用时（`npx expo start`、`npx react-native start`），在你的应用项目中运行：

```sh
npm i -D leaktrail
npx leaktrail          # opens the live dashboard
```

1. **打开并关闭几个页面。** GC 之后仍被持有的已关闭组件会出现在 *Leak suspects* 下。
2. **Check now** 一次性判断所有已关闭的组件（一次 GC；JS 线程暂停数十 ms）。
3. **Confirm now** 获取堆快照，并打开每个泄漏，显示它的路径和根源位置所在的行（暂停约 1–5 秒，按下之前会先显示）。

同样的报告也可以在终端中查看，可直接用于 CI：

```
LEAKS (1)
  L1  TimerScreen            timer                3.0 KB  (1.0 KB/visit)  3/3 visits — grows every visit
      where    App > TimerScreen
      culprit  src/TimerScreen.tsx:12 — setInterval callback is still scheduled (never cleared)
      path     fn src/TimerScreen.tsx:12 → TimerScreen
      id       timer:TimerScreen@src/TimerScreen.tsx:12
```

## 功能

| | |
|---|---|
| **无需在应用中安装任何东西** | 通过 Metro 的调试器连接应用，这和 React Native DevTools 使用的是同一个连接。不改代码，不加原生模块，不需要重新构建。发布构建中不会添加任何东西。 |
| **在你使用应用时监视** | 在应用自身的 GC 之后仍然存活的已关闭组件会成为*疑似泄漏*。监视从不强制 GC。 |
| **用证据确认** | 一份 Hermes 堆快照给出从 GC 根出发的最短路径、来自源码映射的根源位置 `file:line`、保留大小、泄漏类型，以及用于 CI 基线的稳定签名。只被开发工具持有的路径会被排除。 |
| **不只是已关闭的页面** | 关闭后仍在运行的工作（定时器、对已卸载组件的 `setState`）、每次访问都增长的内存、整个应用的内存、删除后仍然存活的原生视图、谁持有原生内存（Android，`heapprofd`），以及尺寸过大的位图。 |
| **适用于人、CI 和智能体** | 实时仪表盘和终端 UI、带退出码和基线的 CLI、适用于任意运行器的 E2E 包装，以及一个 MCP 服务器。 |

泄漏类型：`timer`、`subscription`、`event-listener`、`global-reference`、`navigation`、`animation`、`library`、`unknown`。

## 环境要求

- 运行 Metro 的电脑上装有 **Node.js 22 或更新版本**。
- 一个使用 **Hermes** 的 React Native 应用，以**开发构建**（或 Expo Go）运行，并由 Metro 提供服务。
- 一台 **iOS 模拟器**或 **Android 模拟器**。Android 应用通过 `adb reverse` 连接 Metro；如果缺少，leaktrail 会自动添加。

不先安装也可以运行 `npx leaktrail`。下面的命令写成 `leaktrail ...`；在项目中请输入 `npx leaktrail ...`。

## 命令

| 命令 | 作用 | 是否暂停应用？ |
|---|---|---|
| `leaktrail` / `leaktrail ui` | 为 Metro 端口上的每个应用提供实时仪表盘 | 仅在 Check now、Confirm 和自动检查时 |
| `leaktrail watch` | 在终端中实时显示疑似泄漏 | 从不 |
| `leaktrail status` | 以 JSON 输出监视模式看到的内容 | 应用空闲后运行一次 GC（数十 ms） |
| `leaktrail check [--json out.json]` | 用堆快照判断到目前为止已关闭的所有组件 | 约 1–2 秒 |
| `leaktrail run --flow flow.json` | 把脚本流程运行 N 次，然后检查 | 约 1–2 秒 |
| `leaktrail growth [--visits N]` | 每次访问都增长的内容、每次访问的内存、谁持有原生内存 | 每份快照约 1 秒 |
| `leaktrail e2e -- <command>` | 在 leaktrail 监视下运行任意 E2E 运行器 | 仅在检查时 |
| `leaktrail native` | iOS 模拟器：删除后仍然存活的原生视图 | 从不 |
| `leaktrail html <report.json>` | 把保存的报告变成一个仪表盘 HTML 文件 | 从不 |
| `leaktrail ignore <signature> --reason "..."` | 在 `leaktrail.config.json` 中接受一个泄漏 | — |
| `leaktrail mcp` | 基于 stdio 的 MCP 服务器 | — |
| `leaktrail init` | 写入 agent skill 并注册 MCP 服务器 | — |

一个 Metro 上有多个应用？用 `--device "<part of the name>"`、`--serial <adb serial>` 或 `--udid <simulator>` 选择一个，或者用 `leaktrail ui --port 8081,8082` 同时连接多个。所有参数见 `leaktrail --help` 或 [CLI 参考](https://dev-eyoungmin.github.io/leaktrail/zh-cn/reference/cli/)。

## E2E 测试与 CI

把你现有的测试命令包裹起来。leaktrail 会在整个运行过程中监视应用，并在应用仍在运行时进行确认：

```sh
leaktrail e2e --visits 3 -- maestro test .maestro/
leaktrail e2e -- npx detox test -c android.emu.debug
leaktrail e2e -- npx e2e run
```

- 如果运行器失败，退出码就是运行器的退出码。否则发现泄漏时为 1，没有则为 0。
- 使用 `--fail-on-new --baseline <file>` 时，只有不在基线中的泄漏才会导致失败。
- 测试也可以在内部进行判断：使用 `leaktrail/e2e-client` 中的 `leaktrailCheck()` / `leaktrailReset()`，或使用 Maestro 的 `runScript`。
- 已在 Android 模拟器和 iOS 模拟器上配合 [Maestro](https://docs.maestro.dev/)、[Detox](https://wix.github.io/Detox/) 和 [e2e.com](https://e2e.com/docs) 运行过：干净的页面通过了，泄漏定时器的页面失败并指出 `App.tsx:10`。Appium 和 WebdriverIO 没有运行过。示例见 [`examples/e2e/`](examples/e2e/)。

更多：[E2E 概览](https://dev-eyoungmin.github.io/leaktrail/zh-cn/e2e/overview/) · [Maestro](https://dev-eyoungmin.github.io/leaktrail/zh-cn/e2e/maestro/) · [Detox](https://dev-eyoungmin.github.io/leaktrail/zh-cn/e2e/detox/) · [e2e.com](https://dev-eyoungmin.github.io/leaktrail/zh-cn/e2e/e2e-com/) · [CI](https://dev-eyoungmin.github.io/leaktrail/zh-cn/e2e/ci/)

## 编码智能体（MCP）

```sh
leaktrail init         # writes the agent skill and .mcp.json for this project
```

六个工具（`leaktrail_status`、`leaktrail_check`、`leaktrail_get_leak`、`leaktrail_ignore`、`leaktrail_growth_start`、`leaktrail_growth_check`）让智能体可以驱动应用、进行检查，并报告每个泄漏在哪里以及原因。更多内容见[编码智能体](https://dev-eyoungmin.github.io/leaktrail/zh-cn/guides/agents-mcp/)。

## Expo Exact（实验性）

leaktrail 正在扩展到用 [Expo Exact](https://github.com/expo/exact) 构建的应用。Expo Exact 是 Expo 的不依赖 React 的框架。这些检查是在测试应用中手动实测的，尚未加入 leaktrail 的命令。Exact 应用有自己的检查和自己的用语（页面、节点、包、会话）。参见 [Expo Exact](https://dev-eyoungmin.github.io/leaktrail/zh-cn/guides/expo-exact/)。

## 限制

- 仅支持开发构建，并且要与 Metro 在同一台电脑上。发布构建没有调试器连接。
- 尚未在真机上实测。iOS 原生视图和应用内存：仅限模拟器。
- “每次访问都增长”是观察结果，不是证明：一个仍在填充中的缓存看起来也是一样的。

<details>
<summary>更多限制</summary>

<br>

- Android 上的原生视图：仅限 debug 构建，且只在 Confirm 时。原生内存持有者：Android 10+ 的 debug 构建，不能是 Expo Go。小于 64 KB 的分配是采样的，所以它们的大小是估算值。
- 监视时，如果已关闭组件的父组件也已关闭且被 React DevTools 保留，该组件不会显示为疑似泄漏。Confirm 仍会检查它。
- 交给 worklet 的回调（`scheduleOnRN`、`runOnJS`，来自你的代码或某个库）会被 worklet 运行时保留；除非它们仍在被调用，leaktrail 会把它们列为非泄漏。这是根据 react-native-worklets 0.13.1 保留它们的方式发现的。
- 目前已在仓库中的测试应用、两个真实应用、React Navigation 示例应用，以及两个使用 Expo 库（Reanimated、Skia、Gesture Handler 等）的测试应用上验证过。尚未在更多应用上运行以界定误报的范围。

</details>

完整列表见[限制](https://dev-eyoungmin.github.io/leaktrail/zh-cn/concepts/limitations/)，实测的开销见[开销](https://dev-eyoungmin.github.io/leaktrail/zh-cn/concepts/cost/)。

## 文档

**https://dev-eyoungmin.github.io/leaktrail/zh-cn/** — 也有 [English](https://dev-eyoungmin.github.io/leaktrail/)、[한국어](https://dev-eyoungmin.github.io/leaktrail/ko/) 和 [日本語](https://dev-eyoungmin.github.io/leaktrail/ja/) 版本。

| 入门 | 指南 | 参考与概念 |
|---|---|---|
| [简介](https://dev-eyoungmin.github.io/leaktrail/zh-cn/getting-started/introduction/) | [实时仪表盘](https://dev-eyoungmin.github.io/leaktrail/zh-cn/guides/dashboard/) | [CLI](https://dev-eyoungmin.github.io/leaktrail/zh-cn/reference/cli/) |
| [安装](https://dev-eyoungmin.github.io/leaktrail/zh-cn/getting-started/install/) | [终端](https://dev-eyoungmin.github.io/leaktrail/zh-cn/guides/terminal/) | [报告 JSON](https://dev-eyoungmin.github.io/leaktrail/zh-cn/reference/report-json/) |
| [快速开始](https://dev-eyoungmin.github.io/leaktrail/zh-cn/getting-started/quick-start/) | [增长与应用内存](https://dev-eyoungmin.github.io/leaktrail/zh-cn/guides/growth-and-app-memory/) | [泄漏类型](https://dev-eyoungmin.github.io/leaktrail/zh-cn/reference/leak-types/) |
| [故障排查](https://dev-eyoungmin.github.io/leaktrail/zh-cn/help/troubleshooting/) | [原生内存](https://dev-eyoungmin.github.io/leaktrail/zh-cn/guides/native-memory/) | [工作原理](https://dev-eyoungmin.github.io/leaktrail/zh-cn/concepts/how-it-works/) |

## 开发

```sh
npm install             # at the repo root
npm test                # node --test, no device needed
npm run build:cli       # compile packages/cli/src to dist/ (what the npm package ships)
npm run typecheck       # TypeScript strict on the CLI, the dashboard script and the tests
npm run build:runtime   # after editing packages/runtime/src/index.ts
```

```
packages/cli         CLI, analyzer, dashboard (ui/), MCP server, E2E helpers, tests
packages/runtime     the in-app runtime (TypeScript → dist/inject.js, sent over the debugger)
packages/native-ios  iOS simulator dylib for native views
skills/leaktrail     agent skill written by `leaktrail init`
website/             documentation site (Astro + Starlight): cd website && npm install && npm run dev
```

CI 会在 Linux 和 macOS 上运行测试、类型检查、包检查和文档站点构建。设备上的检查目前是手动进行的；相关脚本在 `bench/` 中。更多内容见[开发](https://dev-eyoungmin.github.io/leaktrail/zh-cn/contributing/development/)。

## 致谢与许可证

这个想法来自 Android 的 [LeakCanary](https://square.github.io/leakcanary/)。leaktrail 与它没有共享任何代码。

[MIT](LICENSE)
