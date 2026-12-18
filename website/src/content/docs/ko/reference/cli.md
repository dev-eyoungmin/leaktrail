---
title: CLI
description: leaktrail의 모든 명령과 플래그, 기본값과 종료 코드입니다.
tableOfContents:
  maxHeadingLevel: 2
sidebar:
  order: 1
---

이 페이지의 짧은 버전은 `leaktrail --help`로 볼 수 있습니다. 앱 프로젝트에서는 `leaktrail`을 `npx leaktrail`로 입력하세요. [설치](/ko/getting-started/install/)를 참고하세요.

:::note
**예시** 아래의 출력은 실제 형식을 보여 주지만, 그 안의 값(기기 이름, 크기, 시간)은 설명을 위한 것이며 한 번의 실제 실행에서 기록한 것이 아닙니다.
:::

아래의 모든 명령은 같은 부분으로 되어 있습니다. 사용법, 옵션, 출력, 예시, 앱 멈춤, 지원, 참고입니다. "(`--help`에 없음)"으로 표시한 옵션은 동작하지만 `--help`에는 나오지 않습니다.

## 명령 목록 {#overview}

| 명령 | 하는 일 | 앱 멈춤 |
|---|---|---|
| [`leaktrail ui`](#leaktrail-ui) | 브라우저의 라이브 대시보드와 터미널 UI. `leaktrail`만 입력해도 같습니다. | Check now, 자동 검사, Confirm 때만 |
| [`leaktrail watch`](#leaktrail-watch) | 터미널에서 실시간으로 의심 항목을 보여 줍니다. | 멈추지 않음 |
| [`leaktrail status`](#leaktrail-status) | 감시 모드가 본 것을 JSON으로 출력합니다. | 앱이 한가해지면 GC 한 번(수십 ms) |
| [`leaktrail check`](#leaktrail-check) | 지금까지 닫힌 것을 힙 스냅샷으로 모두 판단합니다. | 힙 스냅샷: 약 1–5초 |
| [`leaktrail run`](#leaktrail-run) | 스크립트 흐름을 N번 실행한 뒤 검사합니다. | 힙 스냅샷, 그리고 커짐 검사용 한 번 더(방문 3번 이상) |
| [`leaktrail growth`](#leaktrail-growth) | 스냅샷, 사용자가 화면을 열고 닫음, 스냅샷. | 힙 스냅샷 두 번 |
| [`leaktrail e2e`](#leaktrail-e2e) | leaktrail이 감시하는 상태로 아무 E2E 러너나 실행합니다. | 검사 때만 |
| [`leaktrail native`](#leaktrail-native) | iOS 시뮬레이터: 삭제된 뒤에도 남아 있는 네이티브 뷰. | 멈추지 않음 |
| [`leaktrail html`](#leaktrail-html) | 저장한 JSON 보고서를 대시보드 HTML 파일 하나로 만듭니다. | 안 멈춤 |
| [`leaktrail ignore`](#leaktrail-ignore) | `leaktrail.config.json`에 누수를 받아들입니다. | — |
| [`leaktrail mcp`](#leaktrail-mcp) | stdio로 동작하는 MCP 서버. | — |
| [`leaktrail init`](#leaktrail-init) | 에이전트 스킬을 쓰고 MCP 서버를 등록합니다. | — |
| `leaktrail --help` | 사용법을 출력합니다. `help`, `-h`도 됩니다. | — |
| `leaktrail --version` | 버전을 출력합니다. `version`, `-v`도 됩니다. | — |

멈춤 시간은 시뮬레이터와 에뮬레이터에서 측정했으며, 실기기에서는 측정하지 않았습니다. [비용](/ko/concepts/cost/)을 참고하세요.

Metro 하나에 앱이 여러 개인가요? `--device`, `--serial`, `--udid`로 하나를 고르세요. [여러 기기](/ko/guides/several-devices/)를 참고하세요. Android 앱의 경우, 앱에 붙는 명령은 `adb reverse tcp:<port>`가 없으면 추가합니다.

## `leaktrail ui` {#leaktrail-ui}

브라우저의 라이브 대시보드와 터미널 UI입니다. 명령 없이, 또는 옵션만 주고 `leaktrail`을 실행하면 `ui`가 실행됩니다.

### 사용법 {#usage}

```sh
leaktrail ui [--port 8081] [--ui-port 4410] [--no-open] [--ios-classes]
```

### 옵션 {#options}

| 이름 | 타입 | 기본값 | 설명 |
|---|---|---|---|
| `--port` | number or list | `8081` | Metro 포트. 쉼표로 구분한 목록을 주면 여러 Metro 서버를 감시합니다: `--port 8081,8082`. |
| `--ui-port` | number | `4410` | `127.0.0.1`에서 여는 대시보드 페이지의 포트. |
| `--no-open` | flag | 꺼짐 | 브라우저를 열지 않습니다. |
| `--ios-classes` | flag | 꺼짐 | iOS 시뮬레이터: 커짐 검사에서 클래스별 네이티브 객체를 나열합니다. 스캔마다 약 10초가 더해집니다. |
| `--stacks` | flag | 꺼짐 | 연결된 동안 객체가 만들어진 위치를 기록해, Check now로 찾은 누수에 스택을 보여 줍니다. 앱의 메모리 할당이 느려집니다(할당이 많은 반복문에서 2–6배 측정). 연결 전에 만들어진 객체에는 스택이 없습니다. |
| `--toast` | flag | 꺼짐 | Confirm에서 누수가 나오면 앱 화면에 한 줄을 띄웁니다. 개발 빌드만, iOS는 `leaktrail native --launch`로 띄운 시뮬레이터에서만. [앱 안 알림](/ko/guides/dashboard/#in-app-notice)을 보세요. |
| `--device` | string | — | 앱 하나에만 붙습니다: 기기 이름의 일부, AVD 이름, 앱 id, adb 시리얼, 시뮬레이터 UDID 또는 Metro의 기기 id. |
| `--serial` | string | — | adb 시리얼로 Android 기기 하나에 붙습니다. |
| `--udid` | string | — | iOS 시뮬레이터 하나에 붙습니다. |

`--device`, `--serial`, `--udid`가 없으면 포트에 있는 모든 앱에 붙습니다.

### 출력 {#output}

`http://127.0.0.1:4410`의 대시보드와 터미널 UI(출력이 터미널이 아니면 단순한 줄). Ctrl+C로 멈출 때까지 실행됩니다.

### 예시 {#example}

```sh
leaktrail --port 8081,8082 --no-open
```

### 앱 멈춤 {#pauses-the-app}

Check now와 자동 검사(앱이 한가해지면 GC 한 번, 수십 ms), Confirm(힙 스냅샷, 힙에 따라 약 1–5초) 때만 멈춥니다. 그 작업을 실행한 앱만 멈춥니다.

### 지원 {#support}

| iOS 시뮬레이터 | Android 에뮬레이터 | 실기기 | Expo Go | 릴리스 빌드 |
|---|---|---|---|---|
| 예 | 예 | 테스트 안 함 | 예, JS 기능에 한해 | 아니요 |

### 참고 {#notes}

- 앱 메모리는 10초마다 앱 바깥에서 읽습니다. Android에서는 `dumpsys meminfo`, iOS 시뮬레이터에서는 `footprint`를 씁니다. 실제 iPhone에서는 읽지 않습니다.
- Android 네이티브 뷰(Confirm 때)와 네이티브 메모리 소유자는 Expo Go가 아닌 디버그 빌드가 필요합니다. 네이티브 메모리 소유자는 Android 10+도 필요합니다.
- 자동 검사는 켜진 상태로 시작합니다. 끈 상태로 시작하려면 `LEAKTRAIL_AUTO_CHECK=0`을 설정하세요.
- 가이드: [대시보드](/ko/guides/dashboard/), [터미널](/ko/guides/terminal/).

## `leaktrail watch` {#leaktrail-watch}

앱 자체의 GC를 바탕으로 터미널에서 실시간으로 의심 항목을 보여 줍니다.

### 사용법 {#usage-1}

```sh
leaktrail watch [--port 8081] [--cost]
```

### 옵션 {#options-1}

| 이름 | 타입 | 기본값 | 설명 |
|---|---|---|---|
| `--port` | number | `8081` | Metro 포트. |
| `--cost` | flag | 꺼짐 | 1분에 한 번 앱에서 leaktrail 자체가 든 비용을 출력합니다. |
| `--interval` | ms | `5000` | 의심 항목을 읽는 간격. (`--help`에 없음) |
| `--root` | folder | 현재 폴더 | 계속 도는 타이머의 파일 경로에 쓸 프로젝트 루트. (`--help`에 없음) |
| `--device`, `--serial`, `--udid` | string | — | 여러 앱이 Metro를 함께 쓸 때 어느 앱인지. |

### 출력 {#output-1}

이벤트마다 시각과 함께 한 줄씩 나옵니다. 붙음, 의심 항목, "still growing", 화면이 닫힌 뒤에도 도는 setInterval, React DevTools가 붙잡고 있는 컴포넌트, 다시 불러오기와 재연결입니다. 멈출 때까지 실행됩니다.

종료 코드: Metro에 앱이 여러 개인데 하나도 고르지 않았으면 2. 그 밖에는 계속 실행됩니다.

### 예시 {#example-1}

```sh
$ leaktrail watch
[10:42:03] attached to iPhone 16 · iOS 18.2 · simulator · development build · RN 0.81.4 (runtime injected, nothing installed in the app)
           watching every stateful component that unmounts; no forced GC, no snapshot, nothing drawn in the app
[10:42:38] suspect: TimerScreen — 2 of 2 unmounted instances still receive setState (a timer or subscription is still wired to them)
           where App > TimerScreen
```

### 앱 멈춤 {#pauses-the-app-1}

멈추지 않습니다. GC를 강제로 돌리거나 스냅샷을 찍지 않습니다.

### 지원 {#support-1}

| iOS 시뮬레이터 | Android 에뮬레이터 | 실기기 | Expo Go | 릴리스 빌드 |
|---|---|---|---|---|
| 예 | 예 | 테스트 안 함 | 예 | 아니요 |

### 참고 {#notes-1}

다시 불러온 뒤에는 다시 붙습니다. `--device`로 고른 앱이 아직 없으면 나타날 때까지 기다립니다.

## `leaktrail status` {#leaktrail-status}

감시 모드가 지금까지 본 것을 JSON으로 출력합니다. `leaktrail suspects`도 같은 명령입니다.

### 사용법 {#usage-2}

```sh
leaktrail status [--port 8081]
```

### 옵션 {#options-2}

| 이름 | 타입 | 기본값 | 설명 |
|---|---|---|---|
| `--port` | number | `8081` | Metro 포트. |
| `--udid` | string | — | 시뮬레이터가 여러 대 부팅되어 있을 때 네이티브 뷰 보고에 쓸 iOS 시뮬레이터. 앱도 고릅니다. |
| `--device`, `--serial` | string | — | 여러 앱이 Metro를 함께 쓸 때 어느 앱인지. |

### 출력 {#output-2}

다음을 담은 JSON: `app`, `runtime`, `checkNow`(`ranGC`, `jsBlockedMs`, `waitedForIdleMs`, 또는 `reason`), `unmounted`, `collected`, `suspects`(각각 `component`, `screen`, `path`, `unmounted`, `stillReceivingSetState`, `aliveAfterGC`), `keptByDevTools`, `native`(iOS 시뮬레이터), `work`, `cost`.

종료 코드: 0, leaktrail이 실패하면 2.

### 예시 {#example-2}

```sh
leaktrail status --device "Pixel" > status.json
```

### 앱 멈춤 {#pauses-the-app-2}

앱이 한가해지면 GC 한 번(수십 ms).

### 지원 {#support-2}

| iOS 시뮬레이터 | Android 에뮬레이터 | 실기기 | Expo Go | 릴리스 빌드 |
|---|---|---|---|---|
| 예 | 예 | 테스트 안 함 | 예 | 아니요 |

### 참고 {#notes-2}

<details><summary>왜 GC가 돌지 않았나요?</summary>

`status`는 먼저 앱이 한가해질 때까지 최대 4초 기다린 뒤, 닫힌 컴포넌트를 판단하려고 GC를 한 번 돌립니다. 앱이 계속 바쁘면 GC는 돌지 않습니다. leaktrail이 방금 런타임을 앱에 보낸 경우에도 GC는 돌지 않습니다. 감시는 그 시점부터 시작되기 때문입니다. 무슨 일이 있었는지는 `checkNow` 필드에 나옵니다.

</details>

의심 항목은 확인된 누수가 아닙니다. 테스트 인스턴스에서 [`check`](#leaktrail-check)로 확인하세요.

## `leaktrail check` {#leaktrail-check}

leaktrail이 붙은 뒤로 닫힌 것을 모두 판단합니다. GC, 힙 스냅샷, 그다음 리포트입니다. 직접 단계를 진행한 뒤 테스트 인스턴스에서 쓰세요.

### 사용법 {#usage-3}

```sh
leaktrail check [--json out.json] [--visits N]
                [--fail-on-new --baseline old.json]
                [--no-native] [--keep-dump f.hprof]
                [--html report.html]
```

### 옵션 {#options-3}

| 이름 | 타입 | 기본값 | 설명 |
|---|---|---|---|
| `--json` | file | 파일을 주지 않으면 `leaktrail-report.json` | 리포트를 JSON으로도 씁니다. [리포트 JSON](/ko/reference/report-json/)을 참고하세요. |
| `--html` | 파일 | 파일을 안 주면 `leaktrail-report.html` | 대시보드를 HTML 파일 하나로도 씁니다. [`leaktrail html`](#leaktrail-html)을 보세요. |
| `--visits` | number | 주지 않음 | 직접 방문한 횟수. 없으면 리포트에 "visits not given"이라고 나오고 방문당 수치가 없습니다. |
| `--fail-on-new` | flag | 꺼짐 | 시그니처가 기준선에 없는 누수가 있을 때만 1로 종료합니다. |
| `--baseline` | file | — | 비교할 리포트. 파일이 없으면 빈 것으로 칩니다. |
| `--no-native` | flag | 꺼짐 | Android 디버그 빌드: 네이티브 뷰를 위한 힙 덤프를 건너뜁니다. |
| `--keep-dump` | file | — | Android 디버그 빌드: 힙 덤프를 보관합니다. |
| `--settle` | ms | `3000` | 스냅샷 전에 닫힌 컴포넌트가 정리되기를 기다리는 최대 시간. (`--help`에 없음) |
| `--keep-snapshot` | file | — | JS 힙 스냅샷을 저장합니다. (`--help`에 없음) |
| `--root` | folder | 현재 폴더 | 파일 경로와 `leaktrail.config.json`의 기준이 되는 프로젝트 루트. (`--help`에 없음) |
| `--port` | number | `8081` | Metro 포트. |
| `--device`, `--serial`, `--udid` | string | — | 여러 앱이 Metro를 함께 쓸 때 어느 앱인지. |

### 출력 {#output-3}

스냅샷 전에 예상 멈춤 시간을 stderr에 출력합니다. 그다음 리포트: 요약 한 줄, 앱, 그리고 `LEAKS`(각각 id, 컴포넌트, 타입, 크기, 붙잡힌 개수, 위치, 원인 위치, 경로, 시그니처), `NOT LEAKS`, 참고, `IGNORED`, Android 네이티브 뷰.

종료 코드: 누수가 없으면(`--fail-on-new`이면 새 누수가 없으면) 0, 있으면 1, leaktrail이 실패하면 2.

### 예시 {#example-3}

```sh
$ leaktrail check --visits 3 --json
leaktrail: taking a heap snapshot — the app's JS thread pauses about 1.5 s (estimated from its 21 MB heap)
leaktrail — check · 3 visit(s) · snapshot 46.2 MB · analyzed in 2140 ms
app       iPhone 16 · iOS 18.2 · simulator · development build · RN 0.81.4

LEAKS (1)
  L1  TimerScreen            timer                3.0 KB  (1.0 KB/visit)  3/3 visits — grows every visit
      where    App > TimerScreen
      culprit  src/TimerScreen.tsx:12 — setInterval callback is still scheduled (never cleared)
      path     fn src/TimerScreen.tsx:12 → TimerScreen
      id       timer:TimerScreen@src/TimerScreen.tsx:12
```

### 앱 멈춤 {#pauses-the-app-3}

힙 스냅샷: 힙에 따라 약 1–5초. Android 디버그 빌드: 여기에 약 1–1.5초의 힙 덤프가 더해집니다(`--no-native`로 건너뜁니다).

### 지원 {#support-3}

| iOS 시뮬레이터 | Android 에뮬레이터 | 실기기 | Expo Go | 릴리스 빌드 |
|---|---|---|---|---|
| 예 | 예. 네이티브 뷰: 디버그 빌드 | 테스트 안 함 | 예, Android 네이티브 뷰 제외 | 아니요 |

### 참고 {#notes-3}

<details><summary>왜 테스트 인스턴스를 쓰나요?</summary>

힙 스냅샷은 앱의 JS 스레드를 몇 초 동안 막고, 검사는 leaktrail이 붙은 뒤로 닫힌 것을 모두 판단합니다. 누군가 작업 중인 세션이 아니라, 이 목적으로 직접 또는 테스트가 조작한 앱에서 실행하세요.

</details>

## `leaktrail run` {#leaktrail-run}

테스트 인스턴스에서 흐름(flow)을 N번 실행한 뒤 검사합니다.

### 사용법 {#usage-4}

```sh
leaktrail run --flow flow.json [--visits 3] [--no-growth] [--no-native-heap] [--ios-classes]
```

### 옵션 {#options-4}

| 이름 | 타입 | 기본값 | 설명 |
|---|---|---|---|
| `--flow` | file | 필수 | 흐름 JSON 파일. [흐름 파일 형식](/ko/e2e/scripted-flows/#the-flow-file)을 참고하세요. |
| `--visits` | number | 흐름의 `visits`, 없으면 3 | 흐름의 `visit` 단계를 실행할 횟수. |
| `--no-growth` | flag | 꺼짐 | "방문마다 커짐" 검사와 앱 메모리 검사를 건너뜁니다. 이 검사는 방문 3번 이상일 때 실행됩니다. |
| `--no-native-heap` | flag | 꺼짐 | Android 디버그 빌드: 누가 네이티브 메모리를 붙잡고 있는지 기록하지 않습니다. |
| `--ios-classes` | flag | 꺼짐 | iOS 시뮬레이터: 전후의 클래스별 네이티브 객체. 스캔마다 약 10초가 더해집니다. |
| `--stacks` | flag | 꺼짐 | 첫 방문부터 누수 객체가 만들어진 위치도 기록합니다. 실행하는 동안 앱의 메모리 할당이 느려집니다. [보고서 JSON](/ko/reference/report-json/)을 보세요. |
| `--toast` | flag | 꺼짐 | 실행에서 누수가 나오면 앱 화면에 한 줄을 띄웁니다. [앱 안 알림](/ko/guides/dashboard/#in-app-notice)을 보세요. |
| `--json` | file | 파일을 주지 않으면 `leaktrail-report.json` | 리포트를 JSON으로도 씁니다. |
| `--html` | 파일 | 파일을 안 주면 `leaktrail-report.html` | 대시보드를 HTML 파일 하나로도 씁니다. [`leaktrail html`](#leaktrail-html)을 보세요. |
| `--fail-on-new` | flag | 꺼짐 | `check`와 같습니다. |
| `--baseline` | file | — | `check`와 같습니다. |
| `--no-native` | flag | 꺼짐 | `check`와 같습니다. |
| `--keep-dump` | file | — | `check`와 같습니다. |
| `--settle` | ms | `3000` | `check`와 같습니다. (`--help`에 없음) |
| `--keep-snapshot` | file | — | `check`와 같습니다. (`--help`에 없음) |
| `--root` | folder | 현재 폴더 | `check`와 같습니다. (`--help`에 없음) |
| `--port` | number | `8081` | Metro 포트. |
| `--udid` | string | — | 구분할 수 없을 때 앱 메모리와 `--ios-classes`에 쓸 iOS 시뮬레이터. 앱도 고릅니다. |
| `--device`, `--serial` | string | — | 여러 앱이 Metro를 함께 쓸 때 어느 앱인지. |

### 출력 {#output-4}

`check`와 같은 리포트. 방문 3번 이상이면 `GROWS EVERY VISIT`, `APP MEMORY`, 그리고 `NATIVE MEMORY OWNERS`(Android) 또는 `NATIVE OBJECTS BY CLASS`(`--ios-classes`)가 더해집니다.

종료 코드: `check`와 같습니다. 흐름 파일이 없을 때도 2.

### 예시 {#example-4}

```sh
leaktrail run --flow flows/timer.json --visits 5 --json report.json
```

### 앱 멈춤 {#pauses-the-app-4}

힙 스냅샷(힙에 따라 약 1–5초). 방문 3번 이상이면: 방문마다 GC 한 번, 첫 방문 후 힙 스냅샷 한 번이 더 있습니다(작은 힙에서 약 1초).

### 지원 {#support-4}

| iOS 시뮬레이터 | Android 에뮬레이터 | 실기기 | Expo Go | 릴리스 빌드 |
|---|---|---|---|---|
| 예 | 예. 네이티브 뷰와 네이티브 메모리 소유자: 디버그 빌드, 소유자는 Android 10+ 필요 | 테스트 안 함 | 예, Android 네이티브 뷰와 네이티브 메모리 소유자 제외 | 아니요 |

### 참고 {#notes-4}

<details><summary>왜 흐름에는 앱을 조작할 자체 방법이 필요한가요?</summary>

각 단계의 `eval`은 디버거를 통해 앱 안에서 실행하는 JavaScript입니다. 앱에는 화면을 열고 떠나기 위해 호출할 수 있는 함수가 필요합니다. 그런 함수가 없다면 E2E 러너와 함께 [`leaktrail e2e`](#leaktrail-e2e)를 쓰세요.

</details>

앱 메모리: Android에서는 `dumpsys meminfo`, iOS 시뮬레이터에서는 `footprint`.

## `leaktrail growth` {#leaktrail-growth}

방문마다 커지는 메모리를 찾습니다. 첫 스냅샷을 찍고, 사용자가 화면을 열고 닫은 뒤 Enter를 누르면, 두 번째 스냅샷을 찍습니다.

### 사용법 {#usage-5}

```sh
leaktrail growth [--visits N] [--json out.json] [--no-native-heap] [--ios-classes]
```

### 옵션 {#options-5}

| 이름 | 타입 | 기본값 | 설명 |
|---|---|---|---|
| `--visits` | number | Enter를 누른 뒤 묻습니다 | 화면을 열고 닫은 횟수. |
| `--json` | file | 파일을 주지 않으면 `leaktrail-growth.json` | 결과를 JSON으로도 씁니다(메모리 원시 측정값 제외). |
| `--no-native-heap` | flag | 꺼짐 | Android 디버그 빌드: 네이티브 메모리 소유자를 기록하지 않습니다. |
| `--ios-classes` | flag | 꺼짐 | iOS 시뮬레이터: 클래스별 네이티브 객체. 스캔마다 8–15초 걸립니다. |
| `--port` | number | `8081` | Metro 포트. |
| `--udid` | string | — | 구분할 수 없을 때 앱 메모리에 쓸 iOS 시뮬레이터. 앱도 고릅니다. |
| `--device`, `--serial` | string | — | 여러 앱이 Metro를 함께 쓸 때 어느 앱인지. |

### 출력 {#output-5}

`GROWS EVERY VISIT`, 그다음 `APP MEMORY`(측정값 두 개, rough로 표시), 그리고 실행했다면 `NATIVE MEMORY OWNERS` 또는 `NATIVE OBJECTS BY CLASS`.

종료 코드: 0, leaktrail이 실패하면 2. 예를 들어 두 스냅샷 사이에 앱을 다시 불러온 경우입니다.

### 예시 {#example-5}

```sh
$ leaktrail growth --visits 3
leaktrail growth: open the screen once before this (caches fill on the first visit). Taking the first snapshot…
leaktrail growth: first snapshot taken (1.1 s).
Open and close the screen you suspect 3 or more times, then press Enter (do not reload the app).
```

### 앱 멈춤 {#pauses-the-app-5}

시작과 끝에 한 번씩, 힙 스냅샷 두 번. 작은 힙에서는 각각 약 1초, 큰 힙에서는 더 걸립니다. Android의 기록과 `--ios-classes` 스캔은 시간을 늘리지만 앱은 계속 실행됩니다.

### 지원 {#support-5}

| iOS 시뮬레이터 | Android 에뮬레이터 | 실기기 | Expo Go | 릴리스 빌드 |
|---|---|---|---|---|
| 예 | 예. 네이티브 메모리 소유자: 디버그 빌드, Android 10+ | 테스트 안 함 | 예, 네이티브 메모리 소유자 제외 | 아니요 |

### 참고 {#notes-5}

- 터미널에서 Enter를 읽으므로 CI에는 맞지 않습니다. CI에서는 [`run`](#leaktrail-run)이나 MCP 커짐 도구를 쓰세요.
- 시작하기 전에 화면을 한 번 여세요. 첫 방문에서 캐시가 채워집니다.
- [커짐과 앱 메모리](/ko/guides/growth-and-app-memory/)를 참고하세요.

## `leaktrail e2e` {#leaktrail-e2e}

leaktrail이 감시하는 상태로 E2E 명령을 실행한 뒤 판단합니다.

### 사용법 {#usage-6}

```sh
leaktrail e2e [options] -- <E2E command>
```

### 옵션 {#options-6}

| 이름 | 타입 | 기본값 | 설명 |
|---|---|---|---|
| `--visits` | number | — | 방문당 수치를 내기 위한 방문 수. |
| `--ctl-port` | number | `4420` | 테스트 안 검사를 위한 제어 엔드포인트. 러너는 이를 `LEAKTRAIL_URL`로 받습니다. |
| `--no-final-check` | flag | 꺼짐 | 명령이 끝난 뒤 검사하지 않습니다. |
| `--json` | file | 파일을 주지 않으면 `leaktrail-report.json` | 리포트를 씁니다. 검사가 하나면 객체, 여러 개면 배열입니다. |
| `--html` | 파일 | 파일을 안 주면 `leaktrail-report.html` | 대시보드를 HTML 파일 하나로도 씁니다. [`leaktrail html`](#leaktrail-html)을 보세요. |
| `--stacks` | flag | 꺼짐 | 실행하는 동안 객체가 만들어진 위치를 기록합니다. 앱의 메모리 할당이 느려집니다. |
| `--toast` | flag | 꺼짐 | 검사에서 누수가 나오면 앱 화면에 한 줄을 띄웁니다. [앱 안 알림](/ko/guides/dashboard/#in-app-notice)을 보세요. |
| `--fail-on-new` | flag | 꺼짐 | `check`와 같습니다. |
| `--baseline` | file | — | `check`와 같습니다. |
| `--no-native` | flag | 꺼짐 | `check`와 같습니다. |
| `--ui-port` | number | `4410` | 대시보드 포트. |
| `--no-open` | flag | 꺼짐 | 브라우저를 열지 않습니다. `CI`가 설정되어 있을 때도 열지 않습니다. |
| `--no-ui` | flag | 꺼짐 | 대시보드를 띄우지 않습니다. |
| `--settle` | ms | `3000` | `check`와 같습니다. (`--help`에 없음) |
| `--root` | folder | 현재 폴더 | `check`와 같습니다. (`--help`에 없음) |
| `--port` | number | `8081` | Metro 포트. |
| `--device`, `--serial`, `--udid` | string | — | 여러 앱이 Metro를 함께 쓸 때 어느 앱인지. |

### 출력 {#output-6}

stderr에 `[leaktrail]`로 시작하는 줄: 대시보드 URL, 제어 엔드포인트, 그다음 각 검사의 리포트. 러너 자체의 출력은 그대로 전달됩니다.

제어 엔드포인트에는 `POST /check`(본문 `{ "name", "visits" }`, 둘 다 선택), `POST /reset`(본문 `{ "name" }`), `GET /status`가 있습니다.

종료 코드: 러너가 실패하면 러너의 종료 코드(시작할 수 없었으면 `127`). 그렇지 않으면 누수가 발견됐을 때(`--fail-on-new`이면 새 누수) 1, 아니면 0.

### 예시 {#example-6}

```sh
leaktrail e2e --visits 3 --json leaktrail-report.json -- maestro test flows/
```

### 앱 멈춤 {#pauses-the-app-6}

실행 중에는 멈추지 않습니다. 검사할 때마다 [`check`](#leaktrail-check)처럼 멈춥니다: 힙 스냅샷, 약 1–5초.

### 지원 {#support-6}

| iOS 시뮬레이터 | Android 에뮬레이터 | 실기기 | Expo Go | 릴리스 빌드 |
|---|---|---|---|---|
| 예 | 예. 네이티브 뷰: 디버그 빌드 | 테스트 안 함 | 예, Android 네이티브 뷰 제외 | 아니요 |

### 참고 {#notes-6}

<details><summary>왜 테스트 안에서 검사를 호출하나요?</summary>

마지막 검사에는 앱이 아직 실행 중이어야 합니다. 많은 러너가 끝날 때 앱을 닫기 때문에, 마지막 검사는 판단할 것을 찾지 못합니다. 러너가 앱을 닫기 전에 테스트에서 `POST $LEAKTRAIL_URL/check`를 호출하세요. [E2E 테스트와 CI](/ko/e2e/overview/)를 참고하세요.

</details>

## `leaktrail native` {#leaktrail-native}

iOS 시뮬레이터: React Native가 삭제했지만 네이티브 코드의 무언가가 아직 붙잡고 있는 네이티브 뷰.

### 사용법 {#usage-7}

```sh
leaktrail native [--launch] [--bundle id]
```

### 옵션 {#options-7}

| 이름 | 타입 | 기본값 | 설명 |
|---|---|---|---|
| `--launch` | flag | 꺼짐 | 네이티브 라이브러리를 불러온 상태로 앱을 다시 실행합니다. |
| `--bundle` | string | `host.exp.Exponent`(Expo Go) | 앱의 번들 id. |
| `--udid` | string | 부팅된 시뮬레이터 | 시뮬레이터가 여러 대 부팅되어 있을 때 필요합니다. |
| `--port` | number | `8081` | `--launch` 후 Expo Go URL에 쓰는 Metro 포트. |
| `--url` | URL | Expo Go면 `exp://127.0.0.1:<port>` | `--launch` 후 열 URL. (`--help`에 없음) |
| `--json` | flag | 꺼짐 | 리포트를 JSON으로 출력합니다. (`--help`에 없음) |

### 출력 {#output-7}

`--launch`를 주면: 네이티브 계층과 함께 앱을 실행했다는 한 줄.

`--launch`가 없으면: 라이브러리의 마지막 보고. 삭제된 뷰, 재사용을 위해 풀에 들어간 뷰, 해제된 뷰, 아직 해제되지 않은 뷰를 나열하고, 그다음 의심 항목마다 클래스, `testID`, `nativeID`, 개수, 경과 시간을 보여 줍니다. 앱이 라이브러리와 함께 실행되지 않았으면 "not watching"이라고 나옵니다.

종료 코드: `--launch`가 없을 때, 네이티브 의심 항목이 발견되면 1, 아니면 0. leaktrail이 실패하면 2. 예를 들어 부팅된 시뮬레이터가 없는 경우입니다.

### 예시 {#example-7}

```sh
leaktrail native --launch --bundle com.example.app
leaktrail native
```

### 앱 멈춤 {#pauses-the-app-7}

멈추지 않습니다. `--launch`는 앱을 재시작합니다.

### 지원 {#support-7}

| iOS 시뮬레이터 | Android 에뮬레이터 | 실기기 | Expo Go | 릴리스 빌드 |
|---|---|---|---|---|
| 예 | 아니요 | 아니요(시뮬레이터 필요) | 예 | 테스트 안 함 |

### 참고 {#notes-7}

<details><summary>왜 iOS 시뮬레이터만 되나요?</summary>

라이브러리는 시뮬레이터용 dylib이며, 실행할 때 `simctl`로 `DYLD_INSERT_LIBRARIES`를 통해 불러옵니다. 프로젝트에는 아무것도 추가되지 않습니다. 실제 iPhone은 이 방식으로 불러올 수 없습니다. Android에서는 Confirm과 [`check`](#leaktrail-check) 때 받는 힙 덤프에서 네이티브 뷰를 찾습니다.

</details>

dylib을 먼저 빌드해야 합니다. [네이티브 메모리](/ko/guides/native-memory/#ios-simulator)를 참고하세요.

## `leaktrail ignore` {#leaktrail-ignore}

누수를 받아들여 더 이상 보고하지 않게 합니다.

### 사용법 {#usage-8}

```sh
leaktrail ignore <signature> --reason "..."
```

### 옵션 {#options-8}

| 이름 | 타입 | 기본값 | 설명 |
|---|---|---|---|
| `<signature>` | string | — | 누수 시그니처. 예: `timer:Clock@src/Clock.tsx:12`. |
| `--reason` | string | 필수 | 누수를 받아들이는 이유. |
| `--component` | string | — | 시그니처 대신 씁니다: 이 컴포넌트의 누수를 모두 받아들입니다. (`--help`에 없음) |
| `--root` | folder | 현재 폴더 | `leaktrail.config.json`을 찾을 위치. (`--help`에 없음) |

### 출력 {#output-8}

`added to <file> (N entries)`. 같은 시그니처나 컴포넌트는 두 번 추가하지 않습니다.

종료 코드: 0, 이유가 없거나 시그니처와 컴포넌트가 모두 없으면 2.

### 예시 {#example-8}

```sh
leaktrail ignore "timer:Clock@src/Clock.tsx:12" --reason "app-wide ticker, by design"
```

### 앱 멈춤 {#pauses-the-app-8}

—

### 지원 {#support-8}

—

### 참고 {#notes-8}

루트 폴더와 그 상위 폴더에서 `leaktrail.config.json`을 찾습니다. 없으면 루트 폴더에 만듭니다. 팀이 같이 쓰도록 커밋하세요. [누수 받아들이기](/ko/guides/accepting-leaks/)를 참고하세요.

## `leaktrail mcp` {#leaktrail-mcp}

stdio로 MCP 서버를 시작합니다.

### 사용법 {#usage-9}

```sh
leaktrail mcp
```

### 출력 {#output-9}

stderr에 `leaktrail MCP server <version> on stdio`, 그다음 stdout에 줄 단위로 구분한 JSON-RPC 2.0. stdin이 닫히면 종료합니다.

### 예시 {#example-9}

```json
{ "mcpServers": { "leaktrail": { "command": "npx", "args": ["leaktrail", "mcp"] } } }
```

### 앱 멈춤 {#pauses-the-app-9}

—

### 지원 {#support-9}

—

### 참고 {#notes-9}

도구는 호출될 때 앱에 붙습니다. `LEAKTRAIL_METRO_PORT` 환경 변수가 도구의 기본 Metro 포트를 정합니다. [MCP 도구](/ko/reference/mcp-tools/)를 참고하세요.

## `leaktrail init` {#leaktrail-init}

에이전트 스킬을 쓰고 프로젝트에 MCP 서버를 등록합니다.

### 사용법 {#usage-10}

```sh
leaktrail init [--root <folder>]
```

### 옵션 {#options-9}

| 이름 | 타입 | 기본값 | 설명 |
|---|---|---|---|
| `--root` | folder | 현재 폴더 | 파일을 쓸 프로젝트. |

### 출력 {#output-10}

파일마다 한 줄씩: `.claude/skills/leaktrail/SKILL.md`, `.agents/skills/leaktrail/SKILL.md`, `.mcp.json`, 그다음 다음 단계 안내.

종료 코드: 0, leaktrail이 실패하면 2.

### 예시 {#example-10}

```sh
cd my-app && leaktrail init
```

### 앱 멈춤 {#pauses-the-app-10}

—

### 지원 {#support-10}

—

### 참고 {#notes-10}

두 `SKILL.md` 파일은 매번 덮어씁니다. `.mcp.json`은 아직 `leaktrail` 서버가 없을 때만 바꿉니다. 앱 코드에는 아무것도 추가하지 않습니다. [에이전트와 MCP](/ko/guides/agents-mcp/)를 참고하세요.

## `leaktrail html` {#leaktrail-html}

`check`, `run`, `e2e`가 `--json`으로 쓴 보고서를 대시보드 HTML 파일 하나로 만듭니다. `check`, `run`, `e2e`는 `--html`로 바로 쓸 수도 있습니다.

### 사용법 {#usage-11}

```sh
leaktrail html <report.json> [--out report.html]
```

### 옵션 {#options-10}

| 이름 | 종류 | 기본값 | 설명 |
|---|---|---|---|
| `--out` | 파일 | 보고서 이름에 `.html` | 파일을 쓸 위치. |

### 출력 {#output-11}

쓴 파일의 경로. 파일은 실시간 대시보드와 같은 페이지이고 보고서가 그 안에 들어 있습니다. 디스크에서 바로 열리고, 네트워크도 실행 중인 leaktrail도 필요 없어서 CI 결과물로 보관할 수 있습니다. 페이지 이름이 Live 대신 **Report**이고, 사이드바 아래에 저장한 시각이 나옵니다. 앱에 무언가를 요청하는 버튼(Check now, Confirm, Auto check, Ignore)은 보이지 않습니다.

종료 코드: 0, leaktrail이 실패하면 2.

### 예시 {#example-11}

```sh
$ leaktrail check --json r.json
$ leaktrail html r.json
r.html
```

### 앱 멈춤 {#pauses-the-app-11}

안 멈춤. 파일만 읽습니다.

### 지원 {#support-11}

—

### 참고 {#notes-11}

`leaktrail ui`(또는 `leaktrail e2e`)가 실행 중일 때는 대시보드 주소 뒤에 `/report.html`을 붙이면 세션 전체를 같은 방식으로 받습니다. 예: `http://127.0.0.1:4410/report.html?download`. 파일 안의 시각은 저장한 때 그대로 보입니다.

## 종료 코드 {#exit-codes}

| 코드 | 언제 |
|---|---|
| `0` | 성공. 누수 없음(또는 새 누수 없음). |
| `1` | `check`, `run`, `e2e`: 누수 발견(`--fail-on-new`이면 새 누수 발견). `native`: 네이티브 의심 항목 발견. |
| `2` | leaktrail 실패(오류는 `leaktrail: <message>`로 출력), 알 수 없는 명령, 또는 `watch`가 앱 여러 개를 찾았는데 하나도 고르지 않음. |
| 그 밖 | `e2e`: 러너가 실패했을 때 러너 자체의 종료 코드. 시작할 수 없었으면 `127`. |
