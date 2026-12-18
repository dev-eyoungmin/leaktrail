---
title: 누수 받아들이기
description: 의도한 누수를 이유와 함께 leaktrail.config.json에 표시하고, 그 파일을 팀과 공유합니다.
sidebar:
  order: 8
---

어떤 객체는 원래 메모리에 남아 있어야 합니다. 앱 전체에서 쓰는 캐시, 싱글턴 화면, 앱이 켜져 있는 내내 도는 티커가 그렇습니다. 이런 누수는 이유를 적어 **받아들일** 수 있습니다. 그러면 leaktrail은 그것을 더 이상 누수로 보고하지 않고 **ignored**(무시됨)로 표시합니다.

## 시그니처 {#signatures}

모든 누수에는 **시그니처**가 있습니다.

```
type:Component@file:line
```

예를 들면 다음과 같습니다.

```
timer:TimerScreen@src/TimerScreen.tsx:12
subscription:Feed@src/feed/cache.ts:18
```

- `type`은 [누수 유형](/ko/reference/leak-types/)입니다.
- `Component`는 해제되었어야 하는 컴포넌트입니다.
- `file:line`은 소스 맵에서 얻은 원인 위치입니다. 전역 변수라면 파일은 `(global)`이고 줄 번호는 없습니다.

시그니처는 실행, 컴퓨터, 누수 id(`L1`, `L2`, …)와 관계없이 같습니다. 원인 위치의 줄이 옮겨지면 바뀝니다.

시그니처는 다음 위치에서 찾을 수 있습니다.

- 텍스트 보고서의 `id` 줄
- 대시보드의 누수 페이지
- JSON 보고서의 `leaks[].signature`
- MCP 도구의 응답

## 누수 받아들이기 {#accept-a-leak}

### 명령줄에서 {#from-the-command-line}

```sh
leaktrail ignore "subscription:Feed@src/feed/cache.ts:18" --reason "feed cache is kept on purpose"
```

- `--reason`은 필수입니다. 빠지면 `give the reason this leak is accepted`가 출력됩니다.
- 시그니처 대신 컴포넌트 하나의 모든 누수를 받아들일 수도 있습니다. `leaktrail ignore --component Feed --reason "..."`
- `--root <folder>`로 파일을 찾을 위치를 정합니다.

### 대시보드에서 {#from-the-dashboard}

누수를 열고 **Ignore…** 버튼을 누릅니다. 의도한 이유를 입력합니다. 내용은 `leaktrail.config.json`에 저장되고, 다음 검사부터 제외됩니다.

### 에이전트에서 {#from-an-agent}

MCP 도구 `leaktrail_ignore`는 `signature`와 `reason`을 받습니다. 이 도구는 **사람**이 받아들이기로 결정한 누수를 그 사람의 이유와 함께 기록하기 위한 것입니다. 에이전트가 검사를 통과시키려고 이 도구를 쓰면 안 됩니다.

## 파일 {#the-file}

```json
{
  "ignore": [
    { "signature": "subscription:Feed@src/feed/cache.ts:18", "reason": "feed cache is kept on purpose" },
    { "component": "AppTicker", "reason": "app-wide ticker, by design" }
  ]
}
```

각 항목에는 다음 필드가 있습니다.

| 필드 | 의미 |
|---|---|
| `signature` | 정확히 이 시그니처를 가진 누수를 받아들입니다. |
| `component` | 또는 정확히 이 이름을 가진 컴포넌트의 모든 누수를 받아들입니다. |
| `reason` | 받아들이는 이유입니다. |

### leaktrail이 파일을 찾는 위치 {#where-leaktrail-looks-for-it}

leaktrail은 프로젝트 폴더(현재 폴더 또는 `--root`)에서 `leaktrail.config.json`을 찾고, 이어서 상위 폴더를 하나씩 맨 위까지 찾습니다. 파일이 없으면 `leaktrail ignore`가 프로젝트 폴더에 새로 만듭니다.

### 팀과 공유하기 {#share-it-with-the-team}

`leaktrail.config.json`을 저장소에 커밋하세요. 그러면 모든 사람과 CI가 같은 규칙을 씁니다.

규칙을 없애려면 파일에서 해당 항목을 지웁니다.

## 무시된 누수가 보고되는 방식 {#how-ignored-leaks-are-reported}

무시된 누수는 누수 목록에서 빠집니다.

- 텍스트 보고서는 `IGNORED (N, leaktrail.config.json)` 아래에 이유와 함께 보여 줍니다.
- JSON 보고서는 `ignored`에 나열하고, `configFile`에 사용한 파일을 적습니다.
- 종료 코드에는 반영되지 않습니다.

## 무시 규칙과 기준선 중 무엇을 쓸까 {#ignore-rules-or-baselines}

| | 무시 규칙 | 기준선 |
|---|---|---|
| 목적 | 의도한 누수 | 아직 고치지 않은 알려진 누수 |
| 이유 기록 | 있음 | 없음 |
| 보고서 표시 | "ignored"로 표시 | 누수로 표시하지만 새 누수로 세지 않음 |
| 사용하는 곳 | 모든 명령 | `--fail-on-new --baseline` |

[기준선](/ko/e2e/overview/#baselines)을 참고하세요.
