---
title: 实时仪表盘
description: 浏览器仪表盘显示什么、自动检查如何工作，以及 Confirm 的暂停时间估算是怎么得出的。
sidebar:
  order: 1
---

仪表盘是一个本地网页。它实时显示 leaktrail 在你正在运行的应用中看到的内容。

## 打开仪表盘 {#open-it}

```sh
leaktrail                 # same as: leaktrail ui
leaktrail ui --ui-port 4410 --port 8081
leaktrail --no-open       # do not open the browser; the terminal shows the address
```

- 页面默认运行在 `http://127.0.0.1:4410`（用 `--ui-port` 修改）。
- [终端 UI](/zh-cn/guides/terminal/) 在同一个终端中运行，跟随相同的事件。在终端中按 `o` 打开页面。
- `leaktrail e2e` 在测试运行期间运行同一个仪表盘。参见 [E2E 测试与 CI](/zh-cn/e2e/overview/)。

你的应用中不会绘制任何东西。页面只与你电脑上的 leaktrail 通信。

### 从 `expo start` 打开 {#from-expo-start}

在 Expo 应用（已在 SDK 58 测试）中，把 leaktrail 加为开发依赖：

```sh
npm i -D leaktrail
```

然后在 `expo start` 中按 `shift+m`，选择 `leaktrail`：

- **Open the leaktrail dashboard**：为这个 Metro 启动仪表盘；如果已经在运行，就给出它的地址。`expo start` 结束时它也会结束。
- **leaktrail: leak suspects so far**：列出 GC 后仍被保留的已关闭组件。不会暂停应用。要做判定，请用仪表盘里的 Check now。

这两个命令也会通过 Expo 的 MCP 服务器提供给代理。不会向应用添加任何东西：这个包只声明一个只有 Expo CLI 会读取的 `devtools` 模块，所以 iOS 和 Android 构建不变。Expo 会在 10 秒后停止命令。一个 Metro 上有多个应用时，suspects 命令会提示你使用仪表盘。

## 侧边栏 {#the-sidebar}

| 项目 | 显示内容 |
|---|---|
| 应用框（或 **Devices** 列表） | 已连接的应用：app id、设备、操作系统。有多个应用时显示设备列表。参见[多台设备](/zh-cn/guides/several-devices/)。 |
| **Live** | 主页面，见下文。 |
| **Timeline** | 本次会话中按顺序发生的一切：页面关闭、GC、检查、泄漏。在 `leaktrail e2e` 期间它叫 **E2E run**。 |
| **Leaks** | 上一次 Confirm 确认的泄漏。 |
| **Suspects** | 仍被持有的已关闭组件。 |
| **Still working** | 仍在运行的已关闭页面（定时器、`setState`）。 |
| **Native views** | React Native 已删除、但仍有东西持有的原生视图。 |
| **Ignore rules** | 团队已接受的泄漏，来自 `leaktrail.config.json`。 |

## Live 页面 {#the-live-page}

![Live 页面：已关闭的组件、GC、疑似泄漏、已确认的泄漏、图表和应用内存](../../../../assets/dashboard-live.png)

### 按钮 {#buttons}

| 按钮 | 作用 | 暂停 |
|---|---|---|
| **Copy for agent** | 复制一份文本摘要（泄漏、疑似泄漏、增长），可以粘贴给编码智能体。 | 无 |
| **Check now** | 在应用中运行一次完整 GC，并立即判断每个已关闭的组件。 | 数十 ms（JS 线程） |
| **Confirm now** | 获取堆快照，找出每个疑似泄漏被谁持有。 | 1–5 秒（JS 线程），取决于堆大小 |

开关 **App GCs** 和 **Screen closes** 用于在图表上显示或隐藏这些标记。**Auto check** 开关见[下文](#auto-check)。

按钮下方有一行开销说明，告诉你 leaktrail 此刻正在对应用做什么：自动检查是开还是关，以及一次 Confirm 会阻塞 JS 线程多久。

### 数字 {#the-numbers}

| 数字 | 含义 |
|---|---|
| **Closed** | 已卸载的组件，以及涉及多少个页面。 |
| **Freed by GC** | 已关闭组件中被 GC 释放的比例。 |
| **Suspects** | 仍被持有的已关闭组件：GC 后仍被持有，或仍在接收 `setState`。 |
| **Confirmed leaks** | 上一次 Confirm 确认的泄漏，以及那次检查的时间。 |
| **App paused by leaktrail** | leaktrail 因 GC 和快照阻塞应用 JS 线程的总时间，在应用内实测（加上 Android 原生堆转储）。在你运行检查之前显示 "Never so far"。 |

### GC 后仍在内存中（图表） {#still-in-memory-after-a-gc-chart}

图表显示已关闭组件随时间的变化：

- **红色**：除了你的应用，没有别的原因能解释它们为什么仍被持有。这些就是疑似泄漏。
- **灰色**：被 React DevTools 保留。这只在开发构建中出现，不是你的应用造成的。
- **浅色**：已关闭，但此后还没有运行过 GC。这是正常的；大部分会在应用下一次 GC 时消失。

你可以选择一个时间窗口，或拖动选择一个范围。较长的空闲间隔会被折叠。

### 应用内存 {#app-memory}

整个应用的内存，每 10 秒从应用外部读取一次：

- Android：`dumpsys meminfo`（整个应用、原生堆、图形、位图、Java 堆）。
- iOS 模拟器：`footprint`。

这不会在应用中运行任何东西，也从不暂停应用。一个小图表显示每一类相对于首次读数的变化，页面关闭以虚线表示。

当某一类在每次访问某个页面后都上升时，**Goes up after every visit** 下会出现一行。如果 JS 堆保持平稳，可能的原因是原生代码或图片。

这是观察结果，不是证明。参见[增长与应用内存](/zh-cn/guides/growth-and-app-memory/)。

### 疑似泄漏 {#leak-suspects}

每个仍被持有的已关闭组件占一行：它的名称、随之关闭的页面、关闭了多少个，以及仍被持有多少个。

- 疑似泄漏是你使用应用时的信号，不是证据。
- 如果某个组件同时被 React DevTools 保留，页面会注明。只有 Confirm 才能把它们区分开。

### 检查与泄漏 {#checks-and-leaks}

![一个已确认的泄漏：类型、数量，以及从 GC 根到根源位置那一行的持有者](../../../../assets/dashboard-leak.png)

- **Checks** 列出每次 Check now 和 Confirm，包括耗时以及 leaktrail 自身在应用中的开销。
- **Leaks** 列出已确认的泄漏。每一项都会打开一个详情页，包含：
  - 保留路径（可以复制），
  - 根源位置 `file:line` 和 **How to fix** 下的提示，
  - 开启 `--stacks` 时的 **made at**：泄漏对象被创建的位置（先列你的代码帧，React 帧折叠）；与根源行相同时只显示一行，
  - 签名和 **Ignore…** 按钮，
  - 路径的 **Breakdown**，以及 **Release build** 字段：发布构建是否会保留同一个引用（"kept (inferred)" 或 "not checked"）。这是编译期的比较，并不是运行发布构建。参见[工作原理](/zh-cn/concepts/how-it-works/)。
- 在泄漏下方，页面列出**不是**应用泄漏的内容：只存在于开发构建中的引用、只被 React DevTools 持有的引用，以及会在下一次渲染时释放的 React 内部数据。

### 每次访问都增长 {#grows-every-visit}

针对在没有保留已关闭页面的情况下仍在增长的内存的增长检查。

1. 先打开一次页面（缓存会在第一次访问时填充）。
2. 按 **Start**。leaktrail 获取第一份堆快照。
3. 打开并关闭页面 3 次或更多。
4. 按 **Check**。在 **Visits** 中输入次数，或者如果 leaktrail 统计到了页面关闭，就保持 "auto"。

每次检查都会留在列表中，每次检查对应一个页面。用 **Check another screen** 检查下一个页面。如果两次快照之间关闭了不止一个页面，页面会警告你每次访问的数字是混合的。

在 Android debug 构建上，卡片还会显示**谁持有原生内存**。在 iOS 模拟器上，使用 `--ios-classes` 时，会显示**按类统计的原生对象**。参见[原生内存](/zh-cn/guides/native-memory/)。

### 仍在工作的已关闭页面 {#closed-screens-still-working}

关闭后仍在工作的页面：关闭后的 `setState` 调用，以及每次访问都会重新创建的 `setInterval` 定时器。即使内存占用很小，它们也会消耗 CPU 和电量。

### 原生视图 {#native-views}

- **iOS 模拟器：** React Native 已删除、但仍有东西持有的视图。这需要用 `leaktrail native --launch` 启动应用。
- **Android debug 构建：** 来自 Confirm 时获取的堆转储。卡片中还有 **Pictures (bitmaps)**：被已删除视图或静态字段保留的图片，以及解码尺寸远大于绘制尺寸的图片。大小是估算值（宽 × 高 × 4 字节）。

参见[原生内存](/zh-cn/guides/native-memory/)。

### 忽略规则 {#ignore-rules}

来自 `leaktrail.config.json` 的条目。要添加一条，打开一个泄漏并按 **Ignore…**，然后填写理由。要删除一条，从文件中删掉它。参见[接受泄漏](/zh-cn/guides/accepting-leaks/)。

## 自动检查 {#auto-check}

**Auto check** 打开时，仪表盘会在以下两个条件同时满足时自行运行一次 GC：

- 有已关闭的组件等待判断，并且
- 没有人在使用应用：1 秒内没有 React commit、没有 JS 活动（滚动、触摸）、也没有动画帧。

这次 GC 会在没有任何东西等待 JS 线程的时刻，阻塞应用的 JS 线程数十 ms。页面会继续绘制。

- 在 `leaktrail` / `leaktrail ui` 中默认开启。
- 用 Live 页面上的开关关闭，或以 `LEAKTRAIL_AUTO_CHECK=0` 启动。
- 在 `leaktrail e2e` 期间始终关闭：E2E 模式在测试运行时从不强制 GC。
- `leaktrail watch` 从不强制 GC。

自动检查开启而应用繁忙时，图表卡片会显示有多少已关闭组件在等待。自动检查关闭时，空闲的应用可能很长时间都不运行 GC；请按 **Check now**。

## 应用内通知 {#in-app-notice}

开启 `--toast`（`leaktrail ui --toast`，`run` 和 `e2e` 也一样）后，Confirm 发现泄漏时，应用画面上会显示几秒钟的一行：第一个泄漏的名字、类型、`file:line`，以及还有几个。默认关闭。报告里会写明是否显示了通知，没显示时写明原因。

- **Android：** 系统 toast。调试构建和 Expo Go。
- **iOS 模拟器：** 屏幕底部的小条，由 leaktrail 的模拟器库绘制。请先用 [`leaktrail native --launch`](/zh-cn/guides/native-memory/#ios-simulator) 启动应用。它不会拦截触摸。真机 iPhone 上不可用。
- **绝不会出现在正式构建中。** leaktrail 只通过 Metro 的调试器接触应用，而 release 构建没有调试器。显示通知的代码还会在应用内检查 `__DEV__`。不会往你的项目里添加任何东西。

## Confirm 的暂停时间估算 {#the-pause-estimate-on-confirm}

Confirm 为获取堆快照会阻塞应用的 JS 线程。所需时间随堆增大而增加。在你按下之前，按钮和开销说明行会显示这个应用将暂停多久：

1. **第一次 Confirm 之前：** 根据上一次 GC 后剩余的堆估算。leaktrail 使用一条穿过两个应用实测值的直线，这两个应用是在模拟器上实测的（约 21 MB 的堆约 1–2 秒，约 72 MB 的堆约 4.5 秒）。代码中是：约 0.3 秒 + 每 MB 堆 0.059 秒。页面会把它标为 "estimated"。
2. **Confirm 之后：** 这个应用上一次 Confirm 时实测的暂停时间。
3. **还没有堆读数：** "1–5 s depending on the heap size"。

CLI（`leaktrail check`、`leaktrail run`）会在获取快照之前打印这个估算值。

:::caution
这个估算来自模拟器上的两个应用。其他应用和真机可能不同。第一次 Confirm 之后，请以实测值为准。
:::

Android debug 构建在 Confirm 时还会因原生堆转储而暂停（README：约 1–1.5 秒）。参见[开销](/zh-cn/concepts/cost/)。
