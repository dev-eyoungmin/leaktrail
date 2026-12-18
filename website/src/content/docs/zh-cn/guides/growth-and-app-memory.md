---
title: 增长与应用内存
description: 用 `leaktrail growth` 找出每次访问都增长的内存，并每 10 s 读取一次整个应用的内存。
sidebar:
  order: 6
---

有些内存会增长，却并没有保留已关闭的页面。缓存、列表、`Map` 或监听器数组只是在每次打开页面时变得更大。泄漏检查看不到这种情况，因为没有已关闭的组件仍然存活。leaktrail 为此提供了两个工具：

- **每次访问都增长：** 两个堆快照，分别在多次访问一个页面之前和之后拍摄。
- **应用内存：** 整个应用的内存，从应用外部读取。

:::caution[观察结果，不是证明]
这两个工具报告的都是它们**观察到**的内容。仍在填充中的缓存看起来和泄漏一样。leaktrail 把这些结果与泄漏分开报告。
:::

## `leaktrail growth` {#leaktrail-growth}

```sh
leaktrail growth --visits 3
```

步骤：

1. **开始之前**，先打开一次页面。缓存在第一次访问时填充。
2. 运行 `leaktrail growth`。它会拍摄第一个堆快照。
3. 打开并关闭你怀疑的页面 **3 次或更多次**。不要重新加载应用。
4. 按 Enter。如果你没有传入 `--visits`，它会询问你打开并关闭了页面多少次。
5. 它拍摄第二个快照并打印结果。

选项：

| 选项 | 含义 |
|---|---|
| `--visits N` | 你打开并关闭页面的次数。 |
| `--json [file]` | 同时把结果写成 JSON（默认文件：`leaktrail-growth.json`）。 |
| `--no-native-heap` | Android 调试构建：不记录谁持有原生内存。 |
| `--ios-classes` | iOS 模拟器：同时按类列出前后的原生对象（每次扫描需要 8–15 s）。 |
| `--port`、`--device`、`--serial`、`--udid` | 指定哪个 Metro 和哪个应用。 |

同样的检查也在仪表盘中（**Grows every visit**：先 Start，再 Check）、终端 UI 中（按键 `g`），以及 MCP 工具 `leaktrail_growth_start` / `leaktrail_growth_check` 中。`leaktrail run --flow` 在访问 3 次或更多次时会自动执行它。

如果应用在两个快照之间重新加载，检查会停止并显示：

```
the app reloaded since the growth check started (object ids start over): start it again
```

### 报告内容 {#what-it-reports}

文本报告中有一个 **GROWS EVERY VISIT** 部分。它的第一行给出两个快照之间的访问次数，以及 JS 堆（GC 之后）每次访问增长了多少。然后，对每个增长的对象，leaktrail 列出：

| 字段 | 含义 |
|---|---|
| 种类 | `array`、`map`、`set`、`scope`（闭包或模块作用域）或 `object`。 |
| 模块文件 | 已知时，其模块作用域持有它的文件。 |
| 条目数 前 → 后 | 第一个和第二个快照中的条目数。 |
| `+N/visit` | 每次访问新增的条目数。 |
| 每次访问的字节数 | 它下面的新内存，除以访问次数。 |
| 示例条目 | 新条目之一。 |
| 路径 | 从 GC 根如何到达它。 |

一行上可能出现的附加说明：

- **was empty at the start**（开始时为空）：仍在填充中的缓存看起来是一样的。请多访问几次。
- **holds closed screens (see LEAKS)**（持有已关闭的页面）：泄漏检查也会报告这些页面。

只存在于开发构建中的内容会单独列出，标为 **development build only**：React DevTools、LogBox、Fast Refresh、开发日志和 Expo 开发工具。Hermes 自身的表会被排除。

### 工作原理 {#how-it-works}

- Hermes 在同一个运行时的两个快照之间保留对象 id。因此 leaktrail 能准确知道第二个快照中哪些对象是新的。
- **持有者**是第一个快照中指向新对象的对象。
- 当一个持有者每次访问至少比第一个快照多出一个条目时，它就在**增长**：数组的元素、`Map` 或对象的键、`Set` 的值。
- 会淘汰旧条目的缓存保持大小不变，因此不会被报告。

### 限制 {#limits}

- **观察结果，不是证明。** 仍在填充中的缓存看起来是一样的。leaktrail 会标记开始时为空的条目。
- 在第一个快照之前先打开页面**一次**，并访问 **3 次或更多次**。如果两个快照之间只有一次访问，报告会说 “grew”（增长了），而不是 “grows every visit”。
- **一次检查一个页面。** 如果两个快照之间有多个页面关闭，它们每次访问的数字会混在一起。仪表盘和终端会提醒你。
- 不要在两个快照之间重新加载应用。

## 应用内存 {#app-memory}

leaktrail 从应用外部读取**整个应用的内存**。这包括原生堆、图形、位图和 JS 堆。为此不会在应用中运行任何东西，应用也从不会因此暂停。

| 平台 | 来源 | 种类 |
|---|---|---|
| Android | `adb` + `dumpsys meminfo` | 整个应用、Java 堆、原生堆、图形、代码、位图 |
| iOS 模拟器 | 对应用的 Mac 进程运行 `footprint` | 整个应用、原生、图形 |
| iPhone 真机 | 不可用 | — |

leaktrail 尚未在真机上测试过。

### 在哪里查看 {#where-you-see-it}

- **仪表盘和终端 UI：** 每 10 s 读取一次。仪表盘显示一张图表，终端显示一行 **Memory**。
- **访问 3 次以上的 `leaktrail run --flow`：** 每次访问后读取，同时读取 GC 之后的 JS 堆。
- **`leaktrail growth` 和 MCP 增长工具：** 读取两次，分别在开始和结束时。这些数字比较粗略：应用的内存本身就会变动几个 MB。

### “Goes up after every visit”（每次访问后都上升） {#goes-up-after-every-visit}

对于某个页面，当满足以下条件时，仪表盘会标记某一种内存：

- 该页面至少关闭了 4 次，并且
- 最后 4 次关闭后的每次读数都在上升，并且
- 平均每次访问至少上升 256 KB。

（这些是代码中的默认值。）

然后：

- 如果 **JS 堆也在增长**，请查看[每次访问都增长](#leaktrail-growth)。
- 如果 **JS 堆保持平稳**，原因在原生代码或图片。参见[原生内存](/zh-cn/guides/native-memory/)。

### 限制 {#limits-1}

- 该检查依据的是**页面关闭**。没有 leaktrail 跟踪的组件的页面不会被计入。
- 模拟器上的数字与手机上的不同。
- 缓存在最初几次访问中填充。
- 用 `LEAKTRAIL_MEMORY=0` 关闭每 10 s 一次的读取。
