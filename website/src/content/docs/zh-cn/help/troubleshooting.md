---
title: 故障排查
description: 常见问题，以及 leaktrail 针对它们打印的原样消息。
sidebar:
  order: 1
---

下面的消息摘自 leaktrail 的代码。`<尖括号>` 中的部分会随你的环境变化。CLI 以 `leaktrail: <message>` 的形式打印错误，并以退出码 2 退出。

## Metro 没有运行 {#metro-is-not-running}

**终端 UI：**

```
✕ Metro      not running on :8081
             start your app first: npx expo start  or  npx react-native start
             Metro on another port: npx leaktrail --port 8082
             leaktrail keeps waiting and connects when Metro starts
```

**怎么做：**

- 启动 Metro（`npx expo start` 或 `npx react-native start`）。
- 如果 Metro 运行在其他端口，传入 `--port`。

仪表盘和 `leaktrail watch` 会一直等待。一次性命令（`check`、`run`、`status`、`growth`）在 Metro 没有响应时会以连接错误失败。

## Metro 上没有应用 {#no-app-on-metro}

```
no debuggable app on Metro :8081
```

`leaktrail watch` 则会打印下面的消息，并持续重试：

```
waiting for a development app on Metro :8081 ...
```

**原因和解决方法：**

- 应用没有打开。在 iOS 模拟器或 Android 模拟器中打开它。
- 应用是**发布构建**。发布构建没有调试器连接。请使用开发构建。
- **Android：** 应用无法连接到 Metro。参见 [adb reverse](#android-adb-reverse)。
- Metro 运行在其他端口：传入 `--port`。

## Metro 上有多个应用（AMBIGUOUS） {#several-apps-on-metro-ambiguous}

```
2 apps on Metro :8081: "<device>" (iOS, <app id>), "<device>" (Android, <app id>).
Pick one: device "<part of the name>" (CLI: --device, or --serial for adb, --udid for an iOS simulator; MCP: the device argument).
```

leaktrail 从不自行挑选应用。请选择一个：

```sh
leaktrail check --device "iPhone 17"
leaktrail check --serial emulator-5554
leaktrail check --udid <simulator udid>
```

在 MCP 工具中，传入 `device` 参数。仪表盘（`leaktrail` / `leaktrail ui`）不需要这样做：它会连接所有应用。参见[多台设备](/zh-cn/guides/several-devices/)。

相关消息：

| 消息 | 含义 |
|---|---|
| `"<text>" matches 2 apps on Metro :8081: ...` | 你的 `--device` 文本太短。多写一些名称。 |
| `no app on Metro :8081 matches "<text>". Apps: ...` | 没有匹配的应用。消息中会列出所有应用。 |
| `2 apps on <serial> use Metro :8081: <app ids>. Pick one by app id: device "<app id>"` | 同一台 Android 设备上有两个应用（例如 Expo Go 和一个 debug 构建）。传入 app id。 |

## 没有带源码映射的 JS bundle {#no-js-bundle-with-a-source-map}

```
the app has no JS bundle with a source map: leaktrail needs a development build served by Metro
```

leaktrail 在 Metro 上找到了应用，但已加载的脚本都没有源码映射。这通常意味着 JS 不是由 Metro 以开发模式提供的，例如发布 bundle。请使用由 Metro 提供服务的开发构建。

连接步骤也会给出类似的消息：

```
React DevTools hook not found: is this a development build?
```

leaktrail 需要 React DevTools hook，而它只存在于开发构建中。

## Android：adb reverse {#android-adb-reverse}

Android 应用通过 `adb reverse` 连接你电脑上的 Metro。缺少时 leaktrail 会自动添加，并给出提示：

```
adb reverse tcp:8081 on emulator-5554 (Expo Go: open exp://127.0.0.1:8081)
```

如果 Android 应用仍然无法连接 Metro：

- 检查 `adb` 是否在你的 `PATH` 中，以及 `adb devices` 是否把设备列为 `device`。
- 手动添加：`adb reverse tcp:8081 tcp:8081`。
- **Expo Go：** 打开 `exp://127.0.0.1:<port>`。局域网地址在重新加载时会失效。
- 有多台 Android 设备时，`--serial` 会把 `adb reverse` 限定到其中一台。

## Expo Go 与原生内存 {#expo-go-and-native-memory}

JS 检查可以在 Expo Go 中使用。部分原生工具不行：

| 消息 | 解决方法 |
|---|---|
| `native (Android): not checked — Expo Go: native views need a debug build of the app (npx expo run:android)` | 用 `npx expo run:android` 构建 debug 构建。 |
| `NATIVE MEMORY OWNERS: not recorded (Expo Go cannot be recorded: use a debug build (npx expo run:android))` | 同上。 |
| `<package> is not a debuggable build: heap dumps need a debug build (npx expo run:android)` | 该 Android 应用是发布构建。 |
| `the app is a release build: native memory can be recorded in debug builds only` | 同上，针对原生内存持有者。 |
| `Android <n> is too old (needs Android 10, API 29)` | 使用 Android 10 或更新版本的模拟器镜像。 |
| `heapprofd recorded nothing: was the app restarted, or is it not a debug build?` | 在 debug 构建上、不重启应用，再运行一次增长检查。 |
| `iOS simulator: off by default, each scan adds about 10 s; add --ios-classes (MCP: iosClasses) for objects by class` | 在 iOS 上，如果想按类查看原生对象，加上 `--ios-classes`。 |

在 iOS 模拟器上，`leaktrail native --launch` 可以配合 Expo Go 使用（它是默认的 bundle id）。参见[原生内存](/zh-cn/guides/native-memory/)。

## "no device dN" {#no-device-dn}

```
no device d3
```

在 leaktrail 的一次运行中，仪表盘按发现顺序把应用命名为 `d1`、`d2`……。每次 leaktrail 启动时，编号都会从 `d1` 重新开始。之前运行留下的仪表盘标签页或终端链接（`?dev=d3`）可能指向本次运行中不存在的编号。重新加载仪表盘页面，或重新选择设备。

## 应用运行的是旧版 leaktrail 运行时 {#the-app-runs-an-older-leaktrail-runtime}

```
leaktrail: the app runs leaktrail runtime <old>, this leaktrail has <new>. Reload the app (press r in Metro) to use the new one.
```

运行时会一直留在应用中，直到应用重新加载。请重新加载应用。

## Confirm 和检查相关问题 {#confirm-and-check-problems}

| 消息 | 含义 |
|---|---|
| `a check is already running` | 等待正在运行的检查完成。 |
| `no app connected` | 仪表盘当前没有已连接的应用。 |
| `Development-only references were not filtered (<reason>): a path may exist only in development builds.` | leaktrail 无法运行它的[仅开发环境过滤](/zh-cn/concepts/how-it-works/#4-development-only-references)。原因包括 `hermesc not found in the project (hermes-compiler / react-native/sdks/hermesc)` 和 `hermesc <version> does not match the app's Hermes <version>`。报告中的路径可能只存在于开发构建中。 |
| `The heap snapshot is inconsistent (<n> edges without a node, not located): retainer paths may be wrong. Run the check again.` | 再运行一次检查。 |

开发构建运行得越久，检查就越慢：React DevTools 会保留已关闭的页面，所以堆和快照都会变大。在我们的测试中，不重启应用连续运行 20 多次流程后，快照达到 272 MB，检查在 400 秒内没有完成；重启后，同样的检查用时 18 秒（快照 24–28 MB）。在长时间的测试系列之间请重启应用。

## 增长检查相关问题 {#growth-check-problems}

| 消息 | 含义 |
|---|---|
| `the app reloaded since the growth check started (object ids start over): start it again` | 重新开始增长检查，期间不要重新加载。 |
| `How many times did you open and close the screen? Enter it in Visits (leaktrail saw no screen close to count)` | 仪表盘：输入访问次数。 |
| `start the growth check first` | 仪表盘：先按 Start，再按 Check。 |
| `call leaktrail_growth_start first (same port and device)` | MCP：先调用 start 工具，使用相同的 `port` 和 `device`。 |

## E2E 相关问题 {#e2e-problems}

| 消息 | 含义 |
|---|---|
| `the app is not running on Metro (port <port>); call the check before the runner closes the app` | 测试内检查运行时应用已经不在了。请更早调用。 |
| `no check ran: the app was not running after the E2E command. Call the check from inside the test (see leaktrail/e2e-client / e2e/maestro-check.js) before the runner closes the app.` | 运行器在结束时关闭了应用。请使用[测试内客户端](/zh-cn/e2e/overview/#from-inside-a-test)。 |
| `usage: leaktrail e2e [options] -- <E2E command>` | 把运行器的命令放在 `--` 之后。 |

## iOS 模拟器原生视图 {#ios-simulator-native-views}

| 消息 | 含义 |
|---|---|
| `no booted iOS simulator` | 先启动一台模拟器。 |
| `<n> simulators are booted; pass --udid:` | 传入 `--udid`，取列出的 UDID 之一。 |
| `build the dylib first: <path>` | 用 `packages/native-ios/build.sh` 构建原生库。 |
| ``native: not watching (launch the app with `leaktrail native --launch`)`` | 应用不是带着该库启动的，或者它的报告已超过 15 秒。 |

## 其他消息 {#other-messages}

| 消息 | 含义 |
|---|---|
| `give the reason this leak is accepted` | `leaktrail ignore` 需要 `--reason`。 |
| `give a leak signature (or a component name)` | `leaktrail ignore` 需要签名或 `--component`。 |
| `no clipboard tool found (pbcopy, clip, wl-copy or xclip)` | 终端中的 "Copy for agent" 需要其中一个工具。 |
| `unknown command: <name>` | 查看 `leaktrail --help`。 |

## Confirm 没有确认的疑似泄漏 {#a-suspect-that-confirm-does-not-confirm}

这是正常的。疑似泄漏只是监视过程中的信号。Confirm 会排除只被工具持有的引用：React DevTools、React 自身的簿记数据，以及 Hermes 调试作用域。这些会被列为**非泄漏**。

打开着的 React Native DevTools 窗口也可能保留传给 `console.log` 的对象。leaktrail 在判断之前会清除调试器的控制台历史，但已经打开的 DevTools 窗口会保留它所显示的内容。
