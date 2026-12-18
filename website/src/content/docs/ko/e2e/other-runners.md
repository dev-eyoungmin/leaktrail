---
title: 기타 러너
description: Appium, WebdriverIO, Jest 또는 직접 만든 스크립트 — 명령을 leaktrail e2e로 감싸고 제어 엔드포인트를 호출합니다.
sidebar:
  order: 5
---

**leaktrail과 함께 실행:** 아니요. Appium과 WebdriverIO는 leaktrail과 함께 실행해 보지 않았습니다. 이들은 Maestro 스크립트와 Node 헬퍼가 쓰는 것과 같은 HTTP 호출 두 개를 쓰며, 그쪽은 실행해 보았습니다([Maestro](/ko/e2e/maestro/), [Detox](/ko/e2e/detox/), [e2e.com](/ko/e2e/e2e-com/) 참고).

**공식 문서:**
- [Appium](https://appium.io/docs/en/latest/)과 [Quickstart](https://appium.io/docs/en/latest/quickstart/)
- [WebdriverIO](https://webdriver.io/docs/gettingstarted)와 [설정 파일](https://webdriver.io/docs/configurationfile)(`after` 같은 훅)
- [Jest setup과 teardown](https://jestjs.io/docs/setup-teardown)(`beforeAll`, `afterAll`)

## 명령 감싸기 {#wrap-the-command}

```sh
leaktrail e2e -- npx wdio run wdio.conf.js
leaktrail e2e -- ./scripts/my-e2e.sh
```

앱의 프로젝트 폴더에서 실행하거나 `--root <app folder>`를 넘기세요.

## 제어 엔드포인트 호출 {#call-the-control-endpoint}

명령은 `LEAKTRAIL_URL`을 받습니다(기본값 `http://127.0.0.1:4420`).

**Node에서**(WebdriverIO, Jest, 직접 만든 스크립트)는 헬퍼를 쓰세요.

```js
const { leaktrailCheck, leaktrailReset } = require('leaktrail/e2e-client');

await leaktrailReset();                                   // start of a test
// ... drive the app ...
await leaktrailCheck({ name: 'checkout', visits: 3 });    // throws on leaks
```

**그 밖의 환경에서는** HTTP 경로를 호출하세요.

```sh
curl -s -X POST "$LEAKTRAIL_URL/reset"
curl -s -X POST "$LEAKTRAIL_URL/check" -H 'content-type: application/json' -d '{"name":"checkout","visits":3}'
curl -s "$LEAKTRAIL_URL/status"
```

`/check`는 `{ "ok": false, "leaks": [...], "text": "..." }`로 응답합니다. `ok`가 `false`이면 테스트를 실패시키세요. 경로 목록은 [개요](/ko/e2e/overview/#from-inside-a-test)에 있습니다.

## 참고 {#notes}

- 앱은 이 컴퓨터의 Metro에서 도는 개발 빌드여야 합니다. 시뮬레이터, 에뮬레이터, 또는 `adb reverse`를 쓴 USB 기기입니다. 디바이스 클라우드는 여기서 Metro에 닿을 수 없습니다.
- 러너가 앱을 닫기 전에 검사를 호출하세요.
