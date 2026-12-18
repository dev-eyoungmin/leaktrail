---
title: 开销
description: leaktrail 会让应用变慢多少（在模拟器上实测），以及每个数字的来源。
sidebar:
  order: 2
---

leaktrail 会在你的应用中运行代码，有时还会暂停应用。本页列出**实测**了什么，以及在哪里实测的。

:::caution[仅限模拟器]
本页的每个数字都是在 iOS 模拟器或 Android 模拟器上，在运行 Metro 的电脑上测得的。**尚未在真机上测量。** 手机可能更慢，也可能更快。
:::

## 小结 {#summary}

| 操作 | 阻塞什么 | 实测值 | 在哪里 |
|---|---|---|---|
| 观察 | JS，每次提交 | 每次提交远低于 1 ms；后台步骤约 0.5 ms（最长 0.57 ms） | iOS 模拟器，一个真实应用 |
| Check now / 自动检查 | JS 线程，一次完整 GC | 约 10–100 ms | 模拟器 |
| Confirm，约 21 MB 堆 | JS 线程，堆快照 | 约 1–2 s（46 MB 快照）；整个检查 4–6 s | 小型应用，模拟器 |
| Confirm，约 72 MB 堆 | JS 线程，堆快照 | 4.5–4.6 s（160 MB 快照）；整个检查 10.5 s | 一个以开发模式运行的较大型生产应用，模拟器 |
| Confirm 时的 Android 原生堆转储 | 整个应用 | 约 1–1.5 s | Android 模拟器，调试构建 |
| 原生内存的持有者（Android） | 设备上的记录 | 一次页面访问 1.40 s → 1.43 s | Android 模拟器，2,000 行的页面 |
| `--ios-classes` 扫描 | 应用中不阻塞任何东西（在 Mac 上扫描） | 每次扫描 8–15 s；JS 定时器最长间隔 113 ms | iOS 模拟器，Expo Go |
| 每 10 s 读取应用内存 | 应用中不阻塞任何东西 | — | 从应用外部读取 |

## 观察 {#watching}

- 每次 React 提交的 JS 时间远低于 1 ms。
- 后台步骤被切分为约 0.5 ms。最长的一步是 0.57 ms，在 iOS 模拟器上的一个真实应用中测得。
- 超过 1 ms 的步骤只在引擎恰好在其中运行 GC 时出现。
- 观察从不强制触发 GC。`leaktrail watch --cost` 每分钟打印一次 leaktrail 自身的开销。

## Check now 和自动检查 {#check-now-and-auto-check}

- 一次完整 GC。JS 线程阻塞约 10–100 ms。
- UI 线程继续绘制。
- 自动检查只在 1 s 内没有人使用应用时运行。参见 [Auto check](/zh-cn/guides/dashboard/#auto-check)。

## Confirm {#confirm}

拍摄堆快照时 JS 线程被阻塞。所需时间随堆的大小增长：

| 堆（GC 之后） | 快照大小 | JS 阻塞时间 | 整个检查 | 应用 |
|---|---|---|---|---|
| 约 21 MB | 46 MB | 约 1–2 s | 4–6 s | 小型应用 |
| 约 72 MB | 160 MB | 4.5–4.6 s | 10.5 s | 一个以开发模式运行的较大型生产应用 |

整个检查的大部分工作在你的电脑上运行，而不是在应用中。

现在，仪表盘在连接后会立即加载 source map 和正在运行的脚本文本。在那个大型应用上，这花了约 4 s，并在这段时间内让应用的 JS 最多延迟约 12 ms。之后 Confirm 的时间就花在快照上。

:::note[预计，未实测]
由于这种提前加载，10.5 s 的情况**预计**会缩短约 4 s。尚**未在那个应用上重新测量**。
:::

### 暂停时间估算 {#the-pause-estimate}

在 Confirm 之前，leaktrail 会显示暂停时间的**估算值**：一条穿过上面两个应用数据点的直线（约 0.3 s + 每 MB 堆 0.059 s）。在第一次 Confirm 测得真实的暂停时间之前，它都标为 “estimated”。参见[暂停时间估算](/zh-cn/guides/dashboard/#the-pause-estimate-on-confirm)。

### Android 调试构建 {#android-debug-builds}

Confirm 还会为原生视图和图片拍摄一个原生堆转储。这会让应用再多暂停约 1–1.5 s。用 `--no-native` 跳过它。

## 原生内存的持有者（Android） {#native-memory-owners-android}

在 Android 模拟器上实测：

- 记录时，每 64 KB 采样一次分配，并记录每个 64 KB 及以上的分配。
- 打开并关闭一个 2,000 行的页面，**不记录时用 1.40 s**，**记录时用 1.43 s**（8 次运行的中位数）。
- 采样间隔为 4 KB 时用了 11.7 s。这就是间隔没有设得更低的原因。
- 开始记录约需 1.2 s。停止约需 2 s（两次 Java GC，每次暂停约 50 µs）。分析远低于 2 s。

## 按类划分的原生对象（iOS 模拟器） {#native-objects-by-class-ios-simulator}

使用 `--ios-classes` 时，对 Expo Go，每次 macOS `heap` 扫描在 Mac 上需要 8–15 s。应用继续运行。扫描期间 JS 定时器的最长间隔为 113 ms。

## 增长检查 {#growth-checks}

来自 README 的命令表（模拟器）：

| 命令 | 暂停 |
|---|---|
| `leaktrail growth` | 每个快照约 1 s（两个快照）。Android 调试构建：开始时 +1 s，结束时 +2 s。`--ios-classes`：每次扫描 +8–15 s。 |
| `leaktrail run --flow` | 检查约 1–2 s，加上增长基线约 1 s（3 次以上访问）。 |

## 未测量的内容 {#what-is-not-measured}

- iPhone 真机和 Android 手机。
- 大量应用。到目前为止，leaktrail 已在仓库中的测试应用、两个真实应用以及 React Navigation 的示例应用上验证过。
