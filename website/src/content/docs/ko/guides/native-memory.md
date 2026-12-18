---
title: 네이티브 메모리
description: React Native가 삭제한 뒤에도 살아 있는 네이티브 뷰, 네이티브 메모리를 붙잡는 주체, 클래스별 네이티브 객체, 이미지를 다룹니다.
sidebar:
  order: 7
---

모든 누수가 JavaScript에 있는 것은 아닙니다. 네이티브 뷰, 네이티브 모듈, 이미지도 화면이 닫힌 뒤 메모리를 붙잡을 수 있습니다. [앱 메모리](/ko/guides/growth-and-app-memory/#app-memory)가 방문할 때마다 올라가는데 JS 힙은 그대로라면 이 페이지를 보세요.

leaktrail에는 네이티브 도구가 네 가지 있습니다. 각각 일부 플랫폼에서만 동작합니다.

| 도구 | iOS 시뮬레이터 | Android | 실행 시점 |
|---|---|---|---|
| [네이티브 뷰](#native-views) | 예, `leaktrail native --launch`로 | 디버그 빌드, Expo Go 제외 | iOS: 항상. Android: Confirm 때. |
| [네이티브 메모리 소유자](#native-memory-owners-android) | — | Android 10 이상의 디버그 빌드, Expo Go 제외 | 커짐 검사나 `run --flow` 중 |
| [클래스별 네이티브 객체](#native-objects-by-class-ios-simulator) | 예, `--ios-classes`로 | — | 커짐 검사나 `run --flow` 중 |
| [이미지](#pictures-bitmaps) | — | 디버그 빌드 | Confirm 때 |

이 중 어느 것도 실기기 iPhone에서는 동작하지 않습니다. leaktrail은 실기기에서 시험하지 않았습니다.

## 네이티브 뷰 {#native-views}

네이티브 뷰는 React Native가 삭제했는데 네이티브 코드의 무언가가 여전히 붙잡고 있을 때 **누수**입니다. React Native가 재사용하려고 풀에 보관하는 뷰는 설계상 그런 것이며 보고하지 않습니다.

### iOS 시뮬레이터 {#ios-simulator}

iOS 시뮬레이터에서 leaktrail은 앱이 실행될 때 작은 라이브러리(dylib)를 앱에 로드합니다. 프로젝트에는 아무것도 추가되지 않습니다.

```sh
leaktrail native --launch                          # Expo Go (default bundle id host.exp.Exponent)
leaktrail native --launch --bundle com.example.app # your development build
leaktrail native                                   # read the current report
```

- `--launch`는 부팅된 시뮬레이터에서 라이브러리를 로드한 채로(`DYLD_INSERT_LIBRARIES`를 통해) 앱을 다시 실행합니다. Expo Go라면 이어서 `exp://127.0.0.1:<port>`를 엽니다.
- `--launch` 없이 실행하면 라이브러리의 마지막 보고서를 출력하고, 네이티브 의심 항목을 찾았으면 1로 종료합니다.
- 부팅된 시뮬레이터가 여러 개면 `--udid`를 넘기세요.
- 라이브러리를 먼저 빌드해야 합니다. 없으면 leaktrail이 `build the dylib first: <path to packages/native-ios/build.sh>`라고 알려 줍니다.

보고서는 삭제된 뷰, 재사용을 위해 풀에 들어간 뷰, 해제된 뷰, 아직 해제되지 않은 뷰를 나열합니다. 각 의심 항목에는 클래스, `testID`, `nativeID`, 개수, 가장 오래된 것의 나이가 있습니다. 라이브러리는 2초마다 보고서를 씁니다. 대시보드의 **Native views** 페이지와 MCP 도구 `leaktrail_status`에서도 볼 수 있습니다.

### Android 디버그 빌드 {#android-debug-builds}

Android에서 leaktrail은 Confirm 때(대시보드 Confirm, `check`, `run`, `e2e`, MCP `leaktrail_check`) **Java 힙 덤프**를 찍습니다. React Native가 삭제했는데 네이티브 코드가 여전히 붙잡고 있는 네이티브 뷰를 다음 정보와 함께 나열합니다.

- 보유자: 정적 필드, 리스너 목록(직접 만든 것이나 창의 `ViewTreeObserver` 같은 Android 것), 대기 중인 `Handler` 메시지, 또는 실행 중인 스레드(이름 표시)
- 뷰를 렌더링한 컴포넌트와 그 `testID`
- 참조 경로와 보유 크기

Confirm과 Confirm 사이에는 앱 안에서 아무것도 실행되지 않습니다. 덤프는 앱을 멈춥니다(README 기준 약 1–1.5초).

| 옵션 | 의미 |
|---|---|
| `--no-native` | 힙 덤프를 건너뜁니다. |
| `--keep-dump f.hprof` | 덤프 파일을 남겨 둡니다. |

Expo Go나 릴리스 빌드에서는 동작하지 않습니다. 이때 보고서에 이유가 나옵니다. 예:

```
native (Android): not checked — Expo Go: native views need a debug build of the app (npx expo run:android)
```

**일반적인 해결책:** 네이티브 코드에서 고칩니다. 뷰가 버려질 때 목록을 비우거나, 리스너 등록을 해제하거나, `removeCallbacks`를 호출하거나, 스레드를 멈추세요. 보유자의 클래스가 라이브러리에 속한다면 그 라이브러리를 고쳐야 할 가능성이 큽니다.

## 네이티브 메모리 소유자(Android) {#native-memory-owners-android}

커짐 검사(`leaktrail growth`, 대시보드의 **Grows every visit**, MCP 커짐 도구) 중과 방문이 3번 이상인 `leaktrail run --flow` 중에, leaktrail은 `adb`를 통해 Android 자체 힙 프로파일러인 **heapprofd**로 네이티브 할당을 기록합니다.

**방문하는 동안 할당되었고 Java GC 뒤에도 남아 있는** 메모리를, 할당 지점에 가장 가까운 앱 코드별로 묶어 나열합니다.

- 앱 자체 `.so` 안의 C/C++ 함수. 빌드 폴더에 있는 strip되지 않은 사본에서 이름을 가져오며 `file:line`이 붙습니다. Android NDK(`llvm-symbolizer`)가 필요하며, `ANDROID_HOME` 또는 `ANDROID_SDK_ROOT`로 찾습니다.
- 또는 Java/Kotlin 메서드. 예를 들어 `Bitmap`을 붙잡는 필드입니다.

각 소유자에는 방문당 크기, 어디에서 "호출되었는지(called from)", 짧은 스택이 있습니다. React Native의 디버그 전용 `LeakChecker`, React Native DevTools, 에뮬레이터의 그래픽 드라이버는 앱이 아닌 것으로 따로 나열합니다.

대시보드는 **Grows every visit**에서 검사한 화면마다 그 아래에 소유자를 보여 줍니다. 터미널은 소유자마다 `native` 줄을 추가합니다. 텍스트 보고서에는 **NATIVE MEMORY OWNERS** 섹션이 있습니다.

### 요구 사항과 한계 {#requirements-and-limits}

- **Android 10(API 29)** 이상의 Android **디버그 빌드**. 릴리스 빌드와 Expo Go는 안 됩니다.
- 64 KB 미만의 할당은 **샘플링**합니다(64 KB마다 하나). 그래서 크기는 추정입니다. 테스트 앱에서 방문당 2,000 × 64 B는 실제 125 KB에 대해 112–160 KB로 나왔습니다. 64 KB 이상의 할당은 정확합니다.
- 캐시가 나중에(메모리가 부족할 때) 해제할 메모리도 남아 있는 것으로 셉니다. "a cache on the stack"이라고 적힌 줄은 한도에 이르면 커지기를 멈출 수 있습니다. 더 여러 번 방문하세요.
- 심볼 없는 미리 빌드된 라이브러리(예: Maven에서 받은 Hermes)의 함수는 `?`로 표시됩니다.
- 방문당 32 KB 미만을 붙잡는 소유자는 나열하지 않습니다.
- 기록은 `--no-native-heap`으로 끕니다.

측정한 비용(Android 에뮬레이터)은 [비용](/ko/concepts/cost/#native-memory-owners-android)을 참고하세요.

## 클래스별 네이티브 객체(iOS 시뮬레이터) {#native-objects-by-class-ios-simulator}

iOS 시뮬레이터에는 할당 스택이 없습니다. 대신 `--ios-classes`를 쓰면 leaktrail이 방문 전후에 앱에 대해 macOS `heap`을 실행합니다. 방문당 인스턴스가 늘어난 클래스를, 그 클래스가 속한 바이너리와 함께 나열합니다.

- Objective-C, Swift, vtable이 있는 C++ 클래스
- 평균적으로 방문당 16 KB 이상 늘어난 클래스만

```sh
leaktrail growth --ios-classes
leaktrail run --flow my.flow.json --ios-classes
leaktrail ui --ios-classes
```

MCP에서는 `leaktrail_growth_start`에 `iosClasses: true`를 넘기세요.

한계:

- 시뮬레이터 전용이고, 클래스만 보며, 호출 스택은 없습니다. 클래스가 없는 메모리 블록은 여기서 **소유자가 없습니다**.
- 방문 전체의 평균일 뿐, 방문할 때마다 늘어난다는 증거는 아닙니다. 아직 채워지는 중인 캐시도 셉니다.
- Expo Go에서 스캔마다 Mac에서 8–15초 걸렸습니다. 앱은 계속 실행되었습니다(스캔 중 가장 긴 JS 타이머 간격 113 ms).

스캔 시간 때문에 기본으로 꺼져 있습니다. 플래그가 없으면 커짐 결과에 다음과 같이 나옵니다. `iOS simulator: off by default, each scan adds about 10 s; add --ios-classes (MCP: iosClasses) for objects by class`

## 이미지(비트맵) {#pictures-bitmaps}

Android 디버그 빌드에서는 Confirm 때 찍는 힙 덤프가 이미지도 나열합니다.

- **삭제된 뷰**가 붙잡는 비트맵
- **정적 필드**에 있는 비트맵(아무것도 이것을 제거하지 않음)
- **그려지는 크기보다 훨씬 크게 디코딩된** 이미지: 너비와 높이 모두 그려지는 크기의 두 배를 넘고, 256 KB 이상인 것

대시보드는 **Native views** 아래에 **Pictures (bitmaps)** 항목으로 보여 줍니다. 텍스트 보고서에는 `IMAGE`와 `LARGE` 줄이 있습니다.

크기는 **추정**입니다. 너비 × 높이 × 4바이트로 계산합니다.

큰 이미지의 **일반적인 해결책:** 보여 주기 전에 크기를 줄이거나 `resizeMethod="resize"`를 쓰세요.
