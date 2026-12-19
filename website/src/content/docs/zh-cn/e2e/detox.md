---
title: Detox
description: 在 leaktrail 下运行 Detox 测试，并在 Jest 钩子中用 leaktrailCheck() 判定泄漏。附上真实 Android 运行所用的配置。
sidebar:
  order: 3
---

**是否已与 leaktrail 一起运行过：** 是，2026-12-16（Detox 20.51.4 + Jest 29，Android 模拟器）和 2026-12-17（iOS 模拟器，iPhone 18 Pro，iOS 27.0），使用仓库中测试应用的开发构建。

**Detox 官方文档：**
- [Getting started](https://wix.github.io/Detox/docs/introduction/getting-started/) 和 [Project setup](https://wix.github.io/Detox/docs/introduction/project-setup/)（Android 和 iOS 的原生配置）
- [Device configuration](https://wix.github.io/Detox/docs/config/devices/)：`android.attached` 用于已经在运行的模拟器
- [`device` API](https://wix.github.io/Detox/docs/api/device/)：`launchApp`、`disableSynchronization`
- [Synchronization troubleshooting](https://wix.github.io/Detox/docs/troubleshooting/synchronization/)

## 在 leaktrail 下运行测试 {#run-your-tests-under-leaktrail}

在应用的项目文件夹中：

```sh
leaktrail e2e -- npx detox test -c android.emu.debug
```

请使用 **debug** 配置，并保持 Metro 运行。leaktrail 无法读取发布构建。

## 从测试中判定 {#judge-from-the-test}

```js
const { leaktrailCheck, leaktrailReset } = require('leaktrail/e2e-client');

test('chat screen', async () => {
  await leaktrailReset();                          // forget screens from earlier tests
  for (let i = 0; i < 3; i++) {
    await element(by.text('Chat')).tap();
    await element(by.id('back')).tap();
  }
  await leaktrailCheck({ name: 'chat screen', visits: 3 });   // throws on leaks
});
```

- 在应用仍在运行时调用 `leaktrailCheck()`，也就是在 `device.terminateApp()` 或测试套件结束之前。
- 不使用 `leaktrail e2e` 时，`LEAKTRAIL_URL` 没有设置，两个辅助函数都不做任何事。你的测试照常运行。
- 选项和返回结果见[概览](/zh-cn/e2e/overview/#the-in-test-client-node-runners)。

## 一次真实运行打印的内容 {#what-a-real-run-printed}

测试文件是仓库中的 `examples/fixture-app/e2e/leaks.test.js`。它有两个测试：先打开干净页面 3 次，然后打开定时器页面 3 次。

| 运行 | 结果 |
|---|---|
| 单独运行 `npx detox test` | 2 个通过。辅助函数不做任何事。退出码 0，23 s。 |
| 在 `leaktrail e2e` 下 | “clean screen” 通过。“timer screen” 因定时器泄漏而失败。退出码 1，约 30 s。4 次运行中有 3 次结果相同；见下面的说明。 |
| 在 `leaktrail e2e` 下，iOS 模拟器（2026-12-17，配置 `ios.sim.debug`） | 结果相同。退出码 1，25 s。运行 1 次。 |

```text
  ✓ clean screen (5424 ms)
  ✕ timer screen (6174 ms)

  ● timer screen

    leaktrail: 1 leak(s) — TickerBadge (timer) held by App.tsx:10

[leaktrail] 1 leak(s): TickerBadge
[leaktrail] E2E command failed (exit 1), including a leaktrail check called from the test
```

:::note
在 `leaktrail e2e` 下的 4 次运行中，第一次（紧接在配置之后）在 10 s 后退出，没有任何 Detox 输出。我们没有找到原因。之后的 3 次运行得到了上面的结果。
:::

## 我们在 iOS 上使用的配置 {#setup-we-used-on-ios}

`examples/fixture-app/.detoxrc.js` 中的 iOS 配置指向 `npx expo run:ios --port 8092` 生成的模拟器 Debug 构建。Detox 在启动应用时会加入它自己的框架，因此应用不需要为 Detox 重新构建。按照 Detox 的要求，安装了 `applesimutils`（Homebrew）。

```js
apps: { 'ios.debug': { type: 'ios.app', binaryPath: 'ios/build/Build/Products/Debug-iphonesimulator/app.app' } },
devices: { simulator: { type: 'ios.simulator', device: { type: 'iPhone 18 Pro' } } },
configurations: { 'ios.sim.debug': { device: 'simulator', app: 'ios.debug' } },
```

## 我们使用的配置（Android，带有 `android/` 文件夹的 Expo 项目） {#setup-we-used-android-expo-project-with-an-android-folder}

这是上面那次运行所需要的配置。对于你自己的应用，请按照[官方项目配置](https://wix.github.io/Detox/docs/introduction/project-setup/)操作；步骤是一样的。

1. `npm i -D detox jest@29`
2. `android/build.gradle`，在 `allprojects.repositories` 中：
   ```groovy
   maven { url "$rootDir/../node_modules/detox/Detox-android" }
   ```
3. `android/app/build.gradle`：
   ```groovy
   defaultConfig {
       testBuildType System.getProperty("testBuildType", "debug")
       testInstrumentationRunner "androidx.test.runner.AndroidJUnitRunner"
   }
   dependencies {
       androidTestImplementation("com.wix:detox:+")
   }
   ```
4. `android/app/src/androidTest/java/<your package>/DetoxTest.java`，与官方配置相同。
5. `.detoxrc.js` 和 `e2e/jest.config.js`。我们的版本在 `examples/fixture-app/` 中。

<details>
<summary>为什么测试关闭了 Detox 的同步？</summary>

Detox 会等到应用空闲，包括它的 JavaScript 定时器。测试应用的定时器页面故意泄漏了一个 `setInterval`，这个定时器在页面关闭后仍在运行。因此测试调用 `device.disableSynchronization()`，改用 `waitFor(...)` 等待元素。我们没有尝试在开启同步的情况下运行。如果你的应用有泄漏的定时器，Detox 也可能一直等待它；leaktrail 会指出它。

</details>

## 说明 {#notes}

- **Expo：** `npx expo prebuild --clean` 会重写 `android/`，并删除上面的修改。社区配置插件 [`@config-plugins/detox`](https://www.npmjs.com/package/@config-plugins/detox) 可以改为在 prebuild 期间做这些修改。我们没有测试它。
- **端口：** 如果 Metro 不在 8081，请用 `-PreactNativeDevServerPort=<port>` 构建，并向 leaktrail 传入 `--port <port>`。
- **模拟器上的空间：** 使用 `android.attached` 时，Detox 会卸载并重新安装应用。我们 145 MB 的调试 APK（4 种 CPU 类型）放不进只有 440 MB 可用空间的模拟器。只构建模拟器的类型（`-PreactNativeArchitectures=arm64-v8a`）后，它变成了 47 MB。
- 云端设备农场无法访问你电脑上的 Metro。
