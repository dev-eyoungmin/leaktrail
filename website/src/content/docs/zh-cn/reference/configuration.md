---
title: 配置
description: leaktrail.config.json 文件，以及 leaktrail 读取的环境变量。
sidebar:
  order: 5
---

leaktrail 无需任何配置即可运行。它有一个用于记录已接受泄漏的项目文件，以及几个环境变量。

## `leaktrail.config.json` {#leaktrailconfigjson}

这个文件保存**忽略列表**：团队有意接受的泄漏。把它和项目一起提交，让所有人共享。

```json
{
  "ignore": [
    { "signature": "timer:Clock@src/Clock.tsx:12", "reason": "app-wide ticker, by design" },
    { "component": "FeedCache", "reason": "kept on purpose" }
  ]
}
```

| 字段 | 类型 | 含义 |
|---|---|---|
| `ignore` | array | 已接受的泄漏。leaktrail 从这个文件中只读取这一个字段。 |
| `ignore[].signature` | string | 接受签名与此完全相同的泄漏（`type:Component@file:line`）。 |
| `ignore[].component` | string | 代替 `signature`：接受名称与此完全相同的组件的所有泄漏。 |
| `ignore[].reason` | string | 接受的理由。`leaktrail ignore` 和 `leaktrail_ignore` 要求必须提供。 |

**在哪里查找。** leaktrail 从项目目录（当前目录，或 `--root` / MCP 的 `root` 输入）开始，逐级向上查找父目录，直到找到这个文件。如果找不到，`leaktrail ignore` 会在项目目录中创建它。

**如何编辑。** 使用 `leaktrail ignore`、仪表盘的 **Ignore…** 按钮、MCP 工具 `leaktrail_ignore`，或手动编辑 JSON。要删除一条规则，删掉对应的条目即可。

参见[接受泄漏](/zh-cn/guides/accepting-leaks/)。

## leaktrail 写入的其他文件 {#other-files-leaktrail-writes}

| 文件 | 由谁写入 | 含义 |
|---|---|---|
| `leaktrail-report.json` | 带不加值的 `--json` 的 `check`、`run`、`e2e` | 报告。参见[报告 JSON](/zh-cn/reference/report-json/)。 |
| `leaktrail-growth.json` | 带不加值的 `--json` 的 `growth` | 增长检查结果。 |
| `.leaktrail/last-report.json` | MCP `leaktrail_check` | 上一份报告，供 `leaktrail_get_leak` 使用。 |
| `.claude/skills/leaktrail/SKILL.md`、`.agents/skills/leaktrail/SKILL.md`、`.mcp.json` | `leaktrail init` | agent skill 与 MCP 注册。 |

## 环境变量 {#environment-variables}

### 日常使用 {#for-normal-use}

| 变量 | 读取方 | 含义 |
|---|---|---|
| `LEAKTRAIL_URL` | 测试内客户端（`e2e-client`） | `leaktrail e2e` 的控制端点。`leaktrail e2e` 会为运行器设置它（默认 `http://127.0.0.1:4420`）。未设置时，客户端的调用什么也不做。 |
| `LEAKTRAIL_METRO_PORT` | MCP 服务器 | 调用未给出 `port` 时 MCP 工具使用的默认 Metro 端口。默认 8081。 |
| `LEAKTRAIL_CTL_PORT` | Maestro 脚本（`maestro-check.js`、`maestro-reset.js`） | `leaktrail e2e` 的**控制**端口（默认 4420）。修改 `--ctl-port` 时，在 `runScript` 的 `env` 中传入它。 |
| `LEAKTRAIL_AUTO_CHECK=0` | 仪表盘 | 启动时关闭[自动检查](/zh-cn/guides/dashboard/#auto-check)。 |
| `LEAKTRAIL_MEMORY=0` | 仪表盘 | 不再每 10 秒读取一次应用内存。 |
| `CI` | `e2e` | 设置后，不会在浏览器中打开仪表盘页面。 |
| `NO_COLOR` | 终端 UI、`init` | 不使用颜色。 |
| `TERM=dumb` | 终端 UI | 纯文本行，没有按键和动画。 |
| `ANDROID_HOME`、`ANDROID_SDK_ROOT` | 原生内存持有者 | 在哪里查找 Android NDK（`llvm-symbolizer`），用来给应用自身库中的函数命名。默认 `~/Library/Android/sdk`。 |
| `WAYLAND_DISPLAY` | 终端 UI | 在 Linux 上，“copy for agent” 使用 `wl-copy` 而不是 `xclip`。 |


### 调试 leaktrail 本身 {#for-debugging-leaktrail-itself}

这些变量会改变 leaktrail 的内部工作方式。日常使用不需要它们。

| 变量 | 含义 |
|---|---|
| `LEAKTRAIL_NO_WARM` | 仪表盘连接后不立即加载源码映射和脚本文本。这项工作改由 Confirm 自己完成。 |
| `LEAKTRAIL_NO_DEVONLY` | 关闭仅开发环境引用过滤。报告中会写 "turned off (LEAKTRAIL_NO_DEVONLY)"。 |
| `LEAKTRAIL_NO_WORKER` | 在主线程而不是工作线程中运行 Confirm 的分析。 |
| `LEAKTRAIL_SAVE_INPUTS=<folder>` | 保存分析器离线重新运行所需的一切。 |
| `LEAKTRAIL_DEBUG_DEVONLY`、`LEAKTRAIL_DEBUG_TOOLPATH`、`LEAKTRAIL_DEBUG_PATHS` | 分析器的额外调试输出。`LEAKTRAIL_DEBUG_PATHS` 会在报告的每个泄漏中加入一条 `raw` 路径。 |

## 端口 {#ports}

| 端口 | 默认 | 修改方式 |
|---|---|---|
| Metro | 8081 | `--port` |
| 仪表盘 | 4410 | `--ui-port` |
| E2E 控制端点 | 4420 | `--ctl-port` |

仪表盘和控制端点只监听 `127.0.0.1`。
