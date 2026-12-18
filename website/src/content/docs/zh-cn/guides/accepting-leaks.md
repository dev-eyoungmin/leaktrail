---
title: 接受泄漏
description: 在 leaktrail.config.json 中标记有意保留的泄漏并写明原因，然后与团队共享这个文件。
sidebar:
  order: 8
---

有些对象本来就应该留在内存中：全应用范围的缓存、单例页面、在整个应用生命周期内运行的计时器。你可以写明原因来**接受**这样的泄漏。之后 leaktrail 不再把它报告为泄漏，而是把它列为**已忽略**。

## 签名 {#signatures}

每个泄漏都有一个**签名**：

```
type:Component@file:line
```

例如：

```
timer:TimerScreen@src/TimerScreen.tsx:12
subscription:Feed@src/feed/cache.ts:18
```

- `type` 是[泄漏类型](/zh-cn/reference/leak-types/)。
- `Component` 是本应被释放的组件。
- `file:line` 是根源位置，来自 source map。对于全局变量，文件是 `(global)`，没有行号。

签名不依赖于某次运行、某台机器或泄漏 id（`L1`、`L2`、…）。当根源位置所在的行移动时，签名会改变。

你可以在这些地方找到它：

- 文本报告中的 `id` 行；
- 仪表盘中该泄漏的页面；
- JSON 报告中的 `leaks[].signature`；
- MCP 工具的返回结果。

## 接受一个泄漏 {#accept-a-leak}

### 从命令行 {#from-the-command-line}

```sh
leaktrail ignore "subscription:Feed@src/feed/cache.ts:18" --reason "feed cache is kept on purpose"
```

- `--reason` 是必需的。没有它时会提示：`give the reason this leak is accepted`。
- 除了签名，你也可以接受某个组件的所有泄漏：`leaktrail ignore --component Feed --reason "..."`。
- `--root <folder>` 指定在哪里查找该文件。

### 从仪表盘 {#from-the-dashboard}

打开该泄漏并按 **Ignore…**。输入它为什么是有意的。它会保存到 `leaktrail.config.json`，并在之后的检查中被排除。

### 从智能体 {#from-an-agent}

MCP 工具 `leaktrail_ignore` 接受 `signature` 和 `reason`。它用于由**人**决定接受的泄漏，并附上他们给出的原因。智能体绝不应该用它来让检查通过。

## 配置文件 {#the-file}

```json
{
  "ignore": [
    { "signature": "subscription:Feed@src/feed/cache.ts:18", "reason": "feed cache is kept on purpose" },
    { "component": "AppTicker", "reason": "app-wide ticker, by design" }
  ]
}
```

每个条目包含：

| 字段 | 含义 |
|---|---|
| `signature` | 接受签名与此完全相同的泄漏。 |
| `component` | 或者：接受名称与此完全相同的组件的所有泄漏。 |
| `reason` | 接受它的原因。 |

### leaktrail 在哪里查找它 {#where-leaktrail-looks-for-it}

leaktrail 先在项目文件夹（当前文件夹或 `--root`）中查找 `leaktrail.config.json`，然后依次在每一级父文件夹中查找，直到最顶层。如果一个都没找到，`leaktrail ignore` 会在项目文件夹中创建它。

### 与团队共享 {#share-it-with-the-team}

把 `leaktrail.config.json` 提交到你的仓库。这样每个人以及 CI 都使用同一套规则。

要删除一条规则，从文件中删掉对应的条目即可。

## 已忽略的泄漏如何报告 {#how-ignored-leaks-are-reported}

已忽略的泄漏会被移出泄漏列表：

- 文本报告把它们显示在 `IGNORED (N, leaktrail.config.json)` 下，并附上原因。
- JSON 报告把它们列在 `ignored` 中，`configFile` 给出所使用的文件。
- 它们不计入退出码。

## 忽略规则还是基线？ {#ignore-rules-or-baselines}

| | 忽略规则 | 基线 |
|---|---|---|
| 用途 | 有意保留的泄漏 | 已知但尚未修复的泄漏 |
| 是否有原因 | 是 | 否 |
| 在报告中显示为 | “已忽略” | 泄漏，但不算作新泄漏 |
| 使用者 | 所有命令 | `--fail-on-new --baseline` |

参见[基线](/zh-cn/e2e/overview/#baselines)。
