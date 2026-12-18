---
title: 原生内存
description: 在 React Native 删除之后仍然存活的原生视图、谁持有原生内存、按类划分的原生对象，以及图片。
sidebar:
  order: 7
---

并不是所有泄漏都在 JavaScript 中。原生视图、原生模块或图片都可能在页面关闭后继续占用内存。当[应用内存](/zh-cn/guides/growth-and-app-memory/#app-memory)每次访问都上升、而 JS 堆保持平稳时，请看这里。

leaktrail 有四个原生工具。每个工具只在部分平台上可用。

| 工具 | iOS 模拟器 | Android | 何时运行 |
|---|---|---|---|
| [原生视图](#native-views) | 是，使用 `leaktrail native --launch` | 调试构建，不支持 Expo Go | iOS：一直运行。Android：在 Confirm 时。 |
| [原生内存的持有者](#native-memory-owners-android) | — | Android 10+ 上的调试构建，不支持 Expo Go | 在增长检查或 `run --flow` 期间 |
| [按类划分的原生对象](#native-objects-by-class-ios-simulator) | 是，使用 `--ios-classes` | — | 在增长检查或 `run --flow` 期间 |
| [图片](#pictures-bitmaps) | — | 调试构建 | 在 Confirm 时 |

这些工具都不能在 iPhone 真机上使用。leaktrail 尚未在真机上测试过。

## 原生视图 {#native-views}

当 React Native 已经删除了一个原生视图，但原生代码中仍有某处持有它时，这个原生视图就**泄漏**了。React Native 放在池中以便复用的视图是设计如此，从不会被报告。

### iOS 模拟器 {#ios-simulator}

在 iOS 模拟器上，leaktrail 会在应用启动时向应用加载一个小型库（dylib）。不会向你的项目添加任何东西。

```sh
leaktrail native --launch                          # Expo Go (default bundle id host.exp.Exponent)
leaktrail native --launch --bundle com.example.app # your development build
leaktrail native                                   # read the current report
```

- `--launch` 会在已启动的模拟器上重新启动应用，并加载该库（通过 `DYLD_INSERT_LIBRARIES`）。对于 Expo Go，它随后会打开 `exp://127.0.0.1:<port>`。
- 不带 `--launch` 时，它打印该库的最新报告；如果发现了原生疑似泄漏，则以 1 退出。
- 有多个已启动的模拟器时，请传入 `--udid`。
- 必须先构建该库。如果缺少它，leaktrail 会提示 `build the dylib first: <path to packages/native-ios/build.sh>`。

报告列出已删除、放入池中复用、已释放和尚未释放的视图。每个疑似泄漏都有它的类、`testID`、`nativeID`、数量以及最早一个的存在时长。该库每 2 s 写入一次报告。仪表盘的 **Native views** 页面和 MCP 工具 `leaktrail_status` 也会显示它。

### Android 调试构建 {#android-debug-builds}

在 Android 上，leaktrail 会在 Confirm 时（仪表盘 Confirm、`check`、`run`、`e2e`、MCP `leaktrail_check`）拍摄一个 **Java 堆转储**。它列出 React Native 已删除但原生代码仍持有的原生视图，并给出：

- 持有者：静态字段、监听器列表（自己的，或窗口 `ViewTreeObserver` 这类 Android 的）、排队中的 `Handler` 消息，或正在运行的线程（带名字）；
- 渲染该视图的组件，以及它的 `testID`；
- 引用路径和保留大小。

两次 Confirm 之间不会在应用中运行任何东西。转储会让应用暂停（README：约 1–1.5 s）。

| 选项 | 含义 |
|---|---|
| `--no-native` | 跳过堆转储。 |
| `--keep-dump f.hprof` | 保留转储文件。 |

它不能在 Expo Go 或发布构建中工作。这时报告会说明原因，例如：

```
native (Android): not checked — Expo Go: native views need a debug build of the app (npx expo run:android)
```

**典型修复：** 在原生代码中。在视图被丢弃时清空列表、注销监听器、调用 `removeCallbacks`，或停止线程。如果持有者的类属于某个库，修复可能需要在那个库中进行。

## 原生内存的持有者（Android） {#native-memory-owners-android}

在增长检查（`leaktrail growth`、仪表盘的 **Grows every visit**、MCP 增长工具）以及访问 3 次以上的 `leaktrail run --flow` 期间，leaktrail 通过 `adb` 使用 Android 自带的堆分析器 **heapprofd** 记录原生内存分配。

它列出**在访问期间分配、并在 Java GC 之后仍被持有**的内存，按离分配点最近的应用代码分组：

- 应用自身 `.so` 中的 C/C++ 函数，根据构建文件夹中未剥离符号的副本命名，并附带 `file:line`。这需要 Android NDK（`llvm-symbolizer`），通过 `ANDROID_HOME` 或 `ANDROID_SDK_ROOT` 查找；
- 或者 Java/Kotlin 方法，例如持有某个 `Bitmap` 的字段。

每个持有者都有每次访问的大小、“called from”（从哪里调用），以及一段简短的调用栈。以下内容会作为非你的应用的部分单独列出：React Native 仅在调试时使用的 `LeakChecker`、React Native DevTools，以及模拟器的图形驱动。

仪表盘在 **Grows every visit** 中每个已检查页面的下方显示这些持有者。终端为每个持有者添加一行 `native`。文本报告中有一个 **NATIVE MEMORY OWNERS** 部分。

### 要求与限制 {#requirements-and-limits}

- **Android 10**（API 29）或更新版本上的 Android **调试构建**。不支持发布构建，也不支持 Expo Go。
- 64 KB 以下的分配是**采样**的（每 64 KB 采样一次），因此它们的大小是估算值。在测试应用中，每次访问 2,000 × 64 B 的分配显示为 112–160 KB，而实际是 125 KB。64 KB 及以上的分配是精确的。
- 缓存之后会释放的内存（在内存不足时）也算作被持有。写着 “a cache on the stack”（调用栈上有缓存）的行可能会在达到上限后停止增长：请多访问几次。
- 没有符号的预构建库中的函数（例如来自 Maven 的 Hermes）显示为 `?`。
- 每次访问保留少于 32 KB 的持有者不会列出。
- 用 `--no-native-heap` 关闭记录。

实测开销（Android 模拟器）：参见[开销](/zh-cn/concepts/cost/#native-memory-owners-android)。

## 按类划分的原生对象（iOS 模拟器） {#native-objects-by-class-ios-simulator}

在 iOS 模拟器上没有分配调用栈。作为替代，使用 `--ios-classes` 时，leaktrail 会在访问之前和之后对应用运行 macOS 的 `heap`。它列出每次访问实例数增加的类，以及它们来自哪个二进制文件：

- Objective-C 类、Swift 类，以及带有 vtable 的 C++ 类；
- 只列出平均每次访问增加 16 KB 或更多的类。

```sh
leaktrail growth --ios-classes
leaktrail run --flow my.flow.json --ios-classes
leaktrail ui --ios-classes
```

在 MCP 中，向 `leaktrail_growth_start` 传入 `iosClasses: true`。

限制：

- 仅限模拟器，仅限类，没有调用栈。没有类的内存块在这里**没有持有者**。
- 这是多次访问的平均值，不能证明每次访问都在增加。仍在填充中的缓存也会被计入。
- 对 Expo Go，每次扫描在 Mac 上需要 8–15 s。应用在扫描期间继续运行（扫描期间 JS 定时器的最长间隔为 113 ms）。

由于扫描时间较长，它默认关闭。不带该参数时，增长结果会显示：`iOS simulator: off by default, each scan adds about 10 s; add --ios-classes (MCP: iosClasses) for objects by class`。

## 图片（位图） {#pictures-bitmaps}

在 Android 调试构建上，Confirm 时拍摄的堆转储还会列出图片：

- 被**已删除的视图**持有的位图；
- **静态字段**中的位图（没有任何东西会移除它们）；
- **解码尺寸远大于绘制尺寸**的图片：宽和高都超过绘制尺寸的两倍，且大小为 256 KB 或更多。

仪表盘在 **Native views** 下以 **Pictures (bitmaps)** 显示它们。文本报告中有 `IMAGE` 和 `LARGE` 行。

大小是**估算值**：宽 × 高 × 4 字节。

大图片的**典型修复**：在显示之前调整它的尺寸，或使用 `resizeMethod="resize"`。
