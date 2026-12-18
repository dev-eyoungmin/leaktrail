---
title: 라이브 대시보드
description: 브라우저 대시보드가 보여 주는 것, 자동 검사의 동작 방식, Confirm의 멈춤 시간 추정 방식입니다.
sidebar:
  order: 1
---

대시보드는 로컬 웹 페이지입니다. 실행 중인 앱에서 leaktrail이 보는 것을 실시간으로 보여 줍니다.

## 열기 {#open-it}

```sh
leaktrail                 # same as: leaktrail ui
leaktrail ui --ui-port 4410 --port 8081
leaktrail --no-open       # do not open the browser; the terminal shows the address
```

- 페이지는 기본으로 `http://127.0.0.1:4410`에서 열립니다(`--ui-port`로 바꿉니다).
- [터미널 UI](/ko/guides/terminal/)는 같은 터미널에서 실행되며 같은 이벤트를 따라갑니다. 거기서 `o`를 누르면 페이지가 열립니다.
- `leaktrail e2e`는 테스트 실행 중에 같은 대시보드를 띄웁니다. [E2E 테스트와 CI](/ko/e2e/overview/)를 참고하세요.

앱 화면에는 아무것도 그리지 않습니다. 페이지는 내 컴퓨터의 leaktrail하고만 통신합니다.

### `expo start`에서 열기 {#from-expo-start}

Expo 앱(SDK 58에서 시험)에서는 leaktrail을 개발 의존성으로 추가합니다.

```sh
npm i -D leaktrail
```

그다음 `expo start`에서 `shift+m`을 누르고 `leaktrail`을 고릅니다.

- **Open the leaktrail dashboard**: 이 Metro의 대시보드를 시작하거나, 이미 실행 중이면 그 주소를 알려 줍니다. `expo start`가 끝나면 같이 끝납니다.
- **leaktrail: leak suspects so far**: GC 뒤에도 남아 있는 닫힌 컴포넌트를 나열합니다. 앱을 멈추지 않습니다. 판정은 대시보드의 Check now로 하세요.

두 명령은 Expo의 MCP 서버를 통해 에이전트에도 제공됩니다. 앱에는 아무것도 추가되지 않습니다. 패키지는 Expo CLI만 읽는 `devtools` 모듈만 선언하므로 iOS·Android 빌드는 바뀌지 않습니다. Expo는 명령을 10초 뒤에 멈춥니다. Metro 하나에 앱이 여러 개면 suspects 명령은 대시보드를 쓰라고 안내합니다.

## 사이드바 {#the-sidebar}

| 항목 | 보여 주는 것 |
|---|---|
| 앱 상자(또는 **Devices** 목록) | 붙은 앱: 앱 id, 기기, OS. 앱이 여러 개면 기기 목록이 나옵니다. [여러 기기](/ko/guides/several-devices/)를 참고하세요. |
| **Live** | 메인 페이지. 아래에서 설명합니다. |
| **Timeline** | 이번 세션에서 일어난 모든 일을 순서대로 보여 줍니다. 화면 닫힘, GC, 검사, 누수. `leaktrail e2e` 중에는 이름이 **E2E run**입니다. |
| **Leaks** | 마지막 Confirm에서 확인된 누수. |
| **Suspects** | 아직 붙잡혀 있는 닫힌 컴포넌트. |
| **Still working** | 닫힌 뒤에도 계속 동작하는 화면(타이머, `setState`). |
| **Native views** | React Native가 삭제했지만 무언가가 아직 붙잡고 있는 네이티브 뷰. |
| **Ignore rules** | `leaktrail.config.json`에 있는, 팀이 받아들인 누수. |

## Live 페이지 {#the-live-page}

![Live 페이지: 닫힌 컴포넌트, GC, 의심 항목, 확인된 누수, 차트, 앱 메모리](../../../../assets/dashboard-live.png)

### 버튼 {#buttons}

| 버튼 | 하는 일 | 멈춤 |
|---|---|---|
| **Copy for agent** | 코딩 에이전트에 붙여 넣을 수 있는 텍스트 요약(누수, 의심 항목, 커짐)을 복사합니다. | 없음 |
| **Check now** | 앱에서 전체 GC를 한 번 돌리고 닫힌 컴포넌트를 지금 모두 판단합니다. | 수십 ms(JS 스레드) |
| **Confirm now** | 힙 스냅샷을 찍고 각 의심 항목을 누가 붙잡고 있는지 찾습니다. | 1–5초(JS 스레드), 힙 크기에 따라 다름 |

**App GCs**와 **Screen closes** 스위치는 차트에서 해당 표시를 보이거나 숨깁니다. **Auto check** 스위치는 [아래](#auto-check)에서 설명합니다.

버튼 아래의 비용 줄은 leaktrail이 지금 앱에 무엇을 하고 있는지 알려 줍니다. 자동 검사가 켜져 있는지, Confirm이 JS 스레드를 얼마나 오래 막는지입니다.

### 숫자 {#the-numbers}

| 숫자 | 의미 |
|---|---|
| **Closed** | 언마운트된 컴포넌트 수와 화면 수. |
| **Freed by GC** | 닫힌 컴포넌트 중 GC가 해제한 비율. |
| **Suspects** | 아직 붙잡혀 있는 닫힌 컴포넌트. GC 후에도 붙잡혀 있거나 여전히 `setState`를 받는 것입니다. |
| **Confirmed leaks** | 마지막 Confirm에서 나온 누수와 그 검사 시각. |
| **App paused by leaktrail** | leaktrail이 GC와 스냅샷으로 앱의 JS 스레드를 막은 총 시간. 앱 안에서 측정합니다(Android 네이티브 힙 덤프 포함). 검사를 실행하기 전에는 "Never so far"로 나옵니다. |

### GC 후에도 메모리에 남은 것(차트) {#still-in-memory-after-a-gc-chart}

차트는 시간에 따른 닫힌 컴포넌트를 보여 줍니다.

- **빨강**: 앱 말고는 이들이 아직 붙잡혀 있는 이유를 설명할 것이 없습니다. 이것이 의심 항목입니다.
- **회색**: React DevTools가 붙잡고 있습니다. 개발 빌드에서만 일어납니다. 앱의 문제가 아닙니다.
- **연한 색**: 닫혔지만 그 뒤로 GC가 돌지 않았습니다. 정상입니다. 대부분 앱의 다음 GC 때 사라집니다.

시간 범위를 고르거나 드래그해 구간을 선택할 수 있습니다. 오래 아무 일도 없던 구간은 접힙니다.

### 앱 메모리 {#app-memory}

앱 전체의 메모리를 10초마다 앱 바깥에서 읽습니다.

- Android: `dumpsys meminfo`(앱 전체, 네이티브 힙, 그래픽, 비트맵, Java 힙).
- iOS 시뮬레이터: `footprint`.

이를 위해 앱 안에서 실행되는 것은 없고, 앱을 멈추지도 않습니다. 작은 차트가 각 항목을 첫 측정값과 비교해 보여 주며, 화면 닫힘은 점선으로 나옵니다.

어떤 항목이 화면을 방문할 때마다 올라가면 **Goes up after every visit** 아래에 줄이 하나 생깁니다. JS 힙이 그대로라면 네이티브 코드나 그림이 원인일 가능성이 큽니다.

이는 관찰일 뿐 증거가 아닙니다. [커짐과 앱 메모리](/ko/guides/growth-and-app-memory/)를 참고하세요.

### 누수 의심 항목 {#leak-suspects}

아직 붙잡혀 있는 닫힌 컴포넌트마다 한 줄씩 나옵니다. 이름, 함께 닫힌 화면, 닫힌 개수, 아직 붙잡혀 있는 개수입니다.

- 의심 항목은 앱을 쓰는 동안 나오는 신호입니다. 증거가 아닙니다.
- React DevTools도 어떤 컴포넌트를 붙잡고 있다면 페이지가 그렇게 알려 줍니다. 둘을 구분할 수 있는 것은 Confirm뿐입니다.

### 검사와 누수 {#checks-and-leaks}

![확인된 누수: 타입, 개수, GC 루트에서 원인 위치 줄까지 누가 붙잡고 있는지](../../../../assets/dashboard-leak.png)

- **Checks**는 모든 Check now와 Confirm을 걸린 시간, 앱에서 leaktrail 자체가 든 비용과 함께 보여 줍니다.
- **Leaks**는 확인된 누수를 보여 줍니다. 각 누수를 열면 상세 페이지에 다음이 나옵니다.
  - 보유 경로(복사할 수 있습니다),
  - 원인 위치 `file:line`과 **How to fix** 아래의 힌트,
  - `--stacks`를 켰을 때 **made at**: 새는 객체가 만들어진 곳(내 코드 프레임 먼저, React 프레임은 접힘). 원인 줄과 같으면 짧은 한 줄,
  - 시그니처와 **Ignore…** 버튼,
  - 경로의 **Breakdown**과 **Release build** 필드: 릴리스 빌드도 같은 참조를 유지할지("kept (inferred)" 또는 "not checked"). 이는 컴파일 시점의 비교이며, 릴리스 빌드를 실행한 것이 아닙니다. [동작 방식](/ko/concepts/how-it-works/)을 참고하세요.
- 누수 아래에는 앱 누수가 **아닌** 것이 나옵니다. 개발 빌드에만 있는 참조, React DevTools만 붙잡고 있는 참조, 다음 렌더에서 해제되는 React 내부입니다.

### 방문마다 커짐 {#grows-every-visit}

닫힌 화면이 붙잡혀 있지 않은데도 커지는 메모리를 찾는 커짐 검사입니다.

1. 화면을 한 번 엽니다(첫 방문에서 캐시가 채워집니다).
2. **Start**를 누릅니다. leaktrail이 첫 힙 스냅샷을 찍습니다.
3. 화면을 3번 이상 열고 닫습니다.
4. **Check**를 누릅니다. **Visits**에 횟수를 입력하거나, leaktrail이 화면 닫힘을 셌다면 "auto"로 둡니다.

검사 결과는 검사 하나에 화면 하나씩 목록에 남습니다. 다음 화면은 **Check another screen**으로 검사합니다. 두 스냅샷 사이에 화면이 둘 이상 닫혔다면 방문당 수치가 섞였다고 페이지가 경고합니다.

Android 디버그 빌드에서는 카드에 **누가 네이티브 메모리를 붙잡고 있는지**도 나옵니다. iOS 시뮬레이터에서 `--ios-classes`를 쓰면 **클래스별 네이티브 객체**가 나옵니다. [네이티브 메모리](/ko/guides/native-memory/)를 참고하세요.

### 닫힌 뒤에도 동작하는 화면 {#closed-screens-still-working}

닫힌 뒤에도 일을 하는 화면입니다. 닫힌 뒤의 `setState` 호출, 방문할 때마다 새로 만들어지는 `setInterval` 타이머입니다. 메모리가 작아도 CPU와 배터리를 씁니다.

### 네이티브 뷰 {#native-views}

- **iOS 시뮬레이터:** React Native가 삭제했지만 무언가가 아직 붙잡고 있는 뷰. 앱을 `leaktrail native --launch`로 실행해야 합니다.
- **Android 디버그 빌드:** Confirm 때 받은 힙 덤프에서 찾습니다. 카드에는 **Pictures (bitmaps)** 항목도 있습니다. 삭제된 뷰나 static 필드가 붙잡고 있는 그림, 그려지는 크기보다 훨씬 크게 디코딩된 그림입니다. 크기는 추정입니다(너비 × 높이 × 4바이트).

[네이티브 메모리](/ko/guides/native-memory/)를 참고하세요.

### 무시 규칙 {#ignore-rules}

`leaktrail.config.json`의 항목들입니다. 추가하려면 누수를 열고 **Ignore…** 버튼을 누른 뒤 이유를 적으세요. 지우려면 파일에서 삭제하세요. [누수 받아들이기](/ko/guides/accepting-leaks/)를 참고하세요.

## 자동 검사 {#auto-check}

**Auto check**가 켜져 있으면, 대시보드는 다음 두 조건이 맞을 때 스스로 GC를 한 번 돌립니다.

- 판단을 기다리는 닫힌 컴포넌트가 있고,
- 아무도 앱을 쓰고 있지 않습니다. 1초 동안 React 커밋, JS 활동(스크롤, 터치), 애니메이션 프레임이 없는 상태입니다.

GC는 기다리는 것이 없는 순간에 앱의 JS 스레드를 수십 ms 막습니다. 화면은 계속 그려집니다.

- `leaktrail` / `leaktrail ui`에서는 기본으로 켜져 있습니다.
- Live 페이지의 스위치로 끄거나, `LEAKTRAIL_AUTO_CHECK=0`으로 시작하세요.
- `leaktrail e2e` 중에는 항상 꺼져 있습니다. E2E 모드는 테스트가 도는 동안 GC를 강제로 돌리지 않습니다.
- `leaktrail watch`는 GC를 강제로 돌리지 않습니다.

자동 검사가 켜져 있는데 앱이 바쁘면, 차트 카드에 기다리는 닫힌 컴포넌트 수가 나옵니다. 자동 검사가 꺼져 있으면 한가한 앱은 오랫동안 GC를 돌리지 않을 수 있습니다. 그럴 때는 **Check now**를 누르세요.

## 앱 안 알림 {#in-app-notice}

`--toast`를 켜면(`leaktrail ui --toast`, `run`·`e2e`도 같음) Confirm에서 누수가 나왔을 때 앱 화면에 몇 초 동안 한 줄이 뜹니다. 첫 누수의 이름·종류·`file:line`과 나머지 개수를 보여 줍니다. 기본은 꺼져 있습니다. 보고서에 알림을 띄웠는지, 못 띄웠다면 왜인지 적힙니다.

- **Android:** 시스템 토스트. 디버그 빌드와 Expo Go.
- **iOS 시뮬레이터:** 화면 아래의 작은 막대로, leaktrail의 시뮬레이터용 라이브러리가 그립니다. 먼저 [`leaktrail native --launch`](/ko/guides/native-memory/#ios-simulator)로 앱을 띄우세요. 터치를 가로채지 않습니다. 실제 iPhone에서는 안 됩니다.
- **운영 빌드에는 절대 나오지 않습니다.** leaktrail은 Metro 디버거로만 앱에 닿고, 릴리스 빌드에는 디버거가 없습니다. 알림을 띄우는 코드도 앱 안에서 `__DEV__`를 확인합니다. 프로젝트에 추가되는 것은 없습니다.

## Confirm의 멈춤 시간 추정 {#the-pause-estimate-on-confirm}

Confirm은 힙 스냅샷을 위해 앱의 JS 스레드를 막습니다. 시간은 힙이 클수록 늘어납니다. 누르기 전에 버튼과 비용 줄이 이 앱이 얼마나 멈출지 보여 줍니다.

1. **첫 Confirm 전:** 마지막 GC 후 남은 힙으로 추정합니다. leaktrail은 시뮬레이터/에뮬레이터에서 측정한 앱 두 개를 지나는 직선을 씁니다(약 21MB 힙에서 약 1–2초, 약 72MB 힙에서 약 4.5초). 코드로는 약 0.3초 + 힙 1MB당 0.059초입니다. 페이지에는 "estimated"로 표시됩니다.
2. **Confirm 후:** 이 앱의 마지막 Confirm에서 측정한 멈춤 시간.
3. **아직 힙 측정값이 없을 때:** "1–5 s depending on the heap size".

CLI(`leaktrail check`, `leaktrail run`)는 스냅샷 직전에 추정값을 출력합니다.

:::caution
추정은 시뮬레이터/에뮬레이터의 앱 두 개에서 나온 것입니다. 다른 앱과 실기기에서는 다를 수 있습니다. 첫 Confirm 후에는 측정된 수치를 믿으세요.
:::

Android 디버그 빌드는 Confirm 때 네이티브 힙 덤프 때문에도 멈춥니다(README: 약 1–1.5초). [비용](/ko/concepts/cost/)을 참고하세요.
