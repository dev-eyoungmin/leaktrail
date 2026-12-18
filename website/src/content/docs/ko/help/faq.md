---
title: FAQ
description: leaktrail에 대해 자주 묻는 질문과 짧은 답입니다.
sidebar:
  order: 2
---

## 앱을 바꾸나요? {#does-it-change-my-app}

코드 변경도, 네이티브 모듈도, 다시 빌드할 필요도 없습니다. leaktrail은 Metro의 디버거로 연결해 작은 런타임을 실행 중인 JavaScript에 보냅니다. 앱을 다시 불러오면 런타임은 사라지고, leaktrail이 다시 보냅니다.

네이티브 도구 두 가지는 조금 더 들어가지만, 직접 쓸 때만 그렇습니다.

- **iOS 시뮬레이터 네이티브 뷰:** `leaktrail native --launch`는 라이브러리를 불러온 상태로 앱을 다시 실행합니다. 프로젝트에는 아무것도 추가되지 않습니다.
- **Android:** Confirm은 `adb`로 Java 힙 덤프를 받습니다(디버그 빌드). 네이티브 메모리 소유자는 Android의 힙 프로파일러를 씁니다.

## 릴리스 빌드에서 동작하나요? {#does-it-work-in-release-builds}

아니요. 릴리스 빌드에는 디버거 연결이 없어서 leaktrail이 붙을 수 없습니다. 릴리스 빌드에 추가하는 것도 없습니다.

다만 leaktrail은 어떤 참조가 릴리스 빌드에서도 있을지 알려 주려고 합니다. 같은 `hermesc`로 모듈을 `-O`로 컴파일해 클로저 스코프를 비교합니다. 이는 컴파일 시점의 비교이며, 릴리스 빌드를 실행한 것이 아닙니다. [동작 방식](/ko/concepts/how-it-works/#4-development-only-references)을 참고하세요.

## 앱이 느려지나요? {#will-it-slow-my-app-down}

감시는 React 커밋당 JS 시간 1ms에 한참 못 미치며, GC를 강제로 돌리지 않습니다. leaktrail은 검사를 요청할 때만 앱을 멈춥니다.

- **Check now** / 자동 검사: GC 한 번, 약 10–100ms.
- **Confirm**: 힙 스냅샷 한 번, 약 21MB 힙에서 약 1–2초, 약 72MB 힙에서 4.5–4.6초.

이 수치는 시뮬레이터와 에뮬레이터에서 측정했습니다. [비용](/ko/concepts/cost/)을 참고하세요.

## 의심 항목과 누수는 어떻게 다른가요? {#how-is-a-suspect-different-from-a-leak}

- **의심 항목**은 GC 후에도 살아 있거나 여전히 `setState`를 받는, 닫힌 컴포넌트입니다. leaktrail은 스냅샷 없이 감시하는 동안 이를 봅니다. 신호일 뿐 증거는 아닙니다.
- **누수**는 힙 스냅샷이 확인한 의심 항목입니다. 보유 경로, 원인 위치 `file:line`, 타입, 크기, 시그니처가 있습니다. 도구만 붙잡고 있는 참조는 제외합니다.

많은 의심 항목이 Confirm에서 사라집니다. 예상된 일입니다.

## 오탐은 어떤가요? {#what-about-false-positives}

leaktrail은 도구만 붙잡고 있는 참조를 제외합니다. React DevTools, React 자체의 관리용 데이터, 개발 빌드에만 있는 Hermes 디버그 스코프입니다. 이들은 **not leaks**(누수 아님)로 나옵니다.

그래도 검증한 앱은 네 개뿐입니다. 저장소의 테스트 앱, 실제 앱 두 개, React Navigation 예제 앱입니다. 오탐의 범위를 가늠할 만큼 더 많은 앱으로는 테스트하지 않았습니다. 또한 "방문마다 커짐"은 관찰한 결과일 뿐 증명된 것이 아닙니다. 아직 채워지고 있는 캐시도 똑같이 보입니다.

의도한 누수(캐시, 싱글턴)라면 이유를 달아 [받아들이세요](/ko/guides/accepting-leaks/).

## 실기기에서 동작하나요? {#does-it-work-on-physical-devices}

leaktrail은 **실기기에서 테스트하거나 측정하지 않았습니다**. 지금까지의 결과는 모두 iOS 시뮬레이터와 Android 에뮬레이터에서 나온 것입니다. 실제 iPhone에서 동작하지 않는 것으로 알려진 기능도 있습니다. 네이티브 뷰, 클래스별 네이티브 객체, 앱 메모리입니다.

## Expo Go에서 동작하나요? {#does-it-work-with-expo-go}

JavaScript 검사(누수, 의심 항목, 커짐)는 Expo Go에서 동작합니다. 일부 네이티브 도구는 동작하지 않습니다.

- Android 네이티브 뷰, 그림, 네이티브 메모리 소유자는 앱의 디버그 빌드가 필요합니다(`npx expo run:android`).
- iOS 시뮬레이터에서 `leaktrail native --launch`는 기본으로 Expo Go를 씁니다.

[네이티브 메모리](/ko/guides/native-memory/)를 참고하세요.

## 그냥 React Native DevTools의 Memory 탭을 쓰면 안 되나요? {#why-not-just-use-the-memory-tab-in-react-native-devtools}

써도 됩니다. leaktrail도 같은 디버거 연결을 씁니다. 차이는 스냅샷 주변의 작업에 있습니다.

- leaktrail은 언마운트를 감시하므로 **어떤** 객체가 사라져야 하는지, 즉 닫힌 컴포넌트를 압니다.
- GC 루트에서 각 객체까지의 경로를 찾고, React DevTools, React 내부, 개발 전용 Hermes 스코프만 붙잡고 있는 경로는 **제외합니다**.
- 경로를 코드(`file:line`)에 연결하고, **타입**과 수정 힌트, **안정적인 시그니처**를 줍니다.
- **사람 없이** 실행됩니다. 종료 코드와 기준선을 쓰는 CI에서, E2E 테스트 안에서, 또는 코딩 에이전트에서 돌릴 수 있습니다.
- JS 힙에 보이지 않는 것도 검사합니다. 네이티브 뷰, 네이티브 메모리, 그림입니다(일부 플랫폼).

## npm에 있나요? {#is-it-on-npm}

네. `npm i -D leaktrail`로 설치하고 `npx leaktrail`로 실행합니다. [설치](/ko/getting-started/install/)를 참고하세요.
