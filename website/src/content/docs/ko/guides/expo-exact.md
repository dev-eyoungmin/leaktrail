---
title: Expo Exact (실험적)
description: Expo Exact로 만든 앱에서 누수 찾기. 실험적이며 시험 중입니다.
sidebar:
  label: Expo Exact
  order: 9
  badge:
    text: 실험적
    variant: caution
---

:::caution[실험적]
Expo Exact 지원은 실험적이며 지금은 보류 중입니다. 아래 검사들은 테스트 앱에서 손으로 측정했고, 아직 leaktrail 명령에는 들어 있지 않습니다. 아래 검사는 해당 플랫폼의 Exact 앱에서 측정한 뒤에만 **works**(동작함)로 표시합니다. 그 전까지는 **testing**(시험 중) 또는 **not possible yet**(아직 불가능)으로 표시합니다.
:::

[Expo Exact](https://github.com/expo/exact)는 React 없이 앱을 만듭니다. 인터페이스는 Contract로 선언하고, Rust 씬이 모든 화면의 노드를 보관하며, TypeScript는 Expo 자체 엔진(`ibex3`)에서 실행되고, 패키지는 Kotlin과 Swift로 작성합니다. 앱 코드가 인터페이스를 붙잡을 수 없기 때문에, React Native식 누수(콜백이 닫힌 화면을 붙잡는 것)는 같은 방식으로 생길 수 없습니다. 그래도 다른 곳에서는 누수가 생길 수 있습니다. leaktrail은 Exact 앱을 자체 규칙으로 판정하고, 화면, 노드, 패키지, 세션 같은 Exact의 용어로 보고합니다.

## leaktrail이 검사하는 것 {#what-leaktrail-checks}

| 검사 | 찾는 것 | iOS 시뮬레이터 | Android |
|---|---|---|---|
| 방문당 메모리 | 화면을 여러 번 열고 닫은 뒤의 앱 메모리 | testing | testing |
| 한가할 때의 메모리 | 입력이 없는데도 계속 커지는 메모리 | testing | testing |
| 네이티브 메모리 소유자 | 방문 뒤에도 남아 있는 네이티브 할당과 그 스택(Rust, Swift, Kotlin, C++) | testing(개발 빌드, 앱을 한 번 다시 실행함) | testing(profileable 빌드 필요, 아래 참고) |
| 메모리를 붙잡는 패키지 | 화면이 닫힌 뒤에도 메모리나 `ExactModuleContext`를 붙잡는 Swift 또는 Kotlin 패키지 | not possible yet | testing(앱 메모리만) |
| 노드보다 오래 사는 네이티브 뷰 | Exact가 제거했지만 무언가가 여전히 붙잡고 있는 뷰 | testing | testing |
| 뒤로 가기 뒤 남은 노드 | 닫힌 화면의 노드가 Rust 씬에 남아 있는 것 | not possible yet | not possible yet |
| TypeScript 메모리 | TypeScript 코드에서 커지는 데이터 | not possible yet | not possible yet |

## 지금까지 측정한 것 {#what-has-been-measured-so-far}

leaktrail이 쓸 방법으로, 작은 테스트 앱 두 개에서 손으로 측정했습니다. 아직 leaktrail 명령에는 들어 있지 않습니다.

| 시험 | iOS 시뮬레이터(개발 빌드) | Android 에뮬레이터(`app-drop` 빌드) |
|---|---|---|
| 깨끗한 화면을 30~60번 열고 닫기 | 방문마다 할당 몇 개가 남습니다(방문당 약 6.5 KB). 대부분 개발 빌드 기능에서 옵니다 | 방문 횟수에 따라 커지는 것은 없습니다. 남는 것은 크기가 제한된 캐시입니다 |
| 방문마다 앱 상태에 문자열 40개를 추가하는 화면 | 찾음: 방문당 할당 40개, Exact 평가기의 `concat`으로 이름 붙음 | 찾음: 방문당 할당 40개(Exact의 문자열 값) |
| 호출할 때마다 256 KB를 붙잡는 패키지 | 시험하지 않음(아래 참고) | 앱 메모리로 찾음(방문당 +350 KB). 누가 붙잡는지는 아직 불가능 |

"방문마다 커짐"과 채워지는 캐시를 구분하는 방법: leaktrail은 N번 방문한 뒤 남은 양과 2N번 방문한 뒤 남은 양을 비교합니다. 캐시는 그대로이고, 누수는 두 배가 됩니다.

## 아직 불가능한 것과 그 이유 {#not-possible-yet-and-why}

- **일반 빌드에서 Android 네이티브 메모리 소유자.** Exact의 Android 빌드는 debuggable도 profileable도 아니어서 플랫폼 프로파일러가 붙을 수 없습니다. 위 측정에는 Exact를 로컬에서 고쳐 만든 profileable 빌드를 썼습니다. 앱 메모리는 어떤 빌드에서도 동작합니다.
- **Android에서 Rust 할당을 누가 호출했는지.** Exact는 Android 라이브러리를 작게 유지하려고 unwind 테이블 없이 빌드합니다. 그래서 할당한 함수만 이름이 나오고, 호출한 쪽은 나오지 않습니다.
- **iOS 패키지.** Exact 체크아웃은 앱 자체의 Swift 패키지를 iOS 개발 빌드에 추가할 수 없고, 패키지의 시뮬레이터 빌드에는 Exact의 패킹된 툴체인이 필요합니다.

- **뒤로 가기 뒤 남은 노드.** Rust 씬은 살아 있는 노드 수를 세지만, 그 수를 앱 바깥에서 볼 수 없습니다. Exact에서 읽기 전용 조회를 제공해야 합니다.
- **TypeScript 메모리.** Exact의 TypeScript 엔진에는 아직 디버거 연결도 힙 스냅샷도 없습니다.

이것들은 Exact 쪽 변경이 필요합니다. 아직 요청하지 않았습니다.

## 요구 사항 {#requirements}

- `exact` 명령이 설치된 Exact 클론(Rust와 Bun 필요, Exact의 README 참고).
- iOS 시뮬레이터, 또는 앱의 디버그 빌드가 있는 Android 에뮬레이터.

Exact 앱에서 검사를 실행하는 방법은 검사가 동작하게 되면 여기에 추가합니다.
