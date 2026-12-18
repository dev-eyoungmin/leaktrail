---
title: e2e.com
description: 在 leaktrail 下运行 e2e.com 设备测试，并用 leaktrailCheck() 判定泄漏。附上一次真实 Android 运行的配置和结果。
sidebar:
  order: 4
---

**是否已与 leaktrail 一起运行过：** 是，2026-12-16（e2e 0.26.1 + @e2e-dev/mobile 0.13.1，Android 模拟器）和 2026-12-17（iOS 模拟器，iPhone 18 Pro，iOS 27.0），使用仓库中测试应用的开发构建。测试只使用了精确定位器，因此不需要模型或登录。

**e2e.com 官方文档：**
- [Introduction](https://e2e.com/docs) 和 [Quickstart](https://e2e.com/docs/quickstart)
- [Mobile](https://e2e.com/docs/mobile)：iOS 模拟器、Android 模拟器、Expo 开发构建
- [Core concepts](https://e2e.com/docs/core-concepts)：智能体步骤与精确定位器（不调用模型）的区别
- [`test` 参考](https://e2e.com/docs/reference/test)（钩子）和 [`e2e.config.ts` 参考](https://e2e.com/docs/reference/config)

## 在 leaktrail 下运行测试 {#run-your-tests-under-leaktrail}

在应用的项目文件夹中：

```sh
leaktrail e2e -- npx e2e run
```

如果你的 e2e.com 项目在另一个文件夹中，就在那里运行，并用 `--root` 把 leaktrail 指向应用：

```sh
leaktrail e2e --root ../my-app -- npx e2e run
```

## 从测试中判定 {#judge-from-the-test}

e2e.com 的测试是 Node 代码，因此可以使用与 Detox 相同的辅助函数：

```ts
import { expect, test } from 'e2e';
import { leaktrailCheck, leaktrailReset } from 'leaktrail/e2e-client';

test('timer screen', async ({ screen }) => {
  await leaktrailReset();
  for (let i = 0; i < 3; i++) {
    await screen.getByText('timer', { exact: true }).first().tap();
    await expect(screen.getByText('Timer leak', { exact: true })).toBeVisible();
    await screen.getByText('home', { exact: true }).first().tap();
  }
  await leaktrailCheck({ name: 'timer screen', visits: 3 });   // throws on leaks
});
```

应用会停留在上一个测试结束时的状态，因此在每个需要单独判定的测试开头调用 `leaktrailReset()`。

## 一次真实运行打印的内容 {#what-a-real-run-printed}

示例位于仓库的 `examples/e2e/e2e-com/` 中（`e2e.config.ts`、`tests/leaks.e2e.ts`）。它是在该文件夹中用 `--root ../../../spike0/app` 运行的。

| 运行 | 结果 |
|---|---|
| 单独运行 `npx e2e run` | 2 个通过。辅助函数不做任何事。退出码 0，17 s。 |
| 在 `leaktrail e2e` 下 | “clean screen” 通过。“timer screen” 因定时器泄漏而失败。退出码 1，约 28 s。2 次运行中 2 次结果相同。 |
| 在 `leaktrail e2e` 下，iOS 模拟器（2026-12-17，`npx e2e run --target ios`） | 结果相同。退出码 1；准备设备引擎用了 42 s，之后测试用了 22 s。运行 1 次。 |

```text
   ✓ |android| tests/leaks.e2e.ts > clean screen 8.78s
[leaktrail]   L1  TickerBadge   timer   3.0 KB  (1013 B/visit)  3/3 visits — grows every visit
[leaktrail]       culprit  App.tsx:10 — setInterval callback is still scheduled (never cleared)
   × |android| tests/leaks.e2e.ts > timer screen 7.45s
     → leaktrail: 1 leak(s) — TickerBadge (timer) held by App.tsx:10
      Tests  1 failed | 1 passed (2)
[leaktrail] E2E command failed (exit 1), including a leaktrail check called from the test
```

我们使用的配置：

```ts
import type { E2EConfig } from 'e2e';
import { mobile } from '@e2e-dev/mobile';

export default {
  targets: [{ name: 'android', engine: mobile({ platform: 'android', device: 'emulator-5554' }), app: { bundleId: 'dev.leaktrail.spike0' } }],
  workers: 1,
} satisfies E2EConfig;
```

## 说明 {#notes}

- 请使用由 Metro 提供服务的开发构建。e2e.com 的 [Expo development builds](https://e2e.com/docs/mobile) 部分说明了 `app.command` 如何启动开发服务器。leaktrail 无法读取发布构建（例如 `e2e init --ci` 生成的 CI 流水线所构建的那种）。
- 托管设备（Limrun、BrowserStack 等）无法访问你电脑上的 Metro，因此 leaktrail 无法连接到它们。
- 有多个 worker 时，每次检查只判定一个应用。我们在一个模拟器上运行了一个 worker。
