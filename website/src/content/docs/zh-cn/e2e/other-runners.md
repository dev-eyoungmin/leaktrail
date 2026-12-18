---
title: 其他运行器
description: Appium、WebdriverIO、Jest 或你自己的脚本：用 leaktrail e2e 包裹命令，并调用控制端点。
sidebar:
  order: 5
---

**是否与 leaktrail 一起运行过：** 否。Appium 和 WebdriverIO 没有与 leaktrail 一起运行过。它们使用的两个 HTTP 调用与 Maestro 脚本和 Node 辅助函数相同，而后者运行过（见 [Maestro](/zh-cn/e2e/maestro/)、[Detox](/zh-cn/e2e/detox/)、[e2e.com](/zh-cn/e2e/e2e-com/)）。

**官方文档：**
- [Appium](https://appium.io/docs/en/latest/) 及其 [Quickstart](https://appium.io/docs/en/latest/quickstart/)
- [WebdriverIO](https://webdriver.io/docs/gettingstarted) 及其[配置文件](https://webdriver.io/docs/configurationfile)（`after` 等钩子）
- [Jest setup and teardown](https://jestjs.io/docs/setup-teardown)（`beforeAll`、`afterAll`）

## 包裹命令 {#wrap-the-command}

```sh
leaktrail e2e -- npx wdio run wdio.conf.js
leaktrail e2e -- ./scripts/my-e2e.sh
```

在应用的项目目录中运行，或传入 `--root <app folder>`。

## 调用控制端点 {#call-the-control-endpoint}

被包裹的命令会得到 `LEAKTRAIL_URL`（默认 `http://127.0.0.1:4420`）。

**在 Node 中**（WebdriverIO、Jest、你自己的脚本），使用辅助函数：

```js
const { leaktrailCheck, leaktrailReset } = require('leaktrail/e2e-client');

await leaktrailReset();                                   // start of a test
// ... drive the app ...
await leaktrailCheck({ name: 'checkout', visits: 3 });    // throws on leaks
```

**在其他任何环境中**，调用 HTTP 路由：

```sh
curl -s -X POST "$LEAKTRAIL_URL/reset"
curl -s -X POST "$LEAKTRAIL_URL/check" -H 'content-type: application/json' -d '{"name":"checkout","visits":3}'
curl -s "$LEAKTRAIL_URL/status"
```

`/check` 返回 `{ "ok": false, "leaks": [...], "text": "..." }`。当 `ok` 为 `false` 时让测试失败。路由列表见[概览](/zh-cn/e2e/overview/#from-inside-a-test)。

## 注意事项 {#notes}

- 应用必须是运行在 Metro 上的开发构建，并且在这台电脑上：iOS 模拟器、Android 模拟器，或通过 `adb reverse` 连接的 USB 设备。设备云在这里无法连接到 Metro。
- 在运行器关闭应用之前调用检查。
