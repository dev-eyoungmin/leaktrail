---
title: 智能体与 MCP
description: 用 `leaktrail init` 和 MCP 服务器把编码智能体连接到 leaktrail，以及常见的智能体工作循环。
sidebar:
  order: 5
---

编码智能体可以通过 leaktrail 的 **MCP 服务器**使用它。智能体可以读取实时的疑似泄漏、用堆快照确认泄漏、查看某一个泄漏的完整信息、运行增长检查，以及记录已接受的泄漏。

## 用 `leaktrail init` 设置 {#set-up-with-leaktrail-init}

在应用的项目文件夹中运行：

```sh
leaktrail init
```

它会写入三个文件。不会向应用代码添加任何东西。

| 文件 | 它是什么 |
|---|---|
| `.claude/skills/leaktrail/SKILL.md` | 智能体技能，供 Claude Code 使用。 |
| `.agents/skills/leaktrail/SKILL.md` | 同一个技能，供其他智能体使用。 |
| `.mcp.json` | 注册一个名为 `leaktrail` 的 MCP 服务器。 |

如果 leaktrail 安装在项目中，`.mcp.json` 中的条目会用 `npx` 运行它：

```json
{
  "mcpServers": {
    "leaktrail": { "command": "npx", "args": ["leaktrail", "mcp"] }
  }
}
```

如果从仓库的检出副本运行，条目会改用 `node` 和 `src/bin/leaktrail.ts` 的完整路径。

- 如果 `.mcp.json` 中已经有 `leaktrail` 服务器，`init` 会保持原样。
- 每次运行 `init` 时，技能文件都会重新复制。
- `--root <folder>` 会写入另一个文件夹，而不是当前文件夹。

技能会告诉智能体何时运行 leaktrail、如何报告泄漏（位置、类型、大小、证据），以及只在你要求时才修改代码。

## 其他 MCP 客户端 {#other-mcp-clients}

通过 stdio 运行服务器：

```sh
npx leaktrail mcp
```

它使用按换行分隔的 JSON-RPC 2.0，没有额外的依赖。

## 工具 {#the-tools}

服务器有六个工具。每个输入以及每个工具返回什么，参见 [MCP 工具](/zh-cn/reference/mcp-tools/)。

| 工具 | 作用 | 会暂停应用吗？ |
|---|---|---|
| `leaktrail_status` | 实时的疑似泄漏和关闭后仍在运行的工作。 | 默认在应用空闲时运行一次 GC（几十 ms）；`checkNow: false` 时只读取。 |
| `leaktrail_check` | 堆快照和报告：带有位置、类型、大小和路径的泄漏。 | 是，1–5 s |
| `leaktrail_get_leak` | 上次检查中的某一个泄漏，包含其路径的每一步。 | 否 |
| `leaktrail_ignore` | 在 `leaktrail.config.json` 中写明原因并接受一个泄漏。 | 否 |
| `leaktrail_growth_start` | 增长检查的第一个快照。 | 是，一个快照 |
| `leaktrail_growth_check` | 第二个快照：每次访问都增长的内容，以及每次访问的应用内存。 | 是，一个快照 |

所有与应用通信的工具都接受 `port`（默认 8081）和 `device`（多个应用共用 Metro 时）。如果有多个应用却没有传 `device`，调用会失败并列出这些应用。

## 典型的智能体工作循环 {#a-typical-agent-loop}

1. **确认应用运行在 Metro 上。** 在模拟器上运行开发构建。在 Android 上，leaktrail 会自己添加 `adb reverse`。
2. **快速查看：** 调用 `leaktrail_status`。它列出疑似泄漏。疑似泄漏不是证据。
3. **操作页面。** 打开页面，使用它，然后返回。重复 3 次，例如使用设备自动化工具或你的 E2E 工具。
4. **确认：** 调用 `leaktrail_check`。请使用测试实例，因为应用会暂停数秒。每次访问都增长的泄漏是最有力的证据。你也可以传入一个 `flow` 文件，让工具来完成这些访问。
5. **详情：** 用 `"L1"` 这样的 id 调用 `leaktrail_get_leak`，获取完整路径和提示。
6. **向人报告：** 位置（组件、页面、根源位置 `file:line`）、类型、大小，以及缩短后的路径。
7. **只在被要求时修复。** 修复之后，再运行同一个流程，检查该签名已经消失。

对于没有已关闭页面被保留、但内存仍在增长的情况：

1. 先打开一次页面（缓存在第一次访问时填充）。
2. 调用 `leaktrail_growth_start`。
3. 打开并关闭页面 3 次或更多次。不要重新加载应用。
4. 调用 `leaktrail_growth_check`，把 `visits` 设为这个次数。

把增长单独报告为“每次访问都增长（观察结果）”，与泄漏分开。仍在填充中的缓存看起来是一样的。

:::caution[忽略规则需要由人决定]
`leaktrail_ignore` 用于由人决定接受的泄漏，并附上他们给出的原因。智能体绝不应该为了让检查通过而添加忽略规则。
:::

## Copy for agent {#copy-for-agent}

在仪表盘（**Copy for agent**）和终端 UI（`a`）中，leaktrail 会复制一份会话的文本摘要：带签名的已确认泄漏、实时的疑似泄漏，以及每次访问都增长的内存。把它粘贴给你的智能体。摘要的结尾是：“Report each leak to me (where, type, size, evidence). Do not change code unless I ask.”
