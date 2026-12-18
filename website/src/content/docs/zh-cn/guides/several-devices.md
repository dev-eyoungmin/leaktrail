---
title: 多台设备
description: 在一个或多个 Metro 端口上观察多个应用，并用 --device、--serial 或 --udid 选择其中一个。
sidebar:
  order: 3
---

你可以同时让多个应用连接 Metro。例如，一个 Metro 上同时连着 iOS 模拟器和 Android 模拟器，或者两个项目分别使用两个 Metro 端口。

## 仪表盘会连接到每个应用 {#the-dashboard-attaches-to-every-app}

`leaktrail`（或 `leaktrail ui`）会连接到它所观察的 Metro 端口上的**每个应用**。每个应用都有自己的调试器连接。

```sh
leaktrail                        # every app on Metro :8081
leaktrail --port 8081,8082       # every app on two Metro servers
```

- 只有 `ui` 的 `--port` 接受逗号分隔的列表。其他命令使用列表中的第一个端口。
- 应用重新加载时会保持它在列表中的位置。
- 还没有应用的端口显示为 “waiting” 行。Metro 没有运行的端口也会如实显示。

### 检查按应用进行 {#checks-are-per-app}

**Check now**、**Confirm** 和自动检查一次只在一个应用上运行。Confirm 只会暂停它所运行的那个应用。

### 在仪表盘中 {#in-the-dashboard}

- 侧边栏显示一个 **Devices** 列表（“Devices 2 of 3”：已连接数 / 总数）。每一行有一个圆点（已连接时为绿色），以及一个红色数字，表示未处理的疑似泄漏和泄漏数量。
- 选择一台设备，查看它的 Live 页面、时间线、泄漏和内存。每个页面都会切换到这台设备。
- **All devices** 在一张表中比较它们（应用、设备、OS、状态）。

同一个应用在两台设备上会被检查两次。只在一台设备上出现的泄漏通常来自平台相关代码，例如原生模块或视图。

### 在终端中 {#in-the-terminal}

终端 UI 为每台设备显示一行，包括：

- 选中设备前的 `▸`，
- 一个圆点（`●` 已连接，`○` 等待中），
- 一个编号和一个简短的**标签**，例如 `pixel9` 或 `iphone17`。如果一台设备上运行两个应用，标签改为取自应用 id。

每一行事件都以它所属应用的标签开头。泄漏链接包含设备，例如 `http://127.0.0.1:4410/?dev=d2#/leak/L1`。

按 `1`–`9` 选择 `c`（check now）、`s`（confirm）、`a`（copy for agent）和 `g`（growth）作用的应用。

## 选择一个应用 {#pick-one-app}

使用以下选项之一，让 leaktrail 只针对一个应用：

| 选项 | 匹配什么 |
|---|---|
| `--device "<text>"` | 设备名称的一部分（例如 `"iPhone 17"` 或 `"Pixel"`）。也可以是：模拟器的 AVD 名称、完整的应用 id、adb serial、模拟器 UDID，或 Metro 的设备 id。 |
| `--serial <adb serial>` | 用 adb serial 指定一台 Android 设备（例如 `emulator-5554`）。这时 `adb reverse` 只会添加到这台设备上。 |
| `--udid <udid>` | 一个 iOS 模拟器。该 UDID 也用于模拟器的原生层和应用内存。 |

```sh
leaktrail --device "iPhone 17"
leaktrail check --serial emulator-5554
leaktrail watch --udid 1A2B3C4D-...
```

一台设备上有两个应用（例如 Expo Go 和一个开发构建）？按应用 id 选择：`--device host.exp.exponent`。

使用 `--device` 时，仪表盘只连接到那一个应用。如果文本匹配到多个应用，或一个都没有匹配到，终端会列出这些应用并让你按一个编号。

### 其他命令需要你做出选择 {#other-commands-need-a-choice}

`watch`、`status`、`check`、`run`、`growth`、`e2e` 和 MCP 工具只连接一个应用。如果 Metro 上有多个应用而你没有选择，它们会停止并列出这些应用：

```
2 apps on Metro :8081: "iPhone 17" (iOS, com.example.app), "Pixel 9" (Android, com.example.app).
Pick one: device "<part of the name>" (CLI: --device, or --serial for adb, --udid for an iOS simulator; MCP: the device argument).
```

leaktrail 从不悄悄替你选择应用。在 MCP 工具中，传入 `device` 参数。参见[故障排除](/zh-cn/help/troubleshooting/#several-apps-on-metro-ambiguous)。

## 设备 id {#device-ids}

仪表盘按发现的顺序把应用命名为 `d1`、`d2`、…。这些 id 只属于 leaktrail 的某一次运行。每次 leaktrail 启动时都会从 `d1` 重新开始。之前运行留下的仪表盘标签页或链接可能指向当前运行中不存在的 id：返回的结果是 `no device dN`。重新加载仪表盘页面即可。
