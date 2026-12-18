---
title: 개요
description: E2E 러너(Maestro, Detox, e2e.com, Appium, 어떤 명령이든)를 leaktrail로 감싸 실행하고, 테스트 안에서 호출하고, 새 누수가 있으면 CI를 실패시킵니다.
sidebar:
  order: 1
---

leaktrail은 E2E 테스트가 앱을 조작하는 동안 앱을 지켜보고, 앱이 아직 실행 중일 때 누수를 판정할 수 있습니다. 특정 러너에 묶여 있지 않습니다. 테스트 명령을 감싸고, 테스트는 HTTP로 leaktrail과 통신합니다.

| 러너 | 페이지 | leaktrail과 함께 실행해 봤나요? |
|---|---|---|
| [Maestro](https://docs.maestro.dev/) | [Maestro](/ko/e2e/maestro/) | **예**: Maestro 2.10.0, Android 에뮬레이터(2026-12-16)와 iOS 시뮬레이터(2026-12-17) |
| [Detox](https://wix.github.io/Detox/) | [Detox](/ko/e2e/detox/) | **예**: Detox 20.51.4 + Jest 29, Android 에뮬레이터(2026-12-16)와 iOS 시뮬레이터(2026-12-17) |
| [e2e.com](https://e2e.com/docs) | [e2e.com](/ko/e2e/e2e-com/) | **예**: e2e 0.26.1 + @e2e-dev/mobile 0.13.1, Android 에뮬레이터(2026-12-16)와 iOS 시뮬레이터(2026-12-17) |
| [Appium](https://appium.io/docs/en/latest/), [WebdriverIO](https://webdriver.io/docs/gettingstarted), 직접 만든 스크립트 | [기타 러너](/ko/e2e/other-runners/) | 아니요. 같은 HTTP 호출을 쓰게 됩니다 |

각 실행에서 깨끗한 화면은 통과했고, 타이머가 누수되는 화면은 누수와 그 줄 번호와 함께 테스트가 실패했습니다. 실행에는 저장소의 테스트 앱(Metro의 개발 빌드)을 썼고, Android 에뮬레이터와 iOS 시뮬레이터에서 돌렸습니다.

E2E에서 leaktrail을 쓰는 방법은 두 가지입니다.

| 방법 | 쓰는 경우 |
|---|---|
| [`leaktrail e2e -- <command>`](#leaktrail-e2e) | 이미 E2E 테스트가 있을 때. leaktrail이 명령을 감쌉니다. |
| [`leaktrail run --flow flow.json`](/ko/e2e/scripted-flows/) | 러너가 없을 때. leaktrail이 작은 JSON 흐름(flow)으로 앱을 직접 조작합니다. |

둘 다 leaktrail과 같은 컴퓨터에서 Metro에 연결된 개발 빌드가 필요합니다.

## `leaktrail e2e` {#leaktrail-e2e}

기존 명령을 감쌉니다. `--` 뒤에 오는 것은 모두 러너의 명령입니다.

```sh
cd my-app        # your app's project folder
leaktrail e2e --visits 3 -- maestro test .maestro/
leaktrail e2e -- npx detox test -c android.emu.debug
```

일어나는 일:

1. leaktrail이 앱에 붙고, 실행 내내 붙어 있습니다. 러너가 앱을 다시 실행하거나 다시 로드하면 leaktrail이 런타임을 다시 넣습니다.
2. **테스트가 실행되는 동안 GC를 강제로 일으키거나 스냅샷을 찍지 않습니다.** 테스트가 앱을 조작하는 동안 앱은 멈추지 않습니다.
3. 판정(GC 한 번 + 힙 스냅샷, `leaktrail check`와 같음)은 다음 때 실행됩니다.
   - 테스트 안에서 테스트가 요청할 때([제어 엔드포인트](#from-inside-a-test) 참고), 또는
   - 명령이 끝난 뒤 앱이 아직 실행 중이면 한 번.

:::caution[앱 폴더에서 실행하세요]
leaktrail은 현재 폴더(또는 `--root`)를 기준으로 여러분의 코드와 라이브러리를 구분합니다. 다른 폴더에서 시작하면 여러분 파일의 누수가 "no code of your app is on the path"와 함께 `library`로 보고됩니다. 처음 Maestro를 실행했을 때 흐름 폴더에서 시작해서 실제로 이런 일이 있었습니다. 앱 폴더에서 시작하자 같은 누수가 올바른 이유와 함께 `timer`로 보고되었습니다.
:::

:::caution[러너가 앱을 닫기 전에 검사하세요]
많은 러너가 끝날 때 앱을 닫습니다. 실행 뒤 앱이 사라지면 검사를 할 수 없습니다. 러너가 앱을 닫기 전에 테스트 안에서 검사를 호출하세요.
:::

### 옵션 {#options}

| 옵션 | 기본값 | 의미 |
|---|---|---|
| `--visits N` | — | 테스트가 화면을 열고 닫은 횟수입니다. "방문당" 수치에 쓰입니다. |
| `--json [file]` | 파일을 주지 않으면 `leaktrail-report.json` | 보고서를 씁니다. 검사가 한 번이면 보고서 객체 하나, 여러 번이면 보고서 배열입니다. |
| `--fail-on-new --baseline old.json` | — | 시그니처가 기준선에 없는 누수가 있을 때만 실패합니다. [기준선](#baselines)을 참고하세요. |
| `--no-native` | — | Android 디버그 빌드: 네이티브 힙 덤프를 건너뜁니다. |
| `--no-final-check` | — | 명령이 끝난 뒤 검사하지 않습니다. |
| `--ctl-port 4420` | `4420` | 테스트 안에서 검사할 때 쓰는 제어 엔드포인트의 포트입니다. |
| `--ui-port 4410` | `4410` | 실시간 대시보드의 포트입니다. |
| `--no-open` | — | 브라우저에서 대시보드를 열지 않습니다. |
| `--no-ui` | — | 대시보드 없이 헤드리스로 실행합니다. |
| `--root <folder>` | 현재 폴더 | 앱의 프로젝트 폴더입니다. 위의 주의 사항을 참고하세요. |
| `--port`, `--device`, `--serial`, `--udid` | `8081` | 어떤 Metro와 어떤 앱을 쓸지 정합니다. |

`CI` 환경 변수가 설정되어 있거나 `--no-open`을 넘기지 않는 한, 실행 중에 실시간 대시보드가 열립니다. `--no-ui`를 쓰면 대시보드가 아예 실행되지 않습니다.

### 종료 코드 {#exit-codes}

| 코드 | 의미 |
|---|---|
| 러너의 코드 | 러너가 실패했습니다. 러너의 종료 코드가 우선합니다. |
| `1` | 러너는 통과했고, leaktrail이 누수(`--fail-on-new`라면 새 누수)를 찾았습니다. |
| `0` | 러너는 통과했고, 누수(또는 새 누수)를 찾지 못했습니다. |
| `127` | 러너 명령을 시작할 수 없었습니다. |
| `2` | leaktrail 자체가 실패했습니다(예: 제어 포트가 이미 사용 중). |

### 테스트 안에서 {#from-inside-a-test}

러너는 환경 변수 `LEAKTRAIL_URL`(기본값 `http://127.0.0.1:4420`)을 받습니다. 테스트는 이것을 호출해 알맞은 시점에, 예를 들어 러너가 앱을 닫기 전에 판정할 수 있습니다.

제어 엔드포인트에는 경로가 세 개 있습니다.

| 경로 | 하는 일 |
|---|---|
| `POST $LEAKTRAIL_URL/check` | 지금 판정합니다. 본문: `{ "name": "...", "visits": 3 }`. 스냅샷을 위해 앱을 멈춥니다. |
| `POST $LEAKTRAIL_URL/reset` | 이 시점 이전에 닫힌 컴포넌트를 잊어서, 다음 검사가 이 테스트만 다루게 합니다. 멈춤 없음. |
| `GET $LEAKTRAIL_URL/status` | `{ attached, app, dashboard }`. |

### 테스트 안에서 쓰는 클라이언트(Node 러너) {#the-in-test-client-node-runners}

테스트 안에서 쓰는 클라이언트를 사용하세요. 테스트가 `leaktrail e2e` 아래에서 실행되지 않으면 모든 호출이 아무 일도 하지 않으므로, 테스트는 leaktrail 없이도 그대로 실행됩니다.

```js
const { leaktrailCheck, leaktrailReset } = require('leaktrail/e2e-client');

beforeAll(() => leaktrailReset());                                   // forget screens from earlier tests
afterAll(() => leaktrailCheck({ name: 'chat flow', visits: 3 }));    // throws on leaks
```

`leaktrailCheck(options)`:

| 옵션 | 기본값 | 의미 |
|---|---|---|
| `name` | — | 보고서에서 이 검사의 이름입니다. |
| `visits` | — | 테스트가 방문한 횟수입니다. |
| `fail` | `true` | 누수(또는 새 누수)를 찾으면 오류를 던집니다. 결과만 받으려면 `false`로 설정하세요. |
| `timeoutMs` | `120000` | 이 시간이 지나면 포기합니다. |
| `url` | `LEAKTRAIL_URL` | 제어 엔드포인트입니다. |

`{ ok, againstBaseline, leaks, notLeaks, native, text }`를 반환합니다. 각 누수에는 `id`, `component`, `type`, `retainedBytes`, `held`, `closed`, `culprit`, `signature`, `isNew`가 있습니다. `leaktrail e2e` 바깥에서는 `{ skipped: true, reason }`을 반환합니다.

`leaktrailReset({ name })`은 `{ ok }`를 반환하고, `leaktrail e2e` 바깥에서는 `{ skipped: true }`를 반환합니다. 선택 사항인 `name`은 대시보드에 "start of <name>"으로 표시됩니다. ES 모듈에서도 `leaktrail/e2e-client`에서 `import`할 수 있습니다.

Maestro에서는 대신 [Maestro 페이지](/ko/e2e/maestro/)의 스크립트 두 개를 쓰세요.

## 기준선 {#baselines}

기준선을 쓰면 CI가 알려진 누수가 아니라 **새** 누수에서만 실패합니다.

1. 보고서를 기준선으로 저장합니다.
   ```sh
   leaktrail e2e --json leaktrail-baseline.json -- maestro test flows/
   ```
2. 이후 실행은 기준선과 비교합니다.
   ```sh
   leaktrail e2e --fail-on-new --baseline leaktrail-baseline.json -- maestro test flows/
   ```

누수는 **시그니처**로 맞춰 봅니다. 예: `timer:TimerScreen@src/TimerScreen.tsx:12`. 시그니처는 `type:Component@file:line` 형식입니다. 원인 위치의 줄이 옮겨지지 않는 한, 실행과 컴퓨터가 달라도 같게 유지됩니다.

- 기준선 파일이 없으면 모든 누수를 새 누수로 셉니다.
- 기준선으로는 **한 번**의 검사에서 나온 보고서를 쓰세요. `e2e`가 검사를 여러 번 실행했다면 `--json` 파일이 배열이 되고, 현재 코드는 그 안에서 누수를 찾지 못하므로 모든 누수가 새 누수로 셉니다.
- `leaktrail check`와 `leaktrail run`도 같은 두 플래그를 받습니다.

일부러 받아들이는 누수에는 [무시 규칙](/ko/guides/accepting-leaks/)을 쓰는 편이 좋습니다. 이유가 함께 기록되고 팀이 공유합니다.
