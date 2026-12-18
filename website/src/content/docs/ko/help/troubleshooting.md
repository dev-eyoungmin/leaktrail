---
title: 문제 해결
description: 자주 겪는 문제와 그때 leaktrail이 출력하는 메시지 원문입니다.
sidebar:
  order: 1
---

아래 메시지는 leaktrail 코드에서 그대로 가져왔습니다. `<angle brackets>`처럼 꺾쇠괄호 안의 부분은 환경에 따라 바뀝니다. CLI는 오류를 `leaktrail: <message>` 형태로 출력하고 코드 2로 종료합니다.

## Metro가 실행 중이 아님 {#metro-is-not-running}

**터미널 UI:**

```
✕ Metro      not running on :8081
             start your app first: npx expo start  or  npx react-native start
             Metro on another port: npx leaktrail --port 8082
             leaktrail keeps waiting and connects when Metro starts
```

**해결 방법:**

- Metro를 시작하세요(`npx expo start` 또는 `npx react-native start`).
- Metro가 다른 포트에서 돌면 `--port`를 넘기세요.

대시보드와 `leaktrail watch`는 계속 기다립니다. 한 번 실행하고 끝나는 명령(`check`, `run`, `status`, `growth`)은 Metro가 응답하지 않으면 연결 오류로 실패합니다.

## Metro에 앱이 없음 {#no-app-on-metro}

```
no debuggable app on Metro :8081
```

`leaktrail watch`는 대신 아래를 출력하고 계속 시도합니다.

```
waiting for a development app on Metro :8081 ...
```

**원인과 해결:**

- 앱이 열려 있지 않습니다. 시뮬레이터나 에뮬레이터에서 여세요.
- 앱이 **릴리스 빌드**입니다. 릴리스 빌드에는 디버거 연결이 없습니다. 개발 빌드를 쓰세요.
- **Android:** 앱이 Metro에 닿지 못합니다. [adb reverse](#android-adb-reverse)를 참고하세요.
- Metro가 다른 포트에서 돕니다. `--port`를 넘기세요.

## Metro에 앱이 여러 개(AMBIGUOUS) {#several-apps-on-metro-ambiguous}

```
2 apps on Metro :8081: "<device>" (iOS, <app id>), "<device>" (Android, <app id>).
Pick one: device "<part of the name>" (CLI: --device, or --serial for adb, --udid for an iOS simulator; MCP: the device argument).
```

leaktrail은 앱을 스스로 고르지 않습니다. 하나를 고르세요.

```sh
leaktrail check --device "iPhone 17"
leaktrail check --serial emulator-5554
leaktrail check --udid <simulator udid>
```

MCP 도구에서는 `device` 인자를 넘기세요. 대시보드(`leaktrail` / `leaktrail ui`)는 모든 앱에 붙으므로 이 작업이 필요 없습니다. [여러 기기](/ko/guides/several-devices/)를 참고하세요.

관련 메시지:

| 메시지 | 의미 |
|---|---|
| `"<text>" matches 2 apps on Metro :8081: ...` | `--device` 텍스트가 너무 짧습니다. 이름을 더 길게 쓰세요. |
| `no app on Metro :8081 matches "<text>". Apps: ...` | 맞는 앱이 없습니다. 메시지에 앱 목록이 나옵니다. |
| `2 apps on <serial> use Metro :8081: <app ids>. Pick one by app id: device "<app id>"` | Android 기기 하나에 앱이 두 개 있습니다(예: Expo Go와 디버그 빌드). 앱 id를 넘기세요. |

## 소스 맵이 있는 JS 번들이 없음 {#no-js-bundle-with-a-source-map}

```
the app has no JS bundle with a source map: leaktrail needs a development build served by Metro
```

leaktrail이 Metro에서 앱을 찾았지만, 불러온 스크립트 중 소스 맵이 있는 것이 없습니다. 보통 JS가 개발 모드의 Metro에서 제공되지 않는다는 뜻입니다. 예를 들어 릴리스 번들인 경우입니다. Metro가 제공하는 개발 빌드를 쓰세요.

붙는 단계에서도 비슷한 메시지가 나옵니다.

```
React DevTools hook not found: is this a development build?
```

leaktrail에는 React DevTools 훅이 필요한데, 이 훅은 개발 빌드에만 있습니다.

## Android: adb reverse {#android-adb-reverse}

Android 앱은 `adb reverse`로 컴퓨터의 Metro에 닿습니다. 없으면 leaktrail이 추가하고 그 사실을 알려 줍니다.

```
adb reverse tcp:8081 on emulator-5554 (Expo Go: open exp://127.0.0.1:8081)
```

그래도 Android 앱이 Metro에 닿지 못하면:

- `adb`가 `PATH`에 있는지, `adb devices`가 기기를 `device`로 보여 주는지 확인하세요.
- 직접 추가하세요: `adb reverse tcp:8081 tcp:8081`.
- **Expo Go:** `exp://127.0.0.1:<port>`를 여세요. LAN 주소는 다시 불러올 때 깨집니다.
- Android 기기가 여러 대라면 `--serial`로 `adb reverse`를 한 대로 제한합니다.

## Expo Go와 네이티브 메모리 {#expo-go-and-native-memory}

JS 검사는 Expo Go에서 동작합니다. 일부 네이티브 도구는 동작하지 않습니다.

| 메시지 | 해결 |
|---|---|
| `native (Android): not checked — Expo Go: native views need a debug build of the app (npx expo run:android)` | `npx expo run:android`로 디버그 빌드를 만드세요. |
| `NATIVE MEMORY OWNERS: not recorded (Expo Go cannot be recorded: use a debug build (npx expo run:android))` | 위와 같습니다. |
| `<package> is not a debuggable build: heap dumps need a debug build (npx expo run:android)` | Android 앱이 릴리스 빌드입니다. |
| `the app is a release build: native memory can be recorded in debug builds only` | 위와 같으며, 네이티브 메모리 소유자의 경우입니다. |
| `Android <n> is too old (needs Android 10, API 29)` | Android 10 이상의 에뮬레이터 이미지를 쓰세요. |
| `heapprofd recorded nothing: was the app restarted, or is it not a debug build?` | 디버그 빌드에서, 앱을 재시작하지 말고 커짐 검사를 다시 실행하세요. |
| `iOS simulator: off by default, each scan adds about 10 s; add --ios-classes (MCP: iosClasses) for objects by class` | iOS에서 클래스별 네이티브 객체를 보려면 `--ios-classes`를 추가하세요. |

iOS 시뮬레이터에서 `leaktrail native --launch`는 Expo Go와 함께 동작합니다(기본 번들 id입니다). [네이티브 메모리](/ko/guides/native-memory/)를 참고하세요.

## "no device dN" {#no-device-dn}

```
no device d3
```

대시보드는 leaktrail을 한 번 실행하는 동안 찾은 순서대로 앱에 `d1`, `d2`, … 이름을 붙입니다. leaktrail을 시작할 때마다 id는 `d1`부터 다시 시작합니다. 이전 실행에서 연 대시보드 탭이나 터미널 링크(`?dev=d3`)는 이번 실행에 없는 id를 가리킬 수 있습니다. 대시보드 페이지를 새로 고치거나 기기를 다시 고르세요.

## 앱이 이전 leaktrail 런타임을 실행 중 {#the-app-runs-an-older-leaktrail-runtime}

```
leaktrail: the app runs leaktrail runtime <old>, this leaktrail has <new>. Reload the app (press r in Metro) to use the new one.
```

런타임은 앱을 다시 불러올 때까지 앱에 남아 있습니다. 앱을 다시 불러오세요.

## Confirm과 검사 문제 {#confirm-and-check-problems}

| 메시지 | 의미 |
|---|---|
| `a check is already running` | 실행 중인 검사가 끝날 때까지 기다리세요. |
| `no app connected` | 지금 대시보드에 연결된 앱이 없습니다. |
| `Development-only references were not filtered (<reason>): a path may exist only in development builds.` | leaktrail이 [개발 전용 필터](/ko/concepts/how-it-works/#4-development-only-references)를 실행하지 못했습니다. 이유로는 `hermesc not found in the project (hermes-compiler / react-native/sdks/hermesc)`와 `hermesc <version> does not match the app's Hermes <version>` 등이 있습니다. 보고된 경로가 개발 빌드에만 있을 수 있습니다. |
| `The heap snapshot is inconsistent (<n> edges without a node, not located): retainer paths may be wrong. Run the check again.` | 검사를 다시 실행하세요. |

개발 빌드를 오래 실행할수록 검사가 느려집니다. React DevTools가 닫힌 화면을 붙잡고 있어서 힙과 스냅샷이 커지기 때문입니다. 저희 테스트에서는 앱을 재시작하지 않고 흐름(flow)을 20번 넘게 실행하자 스냅샷이 272MB에 이르렀고 검사가 400초 안에 끝나지 않았습니다. 재시작 후에는 같은 검사가 18초 걸렸습니다(스냅샷 24–28MB). 긴 테스트를 연달아 돌릴 때는 중간에 앱을 재시작하세요.

## 커짐 검사 문제 {#growth-check-problems}

| 메시지 | 의미 |
|---|---|
| `the app reloaded since the growth check started (object ids start over): start it again` | 커짐 검사를 다시 시작하고, 중간에 다시 불러오지 마세요. |
| `How many times did you open and close the screen? Enter it in Visits (leaktrail saw no screen close to count)` | 대시보드: 방문 횟수를 입력하세요. |
| `start the growth check first` | 대시보드: Check 전에 Start를 누르세요. |
| `call leaktrail_growth_start first (same port and device)` | MCP: 같은 `port`와 `device`로 시작 도구를 먼저 호출하세요. |

## E2E 문제 {#e2e-problems}

| 메시지 | 의미 |
|---|---|
| `the app is not running on Metro (port <port>); call the check before the runner closes the app` | 앱이 사라진 뒤에 테스트 안 검사가 실행됐습니다. 더 일찍 호출하세요. |
| `no check ran: the app was not running after the E2E command. Call the check from inside the test (see leaktrail/e2e-client / e2e/maestro-check.js) before the runner closes the app.` | 러너가 마지막에 앱을 닫았습니다. [테스트 안 클라이언트](/ko/e2e/overview/#from-inside-a-test)를 쓰세요. |
| `usage: leaktrail e2e [options] -- <E2E command>` | 러너의 명령을 `--` 뒤에 쓰세요. |

## iOS 시뮬레이터 네이티브 뷰 {#ios-simulator-native-views}

| 메시지 | 의미 |
|---|---|
| `no booted iOS simulator` | 먼저 시뮬레이터를 부팅하세요. |
| `<n> simulators are booted; pass --udid:` | 목록에 나온 UDID 중 하나로 `--udid`를 넘기세요. |
| `build the dylib first: <path>` | `packages/native-ios/build.sh`로 네이티브 라이브러리를 빌드하세요. |
| ``native: not watching (launch the app with `leaktrail native --launch`)`` | 앱이 라이브러리와 함께 실행되지 않았거나, 라이브러리의 보고가 15초보다 오래됐습니다. |

## 기타 메시지 {#other-messages}

| 메시지 | 의미 |
|---|---|
| `give the reason this leak is accepted` | `leaktrail ignore`에는 `--reason`이 필요합니다. |
| `give a leak signature (or a component name)` | `leaktrail ignore`에는 시그니처나 `--component`가 필요합니다. |
| `no clipboard tool found (pbcopy, clip, wl-copy or xclip)` | 터미널의 "Copy for agent"에는 이 도구 중 하나가 필요합니다. |
| `unknown command: <name>` | `leaktrail --help`를 확인하세요. |

## Confirm이 확인하지 않는 의심 항목 {#a-suspect-that-confirm-does-not-confirm}

예상된 일입니다. 의심 항목은 감시 중에 나오는 신호입니다. Confirm은 도구만 붙잡고 있는 참조를 제외합니다. React DevTools, React 자체의 관리용 데이터, Hermes 디버그 스코프입니다. 이들은 **not leaks**(누수 아님)로 나옵니다.

열려 있는 React Native DevTools 창도 `console.log`에 넘긴 객체를 붙잡고 있을 수 있습니다. leaktrail은 판단 전에 디버거의 콘솔 기록을 지우지만, 이미 열려 있는 DevTools 창은 화면에 보이는 것을 계속 붙잡습니다.
