---
title: 概览
description: 让 leaktrail 包裹你的 E2E 运行器（Maestro、Detox、e2e.com、Appium 或任何命令）运行，在测试内部调用它，并在出现新泄漏时让 CI 失败。
sidebar:
  order: 1
---

leaktrail 可以在你的 E2E 测试操作应用时观察它，并在应用仍在运行时判定泄漏。它不绑定某一个运行器：它包裹你的测试命令，测试通过 HTTP 与它通信。

| 运行器 | 页面 | 是否已与 leaktrail 一起运行过？ |
|---|---|---|
| [Maestro](https://docs.maestro.dev/) | [Maestro](/zh-cn/e2e/maestro/) | **是**：Maestro 2.10.0，Android 模拟器（2026-12-16）和 iOS 模拟器（2026-12-17） |
| [Detox](https://wix.github.io/Detox/) | [Detox](/zh-cn/e2e/detox/) | **是**：Detox 20.51.4 + Jest 29，Android 模拟器（2026-12-16）和 iOS 模拟器（2026-12-17） |
| [e2e.com](https://e2e.com/docs) | [e2e.com](/zh-cn/e2e/e2e-com/) | **是**：e2e 0.26.1 + @e2e-dev/mobile 0.13.1，Android 模拟器（2026-12-16）和 iOS 模拟器（2026-12-17） |
| [Appium](https://appium.io/docs/en/latest/)、[WebdriverIO](https://webdriver.io/docs/gettingstarted)、你自己的脚本 | [其他运行器](/zh-cn/e2e/other-runners/) | 否。它们会使用相同的 HTTP 调用 |

在每次运行中，干净的页面都通过了，而带有泄漏定时器的页面让测试失败，并给出泄漏及其所在行。这些运行使用的是仓库中的测试应用，即 Metro 上的开发构建，分别在 Android 模拟器和 iOS 模拟器上运行。

在 E2E 中使用 leaktrail 有两种方式：

| 方式 | 何时使用 |
|---|---|
| [`leaktrail e2e -- <command>`](#leaktrail-e2e) | 你已经有 E2E 测试。leaktrail 包裹你的命令。 |
| [`leaktrail run --flow flow.json`](/zh-cn/e2e/scripted-flows/) | 你没有运行器。leaktrail 用一个小型 JSON 流程(flow)自己操作应用。 |

两种方式都需要 Metro 上的开发构建，并且与 leaktrail 在同一台电脑上。

## `leaktrail e2e` {#leaktrail-e2e}

包裹你现有的命令。`--` 之后的所有内容都是你的运行器的命令。

```sh
cd my-app        # your app's project folder
leaktrail e2e --visits 3 -- maestro test .maestro/
leaktrail e2e -- npx detox test -c android.emu.debug
```

会发生什么：

1. leaktrail 连接到应用，并在整个运行期间保持连接。当运行器重新启动或重新加载应用时，leaktrail 会把它的运行时重新放进去。
2. **测试运行期间，它从不强制 GC，也从不拍摄快照。** 测试操作应用时，应用不会被暂停。
3. 判定（一次 GC + 一个堆快照，与 `leaktrail check` 相同）会在以下时机运行：
   - 在测试内部，当测试请求时（参见[控制端点](#from-inside-a-test)），或
   - 在你的命令退出后运行一次，如果应用仍在运行。

:::caution[从应用的文件夹运行]
leaktrail 使用当前文件夹（或 `--root`）来区分你的代码和库。如果从其他文件夹启动，你自己文件中的泄漏会被报告为 `library`，并附带 “no code of your app is on the path”。我们第一次运行 Maestro 时就发生了这种情况，那次是从流程文件夹启动的。从应用文件夹启动时，同一个泄漏被报告为 `timer`，原因也正确。
:::

:::caution[在运行器关闭应用之前检查]
许多运行器会在结束时关闭应用。如果运行结束后应用已经不在了，就无法运行任何检查。请在测试内部、在运行器关闭应用之前调用检查。
:::

### 选项 {#options}

| 选项 | 默认值 | 含义 |
|---|---|---|
| `--visits N` | — | 测试打开并关闭页面的次数。用于“每次访问”的数字。 |
| `--json [file]` | 未指定文件时为 `leaktrail-report.json` | 写入报告。一次检查：一个报告对象。多次检查：一个报告数组。 |
| `--fail-on-new --baseline old.json` | — | 只在签名不在基线中的泄漏出现时失败。参见[基线](#baselines)。 |
| `--no-native` | — | Android 调试构建：跳过原生堆转储。 |
| `--no-final-check` | — | 命令退出后不进行检查。 |
| `--ctl-port 4420` | `4420` | 用于测试内检查的控制端点端口。 |
| `--ui-port 4410` | `4410` | 实时仪表盘的端口。 |
| `--no-open` | — | 不在浏览器中打开仪表盘。 |
| `--no-ui` | — | 无界面运行：没有仪表盘。 |
| `--root <folder>` | 当前文件夹 | 你的应用的项目文件夹。参见上面的提醒。 |
| `--port`、`--device`、`--serial`、`--udid` | `8081` | 指定哪个 Metro 和哪个应用。 |

除非设置了 `CI` 环境变量或传入了 `--no-open`，运行期间会打开实时仪表盘。使用 `--no-ui` 时，仪表盘完全不会运行。

### 退出码 {#exit-codes}

| 代码 | 含义 |
|---|---|
| 运行器的代码 | 你的运行器失败了。它的退出码优先。 |
| `1` | 运行器通过了，并且 leaktrail 发现了泄漏（使用 `--fail-on-new` 时为新泄漏）。 |
| `0` | 运行器通过了，并且没有发现泄漏（或没有新泄漏）。 |
| `127` | 无法启动运行器命令。 |
| `2` | leaktrail 本身失败了（例如，控制端口已被占用）。 |

### 在测试内部 {#from-inside-a-test}

运行器会得到环境变量 `LEAKTRAIL_URL`（默认 `http://127.0.0.1:4420`）。测试可以调用它，在合适的时机进行判定，例如在运行器关闭应用之前。

控制端点有三个路由：

| 路由 | 作用 |
|---|---|
| `POST $LEAKTRAIL_URL/check` | 立即判定。请求体：`{ "name": "...", "visits": 3 }`。会为拍摄快照暂停应用。 |
| `POST $LEAKTRAIL_URL/reset` | 忘记此前已关闭的组件，这样下一次检查只覆盖当前测试。不会暂停。 |
| `GET $LEAKTRAIL_URL/status` | `{ attached, app, dashboard }`。 |

### 测试内客户端（Node 运行器） {#the-in-test-client-node-runners}

使用测试内客户端。当测试不是在 `leaktrail e2e` 下运行时，每个调用都不做任何事，因此没有它你的测试照样可以运行。

```js
const { leaktrailCheck, leaktrailReset } = require('leaktrail/e2e-client');

beforeAll(() => leaktrailReset());                                   // forget screens from earlier tests
afterAll(() => leaktrailCheck({ name: 'chat flow', visits: 3 }));    // throws on leaks
```

`leaktrailCheck(options)`：

| 选项 | 默认值 | 含义 |
|---|---|---|
| `name` | — | 这次检查在报告中的名称。 |
| `visits` | — | 测试进行了多少次访问。 |
| `fail` | `true` | 发现泄漏（或新泄漏）时抛出错误。设为 `false` 则只获取结果。 |
| `timeoutMs` | `120000` | 超过这个时间后放弃。 |
| `url` | `LEAKTRAIL_URL` | 控制端点。 |

它返回 `{ ok, againstBaseline, leaks, notLeaks, native, text }`。每个泄漏都有 `id`、`component`、`type`、`retainedBytes`、`held`、`closed`、`culprit`、`signature` 和 `isNew`。在 `leaktrail e2e` 之外，它返回 `{ skipped: true, reason }`。

`leaktrailReset({ name })` 返回 `{ ok }`，在 `leaktrail e2e` 之外返回 `{ skipped: true }`。可选的 `name` 会在仪表盘上显示为 “start of <name>”。在 ES module 中也可以从 `leaktrail/e2e-client` 用 `import` 导入。

对于 Maestro，请改用 [Maestro 页面](/zh-cn/e2e/maestro/)上的两个脚本。

## 基线 {#baselines}

基线让 CI 只在出现**新**泄漏时失败，而不是在已知泄漏上失败。

1. 把一份报告保存为基线：
   ```sh
   leaktrail e2e --json leaktrail-baseline.json -- maestro test flows/
   ```
2. 之后的运行会与它比较：
   ```sh
   leaktrail e2e --fail-on-new --baseline leaktrail-baseline.json -- maestro test flows/
   ```

泄漏按它们的**签名**匹配，例如 `timer:TimerScreen@src/TimerScreen.tsx:12`。签名的格式是 `type:Component@file:line`。只要根源位置所在的行不移动，它在不同运行和不同机器之间就保持不变。

- 如果基线文件不存在，每个泄漏都算作新泄漏。
- 请使用**单次**检查的报告作为基线。当 `e2e` 运行了多次检查时，它的 `--json` 文件是一个数组，而当前的代码在其中找不到任何泄漏，因此每个泄漏都会算作新泄漏。
- `leaktrail check` 和 `leaktrail run` 接受同样的两个参数。

对于你有意接受的泄漏，请优先使用[忽略规则](/zh-cn/guides/accepting-leaks/)：它们带有原因，并由团队共享。
