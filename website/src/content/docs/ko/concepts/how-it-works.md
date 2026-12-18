---
title: 동작 방식
description: 연결, 감시, 확인, 그리고 개발 빌드에만 있는 참조 걸러 내기.
sidebar:
  order: 1
---

leaktrail은 네 단계로 동작합니다. 힙 스냅샷을 찍는 것은 세 번째 단계뿐입니다.

```
  your computer                                    simulator / emulator
 ┌───────────────────────────┐                   ┌───────────────────────┐
 │ leaktrail CLI             │                   │ your app (Hermes,     │
 │  dashboard · terminal ·   │   Metro inspector │ development build)    │
 │  MCP · e2e                │◄─────────────────►│                       │
 │                           │   proxy (CDP)     │  leaktrail runtime    │
 │  analyzer (heap snapshot, │                   │  (sent in over the    │
 │  source maps, hermesc)    │                   │   debugger)           │
 └───────────────────────────┘                   └───────────────────────┘

 1. Attach  →  2. Watch  →  3. Confirm  →  4. Filter development-only references
   (no GC)       (no GC)      (GC + heap      (compile-time comparison,
                              snapshot)        on your computer)
```

## 1. 연결 {#1-attach}

leaktrail은 **Metro의 inspector 프록시**(`/json/list`, Chrome DevTools Protocol)를 통해 앱의 Hermes 런타임에 연결합니다. React Native DevTools가 쓰는 것과 같은 연결입니다.

- 앱에 아직 leaktrail 런타임이 없으면, leaktrail이 디버거를 통해 런타임을 **evaluate로 넣습니다**. 프로젝트에 아무것도 설치되지 않고, 아무것도 다시 빌드하지 않습니다.
- 스크립트를 보내기 전에 한가한 순간을 기다리므로, 파싱이 바쁜 프레임에 걸리지 않습니다.
- 런타임은 React의 DevTools 전역 훅(`__REACT_DEVTOOLS_GLOBAL_HOOK__`)에 연결해 커밋과 언마운트를 받습니다. 이 훅은 개발 빌드에만 있습니다. 훅이 없으면 leaktrail은 `React DevTools hook not found: is this a development build?`와 함께 멈춥니다.
- 앱이 다시 로드되면 런타임이 사라집니다. leaktrail이 이를 알아채고 다시 보냅니다.

## 2. 감시 {#2-watch}

닫힌 컴포넌트마다 런타임은 컴포넌트의 fiber와 상태 큐에 대한 **약한 참조**(`WeakRef`)를 보관합니다. 강한 참조는 절대 보관하지 않으므로, 지켜보는 것 때문에 무언가가 살아 남지 않습니다.

GC 뒤에도 살아 있는 것은 **의심 항목**이 됩니다. leaktrail은 Hermes의 계측 통계에서 GC를 읽습니다. 감시만 할 때는 GC를 강제로 일으키지 않습니다.

감시하는 동안 보는 다른 신호:

- 닫힌 컴포넌트에 대한 `setState`
- 화면이 닫힌 뒤에도 계속 도는 반복 타이머

백그라운드 작업은 작은 단계(각각 약 0.5 ms)로 나뉩니다. [비용](/ko/concepts/cost/)을 참고하세요.

## 3. 확인하기 {#3-confirm}

Confirm은 의심 항목을 누수로 바꾸거나, 의심을 풉니다.

1. leaktrail은 닫힌 컴포넌트가 정리될 때까지 기다립니다(기본 최대 3초).
2. 디버거의 콘솔 기록을 지웁니다. 디버거는 `console.log`에 넘긴 모든 객체를 보관하며, 그것만으로도 닫힌 화면이 살아 남을 수 있습니다.
3. 살아 있는 의심 항목을 표시용 객체 하나 아래에 **고정**(pin)하고, GC를 실행한 뒤, 여러분의 컴퓨터로 **힙 스냅샷을 스트리밍**합니다. 스냅샷을 찍는 동안 앱의 JS 스레드는 막힙니다.
4. 여러분의 컴퓨터에서 GC 루트부터 각 의심 항목까지 **너비 우선 탐색**을 실행합니다. 도구가 소유한 참조와 React 자체의 관리용 참조는 막으므로, 찾은 경로는 앱(또는 라이브러리)이 붙잡고 있는 경로입니다.
5. 보유 크기를 얻으려고 **지배자 트리**(dominator tree)를 만듭니다.
6. **소스 맵**으로 클로저 위치를 변환해 `file:line`을 얻습니다.
7. [유형](/ko/reference/leak-types/)과 원인 위치를 고르고, 컴포넌트, 유형, 원인 위치로 누수를 묶고, 각각에 시그니처를 붙입니다.

Android 디버그 빌드에서는 Confirm이 [네이티브 뷰와 이미지](/ko/guides/native-memory/)를 위해 Java 힙 덤프도 찍습니다.

## 4. 개발 빌드에만 있는 참조 {#4-development-only-references}

Hermes 디버그 빌드는 릴리스 빌드라면 버렸을 변수를 살려 둡니다. 개발 빌드의 클로저는 쓰지도 않는 변수까지 포함해, 자신을 감싼 스코프 전체를 붙잡을 수 있습니다.

<details>
<summary>왜 이것들을 누수로 보고하지 않나요?</summary>

사용자는 릴리스 빌드를 씁니다. 디버그 컴파일러가 스코프 전체를 살려 둬서 생긴 경로는 사용자에게는 존재하지 않으므로, 그것을 고쳐도 사용자가 보는 것은 바뀌지 않습니다. 그래도 leaktrail은 이런 경로를 따로 보여 줍니다. 개발 앱이 메모리를 더 쓰게 만들고, 그 뒤에 진짜 누수를 숨길 수 있기 때문입니다.

</details>

이것들을 구분하려고 leaktrail은 **같은 `hermesc`**(프로젝트에 있는 Hermes 컴파일러)로 모듈을 `-O`로 다시 컴파일하고 클로저 스코프를 비교합니다. 경로가 그런 스코프 때문에만 존재한다면, 그 누수는 앱 누수가 아니라 **development build only**(개발 빌드 전용)로 보고됩니다. React의 개발 전용 필드도 같은 방식으로 다룹니다.

- 이것은 **컴파일 시점 비교**이지, 릴리스 빌드를 실행한 것이 아닙니다. 대시보드는 이를 "kept (inferred)"로 표시합니다.
- 앱과 같은 Hermes 릴리스의 `hermesc`가 프로젝트에 있어야 합니다(`hermes-compiler` 또는 `react-native/sdks/hermesc`). 없으면 보고서에 다음과 같이 나옵니다. `Development-only references were not filtered (<reason>): a path may exist only in development builds.`

## 커짐 검사 {#growth-checks}

커짐 검사는 누수 검사와 별개입니다. 여러 번 방문하기 전과 후에 힙 스냅샷을 **두 번** 찍어 비교합니다. Hermes는 한 런타임의 스냅샷 사이에서 객체 id를 유지하므로, leaktrail은 어떤 객체가 새로 생겼는지 정확히 압니다. [커짐과 앱 메모리](/ko/guides/growth-and-app-memory/#how-it-works)를 참고하세요.

## 작업이 일어나는 곳 {#where-the-work-happens}

| 단계 | 앱 안에서 | 여러분의 컴퓨터에서 |
|---|---|---|
| 감시 | 약한 참조, 작은 백그라운드 단계 | 의심 항목 읽기 |
| Check now / 자동 검사 | GC 한 번(수십 ms) | — |
| Confirm | GC + 힙 스냅샷(1–5초) | 스냅샷 파싱, 탐색, 지배자 트리, 소스 맵, `hermesc`(워커 스레드에서) |
| 앱 메모리 | 없음 | 10초마다 `adb dumpsys meminfo` 또는 `footprint` |
