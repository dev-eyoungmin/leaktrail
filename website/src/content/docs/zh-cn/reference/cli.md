---
title: CLI
description: leaktrail 的每个命令和参数，包括默认值和退出码。
tableOfContents:
  maxHeadingLevel: 2
sidebar:
  order: 1
---

运行 `leaktrail --help` 可以看到本页的简短版本。在你的应用项目中，请把 `leaktrail` 输入为 `npx leaktrail`。参见[安装](/zh-cn/getting-started/install/)。

:::note
**Example** 下的输出展示的是真实格式，但其中的值（设备名称、大小、时间）只是示意，并非来自某一次记录下来的运行。
:::

下面每个命令都包含相同的部分：用法、选项、输出、示例、是否暂停应用、支持情况和注意事项。标有“（`--help` 中未列出）”的选项可以使用，但 `--help` 不会列出它们。

## 命令一览 {#overview}

| 命令 | 作用 | 是否暂停应用 |
|---|---|---|
| [`leaktrail ui`](#leaktrail-ui) | 浏览器中的实时仪表盘，外加终端 UI。只输入 `leaktrail` 效果相同。 | 仅在 Check now、自动检查和 Confirm 时 |
| [`leaktrail watch`](#leaktrail-watch) | 在终端中实时显示疑似泄漏。 | 从不 |
| [`leaktrail status`](#leaktrail-status) | 以 JSON 输出监视模式看到的内容。 | 应用空闲后运行一次 GC（数十 ms） |
| [`leaktrail check`](#leaktrail-check) | 用堆快照判断到目前为止已关闭的所有组件。 | 堆快照：约 1–5 秒 |
| [`leaktrail run`](#leaktrail-run) | 把脚本流程运行 N 次，然后检查。 | 堆快照，另加一份用于增长检查（3 次以上访问） |
| [`leaktrail growth`](#leaktrail-growth) | 快照，你打开并关闭页面，再快照。 | 两份堆快照 |
| [`leaktrail e2e`](#leaktrail-e2e) | 在 leaktrail 监视下运行任意 E2E 运行器。 | 仅在检查时 |
| [`leaktrail native`](#leaktrail-native) | iOS 模拟器：删除后仍然存活的原生视图。 | 从不 |
| [`leaktrail html`](#leaktrail-html) | 把保存的 JSON 报告变成一个仪表盘 HTML 文件。 | 不暂停 |
| [`leaktrail ignore`](#leaktrail-ignore) | 在 `leaktrail.config.json` 中接受一个泄漏。 | — |
| [`leaktrail mcp`](#leaktrail-mcp) | 基于 stdio 的 MCP 服务器。 | — |
| [`leaktrail init`](#leaktrail-init) | 写入 agent skill 并注册 MCP 服务器。 | — |
| `leaktrail --help` | 打印用法。也可用 `help`、`-h`。 | — |
| `leaktrail --version` | 打印版本。也可用 `version`、`-v`。 | — |

暂停时间是在模拟器上实测的，不是在真机上。参见[开销](/zh-cn/concepts/cost/)。

一个 Metro 上有多个应用？用 `--device`、`--serial` 或 `--udid` 选择一个。参见[多台设备](/zh-cn/guides/several-devices/)。对于 Android 应用，需要连接应用的命令会在缺少时添加 `adb reverse tcp:<port>`。

## `leaktrail ui` {#leaktrail-ui}

浏览器中的实时仪表盘，外加终端 UI。不带命令、或只带选项运行 `leaktrail` 时，执行的就是 `ui`。

### 用法 {#usage}

```sh
leaktrail ui [--port 8081] [--ui-port 4410] [--no-open] [--ios-classes]
```

### 选项 {#options}

| 名称 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `--port` | number 或列表 | `8081` | Metro 端口。用逗号分隔的列表可以监视多个 Metro 服务器：`--port 8081,8082`。 |
| `--ui-port` | number | `4410` | 仪表盘页面在 `127.0.0.1` 上的端口。 |
| `--no-open` | flag | 关 | 不打开浏览器。 |
| `--ios-classes` | flag | 关 | iOS 模拟器：在增长检查中按类列出原生对象。每次扫描约多花 10 秒。 |
| `--stacks` | flag | 关 | 连接期间记录对象创建的位置，让 Check now 找到的泄漏显示调用栈。会让应用的内存分配变慢（在分配密集的循环里测得 2–6 倍）。连接前创建的对象没有调用栈。 |
| `--toast` | flag | 关闭 | Confirm 发现泄漏时，在应用画面上显示一行。仅限开发构建；iOS 仅限用 `leaktrail native --launch` 启动的模拟器。见[应用内通知](/zh-cn/guides/dashboard/#in-app-notice)。 |
| `--device` | string | — | 只连接一个应用：设备名称的一部分、AVD 名称、app id、adb 序列号、模拟器 UDID 或 Metro 的设备 id。 |
| `--serial` | string | — | 按 adb 序列号连接一台 Android 设备。 |
| `--udid` | string | — | 连接一台 iOS 模拟器。 |

不提供 `--device`、`--serial` 或 `--udid` 时，会连接这些端口上的所有应用。

### 输出 {#output}

位于 `http://127.0.0.1:4410` 的仪表盘，以及一个终端 UI（输出不是终端时为纯文本行）。它会一直运行，直到你用 Ctrl+C 停止。

### 示例 {#example}

```sh
leaktrail --port 8081,8082 --no-open
```

### 是否暂停应用 {#pauses-the-app}

仅在 Check now 和自动检查（应用空闲后运行一次 GC，数十 ms）以及 Confirm（堆快照，约 1–5 秒，取决于堆的大小）时。只有被检查的那个应用会暂停。

### 支持情况 {#support}

| iOS 模拟器 | Android 模拟器 | 真机 | Expo Go | 发布构建 |
|---|---|---|---|---|
| 是 | 是 | 未测试 | 是，限 JS 功能 | 否 |

### 注意事项 {#notes}

- 应用内存每 10 秒从应用外部读取一次：Android 上用 `dumpsys meminfo`，iOS 模拟器上用 `footprint`。iPhone 真机上不读取。
- Android 原生视图（Confirm 时）和原生内存持有者需要 debug 构建，不能是 Expo Go。原生内存持有者还需要 Android 10+。
- 自动检查启动时是开启的。设置 `LEAKTRAIL_AUTO_CHECK=0` 可以让它启动时关闭。
- 指南：[仪表盘](/zh-cn/guides/dashboard/)、[终端](/zh-cn/guides/terminal/)。

## `leaktrail watch` {#leaktrail-watch}

在终端中实时显示疑似泄漏，依据的是应用自身的 GC。

### 用法 {#usage-1}

```sh
leaktrail watch [--port 8081] [--cost]
```

### 选项 {#options-1}

| 名称 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `--port` | number | `8081` | Metro 端口。 |
| `--cost` | flag | 关 | 每分钟打印一次 leaktrail 自身在应用中的开销。 |
| `--interval` | ms | `5000` | 读取疑似泄漏的间隔。（`--help` 中未列出） |
| `--root` | folder | 当前目录 | 项目根目录，用于持续运行的定时器的文件路径。（`--help` 中未列出） |
| `--device`、`--serial`、`--udid` | string | — | 多个应用共用 Metro 时选择哪一个。 |

### 输出 {#output-1}

每个事件一行，带时间：已连接、疑似泄漏、"still growing"、页面关闭后仍在运行的 setInterval、被 React DevTools 保留的组件、重新加载和重新连接。它会一直运行，直到你停止它。

退出码：Metro 上有多个应用且没有选择任何一个时为 2。否则会一直运行。

### 示例 {#example-1}

```sh
$ leaktrail watch
[10:42:03] attached to iPhone 16 · iOS 18.2 · simulator · development build · RN 0.81.4 (runtime injected, nothing installed in the app)
           watching every stateful component that unmounts; no forced GC, no snapshot, nothing drawn in the app
[10:42:38] suspect: TimerScreen — 2 of 2 unmounted instances still receive setState (a timer or subscription is still wired to them)
           where App > TimerScreen
```

### 是否暂停应用 {#pauses-the-app-1}

从不。它不会强制 GC，也不会获取快照。

### 支持情况 {#support-1}

| iOS 模拟器 | Android 模拟器 | 真机 | Expo Go | 发布构建 |
|---|---|---|---|---|
| 是 | 是 | 未测试 | 是 | 否 |

### 注意事项 {#notes-1}

重新加载后它会重新连接。如果你用 `--device` 选择的应用还不在，它会等待。

## `leaktrail status` {#leaktrail-status}

以 JSON 输出监视模式到目前为止看到的内容。`leaktrail suspects` 是同一个命令。

### 用法 {#usage-2}

```sh
leaktrail status [--port 8081]
```

### 选项 {#options-2}

| 名称 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `--port` | number | `8081` | Metro 端口。 |
| `--udid` | string | — | 启动了多台模拟器时，用于原生视图报告的 iOS 模拟器。同时也用于选择应用。 |
| `--device`、`--serial` | string | — | 多个应用共用 Metro 时选择哪一个。 |

### 输出 {#output-2}

JSON，包含：`app`、`runtime`、`checkNow`（`ranGC`、`jsBlockedMs`、`waitedForIdleMs`，或 `reason`）、`unmounted`、`collected`、`suspects`（每项有 `component`、`screen`、`path`、`unmounted`、`stillReceivingSetState`、`aliveAfterGC`）、`keptByDevTools`、`native`（iOS 模拟器）、`work` 和 `cost`。

退出码：0，leaktrail 失败时为 2。

### 示例 {#example-2}

```sh
leaktrail status --device "Pixel" > status.json
```

### 是否暂停应用 {#pauses-the-app-2}

应用空闲后运行一次 GC（数十 ms）。

### 支持情况 {#support-2}

| iOS 模拟器 | Android 模拟器 | 真机 | Expo Go | 发布构建 |
|---|---|---|---|---|
| 是 | 是 | 未测试 | 是 | 否 |

### 注意事项 {#notes-2}

<details><summary>为什么没有运行 GC？</summary>

`status` 会先等待最多 4 秒让应用空闲，然后运行一次 GC 来判断已关闭的组件。如果应用一直繁忙，就不会运行 GC。leaktrail 刚把运行时注入应用时也不会运行 GC：监视从那时开始。`checkNow` 字段会说明发生了什么。

</details>

疑似泄漏不是已确认的泄漏。请在测试实例上用 [`check`](#leaktrail-check) 确认。

## `leaktrail check` {#leaktrail-check}

判断自 leaktrail 连接以来关闭的所有组件：GC、堆快照，然后输出报告。在你自己完成操作步骤后，在测试实例上使用它。

### 用法 {#usage-3}

```sh
leaktrail check [--json out.json] [--visits N]
                [--fail-on-new --baseline old.json]
                [--no-native] [--keep-dump f.hprof]
                [--html report.html]
```

### 选项 {#options-3}

| 名称 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `--json` | file | 不指定文件时为 `leaktrail-report.json` | 同时把报告写成 JSON。参见[报告 JSON](/zh-cn/reference/report-json/)。 |
| `--html` | 文件 | 不给文件时为 `leaktrail-report.html` | 同时把仪表盘写成一个 HTML 文件。见 [`leaktrail html`](#leaktrail-html)。 |
| `--visits` | number | 不提供 | 你进行了多少次访问。不提供时，报告会写 "visits not given"，也没有每次访问的数字。 |
| `--fail-on-new` | flag | 关 | 只对签名不在基线中的泄漏以 1 退出。 |
| `--baseline` | file | — | 用来比较的报告。文件不存在时视为空。 |
| `--no-native` | flag | 关 | Android debug 构建：跳过用于原生视图的堆转储。 |
| `--keep-dump` | file | — | Android debug 构建：保留堆转储。 |
| `--settle` | ms | `3000` | 获取快照前等待已关闭组件稳定的最长时间。（`--help` 中未列出） |
| `--keep-snapshot` | file | — | 保存 JS 堆快照。（`--help` 中未列出） |
| `--root` | folder | 当前目录 | 用于文件路径和 `leaktrail.config.json` 的项目根目录。（`--help` 中未列出） |
| `--port` | number | `8081` | Metro 端口。 |
| `--device`、`--serial`、`--udid` | string | — | 多个应用共用 Metro 时选择哪一个。 |

### 输出 {#output-3}

获取快照之前，在 stderr 上打印预计的暂停时间。然后是报告：一行摘要、应用信息，然后是 `LEAKS`（每项有 id、组件、类型、大小、被持有的数量、位置、根源位置、路径和签名）、`NOT LEAKS`、说明、`IGNORED`，以及 Android 原生视图。

退出码：没有泄漏时（或使用 `--fail-on-new` 时没有新泄漏）为 0，有泄漏时为 1，leaktrail 失败时为 2。

### 示例 {#example-3}

```sh
$ leaktrail check --visits 3 --json
leaktrail: taking a heap snapshot — the app's JS thread pauses about 1.5 s (estimated from its 21 MB heap)
leaktrail — check · 3 visit(s) · snapshot 46.2 MB · analyzed in 2140 ms
app       iPhone 16 · iOS 18.2 · simulator · development build · RN 0.81.4

LEAKS (1)
  L1  TimerScreen            timer                3.0 KB  (1.0 KB/visit)  3/3 visits — grows every visit
      where    App > TimerScreen
      culprit  src/TimerScreen.tsx:12 — setInterval callback is still scheduled (never cleared)
      path     fn src/TimerScreen.tsx:12 → TimerScreen
      id       timer:TimerScreen@src/TimerScreen.tsx:12
```

### 是否暂停应用 {#pauses-the-app-3}

堆快照：约 1–5 秒，取决于堆的大小。Android debug 构建：另加约 1–1.5 秒的堆转储（用 `--no-native` 跳过）。

### 支持情况 {#support-3}

| iOS 模拟器 | Android 模拟器 | 真机 | Expo Go | 发布构建 |
|---|---|---|---|---|
| 是 | 是。原生视图：debug 构建 | 未测试 | 是，但没有 Android 原生视图 | 否 |

### 注意事项 {#notes-3}

<details><summary>为什么要用测试实例？</summary>

堆快照会阻塞应用的 JS 线程数秒，而且检查会判断自 leaktrail 连接以来关闭的所有组件。请在你或测试为此专门操作过的应用上运行，而不是在别人正在工作的会话上。

</details>

## `leaktrail run` {#leaktrail-run}

在测试实例上把一个流程运行 N 次，然后检查。

### 用法 {#usage-4}

```sh
leaktrail run --flow flow.json [--visits 3] [--no-growth] [--no-native-heap] [--ios-classes]
```

### 选项 {#options-4}

| 名称 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `--flow` | file | 必填 | 流程 JSON 文件。参见[流程文件格式](/zh-cn/e2e/scripted-flows/#the-flow-file)。 |
| `--visits` | number | 流程的 `visits`，否则为 3 | 运行流程中 `visit` 步骤的次数。 |
| `--no-growth` | flag | 关 | 跳过“每次访问都增长”和应用内存检查。它们在 3 次以上访问时运行。 |
| `--no-native-heap` | flag | 关 | Android debug 构建：不记录谁持有原生内存。 |
| `--ios-classes` | flag | 关 | iOS 模拟器：前后按类统计原生对象。每次扫描约多花 10 秒。 |
| `--stacks` | flag | 关 | 从第一次访问起，同时记录每个泄漏对象创建的位置。运行期间应用的内存分配会变慢。见 [报告 JSON](/zh-cn/reference/report-json/)。 |
| `--toast` | flag | 关闭 | 运行中发现泄漏时，在应用画面上显示一行。见[应用内通知](/zh-cn/guides/dashboard/#in-app-notice)。 |
| `--json` | file | 不指定文件时为 `leaktrail-report.json` | 同时把报告写成 JSON。 |
| `--html` | 文件 | 不给文件时为 `leaktrail-report.html` | 同时把仪表盘写成一个 HTML 文件。见 [`leaktrail html`](#leaktrail-html)。 |
| `--fail-on-new` | flag | 关 | 同 `check`。 |
| `--baseline` | file | — | 同 `check`。 |
| `--no-native` | flag | 关 | 同 `check`。 |
| `--keep-dump` | file | — | 同 `check`。 |
| `--settle` | ms | `3000` | 同 `check`。（`--help` 中未列出） |
| `--keep-snapshot` | file | — | 同 `check`。（`--help` 中未列出） |
| `--root` | folder | 当前目录 | 同 `check`。（`--help` 中未列出） |
| `--port` | number | `8081` | Metro 端口。 |
| `--udid` | string | — | 无法区分时，用于应用内存和 `--ios-classes` 的 iOS 模拟器。同时也用于选择应用。 |
| `--device`、`--serial` | string | — | 多个应用共用 Metro 时选择哪一个。 |

### 输出 {#output-4}

与 `check` 相同的报告。3 次以上访问时，还会加上 `GROWS EVERY VISIT`、`APP MEMORY`，以及 `NATIVE MEMORY OWNERS`（Android）或 `NATIVE OBJECTS BY CLASS`（`--ios-classes`）。

退出码：同 `check`。流程文件不存在时也为 2。

### 示例 {#example-4}

```sh
leaktrail run --flow flows/timer.json --visits 5 --json report.json
```

### 是否暂停应用 {#pauses-the-app-4}

堆快照（约 1–5 秒，取决于堆的大小）。3 次以上访问时：每次访问后运行一次 GC，并在第一次访问后多获取一份堆快照（堆较小时约 1 秒）。

### 支持情况 {#support-4}

| iOS 模拟器 | Android 模拟器 | 真机 | Expo Go | 发布构建 |
|---|---|---|---|---|
| 是 | 是。原生视图和原生内存持有者：debug 构建；持有者需要 Android 10+ | 未测试 | 是，但没有 Android 原生视图和原生内存持有者 | 否 |

### 注意事项 {#notes-4}

<details><summary>为什么流程需要自己的方式来驱动应用？</summary>

每一步的 `eval` 是通过调试器在应用内部运行的 JavaScript。你的应用需要一个可以调用的函数来打开和离开页面。如果没有，请改为配合你的 E2E 运行器使用 [`leaktrail e2e`](#leaktrail-e2e)。

</details>

应用内存：Android 上用 `dumpsys meminfo`，iOS 模拟器上用 `footprint`。

## `leaktrail growth` {#leaktrail-growth}

每次访问都增长的内存。先获取第一份快照；你打开并关闭页面后按 Enter；再获取第二份快照。

### 用法 {#usage-5}

```sh
leaktrail growth [--visits N] [--json out.json] [--no-native-heap] [--ios-classes]
```

### 选项 {#options-5}

| 名称 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `--visits` | number | 按 Enter 后询问 | 你打开并关闭页面的次数。 |
| `--json` | file | 不指定文件时为 `leaktrail-growth.json` | 同时把结果写成 JSON（不含原始内存读数）。 |
| `--no-native-heap` | flag | 关 | Android debug 构建：不记录原生内存持有者。 |
| `--ios-classes` | flag | 关 | iOS 模拟器：按类统计原生对象。每次扫描需要 8–15 秒。 |
| `--port` | number | `8081` | Metro 端口。 |
| `--udid` | string | — | 无法区分时，用于应用内存的 iOS 模拟器。同时也用于选择应用。 |
| `--device`、`--serial` | string | — | 多个应用共用 Metro 时选择哪一个。 |

### 输出 {#output-5}

`GROWS EVERY VISIT`，然后是 `APP MEMORY`（两次读数，标记为粗略），以及运行了时的 `NATIVE MEMORY OWNERS` 或 `NATIVE OBJECTS BY CLASS`。

退出码：0，leaktrail 失败时为 2，例如应用在两次快照之间重新加载了。

### 示例 {#example-5}

```sh
$ leaktrail growth --visits 3
leaktrail growth: open the screen once before this (caches fill on the first visit). Taking the first snapshot…
leaktrail growth: first snapshot taken (1.1 s).
Open and close the screen you suspect 3 or more times, then press Enter (do not reload the app).
```

### 是否暂停应用 {#pauses-the-app-5}

两份堆快照，开始时一份，结束时一份：堆较小时每份约 1 秒，堆较大时更久。Android 上的记录和 `--ios-classes` 扫描会增加耗时，但应用会继续运行。

### 支持情况 {#support-5}

| iOS 模拟器 | Android 模拟器 | 真机 | Expo Go | 发布构建 |
|---|---|---|---|---|
| 是 | 是。原生内存持有者：debug 构建，Android 10+ | 未测试 | 是，但没有原生内存持有者 | 否 |

### 注意事项 {#notes-5}

- 它从终端读取 Enter，所以不适合 CI。在 CI 中请使用 [`run`](#leaktrail-run) 或 MCP 增长工具。
- 开始之前先打开一次页面：缓存会在第一次访问时填充。
- 参见[增长与应用内存](/zh-cn/guides/growth-and-app-memory/)。

## `leaktrail e2e` {#leaktrail-e2e}

在 leaktrail 监视下运行你的 E2E 命令，然后进行判断。

### 用法 {#usage-6}

```sh
leaktrail e2e [options] -- <E2E command>
```

### 选项 {#options-6}

| 名称 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `--visits` | number | — | 访问次数，用于计算每次访问的数字。 |
| `--ctl-port` | number | `4420` | 测试内检查使用的控制端点。运行器以 `LEAKTRAIL_URL` 的形式得到它。 |
| `--no-final-check` | flag | 关 | 命令退出后不进行检查。 |
| `--json` | file | 不指定文件时为 `leaktrail-report.json` | 写出报告。一次检查：一个对象。多次：一个数组。 |
| `--html` | 文件 | 不给文件时为 `leaktrail-report.html` | 同时把仪表盘写成一个 HTML 文件。见 [`leaktrail html`](#leaktrail-html)。 |
| `--stacks` | flag | 关 | 运行期间记录对象创建的位置。会让应用的内存分配变慢。 |
| `--toast` | flag | 关闭 | 检查发现泄漏时，在应用画面上显示一行。见[应用内通知](/zh-cn/guides/dashboard/#in-app-notice)。 |
| `--fail-on-new` | flag | 关 | 同 `check`。 |
| `--baseline` | file | — | 同 `check`。 |
| `--no-native` | flag | 关 | 同 `check`。 |
| `--ui-port` | number | `4410` | 仪表盘端口。 |
| `--no-open` | flag | 关 | 不打开浏览器。设置了 `CI` 时也不会打开。 |
| `--no-ui` | flag | 关 | 不启动仪表盘。 |
| `--settle` | ms | `3000` | 同 `check`。（`--help` 中未列出） |
| `--root` | folder | 当前目录 | 同 `check`。（`--help` 中未列出） |
| `--port` | number | `8081` | Metro 端口。 |
| `--device`、`--serial`、`--udid` | string | — | 多个应用共用 Metro 时选择哪一个。 |

### 输出 {#output-6}

stderr 上以 `[leaktrail]` 开头的行：仪表盘 URL、控制端点，然后是每次检查的报告。运行器自己的输出会原样透传。

控制端点提供 `POST /check`（请求体 `{ "name", "visits" }`，两者都可选）、`POST /reset`（请求体 `{ "name" }`）和 `GET /status`。

退出码：运行器失败时为运行器的退出码（无法启动时为 `127`）。否则发现泄漏时（或使用 `--fail-on-new` 时发现新泄漏）为 1，没有则为 0。

### 示例 {#example-6}

```sh
leaktrail e2e --visits 3 --json leaktrail-report.json -- maestro test flows/
```

### 是否暂停应用 {#pauses-the-app-6}

运行期间从不暂停。每次检查都像 [`check`](#leaktrail-check) 一样暂停应用：堆快照，约 1–5 秒。

### 支持情况 {#support-6}

| iOS 模拟器 | Android 模拟器 | 真机 | Expo Go | 发布构建 |
|---|---|---|---|---|
| 是 | 是。原生视图：debug 构建 | 未测试 | 是，但没有 Android 原生视图 | 否 |

### 注意事项 {#notes-6}

<details><summary>为什么要在测试内部调用检查？</summary>

最终检查需要应用仍在运行。很多运行器在结束时会关闭应用，所以最终检查找不到可判断的东西。请在运行器关闭应用之前，从测试中调用 `POST $LEAKTRAIL_URL/check`。参见 [E2E 测试与 CI](/zh-cn/e2e/overview/)。

</details>

## `leaktrail native` {#leaktrail-native}

iOS 模拟器：React Native 已删除、但原生代码中仍有东西持有的原生视图。

### 用法 {#usage-7}

```sh
leaktrail native [--launch] [--bundle id]
```

### 选项 {#options-7}

| 名称 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `--launch` | flag | 关 | 加载原生库后重新启动应用。 |
| `--bundle` | string | `host.exp.Exponent`（Expo Go） | 应用的 bundle id。 |
| `--udid` | string | 已启动的模拟器 | 启动了多台模拟器时需要。 |
| `--port` | number | `8081` | Metro 端口，用于 `--launch` 之后的 Expo Go URL。 |
| `--url` | URL | Expo Go 为 `exp://127.0.0.1:<port>` | `--launch` 之后打开的 URL。（`--help` 中未列出） |
| `--json` | flag | 关 | 以 JSON 打印报告。（`--help` 中未列出） |

### 输出 {#output-7}

使用 `--launch` 时：一行，说明应用已带着原生层启动。

不使用 `--launch` 时：该库的上一份报告。它列出已删除、放入复用池、已释放和尚未释放的视图，然后是每个疑似泄漏的类、`testID`、`nativeID`、数量和存在时长。如果应用不是带着该库启动的，它会显示 "not watching"。

退出码：不使用 `--launch` 时，发现原生疑似泄漏为 1，否则为 0。leaktrail 失败时为 2，例如没有已启动的模拟器。

### 示例 {#example-7}

```sh
leaktrail native --launch --bundle com.example.app
leaktrail native
```

### 是否暂停应用 {#pauses-the-app-7}

从不。`--launch` 会重启应用。

### 支持情况 {#support-7}

| iOS 模拟器 | Android 模拟器 | 真机 | Expo Go | 发布构建 |
|---|---|---|---|---|
| 是 | 否 | 否（需要模拟器） | 是 | 未测试 |

### 注意事项 {#notes-7}

<details><summary>为什么只支持 iOS 模拟器？</summary>

该库是一个模拟器 dylib，在启动时通过 `simctl` 以 `DYLD_INSERT_LIBRARIES` 加载。不会向你的项目添加任何东西。iPhone 真机无法以这种方式加载它。在 Android 上，原生视图来自 Confirm 和 [`check`](#leaktrail-check) 时的堆转储。

</details>

必须先构建 dylib。参见[原生内存](/zh-cn/guides/native-memory/#ios-simulator)。

## `leaktrail ignore` {#leaktrail-ignore}

接受一个泄漏，使它不再被报告。

### 用法 {#usage-8}

```sh
leaktrail ignore <signature> --reason "..."
```

### 选项 {#options-8}

| 名称 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `<signature>` | string | — | 泄漏签名，例如 `timer:Clock@src/Clock.tsx:12`。 |
| `--reason` | string | 必填 | 接受该泄漏的理由。 |
| `--component` | string | — | 代替签名：接受该组件的所有泄漏。（`--help` 中未列出） |
| `--root` | folder | 当前目录 | 在哪里查找 `leaktrail.config.json`。（`--help` 中未列出） |

### 输出 {#output-8}

`added to <file> (N entries)`。同一个签名或组件不会被重复添加。

退出码：0；没有理由、或既没有签名也没有组件时为 2。

### 示例 {#example-8}

```sh
leaktrail ignore "timer:Clock@src/Clock.tsx:12" --reason "app-wide ticker, by design"
```

### 是否暂停应用 {#pauses-the-app-8}

—

### 支持情况 {#support-8}

—

### 注意事项 {#notes-8}

它会在根目录及其父目录中查找 `leaktrail.config.json`。如果没有，就在根目录中创建一个。把它提交，让团队共享。参见[接受泄漏](/zh-cn/guides/accepting-leaks/)。

## `leaktrail mcp` {#leaktrail-mcp}

通过 stdio 启动 MCP 服务器。

### 用法 {#usage-9}

```sh
leaktrail mcp
```

### 输出 {#output-9}

在 stderr 上输出 `leaktrail MCP server <version> on stdio`，然后在 stdout 上输出以换行分隔的 JSON-RPC 2.0。stdin 关闭时退出。

### 示例 {#example-9}

```json
{ "mcpServers": { "leaktrail": { "command": "npx", "args": ["leaktrail", "mcp"] } } }
```

### 是否暂停应用 {#pauses-the-app-9}

—

### 支持情况 {#support-9}

—

### 注意事项 {#notes-9}

工具在被调用时才连接应用。`LEAKTRAIL_METRO_PORT` 环境变量设置它们的默认 Metro 端口。参见 [MCP 工具](/zh-cn/reference/mcp-tools/)。

## `leaktrail init` {#leaktrail-init}

在项目中写入 agent skill 并注册 MCP 服务器。

### 用法 {#usage-10}

```sh
leaktrail init [--root <folder>]
```

### 选项 {#options-9}

| 名称 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `--root` | folder | 当前目录 | 要写入的项目。 |

### 输出 {#output-10}

每个文件一行：`.claude/skills/leaktrail/SKILL.md`、`.agents/skills/leaktrail/SKILL.md` 和 `.mcp.json`，然后是下一步操作。

退出码：0，leaktrail 失败时为 2。

### 示例 {#example-10}

```sh
cd my-app && leaktrail init
```

### 是否暂停应用 {#pauses-the-app-10}

—

### 支持情况 {#support-10}

—

### 注意事项 {#notes-10}

两个 `SKILL.md` 文件每次都会被覆盖。只有当 `.mcp.json` 中还没有 `leaktrail` 服务器时才会修改它。不会向应用代码添加任何东西。参见 [智能体与 MCP](/zh-cn/guides/agents-mcp/)。

## `leaktrail html` {#leaktrail-html}

把 `check`、`run`、`e2e` 用 `--json` 写出的报告变成一个仪表盘 HTML 文件。`check`、`run`、`e2e` 也可以用 `--html` 直接写出。

### 用法 {#usage-11}

```sh
leaktrail html <report.json> [--out report.html]
```

### 选项 {#options-10}

| 名称 | 类型 | 默认值 | 说明 |
|---|---|---|---|
| `--out` | 文件 | 报告名加 `.html` | 写到哪里。 |

### 输出 {#output-11}

写出的文件路径。这个文件就是实时仪表盘同一个页面，报告存在文件里面：可以直接从磁盘打开，不需要网络，也不需要正在运行的 leaktrail，可以作为 CI 产物保存。页面名称是 **Report** 而不是 Live，侧边栏底部显示保存时间。会向应用请求操作的按钮（Check now、Confirm、Auto check、Ignore）不会显示。

退出码：0；leaktrail 失败时为 2。

### 示例 {#example-11}

```sh
$ leaktrail check --json r.json
$ leaktrail html r.json
r.html
```

### 是否暂停应用 {#pauses-the-app-11}

不暂停。只读文件。

### 支持情况 {#support-11}

—

### 说明 {#notes-11}

`leaktrail ui`（或 `leaktrail e2e`）运行时，在仪表盘地址后加 `/report.html` 就能用同样的方式拿到整个会话，例如 `http://127.0.0.1:4410/report.html?download`。文件里的时间按保存时显示。

## 退出码 {#exit-codes}

| 代码 | 何时 |
|---|---|
| `0` | 成功；没有泄漏（或没有新泄漏）。 |
| `1` | `check`、`run`、`e2e`：发现泄漏（或使用 `--fail-on-new` 时发现新泄漏）。`native`：发现原生疑似泄漏。 |
| `2` | leaktrail 失败（错误以 `leaktrail: <message>` 的形式打印）、未知命令，或 `watch` 发现多个应用而没有选择任何一个。 |
| 其他 | `e2e`：运行器失败时为运行器自己的退出码；无法启动时为 `127`。 |
