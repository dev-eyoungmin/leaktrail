---
title: 开发
description: 仓库结构、如何运行测试和类型检查，以及如何重新构建应用内运行时。
sidebar:
  order: 1
---

本页面向参与开发 leaktrail 本身的人。

## 仓库结构 {#repository-layout}

```
packages/cli        CLI, analyzer, dashboard (ui/index.html + src/ui/app.ts), MCP server, E2E helpers
packages/runtime    the in-app runtime (TypeScript → dist/inject.js, sent over the debugger)
packages/native-ios iOS simulator dylib for native views
skills/leaktrail    agent skill written by `leaktrail init`
```

`packages/cli` 内部：

| 路径 | 它是什么 |
|---|---|
| `src/bin/leaktrail.ts` | CLI 入口和参数解析。 |
| `src/lib/` | 其余所有部分：Metro/CDP 连接、分析器、增长检查、应用内存、原生工具、仪表盘服务器、终端 UI、MCP 服务器、E2E 包装器。 |
| `ui/` | 仪表盘页面（`index.html`、`src/ui/app.ts`）。 |
| `e2e-client.cjs`、`src/e2e-client.ts`、`e2e/` | 用于在测试内部进行检查的辅助工具（Jest、Detox、Maestro）。 |
| `test/` | 测试（不需要设备）。 |

## 设置 {#set-up}

```sh
npm install          # at the repo root: react + react-test-renderer for the runtime tests
```

还要在 `packages/cli` 中运行 `npm install`，安装 CLI 自己的依赖。参见[安装](/zh-cn/getting-started/install/)。

## 运行测试 {#run-the-tests}

```sh
npm test             # node --test, no device needed (about 20 s)
```

这些测试不使用设备：

| 文件 | 覆盖什么 |
|---|---|
| `packages/cli/test/analyze.test.ts` | 分析器，基于按 Hermes 格式构造的堆快照（`test/helpers/heap.ts`）：哪些不是泄漏（只有探针、React DevTools、弱引用），带有来自 source map 的 `file:line` 的定时器 / 模块变量 / 库泄漏，库交给 worklet 的回调（不再被调用时不是泄漏，仍被调用时是 `animation` 泄漏），多次访问后的增长，缺少标记的情况 |
| `packages/cli/test/snapshot.test.ts` | 流式快照解析器在任意分块大小下与 `JSON.parse` 的对比、被截断的传输、修复多余的 Hermes 边 |
| `packages/cli/test/config.test.ts` | 签名、`leaktrail.config.json` 的查找、忽略条目、基线 |
| `packages/cli/test/format.test.ts` | 报告文本 |
| `packages/cli/test/native-heap.test.ts` | 基于测试中构造的 heapprofd 跟踪数据的原生内存持有者（持有者、排除已释放和一次性的内存、仅调试时的种类），以及 iOS `heap` 的类差异 |
| `packages/cli/test/device.test.ts` | 多个应用共用 Metro 时选择其中一个 |
| `packages/cli/test/devices.test.ts` | 一个仪表盘中的多个应用：在模拟的 Metro 上每个应用一个会话、空闲端口、按应用的请求、页面及其脚本（`/app.js`）；终端中带标签的行和泄漏链接 |
| `packages/cli/test/errors.test.ts` | `asError`：catch 块收到的任何东西都会变成带有可读消息的 Error，并保留 `code` 和 `targets` |
| `packages/cli/test/analyze-pool.test.ts` | 在 worker 线程中进行的 Confirm 分析：与主线程上的结果相同、同时运行两个、快照的数组被移动而不是复制 |
| `packages/cli/test/cli.test.ts` | 作为进程运行的 CLI：帮助、`e2e` 的退出码和控制端点、测试内客户端、基于 stdio 的 MCP 服务器 |
| `packages/runtime/test/runtime.test.mjs` | 在真实 React 渲染器中运行的运行时，用一个替身代替 Hermes 的 GC 计数器：泄漏的组件在 GC 之后成为疑似泄漏，干净的组件被释放，`collect()` / `release()` |

`packages/cli/test/` 文件夹中还有 `choose-text.test.ts`、`core.test.ts`、`format-nosnapshot.test.ts`、`growth.test.ts`、`memory.test.ts`、`newest-pages.test.ts` 和 `terminal.test.ts`，上表还没有描述它们。总计：67 个测试（2026-12-17）。

## 类型检查 {#type-check}

```sh
npm run typecheck
```

它以 `strict` 模式检查 CLI 的 TypeScript 源码（`packages/cli/src`）、仪表盘页面的脚本（`src/ui/app.ts`）和测试，不生成文件。`npm run build:cli` 把 `src/` 编译到 `dist/`，npm 包里装的就是它。测试直接运行 `.ts` 文件（Node.js 22.18 或更新版本会去掉类型）。

## 重新构建运行时 {#rebuild-the-runtime}

应用内运行时用 TypeScript 编写，位于 `packages/runtime/src/index.ts`。leaktrail 把构建出的文件 `packages/runtime/dist/inject.js` 发送到应用中。

```sh
npm run build:runtime  # after editing packages/runtime/src/index.ts
```

仍在运行旧运行时的应用会打印版本警告。重新加载应用以加载新的运行时。

## iOS 原生库 {#the-ios-native-library}

用于原生视图的 iOS 模拟器库位于 `packages/native-ios`。用 `packages/native-ios/build.sh` 构建它。`leaktrail native --launch` 会加载 `packages/native-ios/dist/leaktrail-native.dylib`。

## CI {#ci}

`.github/workflows/ci.yml` 在 Linux 和 macOS 上、使用 Node 22 和 24 运行：

- `npm ci`（仓库和 `packages/cli`）、`npm run build:runtime`，然后检查仓库中已构建的运行时与其源码一致；
- `npm test` 和 `npm run typecheck`；
- 仅在 macOS 上：`packages/native-ios/build.sh`，然后在 `packages/cli` 中运行 `npm pack --dry-run`，并检查包中包含 CLI、运行时、dylib 和技能；
- 文档站点的构建（`website/`）。

该工作流尚未在 GitHub 上运行过。它的各个步骤是在仓库的一份干净副本上手动运行的（macOS，Node 22，2026-12-17）：67 个测试通过，没有类型错误，包中有 42 个文件，站点构建成功。没有尝试 Linux 和 Node 24。设备检查不在 CI 中：它们需要一个运行着应用和 Metro 的模拟器。

## 翻译 {#translations}

文档提供英语、韩语、日语和简体中文版本。英文页面是原文，译文以相同的文件名放在 `ko/`、`ja/`、`zh-cn/` 下。CLI 输出、终端 UI 和仪表盘只有英文，因此工具输出的文字在所有语言中都保留英文。

修改英文页面时，请在同一次提交中同时修改三份译文。有两个脚本负责检查（都会在 CI 中运行）：

- `node scripts/check-i18n.mjs`（在 `website/` 中运行）：每个页面在各语言中都存在，frontmatter 有效，标题一致并保留英文 id（`## 标题 {#english-id}`，这样 `#anchor` 链接在所有语言中都能用），代码块相同，链接留在该页面的语言中。
- `npm run build` 之后运行 `node scripts/check-rendered.mjs`：页面上没有以文字形式出现的 `**`。如果结尾的 `**` 紧跟在标点之后、后面又紧接文字（`**Ignore…**的`），就不会显示为粗体。

译文于 2026-12-17 由 AI 模型生成，并用这些脚本检查过。尚未由精通各语言的人审阅。

## 设备上的检查 {#on-device-checks}

设备上的检查（连接、在 Hermes 上 Confirm、Android 堆转储、仪表盘）目前是**手动**进行的。相关脚本在 `bench/` 中。
