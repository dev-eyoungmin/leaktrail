---
title: CI
description: leaktrail로 E2E 테스트를 실행하고 새 누수가 있으면 실패하는 CI 작업의 초안입니다. 테스트하지 않았습니다.
sidebar:
  order: 7
---


:::caution[초안일 뿐]
이 예시는 **실행해 보지 않았습니다**. E2E 러너는 leaktrail과 함께 손으로 실행했고(Android 에뮬레이터와 iOS 시뮬레이터), CI에서 실행하지는 않았습니다. 출발점으로 삼고 모든 단계를 프로젝트에 맞게 고치세요. leaktrail 자체의 CI(테스트, 타입 검사, 패키지, 문서 사이트)는 [개발](/ko/contributing/development/#ci)에 설명되어 있습니다.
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

실제로 설정할 때 참고할 점:

- 앱은 Metro가 제공하는 **개발 빌드**여야 하고, leaktrail과 같은 머신에 있어야 합니다.
- `leaktrail-baseline.json`과 `leaktrail.config.json`을 저장소에 커밋하세요.
- 러너가 마지막에 앱을 닫는다면 흐름(flow) 안에서 검사를 호출하세요(Maestro `runScript` 또는 `leaktrailCheck()`).
- 새 누수에만 실패하게 하려면 먼저 기준선을 저장하세요. [기준선](/ko/e2e/overview/#baselines)을 참고하세요.
