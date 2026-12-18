---
title: 리포트 JSON
description: JSON 리포트의 구조입니다. `check --json`, `run --json`, `e2e --json`이 이 리포트를 씁니다.
sidebar:
  order: 2
---

`leaktrail check --json out.json`은 전체 리포트를 JSON으로 씁니다. `leaktrail run --json`도 같은 구조로 씁니다. `leaktrail e2e --json`은 검사가 한 번 실행됐으면 리포트 하나를, 여러 번 실행됐으면 리포트의 **배열**을 씁니다.

리포트에는 `"schemaVersion": 1`이 있습니다. leaktrail은 초기 릴리스(0.1.0)이므로 구조는 아직 바뀔 수 있습니다.

:::note
이 페이지는 현재 코드가 만드는 필드를 나열합니다(`packages/cli/src/lib/analyze.ts`, `core.ts`, `growth.ts`, `memory.ts`, `native-heap.ts`). leaktrail 자체 디버깅에만 쓰는 필드는 뺐습니다.
:::

## 짧은 예시 {#a-short-example}

아래 값은 줄인 것입니다. README의 예시 누수를 따릅니다. `stats`의 숫자는 예시를 위해 지어낸 것이고, `path` 단계는 앱에 따라 다릅니다.

```json
{
  "schemaVersion": 1,
  "leaks": [
    {
      "id": "L1",
      "held": "several",
      "heldOnScreen": 3,
      "closed": 3,
      "screen": "TimerScreen",
      "screens": [{ "screen": "TimerScreen", "held": 3, "closed": 3 }],
      "type": "timer",
      "component": "TimerScreen",
      "componentPath": "App > TimerScreen",
      "instances": 3,
      "visits": 3,
      "grows": true,
      "retainedBytes": 3072,
      "bytesPerVisit": 1024,
      "culprit": {
        "file": "src/TimerScreen.tsx",
        "line": 12,
        "what": "setInterval callback is still scheduled (never cleared)"
      },
      "signature": "timer:TimerScreen@src/TimerScreen.tsx:12",
      "path": [
        { "kind": "closure", "file": "src/TimerScreen.tsx", "line": 12 },
        { "name": "FiberNode" }
      ],
      "hint": "Clear the interval in the effect cleanup (return () => clearInterval(id))."
    }
  ],
  "notLeaks": { "keptByDevTools": [], "reactTransient": [], "devBuildOnly": [], "heldByWorklets": [] },
  "stats": { "snapshotBytes": 48234496, "analyzeMs": 1830, "heapBytes": 22020096, "appPause": { "maxBlockMs": 1450, "blockedMs": 1480 } },
  "flow": { "name": "timer screen", "visits": 3, "visitsKnown": true },
  "ignored": [],
  "configFile": null,
  "app": {
    "platform": "ios",
    "os": "iOS 26.2",
    "reactNative": "0.83.0",
    "device": "iPhone 17",
    "appId": "com.example.app",
    "app": "development build",
    "target": "simulator",
    "label": "iPhone 17 · iOS 26.2 · simulator · development build · RN 0.83.0"
  }
}
```

## 최상위 {#top-level}

| 필드 | 타입 | 의미 |
|---|---|---|
| `schemaVersion` | number | `1`. |
| `leaks` | array | [무시 규칙](/ko/guides/accepting-leaks/)을 적용한 뒤의 확인된 누수. [Leak](#leak)을 참고하세요. |
| `notLeaks` | object | 아직 메모리에 있지만 앱 누수가 아닌 닫힌 컴포넌트. [notLeaks](#notleaks)를 참고하세요. |
| `stats` | object | 이번 검사의 크기와 시간. [stats](#stats)를 참고하세요. |
| `flow` | object | `name`(흐름의 이름, 또는 `"check"`), `visits`, `visitsKnown`(흐름도 `--visits`도 주지 않았으면 false). |
| `stacks` | object | `--stacks`일 때만: `recorded`(스택이 있는 누수 수), `of`(전체 누수 수), `since`(기록을 시작한 때). |
| `ignored` | array | `leaktrail.config.json` 때문에 빠진 누수. 각 항목: `id`, `signature`, `component`, `type`, `reason`. |
| `configFile` | string or null | 사용한 `leaktrail.config.json`의 경로, 또는 null. |
| `app` | object | 붙은 앱. [app](#app)을 참고하세요. |
| `growth` | object | 방문 3번 이상의 흐름(`run`)에서만 있습니다. 방문마다 커지는 것. [growth](#growth)를 참고하세요. |
| `memory` | object | 방문 3번 이상의 흐름에서, 앱의 메모리를 읽을 수 있을 때만 있습니다. [memory](#memory)를 참고하세요. |
| `nativeHeap` | object | 방문 3번 이상의 흐름에서만 있습니다. 누가 네이티브 메모리를 붙잡고 있는지. [nativeHeap](#nativeheap)을 참고하세요. |
| `native` | object or null | Android: 힙 덤프에서 찾은 네이티브 뷰, 또는 `{ "platform": "android", "skipped": "<reason>" }`. iOS에서는 null. |

## Leak {#leak}

| 필드 | 타입 | 의미 |
|---|---|---|
| `id` | string | 이 리포트 안에서만 쓰는 `L1`, `L2`, …. 실행이 바뀌면 달라집니다. |
| `type` | string | `timer`, `subscription`, `event-listener`, `global-reference`, `navigation`, `animation`, `library` 또는 `unknown`. [누수 유형](/ko/reference/leak-types/)을 참고하세요. |
| `component` | string | 해제됐어야 하는 컴포넌트. |
| `componentPath` | string | React 트리에서의 위치를 ` > `로 이은 것. |
| `screen` | string or null | 함께 닫힌 화면(붙잡힌 인스턴스가 가장 많은 화면). |
| `screens` | array | 화면별: `screen`, `held`, `closed`. |
| `held` | string | `"several"`: 한 화면에서 닫힌 인스턴스가 둘 이상 붙잡혀 있습니다. `"latest-only"`: 두 번 이상 닫혔고 마지막 것만 붙잡혀 있습니다. `"single"`: 한 번 닫혔습니다. 쌓이는지는 알 수 없습니다. |
| `heldOnScreen` | number | 그 화면에서 붙잡힌 인스턴스 수. |
| `closed` | number | 그 화면에서 닫힌 인스턴스 수. |
| `instances` | number | 붙잡힌 인스턴스 전체 수. |
| `visits` | number | 이번 검사의 방문 수. |
| `grows` | boolean | `instances >= visits`이고 `visits > 1`이면 true. 방문마다 하나씩 더 붙잡힙니다. |
| `retainedBytes` | number | 누수의 참조가 사라지면 해제될 메모리(도미네이터 트리 기준). |
| `bytesPerVisit` | number | `retainedBytes / visits`를 반올림한 값. |
| `culprit` | object | [culprit](#culprit)을 참고하세요. |
| `signature` | string | `type:component@file:line`(줄이 없으면 `:line` 없이). 실행과 머신이 달라도 같습니다. |
| `path` | array | GC 루트에서 컴포넌트까지의 보유 경로. 각 단계에는 `kind`(`closure`, `bound`, `scope`, 또는 힙 노드 타입)가 있고, 알 수 있으면 `name`, `file`, `line`, `via`(엣지 이름), `module`도 있습니다. |
| `stack` | array | `--stacks`일 때만: 누수 객체가 만들어진 위치, 가장 안쪽 프레임부터. 각 프레임에는 `function`, `file`, `line`, `column`, `kind`(`app`, `lib`, `react`)가 있고 라이브러리면 `package`도 있습니다. |
| `hint` | string | 한 줄짜리 수정 힌트. |

### culprit {#culprit}

| 필드 | 타입 | 의미 |
|---|---|---|
| `file` | string | 원인 위치 파일. 프로젝트 루트 안에 있으면 루트 기준 상대 경로입니다. 전역 객체의 속성이면 `(global)`. |
| `line` | number or null | 소스 맵에서 얻은 줄. |
| `column` | number | 알 수 있으면 열. |
| `what` | string | 무슨 일이 있었는지 말로 쓴 것. 예: `event listener was never removed`. |
| `library` | string | 원인 위치가 앱 폴더 밖에 있으면 패키지 이름. |
| `heldBy` | object | 앱 밖의 코드가 앱의 콜백을 붙잡고 있을 때: `file`, `line`, `package`, `function`, `variable`. |

## notLeaks {#notleaks}

| 필드 | 의미 |
|---|---|
| `keptByDevTools` | React DevTools만 붙잡고 있는 것(개발 빌드에서만). 각 항목: `componentPath`, `fibers`. |
| `reactTransient` | 다음 렌더에서 해제되는 React 내부. 각 항목: `componentPath`, `fibers`. |
| `devBuildOnly` | 릴리스 빌드에는 없을 참조(Hermes 디버그 스코프, React 개발용 필드)만 붙잡고 있는 것. 각 항목: `componentPath`, `fibers`, `reason`(`hermes-debug-scope`, `react-dev-field` 또는 `dev-only`), `variable`, `scopeLink`, `field`, `closure`. |
| `heldByWorklets` | 앱 코드나 라이브러리가 worklet에 넘긴(`scheduleOnRN`, `runOnJS`) 콜백 중, worklet 런타임이 아직 붙잡고 있지만 더 이상 호출되지 않는 것. 각 항목: `componentPath`, `fibers`, `file`, `line`, `what`. |

검사 시점에 닫힌 것 중 살아 있는 것이 없으면 `devBuildOnly`는 없습니다.

## stats {#stats}

| 필드 | 의미 |
|---|---|
| `snapshotBytes` | 힙 스냅샷의 크기. 스냅샷이 필요 없었으면 0. |
| `analyzeMs` | 분석 시간. |
| `heapBytes` | 스냅샷 직전, GC 후의 JS 힙. |
| `snapshotMs` | 스냅샷을 찍고 전송하는 시간. |
| `appPause` | 앱 안에서 측정한 값: `maxBlockMs`(JS 스레드를 가장 오래 막은 시간)와 `blockedMs`(막은 시간의 합). |
| `settleMs` | 닫힌 컴포넌트가 정리되기를 기다린 시간. |
| `consoleCleared` | 판단 전에 디버거의 콘솔 기록을 지웠는지. |
| `totalMs` | 검사 전체 시간. |
| `phasesMs` | 단계별 시간(정리 대기, 스냅샷, 소스 맵, 분석, …). |
| `targets` | 판단한 닫힌 컴포넌트 수. |
| `devOnly` | 개발 전용 필터의 카운터, 또는 실행하지 못했을 때 `{ "available": false, "reason": "..." }`. |
| `snapshotRepair` | 스냅샷을 고쳐야 했는지. `ok`가 아니면 보유 경로가 틀릴 수 있습니다. |

닫힌 것 중 살아 있는 것이 없으면 `stats`의 필드가 더 적습니다. 그 밖의 `stats` 필드는 leaktrail 자체 디버깅용입니다.

## app {#app}

| 필드 | 의미 |
|---|---|
| `platform` | `ios` 또는 `android`. |
| `os` | 예: `Android 16 (API 36)` 또는 `iOS 26.2`. |
| `reactNative` | React Native 버전, 또는 null. |
| `device` | 기기 이름(에뮬레이터라면 adb가 알려 줄 때 AVD 이름). |
| `appId` | 번들 id 또는 패키지 이름. |
| `app` | `Expo Go` 또는 `development build`. |
| `target` | `simulator`, `emulator`, `device`, 또는 null. |
| `label` | 위 항목을 모두 한 줄로 쓴 것. |

## growth {#growth}

방문 3번 이상의 흐름에서 있습니다. `leaktrail growth --json`은 같은 `growth` 부분에 `memory`, `nativeHeap`, `visits`, `visitsGiven`을 더한 객체를 씁니다.

| 필드 | 의미 |
|---|---|
| `steps` | 두 스냅샷 사이의 방문 수. |
| `heapGrowthPerVisit` | GC 후 JS 힙의 방문당 바이트, 또는 null. |
| `grows` | 방문마다 항목이 하나 이상 늘어난 것. 각 항목: `holder`, `kind`, `module`, `entriesBefore`, `entriesAfter`, `perVisit`, `bytesPerVisit`, `newObjects`, `newBytes`, `sample`, `wasEmpty`, `closedComponents`, `nativeObjects`(Skia 이미지처럼 뒤에 네이티브 메모리가 있는 새 JSI 객체. `newBytes`는 이들의 JS 쪽만 셉니다), `path`. |
| `devOnly` | 같은 내용이며, 개발 빌드에만 있는 보유자에 대한 것입니다. `devOnly`에는 도구 이름이 나옵니다. |
| `workletHeld` | 있을 때만: 네이티브 코드 쪽 커짐 가운데 worklet이 붙잡은 콜백만으로 된 것. 누수 검사가 `notLeaks.heldByWorklets`에 나열하는 바로 그 콜백입니다. 고칠 커짐이 아닙니다. 각 항목에는 함수가 만들어진 위치 `fns`도 있습니다. |

## memory {#memory}

| 필드 | 의미 |
|---|---|
| `platform` | `android` 또는 `ios`. |
| `source` | `dumpsys meminfo (PSS)` 또는 `footprint (dirty memory)`. |
| `visits` | 측정 횟수. |
| `samples` | KB 단위 측정값: `totalKB`, `nativeKB`, `graphicsKB`, `javaKB`, `codeKB`, `bitmapsKB`, `jsKB`와 시각 `at`. 플랫폼이 주지 않는 항목은 null. |
| `perVisitKB` | 항목별 방문당 변화량. |
| `grows` | 방문할 때마다 올라간 항목. |
| `rough` | 측정값이 두 개뿐이었으면 true(`growth`, MCP 커짐 도구). |

## nativeHeap {#nativeheap}

다음 중 하나입니다.

- `{ "skipped": "<reason>" }`: 기록하지 않았고, 그 이유.
- Android: `visits`, `source`, `groups`(소유자. 각각 `kind`, `label`, `perVisit`, `bytes`, `owner`, `site`, `stack`이 있습니다), `devOnly`, `emulatorOnly`, `heldBytes`, `allocatedBytes`, `samplingBytes`, `symbols`.
- iOS 시뮬레이터(`--ios-classes`): `platform: "ios"`, `visits`, `classes`(각각 `cls`, `type`, `binary`, `countBefore`, `countAfter`, `perVisitCount`, `perVisit`가 있습니다), `scanMs`, `raw`.

## 기준선으로 쓰기 {#using-it-as-a-baseline}

`--fail-on-new --baseline old.json`은 기준선에서 `leaks[].signature`를 읽습니다. `--json`으로 쓴 단일 리포트는 기준선으로 쓸 수 있습니다.

:::caution
검사가 여러 번 있는 `e2e` 파일은 배열입니다. 현재 코드는 기준선의 최상위에서만 `leaks`를 읽으므로, 이런 파일을 쓰면 모든 누수가 새 누수로 세어집니다. 검사 한 번에서 나온 리포트를 기준선으로 쓰세요.
:::

[기준선](/ko/e2e/overview/#baselines)을 참고하세요.
