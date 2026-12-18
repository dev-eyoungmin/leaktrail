---
title: CI
description: E2E テストを leaktrail の下で実行し、新しいリークで失敗させる CI ジョブのスケッチ。テストしていません。
sidebar:
  order: 7
---


:::caution[スケッチのみ]
この例は**実行していません**。E2E ランナーは leaktrail と組み合わせて手で実行しました（Android エミュレーターと iOS シミュレーター）。CI では実行していません。出発点として扱い、すべてのステップをプロジェクトに合わせて調整してください。leaktrail 自身の CI（テスト、型チェック、パッケージ、ドキュメントサイト）は[開発](/ja/contributing/development/#ci)で説明しています。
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

実際に組むときの注意:

- アプリは Metro から配信される**開発ビルド**で、leaktrail と同じマシン上にある必要があります。
- `leaktrail-baseline.json` と `leaktrail.config.json` をリポジトリにコミットします。
- ランナーが最後にアプリを閉じる場合は、フローの中からチェックを呼びます（Maestro の `runScript`、または `leaktrailCheck()`）。
- 新しいリークだけで失敗させるには、先にベースラインを保存します。[ベースライン](/ja/e2e/overview/#baselines)を参照してください。
