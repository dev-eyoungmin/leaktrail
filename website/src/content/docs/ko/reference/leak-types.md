---
title: 누수 유형
description: 여덟 가지 누수 유형, leaktrail이 보유 경로에서 각 유형을 알아보는 방법, 일반적인 해결책.
sidebar:
  order: 4
---

확인된 누수에는 모두 **유형**이 하나씩 붙습니다. leaktrail은 힙 스냅샷의 보유 경로, 즉 GC 루트에서 닫힌 컴포넌트까지 이어진 참조 사슬을 보고 유형을 고릅니다.

## 유형을 고르는 방법 {#how-the-type-is-chosen}

먼저 leaktrail은 **원인 위치**를 찾습니다. 경로에서 컴포넌트에 가장 가까운, **앱**의 마지막 함수입니다. "앱"은 프로젝트 폴더 안의 파일을 뜻합니다. `node_modules`, 다른 워크스페이스 패키지, React 자체, 개발 도구에 있는 파일은 바깥으로 봅니다.

그다음 아래 규칙을 **이 순서대로** 확인합니다. 처음 일치하는 규칙이 이깁니다.

**경로에 앱의 함수가 있을 때:**

| 순서 | 유형 | 규칙 |
|---|---|---|
| 1 | `timer` | 원인 함수가 등록된 interval 콜백이거나, 네이티브 쪽(React Native의 타이머 테이블)이 직접 붙잡고 있습니다. 그 함수가 (여러분의 코드나 라이브러리에 의해) worklet에 넘겨졌다면(`scheduleOnRN(fn)` 또는 `runOnJS(fn)`), 아직 호출되고 있지 않는 한 대신 [누수가 아닌 것](#not-leaks)에 나열됩니다(`animation` 참고). |
| 2 | `event-listener` | 원인 위치 앞에서 경로가 이벤트 이미터를 지납니다. `EventEmitter`, `NativeEventEmitter`, `AppState`, `Keyboard`, `Dimensions`, `Linking` 같은 파일이나, `EventEmitter` / `EventSubscription`이라는 이름의 객체입니다. |
| 3 | `navigation` | 원인 위치 앞에서 경로가 `@react-navigation/*` 또는 `expo-router`를 지납니다. |
| 4 | `animation` | 원인 위치 앞에서 경로가 `react-native-reanimated`, `react-native-worklets`, 또는 React Native의 `Animated`를 지납니다. 또한 worklet에 넘긴 콜백이 화면이 닫힌 뒤에도 **계속 호출되는** 경우입니다. 닫힌 컴포넌트에 상태 업데이트 10개 이상이 대기 중일 때입니다(예: 앱 전체에서 공유하는 값에 붙인 리스너를 끝내 제거하지 않은 경우). |
| 5 | `subscription` | 원인 함수가 컬렉션(`Set`, `Map`, 배열, `WeakMap`)에 보관되어 있습니다. |
| 6 | `global-reference` | 원인 함수가 클로저 스코프의 변수에 보관되어 있습니다. |
| 7 | `unknown` | 원인 함수를 타이머가 아닌 엔진 내부 노드가 직접 붙잡고 있습니다. |
| 8 | `subscription` | 그 밖에 원인 함수를 붙잡는 모든 것. |

여러분 파일 중 하나의 **모듈 수준 변수**가 컴포넌트의 데이터를 붙잡고 있다면, 그 변수가 원인 위치이고 유형은 `global-reference`입니다.

**경로에 앱의 함수가 없을 때:**

| 유형 | 규칙 |
|---|---|
| `global-reference` | 전역 객체의 속성(`globalThis.x = ...`)이 그것을 가리키고, 경로에 라이브러리가 없습니다. 원인 파일은 `(global)`입니다. |
| `navigation` | 경로에 내비게이션 라이브러리가 있습니다. |
| `animation` | 경로에 애니메이션 라이브러리가 있습니다. |
| `library` | 경로에 다른 라이브러리 코드만 있습니다. |

## 유형 {#the-types}

### `timer` {#timer}

반복 타이머를 지우지 않았습니다. `setInterval`, 자기 자신을 다시 예약하는 `setTimeout`, `requestAnimationFrame`을 쓰는 루프가 여기에 해당합니다.

- 원인 위치 설명: `setInterval callback is still scheduled (never cleared)`, 또는 `callback is held by native code: most likely a setInterval never cleared (started before leaktrail attached), or a native module`.
- **해결책:** effect 정리 함수에서 interval을 지웁니다. `return () => clearInterval(id)`

```tsx
useEffect(() => {
  const id = setInterval(tick, 1000);
  return () => clearInterval(id);
}, []);
```

### `subscription` {#subscription}

스토어나 라이브러리 구독을 해제하지 않았습니다. 경로는 보통 모듈의 `Set` / `Map` / 배열 → 여러분의 콜백 → 컴포넌트 순서로 이어집니다.

- 원인 위치 설명: `callback is still registered in <name> (<kind>, <file>:<line>)`.
- **해결책:** effect 정리 함수에서 구독 해제 함수를 호출합니다.

```tsx
useEffect(() => store.subscribe(onChange), []);   // subscribe returns the unsubscribe function
```

### `event-listener` {#event-listener}

React Native나 네이티브 이벤트 리스너를 제거하지 않았습니다. `AppState`, `Keyboard`, `Dimensions`, `Linking`, `DeviceEventEmitter`, `NativeEventEmitter`가 해당합니다.

- 원인 위치 설명: `event listener was never removed`.
- **해결책:** effect 정리 함수에서 `subscription.remove()`를 호출합니다.

```tsx
useEffect(() => {
  const sub = AppState.addEventListener('change', onChange);
  return () => sub.remove();
}, []);
```

### `global-reference` {#global-reference}

모듈 변수, 클로저 변수, 또는 전역이 컴포넌트의 데이터를 가리킵니다.

- 원인 위치 설명: ``module variable `name` still points to it``, ``variable `name` keeps this callback``, 또는 ``global variable `name` still points to it``.
- **해결책:** 언마운트할 때 모듈 변수를 비우거나, 값을 대신 ref나 context에 보관합니다.

### `navigation` {#navigation}

내비게이션 상태, params, 리스너가 컴포넌트를 붙잡습니다. 경로가 `@react-navigation/*` 또는 `expo-router`를 지납니다.

- **해결책:** 내비게이션 리스너를 제거하거나, 컴포넌트의 상태를 params로 넘기지 마세요.

### `animation` {#animation}

`Animated`나 Reanimated의 리스너 또는 루프를 멈추지 않았습니다.

- **해결책:** 언마운트할 때 애니메이션을 멈추고 리스너를 제거합니다.

### `library` {#library}

경로에 라이브러리 코드만 있습니다. 앱 코드는 컴포넌트를 붙잡고 있지 않습니다.

- 원인 위치 설명: `held inside <package>; no code of your app is on the path`.
- **해결책:** 라이브러리의 새 버전에서 고쳐졌는지 확인하거나, 경로와 함께 라이브러리에 보고하세요. 어떤 라이브러리에는 dispose나 정리 API가 있습니다.

### `unknown` {#unknown}

위 규칙 중 어느 것도 일치하지 않았습니다.

- **해결책:** 보유 경로를 따라가 여러분의 코드가 소유한 첫 번째 참조를 찾으세요.

## 라이브러리가 콜백을 붙잡을 때 {#when-a-library-keeps-your-callback}

라이브러리가 여러분의 콜백을 worklet에 넘겼다면(예: 제스처 worklet에서 콜백을 부르는 drawer), leaktrail은 더 이상 호출되지 않는 콜백은 [누수가 아닌 것](#not-leaks)에, 아직 호출되는 콜백은 `animation` 누수로 나열합니다. 라이브러리만 있는 경로가 다른 네이티브 코드에서 시작하면, 원인 위치 설명에 `held from native code (a native module, or a callback handed to a worklet, …)`가 추가됩니다.


원인 함수가 있는 `subscription`, `navigation`, `animation`, `unknown` 누수에 대해서는, leaktrail이 루트와 여러분의 콜백 사이의 경로에서 가장 가까운 라이브러리 함수도 찾습니다. 찾으면 원인 위치 설명에 그 이름이 나옵니다.

```
your callback is kept by <package> (<file>:<line> <function>, via `<variable>`) after the screen closed
```

JSON 보고서에서는 `culprit.heldBy`입니다.

## 누수가 아닌 것 {#not-leaks}

다음은 누수로 보고하지 않습니다. **NOT LEAKS**(텍스트) 또는 `notLeaks`(JSON) 아래에 나옵니다.

| 묶음 | 의미 |
|---|---|
| React DevTools만 붙잡고 있음 | 개발 빌드에서 React DevTools가 일부 닫힌 컴포넌트를 붙잡습니다. 여러분의 코드가 아닙니다. |
| React 내부 | React의 다음 렌더에서 해제됩니다. |
| worklet 런타임이 붙잡고 있음 | 여러분의 코드나 라이브러리가 worklet에 넘긴 콜백(`scheduleOnRN(fn)`, `runOnJS(fn)`)으로, 더 이상 호출되지 않는 것입니다. worklet(UI) 런타임은 그 런타임이 가비지를 수집할 때까지 콜백을 붙잡으며, 이는 오래 걸릴 수 있습니다. 여러분의 코드에서 정리할 것은 없습니다. 콜백이 아직 호출되고 있다면 대신 누수(`animation`)입니다. 메모리는 여전히 **GROWS EVERY VISIT** 아래에서 셉니다. |
| 개발 빌드 전용 | 릴리스 빌드에는 없을 참조, 즉 Hermes 디버그 스코프나 React 개발 필드가 붙잡고 있습니다. [동작 방식](/ko/concepts/how-it-works/#4-development-only-references)을 참고하세요. |

## 시그니처 {#signatures}

각 누수의 시그니처는 `type:Component@file:line`입니다. 유형이 시그니처에 포함되므로, 같은 컴포넌트에 유형이 다른 누수 두 개가 있을 수 있습니다. [누수 받아들이기](/ko/guides/accepting-leaks/#signatures)를 참고하세요.
