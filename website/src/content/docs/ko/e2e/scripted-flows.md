---
title: 스크립트 흐름(러너 없이)
description: leaktrail run --flow는 작은 JSON 흐름(flow)으로 앱을 조작한 뒤 검사합니다. E2E 러너가 없는 프로젝트용입니다.
sidebar:
  order: 6
---


`leaktrail run`은 흐름(flow)을 N번 실행한 뒤 검사합니다. **테스트 인스턴스**에서 실행되며, GC를 강제로 돌리고 힙 스냅샷을 찍습니다.

```sh
leaktrail run --flow examples/timer.flow.json --visits 3
```

## 흐름 파일 {#the-flow-file}

```json
{
  "name": "timer screen",
  "visits": 3,
  "setup": [{ "eval": "__spike_nav('home')", "wait": 300 }],
  "visit": [
    { "eval": "__spike_nav('timer')", "wait": 400 },
    { "eval": "__spike_nav('home')", "wait": 300 }
  ]
}
```

| 필드 | 의미 |
|---|---|
| `name` | 리포트에 쓸 이름. 기본값: 파일 이름. |
| `visits` | `visit`을 실행할 횟수. `--visits`가 이 값을 덮어씁니다. 기본값: 3. |
| `setup` | 방문 전에 한 번 실행하는 단계. 선택 사항. |
| `visit` | 방문 한 번의 단계: 화면을 열고 나서 떠납니다. |
| 단계 `eval` | 디버거를 통해 **앱 안에서** 평가하는 JavaScript 식. |
| 단계 `wait` | 단계 후에 기다릴 밀리초. |

:::note
예시 흐름은 `__spike_nav(...)`를 호출합니다. 이 함수는 저장소의 테스트 앱이 `globalThis`에 올려 둔 것입니다. 여러분의 앱에는 JavaScript로 조작할 자체 방법이 필요합니다. 그런 방법이 없다면 E2E 러너와 함께 `leaktrail e2e`를 쓰세요.
:::

## 실행하면 하는 일 {#what-a-run-does}

1. `setup`을 실행한 뒤, 그때까지 닫힌 것을 모두 잊습니다.
2. `visit`을 N번 실행합니다.
3. **방문이 3번 이상**이면 [방문마다 커지는 것](/ko/guides/growth-and-app-memory/)과 매 방문 후 앱의 메모리도 검사합니다. 방문 1 후에 첫 힙 스냅샷을 찍습니다(약 1초 추가). Android 디버그 빌드에서는 [누가 네이티브 메모리를 붙잡고 있는지](/ko/guides/native-memory/)도 기록합니다. `--no-growth`와 `--no-native-heap`으로 이 기능을 끕니다.
4. 닫힌 컴포넌트가 정리될 때까지 기다리고(최대 3초), GC를 돌리고, 힙 스냅샷을 찍고 리포트를 출력합니다.

종료 코드: 누수가 발견되면(또는 `--fail-on-new`일 때 새 누수가 있으면) 1, 아니면 0. leaktrail 자체가 실패하면 2.
