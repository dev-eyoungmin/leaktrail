---
title: 여러 기기
description: 하나 이상의 Metro 포트에 있는 여러 앱을 지켜보고, --device, --serial, --udid로 앱 하나를 고릅니다.
sidebar:
  order: 3
---

Metro에 앱을 여러 개 동시에 붙여 실행할 수 있습니다. 예를 들어 Metro 하나에 iOS 시뮬레이터와 Android 에뮬레이터를 붙이거나, Metro 포트 두 개에 프로젝트 두 개를 띄울 수 있습니다.

## 대시보드는 모든 앱에 붙습니다 {#the-dashboard-attaches-to-every-app}

`leaktrail`(또는 `leaktrail ui`)은 지켜보는 Metro 포트에 있는 **모든 앱**에 붙습니다. 앱마다 디버거 연결이 따로 생깁니다.

```sh
leaktrail                        # every app on Metro :8081
leaktrail --port 8081,8082       # every app on two Metro servers
```

- `--port`에 쉼표로 구분한 목록을 줄 수 있는 것은 `ui`뿐입니다. 다른 명령은 목록의 첫 번째 포트를 씁니다.
- 앱이 다시 로드되어도 목록에서 자리를 유지합니다.
- 아직 앱이 없는 포트는 "waiting" 줄로 표시됩니다. Metro가 실행 중이지 않은 포트는 그렇다고 표시됩니다.

### 검사는 앱별로 합니다 {#checks-are-per-app}

**Check now**, **Confirm**, 자동 검사는 한 번에 앱 하나에서 실행됩니다. Confirm은 실행되는 앱만 멈춥니다.

### 대시보드에서 {#in-the-dashboard}

- 사이드바에 **Devices** 목록이 있습니다("Devices 2 of 3": 전체 중 연결된 수). 각 줄에는 점(연결되면 초록색)과, 열려 있는 의심 항목과 누수의 수를 빨간색으로 보여 줍니다.
- 기기를 고르면 그 기기의 Live 페이지, 타임라인, 누수, 메모리를 볼 수 있습니다. 모든 페이지가 그 기기로 바뀝니다.
- **All devices**는 기기들을 표 하나로 비교합니다(앱, 기기, OS, 상태).

두 기기에 있는 같은 앱은 두 번 검사됩니다. 한 기기에서만 나오는 누수는 네이티브 모듈이나 뷰 같은 플랫폼 코드에서 오는 경우가 많습니다.

### 터미널에서 {#in-the-terminal}

터미널 UI는 기기마다 한 줄씩 보여 주며, 각 줄에는 다음이 있습니다.

- 선택된 기기에 `▸`
- 점(`●` 연결됨, `○` 대기 중)
- 번호와 `pixel9`, `iphone17` 같은 짧은 **태그**. 한 기기에서 앱 두 개가 실행 중이면 태그는 앱 id에서 가져옵니다.

모든 이벤트 줄은 해당 앱의 태그로 시작합니다. 누수 링크에는 기기가 들어갑니다. 예: `http://127.0.0.1:4410/?dev=d2#/leak/L1`

`1`–`9`를 눌러 `c`(check now), `s`(confirm), `a`(copy for agent), `g`(growth)가 동작할 앱을 고릅니다.

## 앱 하나 고르기 {#pick-one-app}

leaktrail을 앱 하나로 한정하려면 다음 옵션 중 하나를 쓰세요.

| 옵션 | 일치시키는 대상 |
|---|---|
| `--device "<text>"` | 기기 이름의 일부(예: `"iPhone 17"`, `"Pixel"`). 에뮬레이터의 AVD 이름, 정확한 앱 id, adb 시리얼, 시뮬레이터 UDID, Metro의 기기 id도 됩니다. |
| `--serial <adb serial>` | adb 시리얼로 지정한 Android 기기 하나(예: `emulator-5554`). 이때 `adb reverse`는 그 기기에만 추가됩니다. |
| `--udid <udid>` | iOS 시뮬레이터 하나. UDID는 시뮬레이터의 네이티브 계층과 앱 메모리에도 쓰입니다. |

```sh
leaktrail --device "iPhone 17"
leaktrail check --serial emulator-5554
leaktrail watch --udid 1A2B3C4D-...
```

한 기기에 앱이 두 개 있나요(예: Expo Go와 개발 빌드)? 앱 id로 고르세요. `--device host.exp.exponent`

`--device`를 쓰면 대시보드는 그 앱 하나에만 붙습니다. 텍스트가 여러 앱과 일치하거나 하나도 일치하지 않으면, 터미널이 앱 목록을 보여 주고 번호를 누르라고 묻습니다.

### 다른 명령은 선택이 필요합니다 {#other-commands-need-a-choice}

`watch`, `status`, `check`, `run`, `growth`, `e2e`와 MCP 도구는 앱 하나에 붙습니다. Metro에 앱이 여러 개 있는데 하나를 고르지 않았다면, 멈추고 앱 목록을 보여 줍니다.

```
2 apps on Metro :8081: "iPhone 17" (iOS, com.example.app), "Pixel 9" (Android, com.example.app).
Pick one: device "<part of the name>" (CLI: --device, or --serial for adb, --udid for an iOS simulator; MCP: the device argument).
```

leaktrail은 앱을 몰래 고르지 않습니다. MCP 도구에서는 `device` 인자를 넘기세요. [문제 해결](/ko/help/troubleshooting/#several-apps-on-metro-ambiguous)을 참고하세요.

## 기기 id {#device-ids}

대시보드는 앱을 찾은 순서대로 `d1`, `d2`, …로 부릅니다. 이 id는 leaktrail 실행 한 번에만 속합니다. leaktrail이 시작될 때마다 `d1`부터 다시 시작합니다. 이전 실행의 대시보드 탭이나 링크가 현재 실행에 없는 id를 가리킬 수 있는데, 이때 응답은 `no device dN`입니다. 대시보드 페이지를 새로 고침하세요.
