---
title: Maestro
description: 在 leaktrail 下运行 Maestro 流程，用 runScript 在流程内部判定泄漏，以及一次真实运行打印的内容。
sidebar:
  order: 2
---

**是否已与 leaktrail 一起运行过：** 是，2026-12-16（Maestro 2.10.0，Android 模拟器）和 2026-12-17（iOS 模拟器，iPhone 18 Pro，iOS 27.0），使用仓库中测试应用的开发构建。

**Maestro 官方文档：**
- [Maestro 文档](https://docs.maestro.dev/)和 [Quickstart](https://docs.maestro.dev/get-started/quickstart)（安装）
- [`runScript`](https://docs.maestro.dev/reference/commands-available/runscript)：运行下面的 leaktrail 脚本
- [Make HTTP requests](https://docs.maestro.dev/maestro-flows/javascript/make-http-requests)：脚本使用的 `http.post`
- [`launchApp`](https://docs.maestro.dev/reference/commands-available/launchapp)：`stopApp` / `clearState` 会重启应用

## 在 leaktrail 下运行流程 {#run-your-flows-under-leaktrail}

在应用的项目文件夹中：

```sh
leaktrail e2e --visits 3 -- maestro test .maestro/
```

如果不做其他设置，leaktrail 会在 Maestro 退出后判定一次，前提是应用仍在运行。

## 在流程内部判定 {#judge-inside-the-flow}

Maestro 的 JavaScript 在你的电脑上运行，因此它可以通过 `127.0.0.1` 访问 leaktrail。leaktrail 自带两个脚本：

| 脚本 | 作用 | 会暂停应用吗 |
|---|---|---|
| `node_modules/leaktrail/e2e/maestro-reset.js` | 忘记此前已关闭的页面。把它放在复用正在运行的应用的流程开头。`env` 中可选的 `NAME` 用于在仪表盘上标注它。 | 否 |
| `node_modules/leaktrail/e2e/maestro-check.js` | 立即判定。发现泄漏时该步骤失败。 | 是：一次 GC + 堆快照 |

```yaml
appId: com.example.app
---
- launchApp
- runScript: ../node_modules/leaktrail/e2e/maestro-reset.js
- repeat:
    times: 3
    commands:
      - tapOn: "Chat"
      - back
- runScript:
    file: ../node_modules/leaktrail/e2e/maestro-check.js
    env:
      NAME: chat flow
      VISITS: 3
```

- `runScript` 的路径相对于流程文件。上面的路径适用于放在项目 `.maestro/` 文件夹中的流程。
- `NAME` 是这次检查在报告中的名称。`VISITS` 是流程打开该页面的次数。
- 如果你修改了 `--ctl-port`，还要在 `env` 中传入 `LEAKTRAIL_CTL_PORT`。
- 脚本会把结果放到 `output.leaktrail` 中，之后的步骤可以读取它。
- 如果应用之后会被关闭，请把检查放在带有 `stopApp` 或 `clearState` 的 `launchApp` **之前**，或者放在流程结束之前。

## 一次真实运行打印的内容 {#what-a-real-run-printed}

针对测试应用运行了三个流程。它们位于仓库的 `examples/e2e/maestro/` 中，是从应用文件夹运行的。

| 流程 | 作用 | 结果 |
|---|---|---|
| `timer-leak.yaml` | 打开定时器页面 3 次，然后运行 `maestro-check.js` | 该步骤因定时器泄漏而失败。退出码 1，总共 40 s。 |
| `clean.yaml` | 运行 `maestro-reset.js`，打开干净页面 3 次，然后运行 `maestro-check.js` | 通过：GC 之后没有已关闭的内容仍被持有。退出码 0。 |
| iOS 模拟器上的 `timer-leak.yaml`、`clean.yaml`（2026-12-17） | 用 `maestro --device <udid> test …` 运行相同的流程 | 结果相同：定时器泄漏，退出码 1；干净页面，退出码 0。 |
| `relaunch.yaml` | `launchApp: stopApp: true`，打开监听器页面两次，流程中没有检查 | leaktrail 在重启后重新连接。运行结束后的检查发现了监听器泄漏（`AppStateBadge`，`App.tsx:66`）。退出码 1。 |

`timer-leak.yaml` 中失败的步骤：

```text
Run ../../examples/e2e/maestro/timer-leak.yaml...
[leaktrail] LEAKS (1)
[leaktrail]   L1  TickerBadge   timer   3.9 KB  (1.3 KB/visit)  3/3 visits — grows every visit
[leaktrail]       culprit  App.tsx:10 — setInterval callback is still scheduled (never cleared)
maestro.js.JsEvaluationException: leaktrail: TickerBadge (timer) held by App.tsx:10
[leaktrail] 1 leak(s): TickerBadge
```

<details>
<summary>为什么第一次运行对同一个泄漏显示 “library”？</summary>

第一次运行是从 `examples/e2e/maestro/` 启动的，而不是从应用文件夹启动的。于是 leaktrail 无法判断 `app/App.tsx` 是应用自己的文件，把它报告为 `library`，并附带 “no code of your app is on the path”。从应用文件夹运行时（或使用 `--root <app folder>`），类型和原因都是正确的。参见[从应用的文件夹运行](/zh-cn/e2e/overview/#leaktrail-e2e)。

</details>

## 说明 {#notes}

- 仅限 Metro 上的开发构建，运行在模拟器上，或通过 `adb reverse` 连接的 USB 设备上。Maestro Cloud 和其他设备农场无法访问你电脑上的 Metro。
- 每次检查都会为拍摄堆快照暂停应用的 JS 线程。在 Android 调试构建上，原生堆转储还会让整个应用暂停约 1–2 s；`--no-native` 会跳过它。参见[开销](/zh-cn/concepts/cost/)。
