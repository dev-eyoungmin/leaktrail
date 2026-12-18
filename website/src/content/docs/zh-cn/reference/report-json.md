---
title: 报告 JSON
description: 由 `check --json`、`run --json` 和 `e2e --json` 写出的 JSON 报告的结构。
sidebar:
  order: 2
---

`leaktrail check --json out.json` 把完整报告写成 JSON。`leaktrail run --json` 写出相同的结构。`leaktrail e2e --json` 在只运行了一次检查时写出一份报告，运行了多次检查时写出一个报告**数组**。

报告带有 `"schemaVersion": 1`。leaktrail 还是早期版本（0.1.0），所以结构仍可能变化。

:::note
本页列出的是代码目前生成的字段（`packages/cli/src/lib/analyze.ts`、`core.ts`、`growth.ts`、`memory.ts`、`native-heap.ts`）。只用于调试 leaktrail 本身的字段没有列出。
:::

## 一个简短的示例 {#a-short-example}

下面的值做了删减。它们沿用 README 中的示例泄漏。`stats` 中的数字是为示例编造的，`path` 的步骤取决于应用。

```json
{
  "schemaVersion": 1,
  "leaks": [
    {
      "id": "L1",
      "held": "several",
      "heldOnScreen": 3,
      "closed": 3,
      "screen": "TimerScreen",
      "screens": [{ "screen": "TimerScreen", "held": 3, "closed": 3 }],
      "type": "timer",
      "component": "TimerScreen",
      "componentPath": "App > TimerScreen",
      "instances": 3,
      "visits": 3,
      "grows": true,
      "retainedBytes": 3072,
      "bytesPerVisit": 1024,
      "culprit": {
        "file": "src/TimerScreen.tsx",
        "line": 12,
        "what": "setInterval callback is still scheduled (never cleared)"
      },
      "signature": "timer:TimerScreen@src/TimerScreen.tsx:12",
      "path": [
        { "kind": "closure", "file": "src/TimerScreen.tsx", "line": 12 },
        { "name": "FiberNode" }
      ],
      "hint": "Clear the interval in the effect cleanup (return () => clearInterval(id))."
    }
  ],
  "notLeaks": { "keptByDevTools": [], "reactTransient": [], "devBuildOnly": [], "heldByWorklets": [] },
  "stats": { "snapshotBytes": 48234496, "analyzeMs": 1830, "heapBytes": 22020096, "appPause": { "maxBlockMs": 1450, "blockedMs": 1480 } },
  "flow": { "name": "timer screen", "visits": 3, "visitsKnown": true },
  "ignored": [],
  "configFile": null,
  "app": {
    "platform": "ios",
    "os": "iOS 26.2",
    "reactNative": "0.83.0",
    "device": "iPhone 17",
    "appId": "com.example.app",
    "app": "development build",
    "target": "simulator",
    "label": "iPhone 17 · iOS 26.2 · simulator · development build · RN 0.83.0"
  }
}
```

## 顶层 {#top-level}

| 字段 | 类型 | 含义 |
|---|---|---|
| `schemaVersion` | number | `1`。 |
| `leaks` | array | 应用[忽略规则](/zh-cn/guides/accepting-leaks/)之后的已确认泄漏。参见 [Leak](#leak)。 |
| `notLeaks` | object | 仍在内存中、但不是应用泄漏的已关闭组件。参见 [notLeaks](#notleaks)。 |
| `stats` | object | 本次检查的大小和耗时。参见 [stats](#stats)。 |
| `flow` | object | `name`（流程名称，或 `"check"`）、`visits`，以及 `visitsKnown`（既没有流程也没有给出 `--visits` 时为 false）。 |
| `stacks` | object | 仅在 `--stacks` 时：`recorded`（有调用栈的泄漏数）、`of`（全部泄漏数）、`since`（开始记录的时间）。 |
| `ignored` | array | 被 `leaktrail.config.json` 移出的泄漏。每项：`id`、`signature`、`component`、`type`、`reason`。 |
| `configFile` | string 或 null | 所用 `leaktrail.config.json` 的路径，或 null。 |
| `app` | object | 已连接的应用。参见 [app](#app)。 |
| `growth` | object | 仅在流程有 3 次以上访问时（`run`）出现。每次访问都增长的内容。参见 [growth](#growth)。 |
| `memory` | object | 仅在流程有 3 次以上访问、且能读取应用内存时出现。参见 [memory](#memory)。 |
| `nativeHeap` | object | 仅在流程有 3 次以上访问时出现。谁持有原生内存。参见 [nativeHeap](#nativeheap)。 |
| `native` | object 或 null | Android：来自堆转储的原生视图，或 `{ "platform": "android", "skipped": "<reason>" }`。在 iOS 上为 null。 |

## Leak {#leak}

| 字段 | 类型 | 含义 |
|---|---|---|
| `id` | string | `L1`、`L2`……，只在本报告内有效。不同运行之间不稳定。 |
| `type` | string | `timer`、`subscription`、`event-listener`、`global-reference`、`navigation`、`animation`、`library` 或 `unknown`。参见[泄漏类型](/zh-cn/reference/leak-types/)。 |
| `component` | string | 本应被释放的组件。 |
| `componentPath` | string | 它在 React 树中的位置，用 ` > ` 连接。 |
| `screen` | string 或 null | 随之关闭的页面（持有实例最多的页面）。 |
| `screens` | array | 按页面：`screen`、`held`、`closed`。 |
| `held` | string | `"several"`：同一页面上有不止一个已关闭实例被持有。`"latest-only"`：关闭了不止一次，只有最后一个被持有。`"single"`：只关闭了一次；是否会累积未知。 |
| `heldOnScreen` | number | 该页面上被持有的实例数。 |
| `closed` | number | 该页面上已关闭的实例数。 |
| `instances` | number | 被持有的实例总数。 |
| `visits` | number | 本次检查的访问次数。 |
| `grows` | boolean | 当 `instances >= visits` 且 `visits > 1` 时为 true：每次访问多持有一个。 |
| `retainedBytes` | number | 如果该泄漏的引用消失会释放的内存（来自支配树）。 |
| `bytesPerVisit` | number | `retainedBytes / visits`，取整。 |
| `culprit` | object | 参见 [culprit](#culprit)。 |
| `signature` | string | `type:component@file:line`（没有行号时不带 `:line`）。在不同运行和机器之间保持稳定。 |
| `path` | array | 从 GC 根到组件的保留路径。每一步有 `kind`（`closure`、`bound`、`scope`，或堆节点类型），以及已知时的 `name`、`file`、`line`、`via`（边的名称）和 `module`。 |
| `stack` | array | 仅在 `--stacks` 时：泄漏对象创建的位置，最内层帧在前。每帧有 `function`、`file`、`line`、`column`、`kind`（`app`、`lib`、`react`），库的帧还有 `package`。 |
| `hint` | string | 一行修复提示。 |

### culprit {#culprit}

| 字段 | 类型 | 含义 |
|---|---|---|
| `file` | string | 根源位置所在的文件，在项目根目录内时为相对路径。全局对象的属性为 `(global)`。 |
| `line` | number 或 null | 行号，来自源码映射。 |
| `column` | number | 列号，已知时提供。 |
| `what` | string | 用文字描述发生了什么，例如 `event listener was never removed`。 |
| `library` | string | 根源位置在你的应用目录之外时的包名。 |
| `heldBy` | object | 当应用之外的代码保留你的回调时：`file`、`line`、`package`、`function`、`variable`。 |

## notLeaks {#notleaks}

| 字段 | 含义 |
|---|---|
| `keptByDevTools` | 只被 React DevTools 持有（仅开发构建）。每项：`componentPath`、`fibers`。 |
| `reactTransient` | React 内部数据，会在下一次渲染时释放。每项：`componentPath`、`fibers`。 |
| `devBuildOnly` | 只被发布构建中不会存在的引用持有（Hermes 调试作用域、React 开发字段）。每项：`componentPath`、`fibers`、`reason`（`hermes-debug-scope`、`react-dev-field` 或 `dev-only`）、`variable`、`scopeLink`、`field`、`closure`。 |
| `heldByWorklets` | 由应用代码或某个库交给 worklet 的回调（`scheduleOnRN`、`runOnJS`），worklet 运行时仍保留着它们，而它们已不再被调用。每项：`componentPath`、`fibers`、`file`、`line`、`what`。 |

检查时如果没有任何已关闭的东西仍然存活，`devBuildOnly` 就不会出现。

## stats {#stats}

| 字段 | 含义 |
|---|---|
| `snapshotBytes` | 堆快照的大小。不需要快照时为 0。 |
| `analyzeMs` | 分析耗时。 |
| `heapBytes` | GC 后、获取快照之前的 JS 堆。 |
| `snapshotMs` | 获取并传输快照的耗时。 |
| `appPause` | 在应用内实测：`maxBlockMs`（JS 线程最长的一次阻塞）和 `blockedMs`（阻塞总和）。 |
| `settleMs` | 等待已关闭组件稳定所花的时间。 |
| `consoleCleared` | 判断之前是否清除了调试器的控制台历史。 |
| `totalMs` | 整个检查的耗时。 |
| `phasesMs` | 各阶段的耗时（稳定、快照、源码映射、分析……）。 |
| `targets` | 判断了多少个已关闭组件。 |
| `devOnly` | 仅开发环境过滤的计数，或在它无法运行时为 `{ "available": false, "reason": "..." }`。 |
| `snapshotRepair` | 快照是否需要修复。不是 `ok` 时，保留路径可能有误。 |

没有任何已关闭的东西仍然存活时，`stats` 的字段会少一些。其他 `stats` 字段用于 leaktrail 自身的调试。

## app {#app}

| 字段 | 含义 |
|---|---|
| `platform` | `ios` 或 `android`。 |
| `os` | 例如 `Android 16 (API 36)` 或 `iOS 26.2`。 |
| `reactNative` | React Native 版本，或 null。 |
| `device` | 设备名称（对 Android 模拟器，adb 能识别时为 AVD 名称）。 |
| `appId` | Bundle id 或包名。 |
| `app` | `Expo Go` 或 `development build`。 |
| `target` | `simulator`、`emulator`、`device` 或 null。 |
| `label` | 以上所有内容合成一行。 |

## growth {#growth}

流程有 3 次以上访问时出现。`leaktrail growth --json` 写出的对象包含相同的 `growth` 部分，另外还有 `memory`、`nativeHeap`、`visits` 和 `visitsGiven`。

| 字段 | 含义 |
|---|---|
| `steps` | 两次快照之间的访问次数。 |
| `heapGrowthPerVisit` | GC 后的 JS 堆，每次访问增加的字节数，或 null。 |
| `grows` | 每次访问至少增加一个条目的东西。每项：`holder`、`kind`、`module`、`entriesBefore`、`entriesAfter`、`perVisit`、`bytesPerVisit`、`newObjects`、`newBytes`、`sample`、`wasEmpty`、`closedComponents`、`nativeObjects`（背后有原生内存的新 JSI 对象，例如 Skia 图像：`newBytes` 只统计它们的 JS 一侧）、`path`。 |
| `devOnly` | 同上，针对只存在于开发构建中的持有者。`devOnly` 会注明是哪个工具。 |
| `workletHeld` | 仅在出现时：原生代码一侧的增长中，只由 worklet 持有的回调构成的部分，也就是泄漏检查在 `notLeaks.heldByWorklets` 里列出的那些回调。不是需要修复的增长。每项还有 `fns`，即函数创建的位置。 |

## memory {#memory}

| 字段 | 含义 |
|---|---|
| `platform` | `android` 或 `ios`。 |
| `source` | `dumpsys meminfo (PSS)` 或 `footprint (dirty memory)`。 |
| `visits` | 读数的次数。 |
| `samples` | 读数，单位 KB：`totalKB`、`nativeKB`、`graphicsKB`、`javaKB`、`codeKB`、`bitmapsKB`、`jsKB`，以及时间 `at`。平台不提供的类别为 null。 |
| `perVisitKB` | 每一类每次访问的变化。 |
| `grows` | 每次访问后都上升的类别。 |
| `rough` | 只有两次读数时为 true（`growth`、MCP 增长工具）。 |

## nativeHeap {#nativeheap}

以下之一：

- `{ "skipped": "<reason>" }`：没有记录，并附上原因。
- Android：`visits`、`source`、`groups`（持有者；每项有 `kind`、`label`、`perVisit`、`bytes`、`owner`、`site`、`stack`）、`devOnly`、`emulatorOnly`、`heldBytes`、`allocatedBytes`、`samplingBytes`、`symbols`。
- iOS 模拟器（`--ios-classes`）：`platform: "ios"`、`visits`、`classes`（每项有 `cls`、`type`、`binary`、`countBefore`、`countAfter`、`perVisitCount`、`perVisit`）、`scanMs`、`raw`。

## 用作基线 {#using-it-as-a-baseline}

`--fail-on-new --baseline old.json` 从基线中读取 `leaks[].signature`。用 `--json` 写出的单份报告可以用作基线。

:::caution
包含多次检查的 `e2e` 文件是一个数组。当前代码只从基线的顶层读取 `leaks`，所以使用这样的文件时，每个泄漏都会被当作新泄漏。请使用单次检查的报告作为基线。
:::

参见[基线](/zh-cn/e2e/overview/#baselines)。
