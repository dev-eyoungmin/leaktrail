---
title: 安装
description: 环境要求，以及如何从 npm 安装 leaktrail。
sidebar:
  order: 2
---

## 环境要求 {#requirements}

- 运行 Metro 的电脑上装有 **Node.js 22 或更新版本**。
- 一个**使用 Hermes 的 React Native 应用**，以**开发构建**（或 Expo Go）运行，并由 **Metro** 提供服务。
- 一台 **iOS 模拟器**或 **Android 模拟器**。
  - Android 应用通过 `adb reverse` 连接 Metro。如果缺少，leaktrail 会自动添加（这需要 `adb` 在你的 `PATH` 中）。

leaktrail 必须与 Metro 运行在同一台电脑上。

部分功能有额外要求。详见各自的指南：

| 功能 | 额外要求 |
|---|---|
| 原生视图，iOS | iOS 模拟器；应用会在加载一个库后重新启动（`leaktrail native --launch`） |
| 原生视图，Android | 应用的 debug 构建（不能是 Expo Go） |
| 原生内存持有者，Android | Android 10（API 29）或更新版本上的 debug 构建，不能是 Expo Go |
| 按类统计原生对象，iOS | iOS 模拟器，`--ios-classes` |
| 图片（位图） | Android debug 构建 |
| 仅开发环境过滤 | 你项目中的 `hermesc` 编译器（`hermes-compiler` 或 `react-native/sdks/hermesc`），Hermes 版本与应用相同 |

:::note
leaktrail 尚未在真机上测试。参见[限制](/zh-cn/concepts/limitations/)。
:::

## 用 npm 安装 {#install-with-npm}

在你的应用项目文件夹中，把 leaktrail 加为开发依赖：

```sh
npm i -D leaktrail
```

然后用 `npx` 运行它：

```sh
npx leaktrail
```

- 不先安装也可以运行 `npx leaktrail`，npx 会下载这个包。
- 本文档把命令写成 `leaktrail ...`。在你的项目中，请输入 `npx leaktrail ...`，或者把命令写进 `package.json` 脚本。

## 从源码运行 {#from-source}

要开发 leaktrail 本身，请从仓库的检出副本运行它：

```sh
git clone https://github.com/dev-eyoungmin/leaktrail.git
cd leaktrail/packages/cli && npm install && npm run build
node dist/bin/leaktrail.js --help
```

参见[开发](/zh-cn/contributing/development/)。

## 检查安装 {#check-the-install}

```sh
npx leaktrail --version     # prints the version, e.g. 0.1.1
npx leaktrail --help        # lists every command and flag
```

## 下一步 {#next}

- [快速开始](/zh-cn/getting-started/quick-start/)：找到你的第一个泄漏。
- [CLI 参考](/zh-cn/reference/cli/)：每个命令和参数。
