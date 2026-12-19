---
title: Detox
description: leaktrail 아래에서 Detox 테스트를 실행하고 Jest 훅에서 leaktrailCheck()로 누수를 판정합니다. 실제 Android 실행에 쓴 설정도 보여 줍니다.
sidebar:
  order: 3
---

**leaktrail과 함께 실행해 봤나요:** 예. 2026-12-16(Detox 20.51.4 + Jest 29, Android 에뮬레이터)과 2026-12-17(iOS 시뮬레이터, iPhone 18 Pro, iOS 27.0)에, 저장소의 테스트 앱을 개발 빌드로 실행했습니다.

**Detox 공식 문서:**
- [Getting started](https://wix.github.io/Detox/docs/introduction/getting-started/)와 [Project setup](https://wix.github.io/Detox/docs/introduction/project-setup/)(Android와 iOS 네이티브 설정)
- [Device configuration](https://wix.github.io/Detox/docs/config/devices/): 이미 실행 중인 에뮬레이터용 `android.attached`
- [`device` API](https://wix.github.io/Detox/docs/api/device/): `launchApp`, `disableSynchronization`
- [Synchronization troubleshooting](https://wix.github.io/Detox/docs/troubleshooting/synchronization/)

## leaktrail 아래에서 테스트 실행하기 {#run-your-tests-under-leaktrail}

앱의 프로젝트 폴더에서 실행합니다.

```sh
leaktrail e2e -- npx detox test -c android.emu.debug
```

Metro가 실행 중인 상태에서 **debug** 구성을 쓰세요. leaktrail은 릴리스 빌드를 읽을 수 없습니다.

## 테스트에서 판정하기 {#judge-from-the-test}

```js
const { leaktrailCheck, leaktrailReset } = require('leaktrail/e2e-client');

test('chat screen', async () => {
  await leaktrailReset();                          // forget screens from earlier tests
  for (let i = 0; i < 3; i++) {
    await element(by.text('Chat')).tap();
    await element(by.id('back')).tap();
  }
  await leaktrailCheck({ name: 'chat screen', visits: 3 });   // throws on leaks
});
```

- `leaktrailCheck()`는 앱이 아직 실행 중일 때, `device.terminateApp()`이나 스위트가 끝나기 전에 호출하세요.
- `leaktrail e2e` 없이 실행하면 `LEAKTRAIL_URL`이 설정되지 않고 두 헬퍼 모두 아무 일도 하지 않습니다. 테스트는 전과 같이 실행됩니다.
- 옵션과 결과는 [개요](/ko/e2e/overview/#the-in-test-client-node-runners)에 있습니다.

## 실제 실행 출력 {#what-a-real-run-printed}

테스트 파일은 저장소의 `examples/fixture-app/e2e/leaks.test.js`입니다. 테스트가 두 개 있습니다. 깨끗한 화면을 3번, 그다음 타이머 화면을 3번 엽니다.

| 실행 | 결과 |
|---|---|
| `npx detox test`만 실행 | 2개 통과. 헬퍼는 아무 일도 하지 않았습니다. 종료 코드 0, 23초. |
| `leaktrail e2e` 아래에서 | "clean screen"은 통과. "timer screen"은 타이머 누수와 함께 실패. 종료 코드 1, 약 30초. 4번 중 3번 같은 결과였습니다. 아래 참고를 보세요. |
| `leaktrail e2e` 아래에서, iOS 시뮬레이터(2026-12-17, 구성 `ios.sim.debug`) | 같은 결과. 종료 코드 1, 25초. 1번 실행. |

```text
  ✓ clean screen (5424 ms)
  ✕ timer screen (6174 ms)

  ● timer screen

    leaktrail: 1 leak(s) — TickerBadge (timer) held by App.tsx:10

[leaktrail] 1 leak(s): TickerBadge
[leaktrail] E2E command failed (exit 1), including a leaktrail check called from the test
```

:::note
`leaktrail e2e` 아래에서 실행한 4번 중 첫 번째는 설정 직후였는데, Detox 출력 없이 10초 뒤에 종료되었습니다. 원인은 찾지 못했습니다. 다음 3번은 위의 결과가 나왔습니다.
:::

## iOS에서 쓴 설정 {#setup-we-used-on-ios}

`examples/fixture-app/.detoxrc.js`의 iOS 구성은 `npx expo run:ios --port 8092`가 만든 시뮬레이터 Debug 빌드를 가리킵니다. Detox는 앱을 실행할 때 자체 프레임워크를 추가하므로, Detox를 위해 앱을 새로 빌드할 필요가 없었습니다. Detox가 요구하는 대로 `applesimutils`를 (Homebrew로) 설치했습니다.

```js
apps: { 'ios.debug': { type: 'ios.app', binaryPath: 'ios/build/Build/Products/Debug-iphonesimulator/app.app' } },
devices: { simulator: { type: 'ios.simulator', device: { type: 'iPhone 18 Pro' } } },
configurations: { 'ios.sim.debug': { device: 'simulator', app: 'ios.debug' } },
```

## 우리가 쓴 설정(Android, `android/` 폴더가 있는 Expo 프로젝트) {#setup-we-used-android-expo-project-with-an-android-folder}

위 실행에 필요했던 설정입니다. 여러분의 앱에서는 [공식 프로젝트 설정](https://wix.github.io/Detox/docs/introduction/project-setup/)을 따르세요. 단계는 같습니다.

1. `npm i -D detox jest@29`
2. `android/build.gradle`의 `allprojects.repositories`에 추가:
   ```groovy
   maven { url "$rootDir/../node_modules/detox/Detox-android" }
   ```
3. `android/app/build.gradle`:
   ```groovy
   defaultConfig {
       testBuildType System.getProperty("testBuildType", "debug")
       testInstrumentationRunner "androidx.test.runner.AndroidJUnitRunner"
   }
   dependencies {
       androidTestImplementation("com.wix:detox:+")
   }
   ```
4. 공식 설정대로 `android/app/src/androidTest/java/<your package>/DetoxTest.java`를 만듭니다.
5. `.detoxrc.js`와 `e2e/jest.config.js`. 우리 파일은 `examples/fixture-app/`에 있습니다.

<details>
<summary>테스트는 왜 Detox 동기화를 껐나요?</summary>

Detox는 JavaScript 타이머를 포함해 앱이 한가해질 때까지 기다립니다. 테스트 앱의 타이머 화면은 일부러 `setInterval`을 누수시키고, 그 타이머는 화면이 닫힌 뒤에도 계속 돕니다. 그래서 테스트는 `device.disableSynchronization()`을 호출하고 대신 `waitFor(...)`로 요소를 기다립니다. 동기화를 켠 상태로는 실행해 보지 않았습니다. 앱에 누수된 타이머가 있으면 Detox도 그 타이머를 기다릴 수 있습니다. leaktrail이 그 타이머를 알려 줄 것입니다.

</details>

## 참고 {#notes}

- **Expo:** `npx expo prebuild --clean`은 `android/`를 다시 쓰고 위의 수정을 지웁니다. 커뮤니티 config plugin인 [`@config-plugins/detox`](https://www.npmjs.com/package/@config-plugins/detox)는 이 수정을 prebuild 중에 대신 해 줍니다. 우리는 시험하지 않았습니다.
- **포트:** Metro가 8081이 아니면 `-PreactNativeDevServerPort=<port>`로 빌드하고 leaktrail에 `--port <port>`를 넘기세요.
- **에뮬레이터 공간:** `android.attached`를 쓰면 Detox가 앱을 지웠다가 다시 설치합니다. 우리의 145 MB 디버그 APK(CPU 유형 4개)는 여유 공간이 440 MB인 에뮬레이터에 들어가지 않았습니다. 에뮬레이터의 유형만 빌드하자(`-PreactNativeArchitectures=arm64-v8a`) 47 MB가 되었습니다.
- 클라우드 디바이스 팜은 여러분 컴퓨터의 Metro에 닿을 수 없습니다.
