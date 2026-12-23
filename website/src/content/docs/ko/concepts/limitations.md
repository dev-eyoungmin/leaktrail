---
title: 한계
description: leaktrail이 아직 하지 못하는 것과, 결과를 조심해서 봐야 하는 부분.
sidebar:
  order: 3
---

leaktrail은 버전 0.1.x인 초기 릴리스입니다. 이 페이지는 알려진 한계를 나열합니다.

## 실행되는 곳 {#where-it-runs}

- **개발 빌드에서만**, **Metro와 같은 컴퓨터에서** 실행됩니다. 릴리스 빌드에는 디버거 연결이 없어서 leaktrail이 붙을 수 없습니다.
- **실기기에서는 아직 측정하지 않았습니다.** 지금까지 모든 검사와 측정은 iOS 시뮬레이터와 Android 에뮬레이터에서 했습니다.
- **지금까지 검증한 곳**은 저장소의 테스트 앱, 실제 앱 두 개, React Navigation 예제 앱입니다. 오탐의 범위를 가늠할 만큼 많은 앱에서는 아직 시험하지 않았습니다.

## 네이티브 뷰 {#native-views}

- **iOS:** 시뮬레이터에서만.
- **Android:** 디버그 빌드, Confirm 때만(힙 덤프에서). Expo Go는 안 됩니다.

## 방문마다 커짐 {#grows-every-visit}

- **관찰한 것이지 증명한 것이 아닙니다.** 아직 채워지는 중인 캐시도 똑같이 보입니다. leaktrail은 처음에 비어 있던 항목을 표시합니다.
- 첫 번째 스냅샷 전에 화면을 한 번 열고, 3번 이상 방문하세요.

## 앱 메모리 {#app-memory}

- Android 에뮬레이터와 기기(adb로 읽음, 실기기는 측정하지 않음), 그리고 iOS 시뮬레이터에서 동작합니다. **실기기 iPhone은 안 됩니다.**
- "방문할 때마다 올라감" 검사는 화면 닫힘을 기준으로 합니다. leaktrail이 추적하는 컴포넌트가 없는 화면은 세지 않습니다.
- 두 번 읽는 방식(MCP 커짐 도구, `leaktrail growth`)은 대략적입니다. 앱 메모리는 저절로 몇 MB씩 움직입니다.

## 네이티브 메모리 소유자 {#native-memory-owners}

- **Android 10 이상의 Android 디버그 빌드.** 릴리스 빌드와 Expo Go는 안 됩니다.
- 64 KB 미만의 할당은 샘플링하므로 크기는 추정입니다. 테스트 앱에서 방문당 2,000 × 64 B는 실제 125 KB에 대해 112–160 KB로 나왔습니다. 64 KB 이상의 할당은 정확합니다.
- 캐시가 나중에 해제할 메모리도 남아 있는 것으로 셉니다.
- 심볼 없는 미리 빌드된 라이브러리(예: Maven에서 받은 Hermes)의 함수는 `?`로 표시됩니다.
- **iOS:** 시뮬레이터에서만, 클래스만, 호출 스택 없음. 방문 전체의 평균입니다.

## 이미지 {#pictures}

- 크기는 추정입니다(너비 × 높이 × 4바이트).
- Android 디버그 빌드에서만.

## 감시와 React DevTools {#watching-and-react-devtools}

감시하는 동안, React DevTools가 붙잡고 있는 닫힌 부모 아래의 닫힌 컴포넌트는 **의심 항목으로 표시되지 않습니다**. DevTools가 하위 트리 전체를 닿을 수 있는 상태로 두기 때문에, 지켜보기로는 구분할 수 없습니다. Confirm은 이것도 검사합니다.

## 멈춤 추정 {#the-pause-estimate}

Confirm 전의 추정값은 시뮬레이터/에뮬레이터에서 측정한 앱 두 개를 지나는 직선입니다. 첫 Confirm이 실제 멈춤을 측정하기 전까지는 "estimated"(추정)로 표시합니다.

## E2E 러너 {#e2e-runners}

Maestro, Detox, e2e.com은 Android 에뮬레이터에서 실제로 실행했습니다(2026-12-16). 세 가지 모두 iOS 시뮬레이터에서도 실행했고(2026-12-17) 결과는 같았습니다. Appium과 WebdriverIO는 실행하지 않았고, CI에서 E2E를 실행한 적은 없습니다.

## Worklet {#worklets}

worklet에 넘긴 콜백(`scheduleOnRN`, `runOnJS`)은 그 런타임이 가비지를 수집할 때까지 worklet 런타임이 붙잡고 있습니다. leaktrail은 힙에서 이런 콜백을 찾습니다. react-native-worklets는 각 콜백을 자체 모듈 중 하나에 있는 WeakMap의 키로 보관합니다. 여러분의 코드가 호출했을 때와 라이브러리가 호출했을 때(예: React Navigation의 drawer) 모두 동작합니다. 더 이상 호출되지 않는 콜백은 **NOT LEAKS** 아래에 나열됩니다. 화면이 닫힌 뒤에도 계속 호출된다면(닫힌 컴포넌트에 상태 업데이트 10개 이상이 대기 중), 그것은 누수(`animation`)입니다. 우리 시험에서 worklet 런타임은 다른 화면을 60번 방문한 뒤에도 이 콜백들을 해제하지 않았습니다(React Navigation의 drawer, Android 에뮬레이터, 개발 빌드). 언제 해제하는지는 알려지지 않았습니다.

WeakMap은 해당 모듈의 react-native-worklets 파일로 찾으며, react-native-worklets 0.13.1에서 측정했습니다. 이후 버전이 다른 방식으로 콜백을 보관한다면, 콜백은 `held from native code`라는 메모와 함께 다시 **LEAKS**에 나옵니다.

leaktrail은 worklet(UI) 런타임의 스냅샷을 찍지 않습니다. 그곳에만 보관된 값(예: worklet이 캡처한 큰 객체)은, 앱의 JS 쪽도 무언가를 붙잡고 있지 않는 한 보이지 않습니다.

## Skia와 다른 네이티브 객체 {#skia-and-other-native-objects}

Skia 이미지, 경로, 서피스는 작은 JS 객체이고, 그 픽셀과 데이터는 네이티브 메모리입니다. leaktrail은 이런 객체를 세 곳에서 봅니다.

- **GROWS EVERY VISIT:** 이 객체들을 보관하는 JS 컬렉션을 "its entries own native objects"로 표시해 보고합니다. 표시되는 크기는 JS 쪽뿐입니다(Skia 이미지당 약 90바이트).
- **NATIVE MEMORY OWNERS(Android 디버그 빌드):** 스택과 함께 네이티브 할당을 보여 줍니다. 예를 들어 Skia의 `fromBytes`에서 온 `SkData`가 방문당 4 MB입니다. 앱 자체의 줄은 그 스택에 없습니다.
- **iOS 시뮬레이터:** 방문당 앱 메모리, 그리고 `--ios-classes`를 쓰면 클래스 없는 메모리 블록을 봅니다. iOS에는 할당 스택이 없어서 소유자 이름은 나오지 않습니다.

GPU 메모리(텍스처, GPU에서 그린 서피스)는 두 플랫폼 모두에서 측정하지 않습니다. dispose하지 않았지만 더 이상 참조되지 않는 이미지는 JS 엔진이 수집할 때 해제됩니다. leaktrail은 판정하기 전에 그 수집을 강제하므로, 이런 이미지는 보고되지 않을 것으로 예상합니다(측정하지 않음).

## 함께 보기 {#see-also}

- [비용](/ko/concepts/cost/): 무엇을 어디에서 측정했는지.
- [FAQ](/ko/help/faq/)
