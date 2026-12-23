---
title: 설치
description: 요구 사항과 npm에서 leaktrail을 설치하는 방법입니다.
sidebar:
  order: 2
---

## 요구 사항 {#requirements}

- Metro를 실행하는 컴퓨터에 **Node.js 22 이상**.
- **Metro**가 제공하는, **Hermes**를 쓰는 **React Native 앱**의 **개발 빌드**(또는 Expo Go).
- **iOS 시뮬레이터** 또는 **Android 에뮬레이터**.
  - Android 앱은 `adb reverse`로 Metro에 연결합니다. 없으면 leaktrail이 추가합니다(이를 위해 `PATH`에 `adb`가 있어야 합니다).

leaktrail은 Metro와 같은 컴퓨터에서 실행해야 합니다.

일부 기능은 조건이 더 있습니다. 기능별 가이드를 참고하세요.

| 기능 | 추가 요구 사항 |
|---|---|
| 네이티브 뷰, iOS | iOS 시뮬레이터. 라이브러리를 불러온 상태로 앱을 다시 실행합니다(`leaktrail native --launch`) |
| 네이티브 뷰, Android | 앱의 디버그 빌드(Expo Go 아님) |
| 네이티브 메모리 소유자, Android | Android 10(API 29) 이상의 디버그 빌드, Expo Go 아님 |
| 클래스별 네이티브 객체, iOS | iOS 시뮬레이터, `--ios-classes` |
| 그림(비트맵) | Android 디버그 빌드 |
| 개발 전용 필터 | 프로젝트의 `hermesc` 컴파일러(`hermes-compiler` 또는 `react-native/sdks/hermesc`), 앱과 같은 Hermes 릴리스 |

:::note
leaktrail은 실기기에서 테스트하지 않았습니다. [한계](/ko/concepts/limitations/)를 참고하세요.
:::

## npm으로 설치 {#install-with-npm}

앱 프로젝트 폴더에서 leaktrail을 개발 의존성으로 추가합니다.

```sh
npm i -D leaktrail
```

그다음 `npx`로 실행합니다.

```sh
npx leaktrail
```

- `npx leaktrail`은 먼저 설치하지 않아도 동작합니다. npx가 패키지를 내려받습니다.
- 이 문서는 명령을 `leaktrail ...`로 적습니다. 프로젝트에서는 `npx leaktrail ...`로 입력하거나, 명령을 `package.json` 스크립트에 넣으세요.

## 소스에서 실행 {#from-source}

leaktrail 자체를 개발하려면 저장소 체크아웃에서 실행합니다.

```sh
git clone https://github.com/dev-eyoungmin/leaktrail.git
cd leaktrail/packages/cli && npm install && npm run build
node dist/bin/leaktrail.js --help
```

[개발](/ko/contributing/development/)을 참고하세요.

## 설치 확인 {#check-the-install}

```sh
npx leaktrail --version     # prints the version, e.g. 0.1.1
npx leaktrail --help        # lists every command and flag
```

## 다음 단계 {#next}

- [빠른 시작](/ko/getting-started/quick-start/): 첫 누수를 찾습니다.
- [CLI 레퍼런스](/ko/reference/cli/): 모든 명령과 플래그.
