---
title: e2e.com
description: leaktrail 아래에서 e2e.com 기기 테스트를 실행하고 leaktrailCheck()로 누수를 판정합니다. 실제 Android 실행의 설정과 결과도 보여 줍니다.
sidebar:
  order: 4
---

**leaktrail과 함께 실행해 봤나요:** 예. 2026-12-16(e2e 0.26.1 + @e2e-dev/mobile 0.13.1, Android 에뮬레이터)과 2026-12-17(iOS 시뮬레이터, iPhone 18 Pro, iOS 27.0)에, 저장소의 테스트 앱을 개발 빌드로 실행했습니다. 테스트는 정확한 로케이터만 썼기 때문에 모델이나 로그인이 필요하지 않았습니다.

**e2e.com 공식 문서:**
- [Introduction](https://e2e.com/docs)과 [Quickstart](https://e2e.com/docs/quickstart)
- [Mobile](https://e2e.com/docs/mobile): iOS 시뮬레이터, Android 에뮬레이터, Expo 개발 빌드
- [Core concepts](https://e2e.com/docs/core-concepts): 에이전트 단계와 정확한 로케이터(모델 호출 없음)의 차이
- [`test` reference](https://e2e.com/docs/reference/test)(훅)와 [`e2e.config.ts` reference](https://e2e.com/docs/reference/config)

## leaktrail 아래에서 테스트 실행하기 {#run-your-tests-under-leaktrail}

앱의 프로젝트 폴더에서 실행합니다.

```sh
leaktrail e2e -- npx e2e run
```

e2e.com 프로젝트가 다른 폴더에 있다면 그 폴더에서 실행하고, `--root`로 leaktrail에 앱 위치를 알려 주세요.

```sh
leaktrail e2e --root ../my-app -- npx e2e run
```

## 테스트에서 판정하기 {#judge-from-the-test}

e2e.com 테스트는 Node 코드이므로 Detox와 같은 헬퍼가 동작합니다.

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

앱은 마지막 테스트가 남겨 둔 상태 그대로 있습니다. 따로 판정해야 하는 테스트는 시작할 때 `leaktrailReset()`을 호출하세요.

## 실제 실행 출력 {#what-a-real-run-printed}

예제는 저장소의 `examples/e2e/e2e-com/`에 있습니다(`e2e.config.ts`, `tests/leaks.e2e.ts`). 그 폴더에서 `--root ../../../spike0/app`으로 실행했습니다.

| 실행 | 결과 |
|---|---|
| `npx e2e run`만 실행 | 2개 통과. 헬퍼는 아무 일도 하지 않았습니다. 종료 코드 0, 17초. |
| `leaktrail e2e` 아래에서 | "clean screen"은 통과. "timer screen"은 타이머 누수와 함께 실패. 종료 코드 1, 약 28초. 2번 중 2번 같은 결과였습니다. |
| `leaktrail e2e` 아래에서, iOS 시뮬레이터(2026-12-17, `npx e2e run --target ios`) | 같은 결과. 종료 코드 1. 기기 엔진 준비에 42초가 걸린 뒤 테스트는 22초 걸렸습니다. 1번 실행. |

```text
   ✓ |android| tests/leaks.e2e.ts > clean screen 8.78s
[leaktrail]   L1  TickerBadge   timer   3.0 KB  (1013 B/visit)  3/3 visits — grows every visit
[leaktrail]       culprit  App.tsx:10 — setInterval callback is still scheduled (never cleared)
   × |android| tests/leaks.e2e.ts > timer screen 7.45s
     → leaktrail: 1 leak(s) — TickerBadge (timer) held by App.tsx:10
      Tests  1 failed | 1 passed (2)
[leaktrail] E2E command failed (exit 1), including a leaktrail check called from the test
```

우리가 쓴 설정:

```ts
import type { E2EConfig } from 'e2e';
import { mobile } from '@e2e-dev/mobile';

export default {
  targets: [{ name: 'android', engine: mobile({ platform: 'android', device: 'emulator-5554' }), app: { bundleId: 'dev.leaktrail.spike0' } }],
  workers: 1,
} satisfies E2EConfig;
```

## 참고 {#notes}

- Metro가 서빙하는 개발 빌드를 쓰세요. e2e.com의 [Expo development builds](https://e2e.com/docs/mobile) 섹션에서 `app.command`로 개발 서버를 시작하는 방법을 보여 줍니다. 릴리스 빌드(예: `e2e init --ci`로 만든 CI 파이프라인이 빌드하는 것)는 leaktrail이 읽을 수 없습니다.
- 호스팅된 기기(Limrun, BrowserStack 등)는 여러분 컴퓨터의 Metro에 닿을 수 없으므로, leaktrail이 붙을 수 없습니다.
- 워커가 여러 개면 각 검사는 앱 하나를 판정합니다. 우리는 에뮬레이터 하나에 워커 하나로 실행했습니다.
