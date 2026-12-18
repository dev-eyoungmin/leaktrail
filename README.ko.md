<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="brand/leaktrail-logo-dark.png">
  <img src="brand/leaktrail-logo-light.png" alt="leaktrail" height="56">
</picture>

### React Native 앱이 놓아주지 않는 화면을 찾습니다

평소처럼 앱을 쓰거나 E2E 테스트를 돌리세요.<br>
leaktrail은 힙 스냅샷으로 누수를 하나씩 확인하고, 그 누수를 붙잡고 있는 줄을 보여 줍니다.

[![npm](https://img.shields.io/npm/v/leaktrail?color=1b6fe0&label=npm)](https://www.npmjs.com/package/leaktrail)
[![CI](https://github.com/dev-eyoungmin/leaktrail/actions/workflows/ci.yml/badge.svg)](https://github.com/dev-eyoungmin/leaktrail/actions/workflows/ci.yml)
[![Node](https://img.shields.io/badge/node-%E2%89%A522-3c873a)](#요구-사항)
[![License: MIT](https://img.shields.io/badge/license-MIT-lightgrey)](LICENSE)

[**문서**](https://dev-eyoungmin.github.io/leaktrail/ko/) · [빠른 시작](#빠른-시작) · [명령](#명령) · [E2E와 CI](#e2e-테스트와-ci) · [한계](#한계)

[English](README.md) · **한국어** · [日本語](README.ja.md) · [简体中文](README.zh-CN.md)

<br>

<img src="docs/img/dashboard-leak.png" alt="leaktrail 대시보드: 확인된 누수(제거되지 않은 이벤트 리스너)와 GC 루트에서 시작하는 경로, 원인 위치 줄" width="760">

</div>

<br>

> [!NOTE]
> **0.1.0은 초기 릴리스입니다.** iOS 시뮬레이터와 Android 에뮬레이터의 Hermes 개발 빌드에서 동작합니다. 실제 앱에서 확인했지만, 실기기나 많은 수의 앱에서는 아직 확인하지 않았습니다. [한계](#한계)를 참고하세요.

## 빠른 시작

앱을 Metro로 실행한 상태에서(`npx expo start`, `npx react-native start`) 앱 프로젝트에서 실행하세요.

```sh
npm i -D leaktrail
npx leaktrail          # opens the live dashboard
```

1. **화면 몇 개를 열고 닫습니다.** GC 후에도 붙잡혀 있는 닫힌 컴포넌트가 *Leak suspects* 아래에 나옵니다.
2. **Check now**는 닫힌 컴포넌트를 한 번에 모두 판단합니다(GC 한 번, JS 스레드가 수십 ms 멈춤).
3. **Confirm now**는 힙 스냅샷을 찍고 각 누수를 경로, 원인 위치 줄과 함께 엽니다(약 1–5초 멈춤, 누르기 전에 예상 시간을 보여 줍니다).

같은 보고서를 터미널에서 볼 수 있고, CI에서 그대로 쓸 수 있습니다.

```
LEAKS (1)
  L1  TimerScreen            timer                3.0 KB  (1.0 KB/visit)  3/3 visits — grows every visit
      where    App > TimerScreen
      culprit  src/TimerScreen.tsx:12 — setInterval callback is still scheduled (never cleared)
      path     fn src/TimerScreen.tsx:12 → TimerScreen
      id       timer:TimerScreen@src/TimerScreen.tsx:12
```

## 하는 일

| | |
|---|---|
| **앱에 설치할 것이 없습니다** | React Native DevTools가 쓰는 것과 같은 연결인 Metro의 디버거로 붙습니다. 코드 변경도, 네이티브 모듈도, 다시 빌드할 필요도 없습니다. 릴리스 빌드에는 아무것도 추가되지 않습니다. |
| **앱을 쓰는 동안 감시합니다** | 앱 자체의 GC 후에도 살아 있는 닫힌 컴포넌트는 *의심 항목*이 됩니다. 감시 중에는 GC를 강제로 돌리지 않습니다. |
| **근거로 확인합니다** | Hermes 힙 스냅샷으로 GC 루트에서 시작하는 최단 경로, 소스 맵에서 얻은 원인 위치 `file:line`, 유지 크기(retained size), 누수 유형, CI 기준선을 위한 안정적인 시그니처를 얻습니다. 개발 도구만 붙잡고 있는 경로는 제외합니다. |
| **닫힌 화면 말고도 찾습니다** | 닫힌 뒤에도 계속 도는 작업(타이머, 언마운트된 컴포넌트의 `setState`), 방문할 때마다 커지는 메모리, 앱 전체의 메모리, 삭제된 뒤에도 남아 있는 네이티브 뷰, 누가 네이티브 메모리를 붙잡고 있는지(Android, `heapprofd`), 지나치게 큰 비트맵. |
| **사람, CI, 에이전트 모두를 위해** | 라이브 대시보드와 터미널 UI, 종료 코드와 기준선을 쓰는 CLI, 어떤 러너에도 쓸 수 있는 E2E 래퍼, MCP 서버가 있습니다. |

누수 유형: `timer`, `subscription`, `event-listener`, `global-reference`, `navigation`, `animation`, `library`, `unknown`.

## 요구 사항

- Metro를 실행하는 컴퓨터에 **Node.js 22 이상**.
- Metro가 제공하는, **Hermes**를 쓰는 React Native 앱의 **개발 빌드**(또는 Expo Go).
- **iOS 시뮬레이터** 또는 **Android 에뮬레이터**. Android 앱은 `adb reverse`로 Metro에 연결하며, 없으면 leaktrail이 추가합니다.

`npx leaktrail`은 먼저 설치하지 않아도 동작합니다. 아래 명령은 `leaktrail ...`로 적었습니다. 프로젝트에서는 `npx leaktrail ...`로 입력하세요.

## 명령

| 명령 | 하는 일 | 앱이 멈추나요? |
|---|---|---|
| `leaktrail` / `leaktrail ui` | Metro 포트의 모든 앱을 위한 라이브 대시보드 | Check now, Confirm, 자동 검사 때만 |
| `leaktrail watch` | 터미널에서 실시간으로 의심 항목 표시 | 멈추지 않음 |
| `leaktrail status` | 감시 모드가 본 것을 JSON으로 출력 | 앱이 한가해지면 GC 한 번(수십 ms) |
| `leaktrail check [--json out.json]` | 지금까지 닫힌 것을 힙 스냅샷으로 모두 판단 | 약 1–2초 |
| `leaktrail run --flow flow.json` | 스크립트 흐름을 N번 실행한 뒤 검사 | 약 1–2초 |
| `leaktrail growth [--visits N]` | 방문마다 커지는 것, 방문당 메모리, 누가 네이티브 메모리를 붙잡고 있는지 | 스냅샷당 약 1초 |
| `leaktrail e2e -- <command>` | leaktrail이 감시하는 상태로 아무 E2E 러너나 실행 | 검사 때만 |
| `leaktrail native` | iOS 시뮬레이터: 삭제된 뒤에도 남아 있는 네이티브 뷰 | 멈추지 않음 |
| `leaktrail html <report.json>` | 저장한 보고서를 대시보드 HTML 파일 하나로 | 멈추지 않음 |
| `leaktrail ignore <signature> --reason "..."` | `leaktrail.config.json`에 누수를 받아들임 | — |
| `leaktrail mcp` | stdio로 동작하는 MCP 서버 | — |
| `leaktrail init` | 에이전트 스킬을 쓰고 MCP 서버를 등록 | — |

Metro 하나에 앱이 여러 개인가요? `--device "<part of the name>"`, `--serial <adb serial>`, `--udid <simulator>`로 하나를 고르거나, `leaktrail ui --port 8081,8082`로 여러 앱에 붙으세요. 모든 플래그는 `leaktrail --help`나 [CLI 레퍼런스](https://dev-eyoungmin.github.io/leaktrail/ko/reference/cli/)에 있습니다.

## E2E 테스트와 CI

기존 테스트 명령을 감싸세요. leaktrail은 실행 내내 앱을 감시하고, 앱이 아직 실행 중일 때 확인합니다.

```sh
leaktrail e2e --visits 3 -- maestro test .maestro/
leaktrail e2e -- npx detox test -c android.emu.debug
leaktrail e2e -- npx e2e run
```

- 러너가 실패하면 종료 코드는 러너의 것입니다. 그렇지 않으면 누수가 발견됐을 때 1, 아니면 0입니다.
- `--fail-on-new --baseline <file>`을 쓰면 기준선에 없는 누수만 실패로 처리합니다.
- 테스트 안에서 `leaktrail/e2e-client`의 `leaktrailCheck()` / `leaktrailReset()`이나 Maestro `runScript`로 판단할 수도 있습니다.
- Android 에뮬레이터와 iOS 시뮬레이터에서 [Maestro](https://docs.maestro.dev/), [Detox](https://wix.github.io/Detox/), [e2e.com](https://e2e.com/docs)로 실행했습니다. 깨끗한 화면은 통과했고, 타이머가 누수되는 화면은 `App.tsx:10`과 함께 실패했습니다. Appium과 WebdriverIO는 실행하지 않았습니다. 예시는 [`examples/e2e/`](examples/e2e/)에 있습니다.

더 보기: [E2E 개요](https://dev-eyoungmin.github.io/leaktrail/ko/e2e/overview/) · [Maestro](https://dev-eyoungmin.github.io/leaktrail/ko/e2e/maestro/) · [Detox](https://dev-eyoungmin.github.io/leaktrail/ko/e2e/detox/) · [e2e.com](https://dev-eyoungmin.github.io/leaktrail/ko/e2e/e2e-com/) · [CI](https://dev-eyoungmin.github.io/leaktrail/ko/e2e/ci/)

## 코딩 에이전트 (MCP)

```sh
leaktrail init         # writes the agent skill and .mcp.json for this project
```

도구 여섯 개(`leaktrail_status`, `leaktrail_check`, `leaktrail_get_leak`, `leaktrail_ignore`, `leaktrail_growth_start`, `leaktrail_growth_check`)로 에이전트가 앱을 조작하고, 검사하고, 각 누수가 어디에 있고 왜 생겼는지 보고할 수 있습니다. 더 자세한 내용은 [코딩 에이전트](https://dev-eyoungmin.github.io/leaktrail/ko/guides/agents-mcp/)에 있습니다.

## Expo Exact (실험적)

leaktrail을 React 없이 동작하는 Expo의 프레임워크인 [Expo Exact](https://github.com/expo/exact)로 만든 앱까지 넓히는 작업이 진행 중입니다. 검사는 테스트 앱에서 손으로 측정했으며, 아직 leaktrail 명령에는 들어 있지 않습니다. Exact 앱에는 자체 검사와 자체 용어(화면, 노드, 패키지, 세션)가 있습니다. [Expo Exact](https://dev-eyoungmin.github.io/leaktrail/ko/guides/expo-exact/)를 참고하세요.

## 한계

- 개발 빌드만 지원하며, Metro와 같은 컴퓨터에서 실행해야 합니다. 릴리스 빌드에는 디버거 연결이 없습니다.
- 실기기에서는 아직 측정하지 않았습니다. iOS 네이티브 뷰와 앱 메모리는 시뮬레이터에서만 됩니다.
- "방문마다 커짐"은 관찰한 결과일 뿐 증명된 것이 아닙니다. 아직 채워지고 있는 캐시도 똑같이 보입니다.

<details>
<summary>그 밖의 한계</summary>

<br>

- Android의 네이티브 뷰: 디버그 빌드, Confirm 때만. 네이티브 메모리 소유자: Android 10+ 디버그 빌드, Expo Go 제외. 64KB 미만의 할당은 샘플링하므로 크기는 추정입니다.
- 감시 중에는, React DevTools가 붙잡고 있는 닫힌 부모 아래의 닫힌 컴포넌트를 의심 항목으로 보여 주지 않습니다. Confirm은 그래도 이를 검사합니다.
- worklet에 넘긴 콜백(`scheduleOnRN`, `runOnJS`, 내 코드나 라이브러리가 넘긴 것)은 worklet 런타임이 붙잡고 있습니다. leaktrail은 이들이 아직 호출되고 있지 않으면 누수 아님(not leaks)으로 분류합니다. react-native-worklets 0.13.1이 이들을 붙잡는 방식을 보고 찾았습니다.
- 지금까지 검증한 앱은 저장소의 테스트 앱, 실제 앱 두 개, React Navigation 예제 앱, Expo 라이브러리(Reanimated, Skia, Gesture Handler 등)를 쓴 테스트 앱 두 개입니다. 오탐의 범위를 가늠할 만큼 더 많은 앱으로는 아직 실행하지 않았습니다.

</details>

전체 목록은 [한계](https://dev-eyoungmin.github.io/leaktrail/ko/concepts/limitations/)에, 측정한 비용은 [비용](https://dev-eyoungmin.github.io/leaktrail/ko/concepts/cost/)에 있습니다.

## 문서

**https://dev-eyoungmin.github.io/leaktrail/ko/** — [English](https://dev-eyoungmin.github.io/leaktrail/), [日本語](https://dev-eyoungmin.github.io/leaktrail/ja/), [简体中文](https://dev-eyoungmin.github.io/leaktrail/zh-cn/)로도 볼 수 있습니다.

| 시작하기 | 가이드 | 레퍼런스와 개념 |
|---|---|---|
| [소개](https://dev-eyoungmin.github.io/leaktrail/ko/getting-started/introduction/) | [라이브 대시보드](https://dev-eyoungmin.github.io/leaktrail/ko/guides/dashboard/) | [CLI](https://dev-eyoungmin.github.io/leaktrail/ko/reference/cli/) |
| [설치](https://dev-eyoungmin.github.io/leaktrail/ko/getting-started/install/) | [터미널](https://dev-eyoungmin.github.io/leaktrail/ko/guides/terminal/) | [리포트 JSON](https://dev-eyoungmin.github.io/leaktrail/ko/reference/report-json/) |
| [빠른 시작](https://dev-eyoungmin.github.io/leaktrail/ko/getting-started/quick-start/) | [커짐과 앱 메모리](https://dev-eyoungmin.github.io/leaktrail/ko/guides/growth-and-app-memory/) | [누수 유형](https://dev-eyoungmin.github.io/leaktrail/ko/reference/leak-types/) |
| [문제 해결](https://dev-eyoungmin.github.io/leaktrail/ko/help/troubleshooting/) | [네이티브 메모리](https://dev-eyoungmin.github.io/leaktrail/ko/guides/native-memory/) | [동작 방식](https://dev-eyoungmin.github.io/leaktrail/ko/concepts/how-it-works/) |

## 개발

```sh
npm install             # at the repo root
npm test                # node --test, no device needed
npm run build:cli       # compile packages/cli/src to dist/ (what the npm package ships)
npm run typecheck       # TypeScript strict on the CLI, the dashboard script and the tests
npm run build:runtime   # after editing packages/runtime/src/index.ts
```

```
packages/cli         CLI, analyzer, dashboard (ui/), MCP server, E2E helpers, tests
packages/runtime     the in-app runtime (TypeScript → dist/inject.js, sent over the debugger)
packages/native-ios  iOS simulator dylib for native views
skills/leaktrail     agent skill written by `leaktrail init`
website/             documentation site (Astro + Starlight): cd website && npm install && npm run dev
```

CI는 Linux와 macOS에서 테스트, 타입 검사, 패키지 검사, 문서 사이트 빌드를 실행합니다. 기기에서 하는 검사는 지금은 수동이며, 그 스크립트는 `bench/`에 있습니다. 더 자세한 내용은 [개발](https://dev-eyoungmin.github.io/leaktrail/ko/contributing/development/)에 있습니다.

## 감사의 말과 라이선스

아이디어는 Android용 [LeakCanary](https://square.github.io/leakcanary/)에서 왔습니다. leaktrail은 LeakCanary와 코드를 공유하지 않습니다.

[MIT](LICENSE)
