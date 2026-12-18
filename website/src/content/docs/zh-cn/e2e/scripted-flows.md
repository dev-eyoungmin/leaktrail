---
title: 脚本流程（无运行器）
description: leaktrail run --flow 用一个小 JSON 流程驱动应用，然后检查。适用于没有 E2E 运行器的项目。
sidebar:
  order: 6
---


`leaktrail run` 把一个流程运行 N 次，然后检查。它在**测试实例**上运行：会强制 GC 并获取堆快照。

```sh
leaktrail run --flow examples/timer.flow.json --visits 3
```

## 流程文件 {#the-flow-file}

```json
{
  "name": "timer screen",
  "visits": 3,
  "setup": [{ "eval": "__spike_nav('home')", "wait": 300 }],
  "visit": [
    { "eval": "__spike_nav('timer')", "wait": 400 },
    { "eval": "__spike_nav('home')", "wait": 300 }
  ]
}
```

| 字段 | 含义 |
|---|---|
| `name` | 报告中使用的名称。默认：文件名。 |
| `visits` | 运行 `visit` 的次数。`--visits` 会覆盖它。默认：3。 |
| `setup` | 在访问之前运行一次的步骤。可选。 |
| `visit` | 一次访问的步骤：打开页面，然后离开。 |
| 步骤 `eval` | 通过调试器**在应用内部**求值的 JavaScript 表达式。 |
| 步骤 `wait` | 该步骤之后等待的毫秒数。 |

:::note
示例流程调用 `__spike_nav(...)`。这是仓库中的测试应用挂在 `globalThis` 上的一个函数。你的应用需要有自己的方式从 JavaScript 驱动。如果没有，请改为配合你的 E2E 运行器使用 `leaktrail e2e`。
:::

## 一次运行做了什么 {#what-a-run-does}

1. 运行 `setup`，然后忘掉此前已关闭的一切。
2. 运行 `visit` N 次。
3. 当有 **3 次或更多访问**时，它还会检查[每次访问都增长的内容](/zh-cn/guides/growth-and-app-memory/)以及每次访问后应用的内存。它会在第 1 次访问后获取第一份堆快照（大约多花 1 秒）。在 Android debug 构建上，它还会记录[谁持有原生内存](/zh-cn/guides/native-memory/)。`--no-growth` 和 `--no-native-heap` 可以关闭这些。
4. 等待已关闭的组件稳定下来（最多 3 秒），运行 GC，获取堆快照并打印报告。

退出码：发现泄漏时（或使用 `--fail-on-new` 时发现新泄漏）为 1，否则为 0。leaktrail 自身失败时为 2。
