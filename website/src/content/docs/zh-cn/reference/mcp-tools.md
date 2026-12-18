---
title: MCP 工具
description: leaktrail MCP 服务器的六个工具、它们的输入，以及各自返回的内容。
tableOfContents:
  maxHeadingLevel: 2
sidebar:
  order: 3
---

`leaktrail mcp` 通过 stdio 启动一个 MCP 服务器（以换行分隔的 JSON-RPC 2.0）。`leaktrail init` 会为你的项目注册它。参见 [智能体与 MCP](/zh-cn/guides/agents-mcp/)。

:::note
**Example** 下的输出展示的是真实格式，但其中的值（设备名称、大小、时间）只是示意，并非来自某一次记录下来的运行。
:::

下面每个工具都包含相同的部分：用法、输入、输出、示例、是否暂停应用、支持情况和注意事项。

## 工具一览 {#overview}

| 工具 | 作用 | 是否暂停应用 |
|---|---|---|
| [`leaktrail_status`](#leaktrail_status) | leaktrail 到目前为止在运行中的应用里看到了什么。 | 应用空闲后运行一次 GC（数十 ms）。`checkNow: false` 时从不暂停 |
| [`leaktrail_check`](#leaktrail_check) | 用堆快照确认泄漏。 | 堆快照：约 1–5 秒 |
| [`leaktrail_get_leak`](#leaktrail_get_leak) | 上一次检查中某个泄漏的完整详情。 | 从不 |
| [`leaktrail_ignore`](#leaktrail_ignore) | 在 `leaktrail.config.json` 中接受一个泄漏。 | — |
| [`leaktrail_growth_start`](#leaktrail_growth_start) | 开始增长检查：第一份堆快照。 | 堆快照：约 1–5 秒 |
| [`leaktrail_growth_check`](#leaktrail_growth_check) | 完成增长检查：第二份堆快照。 | 堆快照：约 1–5 秒 |

暂停时间是在模拟器上实测的，不是在真机上。参见[开销](/zh-cn/concepts/cost/)。

## 每个工具都返回什么 {#what-every-tool-returns}

- 给智能体的一段简短**文本**：一行摘要，然后是位置 / 类型 / 大小 / 证据。
- 包含相同数据的**结构化内容**（JSON）。

出错时，回答带有 `isError: true`，文本以 `leaktrail: ` 开头。

默认的 `port` 是服务器的 `LEAKTRAIL_METRO_PORT` 环境变量，否则为 `8081`。默认的 `root` 是服务器的当前目录。在 Android 上，需要连接应用的工具会在缺少时添加 `adb reverse tcp:<port>`。

## `leaktrail_status` {#leaktrail_status}

leaktrail 到目前为止在运行中的开发应用里看到了什么。不会在应用中安装任何东西。

### 用法 {#usage}

```json
{ "name": "leaktrail_status", "arguments": { "port": 8081, "checkNow": true } }
```

### 输入 {#input}

| 名称 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `port` | number | `8081` | 应用的 Metro 端口。 |
| `device` | string | — | 多个应用共用 Metro 时选择哪一个：设备名称的一部分（例如 `"iPhone 16"`、`"Pixel"`）、adb 序列号或 iOS 模拟器 UDID。不提供且有多个应用时，调用会失败并列出它们。 |
| `checkNow` | boolean | `true` | 先运行一次 GC，并判断到目前为止已关闭的所有组件。`false`：只读，从不暂停应用。 |
| `udid` | string | — | iOS 模拟器 UDID，在启动了多台模拟器时用于原生层。 |

### 输出 {#output}

文本：已卸载和已回收的组件数，然后是疑似泄漏（卸载后仍在接收 `setState`，或 GC 后仍存活的组件）、关闭后的工作、原生视图、被 React DevTools 保留的组件，以及 leaktrail 自身的开销。

结构化内容：`app`、`runtime`、`checkNow`（`ranGC`、`jsBlockedMs`、`waitedForIdleMs`，或 `reason`）、`unmounted`、`collected`、`suspects`（每项有 `component`、`screen`、`path`、`unmounted`、`stillReceivingSetState`、`aliveAfterGC`）、`keptByDevTools`、`native`、`work`、`cost`。

### 示例 {#example}

```
iPhone 16 · iOS 18.2 · simulator · development build · RN 0.81.4: 14 components unmounted, 11 collected; leaktrail already watching. Ran one GC to judge them while the app was idle (app JS thread blocked 38 ms).
1 suspect (not confirmed; confirm with leaktrail_check on a test instance):
  TimerScreen: 3 still receive setState after unmount of 3 — App > TimerScreen
Native layer: not running (iOS simulator only: `leaktrail native --launch`).
leaktrail cost: 4.2 ms during commits, 1.3 ms background (max slice 0.5 ms), forced GCs 1.
```

### 是否暂停应用 {#pauses-the-app}

应用空闲后运行一次 GC（数十 ms）。`checkNow: false` 时从不暂停。

### 支持情况 {#support}

| iOS 模拟器 | Android 模拟器 | 真机 | Expo Go | 发布构建 |
|---|---|---|---|---|
| 是 | 是 | 未测试 | 是 | 否 |

### 注意事项 {#notes}

<details><summary>为什么没有运行 GC？</summary>

使用 `checkNow`（默认）时，工具会先等待最多 4 秒，直到没有人在使用应用，然后运行一次 GC。如果应用一直繁忙，就不会运行 GC。leaktrail 刚把运行时注入应用时也不会运行 GC：监视从那时开始。`checkNow.reason` 会说明是哪种情况。

</details>

疑似泄漏不是已确认的泄漏。请在测试实例上用 `leaktrail_check` 确认。

## `leaktrail_check` {#leaktrail_check}

用堆快照确认泄漏。

### 用法 {#usage-1}

```json
{ "name": "leaktrail_check", "arguments": { "flow": "flows/timer.json", "visits": 3 } }
```

### 输入 {#input-1}

| 名称 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `port` | number | `8081` | 应用的 Metro 端口。 |
| `device` | string | — | 选择哪个应用，同 `leaktrail_status`。 |
| `flow` | string | — | 流程 JSON 的路径（`{ name, visits, setup: [{eval, wait}], visit: [{eval, wait}] }`），相对于 `root`。提供流程时，工具会自己驱动访问。 |
| `visits` | number | 流程的 `visits`，否则为 3 | 有流程时：运行其 `visit` 步骤的次数。没有流程时：你进行了多少次访问，用于计算每次访问的数字。 |
| `native` | boolean | `true` | Android debug 构建：同时转储 Java 堆，找出仍被持有的原生视图。 |
| `root` | string | 服务器的当前目录 | 用于文件路径和 `leaktrail.config.json` 的项目根目录。 |
| `toast` | boolean | `false` | 发现泄漏时也在应用画面上显示一行，让看着设备的人知道。仅限开发构建；iOS 仅限用 `leaktrail native --launch` 启动的模拟器。见[应用内通知](/zh-cn/guides/dashboard/#in-app-notice)。 |
| `udid` | string | — | 有多台已启动的 iOS 模拟器时的 UDID（用于 `toast`）。 |

### 输出 {#output-1}

文本：一行摘要，然后是每个泄漏的 id、组件、类型、大小、被持有的数量、`where`（组件路径和根源位置 `file:line`）、`path` 和 `signature`。接着是不属于应用泄漏的内容、警告、增长和内存部分（流程有 3 次以上访问时）、Android 原生视图，以及被忽略的泄漏。

结构化内容：`leaks`（同[报告 JSON](/zh-cn/reference/report-json/#leak)，但不含 `path`）、`notLeaks`、`ignored`，以及开启 `toast` 时的 `toast`（`shown`、`text`、`why`）。

完整报告（实测的暂停时间在 `stats.appPause` 中）会保存到 `<root>/.leaktrail/last-report.json`。

### 示例 {#example-1}

```
app: iPhone 16 · iOS 18.2 · simulator · development build · RN 0.81.4
1 leak (timer.json, 3 visits)

L1 TimerScreen — timer, 3.0 KB, 3/3 visits — grows every visit
  where: App > TimerScreen — culprit src/TimerScreen.tsx:12 (setInterval callback is still scheduled (never cleared))
  path: fn src/TimerScreen.tsx:12 → TimerScreen
  signature: timer:TimerScreen@src/TimerScreen.tsx:12
```

### 是否暂停应用 {#pauses-the-app-1}

堆快照：约 1–5 秒，取决于堆的大小（在模拟器上 72 MB 时约 4.5 秒）。Android debug 构建：另加约 1–1.5 秒的堆转储（`native: false` 可跳过）。流程有 3 次以上访问时：每次访问后还会运行一次 GC，并在第一次访问后多获取一份堆快照。

### 支持情况 {#support-1}

| iOS 模拟器 | Android 模拟器 | 真机 | Expo Go | 发布构建 |
|---|---|---|---|---|
| 是 | 是。原生视图：debug 构建；原生内存持有者：debug 构建，Android 10+ | 未测试 | 是，但没有 Android 原生视图和原生内存持有者 | 否 |

### 注意事项 {#notes-1}

<details><summary>为什么要先操作页面？</summary>

没有流程时，工具会判断自 leaktrail 连接以来关闭的所有组件。先打开并关闭页面（例如 3 次），再调用它。请使用测试实例，而不是别人正在工作的会话：快照会阻塞应用的 JS 线程数秒。

</details>

## `leaktrail_get_leak` {#leaktrail_get_leak}

上一次 `leaktrail_check` 中某个泄漏的完整详情。

### 用法 {#usage-2}

```json
{ "name": "leaktrail_get_leak", "arguments": { "id": "L1" } }
```

### 输入 {#input-2}

| 名称 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `id` | string | 必填 | 来自 `leaktrail_check` 的泄漏 id，例如 `"L1"`。 |

### 输出 {#output-2}

文本：id、组件和类型；位置；大小和被持有的数量；签名；一行提示；然后是从 GC 根到组件的路径上的每一步，带编号。

结构化内容：完整的泄漏对象，包含 `path`。

错误：`run leaktrail_check first`，或 `no leak L9 in the last check (L1, L2)`。

### 示例 {#example-2}

```
L1 TimerScreen — timer
where: App > TimerScreen — culprit src/TimerScreen.tsx:12 (setInterval callback is still scheduled (never cleared))
size: 3.0 KB retained; 3/3 visits — grows every visit
signature: timer:TimerScreen@src/TimerScreen.tsx:12
hint: Clear the interval in the effect cleanup (return () => clearInterval(id)).
path from the GC root to the component:
  1. function at src/TimerScreen.tsx:12
  2. TimerScreen (component fiber)
```

### 是否暂停应用 {#pauses-the-app-2}

从不。它读取上一份报告，不会触碰应用。

### 支持情况 {#support-2}

—

### 注意事项 {#notes-2}

如果服务器内存中没有检查结果（例如重启之后），它会从服务器的当前目录读取 `.leaktrail/last-report.json`。`leaktrail_check` 把这个文件保存在它的 `root` 下，所以只有当 `root` 就是服务器的目录时，两者才对得上。

## `leaktrail_ignore` {#leaktrail_ignore}

接受一个泄漏，使它不再被报告。写入 `leaktrail.config.json`，由团队提交。

### 用法 {#usage-3}

```json
{ "name": "leaktrail_ignore", "arguments": { "signature": "timer:Clock@src/Clock.tsx:12", "reason": "app-wide ticker, by design" } }
```

### 输入 {#input-3}

| 名称 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `signature` | string | 必填 | 来自 `leaktrail_check` 的泄漏签名，例如 `"timer:Clock@src/Clock.tsx:12"`。 |
| `reason` | string | 必填 | 接受的理由，用当事人自己的话。 |
| `root` | string | 服务器的当前目录 | 项目根目录。 |

### 输出 {#output-3}

文本：`Accepted <signature> in <file> (N entries). Commit it so the team shares it.`

结构化内容：`{ file }`。

### 示例 {#example-3}

```
Accepted timer:Clock@src/Clock.tsx:12 in /path/to/app/leaktrail.config.json (1 entries). Commit it so the team shares it.
```

### 是否暂停应用 {#pauses-the-app-3}

—

### 支持情况 {#support-3}

—

### 注意事项 {#notes-3}

只有在有人判定该泄漏是有意为之并说明理由时才使用它。绝不要用它来让检查通过。配置文件会在 `root` 或其父目录中查找；如果没有，就在 `root` 中创建。

## `leaktrail_growth_start` {#leaktrail_growth_start}

开始增长检查：每次打开和关闭页面都会变大、但并没有已关闭页面保持存活的内存。

### 用法 {#usage-4}

```json
{ "name": "leaktrail_growth_start", "arguments": { "port": 8081 } }
```

### 输入 {#input-4}

| 名称 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `port` | number | `8081` | 应用的 Metro 端口。 |
| `device` | string | — | 选择哪个应用，同 `leaktrail_status`。 |
| `udid` | string | — | 启动了多台 iOS 模拟器时的 UDID（用于读取应用整体内存）。 |
| `iosClasses` | boolean | `false` | iOS 模拟器：同时在前后列出按类统计的原生对象。每次扫描约多花 10 秒；应用会继续运行。 |

### 输出 {#output-4}

文本：第一份快照的耗时和应用内存，然后是："Open and close the screen 3 or more times, then call leaktrail_growth_check with that number."

结构化内容：`{ startedAt }`。

### 示例 {#example-4}

```
Growth check started (first snapshot taken in 1.1 s; app memory 212 MB). Open and close the screen 3 or more times, then call leaktrail_growth_check with that number.
```

### 是否暂停应用 {#pauses-the-app-4}

堆快照：约 1–5 秒，取决于堆的大小。

### 支持情况 {#support-4}

| iOS 模拟器 | Android 模拟器 | 真机 | Expo Go | 发布构建 |
|---|---|---|---|---|
| 是 | 是。原生内存持有者：debug 构建，Android 10+ | 未测试 | 是，但没有原生内存持有者 | 否 |

### 注意事项 {#notes-4}

- 在 `leaktrail_growth_check` 之前不要重新加载应用。
- Android debug 构建总会记录原生内存持有者。没有关闭它的输入参数。
- 应用内存：Android 上用 `dumpsys meminfo`，iOS 模拟器上用 `footprint`。

## `leaktrail_growth_check` {#leaktrail_growth_check}

完成用 `leaktrail_growth_start` 开始的增长检查，使用相同的 `port` 和 `device`。

### 用法 {#usage-5}

```json
{ "name": "leaktrail_growth_check", "arguments": { "visits": 3 } }
```

### 输入 {#input-5}

| 名称 | 类型 | 默认 | 说明 |
|---|---|---|---|
| `visits` | number | 必填 | 自 `leaktrail_growth_start` 以来页面被打开和关闭的次数（3 次以上才能说“每次访问”）。 |
| `port` | number | `8081` | 应用的 Metro 端口。与 `leaktrail_growth_start` 相同。 |
| `device` | string | — | 选择哪个应用。与 `leaktrail_growth_start` 相同。 |
| `root` | string | 服务器的当前目录 | 项目根目录，用于根据 Android 构建目录给应用自身原生库中的函数命名。 |

### 输出 {#output-5}

文本：[增长检查结果](/zh-cn/guides/growth-and-app-memory/)中的 GROWS EVERY VISIT、APP MEMORY 和原生部分。

结构化内容：`growth`、`memory`（两次读数，标记为 `rough`）、`nativeHeap`、`visits`、`visitsGiven`。

错误：`call leaktrail_growth_start first (same port and device)`，或 `the app reloaded since the growth check started (object ids start over): start it again`。

### 示例 {#example-5}

```
GROWS EVERY VISIT (JS heap, 3 visit(s) between two snapshots · heap after GC +1.2 KB/visit)
  nothing grew by at least one entry per visit

APP MEMORY (Android, dumpsys meminfo (PSS), 2 readings over 3 visit(s)): per visit whole app +2.1 MB · native heap +1.9 MB · graphics +0 KB · bitmaps +0 KB · Java heap +12 KB · JS heap (after GC) +1 KB
  two readings (start and end): rough, the app's memory moves by several MB on its own; `leaktrail run --flow` reads it after every visit
  observed, not proof: caches may still be filling; simulator and emulator numbers differ from phones

NATIVE MEMORY OWNERS: not recorded (Expo Go cannot be recorded: use a debug build (npx expo run:android))
```

### 是否暂停应用 {#pauses-the-app-5}

堆快照：约 1–5 秒，取决于堆的大小。

### 支持情况 {#support-5}

| iOS 模拟器 | Android 模拟器 | 真机 | Expo Go | 发布构建 |
|---|---|---|---|---|
| 是 | 是。原生内存持有者：debug 构建，Android 10+ | 未测试 | 是，但没有原生内存持有者 | 否 |

### 注意事项 {#notes-5}

<details><summary>为什么增长不作为泄漏报告？</summary>

增长是观察结果，不是证明：一个仍在填充中的缓存看起来也是一样的。请把它作为“每次访问都增长”报告，与泄漏分开。

</details>

第一份快照保存在服务器的内存中，所以重启服务器会丢失它。
