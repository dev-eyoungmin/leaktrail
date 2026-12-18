---
title: CI
description: 一个在 leaktrail 下运行 E2E 测试、出现新泄漏时失败的 CI 任务草稿。未经测试。
sidebar:
  order: 7
---


:::caution[仅为草稿]
这个示例**没有运行过**。E2E 运行器是手动配合 leaktrail 运行的（Android 模拟器和 iOS 模拟器），没有在 CI 中运行。请把它当作起点，并按你的项目调整每一步。leaktrail 自己的 CI（测试、类型检查、打包、文档站点）见[开发](/zh-cn/contributing/development/#ci)。
:::

```yaml
# .github/workflows/leaks.yml — SKETCH, NOT TESTED
name: leaks
on: [pull_request]
jobs:
  leaks:
    runs-on: macos-latest
    steps:
      - uses: actions/checkout@v4

      # your app (with leaktrail in devDependencies): install, build a
      # development build, boot a simulator, install the app,
      # start Metro in the background (project-specific)
      - run: npm ci
      - run: ./scripts/build-and-start-dev-app.sh   # placeholder

      - name: E2E with leaktrail
        run: >
          npx leaktrail e2e
          --no-ui --visits 3
          --json leaktrail-report.json
          --fail-on-new --baseline leaktrail-baseline.json
          -- maestro test flows/

      - if: always()
        uses: actions/upload-artifact@v4
        with:
          name: leaktrail-report
          path: leaktrail-report.json
```

实际配置时的注意事项：

- 应用必须是由 Metro 提供服务的**开发构建**，并且与 leaktrail 在同一台机器上。
- 把 `leaktrail-baseline.json` 和 `leaktrail.config.json` 提交到仓库。
- 如果你的运行器在结束时会关闭应用，请在流程内部调用检查（Maestro 的 `runScript`，或 `leaktrailCheck()`）。
- 若只想在出现新泄漏时失败，先保存一份基线：见[基线](/zh-cn/e2e/overview/#baselines)。
