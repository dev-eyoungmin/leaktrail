---
title: MCP 도구
description: leaktrail MCP 서버의 도구 여섯 개, 각 도구의 입력과 반환값입니다.
tableOfContents:
  maxHeadingLevel: 2
sidebar:
  order: 3
---

`leaktrail mcp`는 stdio로 MCP 서버를 시작합니다(줄 단위로 구분한 JSON-RPC 2.0). `leaktrail init`이 프로젝트에 이 서버를 등록합니다. [에이전트와 MCP](/ko/guides/agents-mcp/)를 참고하세요.

:::note
**예시** 아래의 출력은 실제 형식을 보여 주지만, 그 안의 값(기기 이름, 크기, 시간)은 설명을 위한 것이며 한 번의 실제 실행에서 기록한 것이 아닙니다.
:::

아래의 모든 도구는 같은 부분으로 되어 있습니다. 사용법, 입력, 출력, 예시, 앱 멈춤, 지원, 참고입니다.

## 도구 목록 {#overview}

| 도구 | 하는 일 | 앱 멈춤 |
|---|---|---|
| [`leaktrail_status`](#leaktrail_status) | 실행 중인 앱에서 leaktrail이 지금까지 본 것. | 앱이 한가해지면 GC 한 번(수십 ms). `checkNow: false`이면 멈추지 않음 |
| [`leaktrail_check`](#leaktrail_check) | 힙 스냅샷으로 누수를 확인합니다. | 힙 스냅샷: 약 1–5초 |
| [`leaktrail_get_leak`](#leaktrail_get_leak) | 마지막 검사에서 나온 누수 하나의 전체 상세. | 멈추지 않음 |
| [`leaktrail_ignore`](#leaktrail_ignore) | `leaktrail.config.json`에 누수를 받아들입니다. | — |
| [`leaktrail_growth_start`](#leaktrail_growth_start) | 커짐 검사를 시작합니다: 첫 힙 스냅샷. | 힙 스냅샷: 약 1–5초 |
| [`leaktrail_growth_check`](#leaktrail_growth_check) | 커짐 검사를 마칩니다: 두 번째 힙 스냅샷. | 힙 스냅샷: 약 1–5초 |

멈춤 시간은 시뮬레이터와 에뮬레이터에서 측정했으며, 실기기에서는 측정하지 않았습니다. [비용](/ko/concepts/cost/)을 참고하세요.

## 모든 도구가 반환하는 것 {#what-every-tool-returns}

- 에이전트를 위한 짧은 **텍스트**: 요약 한 줄, 그다음 위치 / 타입 / 크기 / 근거.
- 같은 데이터를 담은 **구조화된 콘텐츠**(JSON).

오류가 나면 응답에 `isError: true`가 있고, 텍스트는 `leaktrail: `로 시작합니다.

기본 `port`는 서버의 `LEAKTRAIL_METRO_PORT` 환경 변수이고, 없으면 `8081`입니다. 기본 `root`는 서버의 현재 폴더입니다. Android에서는 앱에 붙는 도구가 `adb reverse tcp:<port>`가 없으면 추가합니다.

## `leaktrail_status` {#leaktrail_status}

실행 중인 개발 앱에서 leaktrail이 지금까지 본 것입니다. 앱에 아무것도 설치하지 않습니다.

### 사용법 {#usage}

```json
{ "name": "leaktrail_status", "arguments": { "port": 8081, "checkNow": true } }
```

### 입력 {#input}

| 이름 | 타입 | 기본값 | 설명 |
|---|---|---|---|
| `port` | number | `8081` | 앱의 Metro 포트. |
| `device` | string | — | 여러 앱이 Metro를 함께 쓸 때 어느 앱인지: 기기 이름의 일부(예: `"iPhone 16"`, `"Pixel"`), adb 시리얼, 또는 iOS 시뮬레이터 UDID. 앱이 여러 개인데 이 값이 없으면 호출이 실패하고 앱 목록을 보여 줍니다. |
| `checkNow` | boolean | `true` | 먼저 GC를 한 번 돌리고 지금까지 닫힌 것을 모두 판단합니다. `false`: 읽기만 하며, 앱을 멈추지 않습니다. |
| `udid` | string | — | 시뮬레이터가 여러 대 부팅되어 있을 때 네이티브 계층에 쓸 iOS 시뮬레이터 UDID. |

### 출력 {#output}

텍스트: 언마운트되고 수거된 컴포넌트 수, 그다음 의심 항목(언마운트 후에도 `setState`를 받거나 GC 후에도 살아 있는 컴포넌트), 닫힌 뒤의 작업, 네이티브 뷰, React DevTools가 붙잡고 있는 컴포넌트, leaktrail 자체의 비용.

구조화된 콘텐츠: `app`, `runtime`, `checkNow`(`ranGC`, `jsBlockedMs`, `waitedForIdleMs`, 또는 `reason`), `unmounted`, `collected`, `suspects`(각각 `component`, `screen`, `path`, `unmounted`, `stillReceivingSetState`, `aliveAfterGC`), `keptByDevTools`, `native`, `work`, `cost`.

### 예시 {#example}

```
iPhone 16 · iOS 18.2 · simulator · development build · RN 0.81.4: 14 components unmounted, 11 collected; leaktrail already watching. Ran one GC to judge them while the app was idle (app JS thread blocked 38 ms).
1 suspect (not confirmed; confirm with leaktrail_check on a test instance):
  TimerScreen: 3 still receive setState after unmount of 3 — App > TimerScreen
Native layer: not running (iOS simulator only: `leaktrail native --launch`).
leaktrail cost: 4.2 ms during commits, 1.3 ms background (max slice 0.5 ms), forced GCs 1.
```

### 앱 멈춤 {#pauses-the-app}

앱이 한가해지면 GC 한 번(수십 ms). `checkNow: false`이면 멈추지 않습니다.

### 지원 {#support}

| iOS 시뮬레이터 | Android 에뮬레이터 | 실기기 | Expo Go | 릴리스 빌드 |
|---|---|---|---|---|
| 예 | 예 | 테스트 안 함 | 예 | 아니요 |

### 참고 {#notes}

<details><summary>왜 GC가 돌지 않았나요?</summary>

`checkNow`(기본값)이면 도구는 먼저 아무도 앱을 쓰지 않을 때까지 최대 4초 기다린 뒤 GC를 한 번 돌립니다. 앱이 계속 바쁘면 GC는 돌지 않습니다. leaktrail이 방금 런타임을 앱에 보낸 경우에도 GC는 돌지 않습니다. 감시는 그 시점부터 시작되기 때문입니다. 어느 경우인지는 `checkNow.reason`에 나옵니다.

</details>

의심 항목은 확인된 누수가 아닙니다. 테스트 인스턴스에서 `leaktrail_check`로 확인하세요.

## `leaktrail_check` {#leaktrail_check}

힙 스냅샷으로 누수를 확인합니다.

### 사용법 {#usage-1}

```json
{ "name": "leaktrail_check", "arguments": { "flow": "flows/timer.json", "visits": 3 } }
```

### 입력 {#input-1}

| 이름 | 타입 | 기본값 | 설명 |
|---|---|---|---|
| `port` | number | `8081` | 앱의 Metro 포트. |
| `device` | string | — | 어느 앱인지. `leaktrail_status`와 같습니다. |
| `flow` | string | — | 흐름 JSON(`{ name, visits, setup: [{eval, wait}], visit: [{eval, wait}] }`)의 경로. `root` 기준 상대 경로입니다. 흐름을 주면 도구가 방문을 직접 수행합니다. |
| `visits` | number | 흐름의 `visits`, 없으면 3 | 흐름이 있으면: `visit` 단계를 실행할 횟수. 흐름이 없으면: 방문당 수치를 내기 위해, 직접 방문한 횟수. |
| `native` | boolean | `true` | Android 디버그 빌드: Java 힙도 덤프해 아직 붙잡혀 있는 네이티브 뷰를 찾습니다. |
| `root` | string | 서버의 현재 폴더 | 파일 경로와 `leaktrail.config.json`의 기준이 되는 프로젝트 루트. |
| `toast` | boolean | `false` | 누수가 나오면 앱 화면에도 한 줄을 띄워, 기기를 보는 사람이 알 수 있게 합니다. 개발 빌드만, iOS는 `leaktrail native --launch`로 띄운 시뮬레이터에서만. [앱 안 알림](/ko/guides/dashboard/#in-app-notice)을 보세요. |
| `udid` | string | — | 부팅된 iOS 시뮬레이터가 여러 대일 때 그 UDID(`toast`용). |

### 출력 {#output-1}

텍스트: 요약 한 줄, 그다음 누수마다 id, 컴포넌트, 타입, 크기, 붙잡힌 개수, `where`(컴포넌트 경로와 원인 위치 `file:line`), `path`, `signature`. 그 뒤로 앱 누수가 아닌 것, 경고, 커짐과 메모리 부분(방문 3번 이상의 흐름일 때), Android 네이티브 뷰, 무시된 누수가 나옵니다.

구조화된 콘텐츠: `leaks`([리포트 JSON](/ko/reference/report-json/#leak)과 같되 `path` 없음), `notLeaks`, `ignored`, 그리고 `toast`를 켰을 때 `toast`(`shown`, `text`, `why`).

`stats.appPause`에 측정된 멈춤 시간이 담긴 전체 리포트는 `<root>/.leaktrail/last-report.json`에 저장됩니다.

### 예시 {#example-1}

```
app: iPhone 16 · iOS 18.2 · simulator · development build · RN 0.81.4
1 leak (timer.json, 3 visits)

L1 TimerScreen — timer, 3.0 KB, 3/3 visits — grows every visit
  where: App > TimerScreen — culprit src/TimerScreen.tsx:12 (setInterval callback is still scheduled (never cleared))
  path: fn src/TimerScreen.tsx:12 → TimerScreen
  signature: timer:TimerScreen@src/TimerScreen.tsx:12
```

### 앱 멈춤 {#pauses-the-app-1}

힙 스냅샷: 힙에 따라 약 1–5초(시뮬레이터에서 72MB일 때 약 4.5초). Android 디버그 빌드: 여기에 약 1–1.5초의 힙 덤프가 더해집니다(`native: false`로 건너뜁니다). 방문 3번 이상의 흐름이면: 방문마다 GC 한 번, 첫 방문 후 힙 스냅샷 한 번이 더 있습니다.

### 지원 {#support-1}

| iOS 시뮬레이터 | Android 에뮬레이터 | 실기기 | Expo Go | 릴리스 빌드 |
|---|---|---|---|---|
| 예 | 예. 네이티브 뷰: 디버그 빌드, 네이티브 메모리 소유자: 디버그 빌드, Android 10+ | 테스트 안 함 | 예, Android 네이티브 뷰와 네이티브 메모리 소유자 제외 | 아니요 |

### 참고 {#notes-1}

<details><summary>왜 먼저 화면을 조작하나요?</summary>

흐름이 없으면 도구는 leaktrail이 붙은 뒤로 닫힌 것을 모두 판단합니다. 화면을 열고 닫은 뒤(예: 3번) 호출하세요. 누군가 작업 중인 세션이 아니라 테스트 인스턴스를 쓰세요. 스냅샷이 앱의 JS 스레드를 몇 초 동안 막습니다.

</details>

## `leaktrail_get_leak` {#leaktrail_get_leak}

마지막 `leaktrail_check`에서 나온 누수 하나의 전체 상세입니다.

### 사용법 {#usage-2}

```json
{ "name": "leaktrail_get_leak", "arguments": { "id": "L1" } }
```

### 입력 {#input-2}

| 이름 | 타입 | 기본값 | 설명 |
|---|---|---|---|
| `id` | string | 필수 | `leaktrail_check`에서 받은 누수 id. 예: `"L1"`. |

### 출력 {#output-2}

텍스트: id, 컴포넌트, 타입. 위치. 크기와 붙잡힌 개수. 시그니처. 한 줄 힌트. 그다음 GC 루트에서 컴포넌트까지 경로의 모든 단계가 번호와 함께 나옵니다.

구조화된 콘텐츠: `path`를 포함한 누수 객체 전체.

오류: `run leaktrail_check first` 또는 `no leak L9 in the last check (L1, L2)`.

### 예시 {#example-2}

```
L1 TimerScreen — timer
where: App > TimerScreen — culprit src/TimerScreen.tsx:12 (setInterval callback is still scheduled (never cleared))
size: 3.0 KB retained; 3/3 visits — grows every visit
signature: timer:TimerScreen@src/TimerScreen.tsx:12
hint: Clear the interval in the effect cleanup (return () => clearInterval(id)).
path from the GC root to the component:
  1. function at src/TimerScreen.tsx:12
  2. TimerScreen (component fiber)
```

### 앱 멈춤 {#pauses-the-app-2}

멈추지 않습니다. 마지막 리포트를 읽을 뿐 앱을 건드리지 않습니다.

### 지원 {#support-2}

—

### 참고 {#notes-2}

서버 메모리에 검사 결과가 없으면(예: 재시작 후) 서버의 현재 폴더에서 `.leaktrail/last-report.json`을 읽습니다. `leaktrail_check`는 이 파일을 자신의 `root` 아래에 저장하므로, `root`가 서버의 폴더일 때만 둘이 일치합니다.

## `leaktrail_ignore` {#leaktrail_ignore}

누수를 받아들여 더 이상 보고하지 않게 합니다. 팀이 커밋하는 `leaktrail.config.json`에 씁니다.

### 사용법 {#usage-3}

```json
{ "name": "leaktrail_ignore", "arguments": { "signature": "timer:Clock@src/Clock.tsx:12", "reason": "app-wide ticker, by design" } }
```

### 입력 {#input-3}

| 이름 | 타입 | 기본값 | 설명 |
|---|---|---|---|
| `signature` | string | 필수 | `leaktrail_check`에서 받은 누수 시그니처. 예: `"timer:Clock@src/Clock.tsx:12"`. |
| `reason` | string | 필수 | 받아들이는 이유. 사람이 한 말 그대로 씁니다. |
| `root` | string | 서버의 현재 폴더 | 프로젝트 루트. |

### 출력 {#output-3}

텍스트: `Accepted <signature> in <file> (N entries). Commit it so the team shares it.`

구조화된 콘텐츠: `{ file }`.

### 예시 {#example-3}

```
Accepted timer:Clock@src/Clock.tsx:12 in /path/to/app/leaktrail.config.json (1 entries). Commit it so the team shares it.
```

### 앱 멈춤 {#pauses-the-app-3}

—

### 지원 {#support-3}

—

### 참고 {#notes-3}

사람이 그 누수가 의도된 것이라고 판단하고 이유를 말했을 때만 쓰세요. 검사를 통과시키려고 쓰면 안 됩니다. 설정 파일은 `root` 또는 그 상위 폴더에서 찾습니다. 없으면 `root`에 만듭니다.

## `leaktrail_growth_start` {#leaktrail_growth_start}

커짐 검사를 시작합니다. 닫힌 화면이 살아 있지 않은데도 화면을 열고 닫을 때마다 커지는 메모리를 찾습니다.

### 사용법 {#usage-4}

```json
{ "name": "leaktrail_growth_start", "arguments": { "port": 8081 } }
```

### 입력 {#input-4}

| 이름 | 타입 | 기본값 | 설명 |
|---|---|---|---|
| `port` | number | `8081` | 앱의 Metro 포트. |
| `device` | string | — | 어느 앱인지. `leaktrail_status`와 같습니다. |
| `udid` | string | — | 여러 대가 부팅되어 있을 때의 iOS 시뮬레이터 UDID(앱 전체 메모리용). |
| `iosClasses` | boolean | `false` | iOS 시뮬레이터: 전후의 클래스별 네이티브 객체도 나열합니다. 스캔마다 약 10초가 더해지며, 앱은 계속 실행됩니다. |

### 출력 {#output-4}

텍스트: 첫 스냅샷의 시간과 앱의 메모리, 그다음 "Open and close the screen 3 or more times, then call leaktrail_growth_check with that number."

구조화된 콘텐츠: `{ startedAt }`.

### 예시 {#example-4}

```
Growth check started (first snapshot taken in 1.1 s; app memory 212 MB). Open and close the screen 3 or more times, then call leaktrail_growth_check with that number.
```

### 앱 멈춤 {#pauses-the-app-4}

힙 스냅샷: 힙에 따라 약 1–5초.

### 지원 {#support-4}

| iOS 시뮬레이터 | Android 에뮬레이터 | 실기기 | Expo Go | 릴리스 빌드 |
|---|---|---|---|---|
| 예 | 예. 네이티브 메모리 소유자: 디버그 빌드, Android 10+ | 테스트 안 함 | 예, 네이티브 메모리 소유자 제외 | 아니요 |

### 참고 {#notes-4}

- `leaktrail_growth_check` 전에 앱을 다시 불러오지 마세요.
- Android 디버그 빌드는 항상 네이티브 메모리 소유자를 기록합니다. 이를 끄는 입력은 없습니다.
- 앱 메모리: Android에서는 `dumpsys meminfo`, iOS 시뮬레이터에서는 `footprint`.

## `leaktrail_growth_check` {#leaktrail_growth_check}

`leaktrail_growth_start`로 시작한 커짐 검사를 같은 `port`와 `device`로 마칩니다.

### 사용법 {#usage-5}

```json
{ "name": "leaktrail_growth_check", "arguments": { "visits": 3 } }
```

### 입력 {#input-5}

| 이름 | 타입 | 기본값 | 설명 |
|---|---|---|---|
| `visits` | number | 필수 | `leaktrail_growth_start` 이후 화면을 열고 닫은 횟수("방문마다"라고 말하려면 3 이상). |
| `port` | number | `8081` | 앱의 Metro 포트. `leaktrail_growth_start`와 같아야 합니다. |
| `device` | string | — | 어느 앱인지. `leaktrail_growth_start`와 같아야 합니다. |
| `root` | string | 서버의 현재 폴더 | 프로젝트 루트. Android 빌드 폴더에서 앱 자체 네이티브 라이브러리의 함수 이름을 붙이는 데 씁니다. |

### 출력 {#output-5}

텍스트: [커짐 검사 결과](/ko/guides/growth-and-app-memory/)의 GROWS EVERY VISIT, APP MEMORY, 네이티브 부분.

구조화된 콘텐츠: `growth`, `memory`(측정값 두 개, `rough`로 표시), `nativeHeap`, `visits`, `visitsGiven`.

오류: `call leaktrail_growth_start first (same port and device)` 또는 `the app reloaded since the growth check started (object ids start over): start it again`.

### 예시 {#example-5}

```
GROWS EVERY VISIT (JS heap, 3 visit(s) between two snapshots · heap after GC +1.2 KB/visit)
  nothing grew by at least one entry per visit

APP MEMORY (Android, dumpsys meminfo (PSS), 2 readings over 3 visit(s)): per visit whole app +2.1 MB · native heap +1.9 MB · graphics +0 KB · bitmaps +0 KB · Java heap +12 KB · JS heap (after GC) +1 KB
  two readings (start and end): rough, the app's memory moves by several MB on its own; `leaktrail run --flow` reads it after every visit
  observed, not proof: caches may still be filling; simulator and emulator numbers differ from phones

NATIVE MEMORY OWNERS: not recorded (Expo Go cannot be recorded: use a debug build (npx expo run:android))
```

### 앱 멈춤 {#pauses-the-app-5}

힙 스냅샷: 힙에 따라 약 1–5초.

### 지원 {#support-5}

| iOS 시뮬레이터 | Android 에뮬레이터 | 실기기 | Expo Go | 릴리스 빌드 |
|---|---|---|---|---|
| 예 | 예. 네이티브 메모리 소유자: 디버그 빌드, Android 10+ | 테스트 안 함 | 예, 네이티브 메모리 소유자 제외 | 아니요 |

### 참고 {#notes-5}

<details><summary>왜 커짐은 누수로 보고하지 않나요?</summary>

커짐은 관찰일 뿐 증거가 아닙니다. 아직 채워지고 있는 캐시도 똑같이 보입니다. 누수와 따로 "방문마다 커짐"으로 보고하세요.

</details>

첫 스냅샷은 서버 메모리에 보관되므로, 서버를 재시작하면 사라집니다.
