---
title: Maestro
description: leaktrail 아래에서 Maestro 흐름을 실행하고, runScript로 흐름 안에서 누수를 판정하는 방법과 실제 실행 출력을 보여 줍니다.
sidebar:
  order: 2
---

**leaktrail과 함께 실행해 봤나요:** 예. 2026-12-16(Maestro 2.10.0, Android 에뮬레이터)과 2026-12-17(iOS 시뮬레이터, iPhone 18 Pro, iOS 27.0)에, 저장소의 테스트 앱을 개발 빌드로 실행했습니다.

**Maestro 공식 문서:**
- [Maestro 문서](https://docs.maestro.dev/)와 [Quickstart](https://docs.maestro.dev/get-started/quickstart)(설치)
- [`runScript`](https://docs.maestro.dev/reference/commands-available/runscript): 아래 leaktrail 스크립트를 실행합니다
- [Make HTTP requests](https://docs.maestro.dev/maestro-flows/javascript/make-http-requests): 스크립트가 쓰는 `http.post`
- [`launchApp`](https://docs.maestro.dev/reference/commands-available/launchapp): `stopApp` / `clearState`로 앱을 다시 시작합니다

## leaktrail 아래에서 흐름 실행하기 {#run-your-flows-under-leaktrail}

앱의 프로젝트 폴더에서 실행합니다.

```sh
leaktrail e2e --visits 3 -- maestro test .maestro/
```

다른 설정이 없으면, leaktrail은 Maestro가 끝난 뒤 앱이 아직 실행 중일 때 한 번 판정합니다.

## 흐름 안에서 판정하기 {#judge-inside-the-flow}

Maestro의 JavaScript는 여러분의 컴퓨터에서 실행되므로 `127.0.0.1`로 leaktrail에 닿습니다. leaktrail에는 스크립트 두 개가 함께 들어 있습니다.

| 스크립트 | 하는 일 | 앱을 멈추나요 |
|---|---|---|
| `node_modules/leaktrail/e2e/maestro-reset.js` | 이 시점 이전에 닫힌 화면을 잊습니다. 실행 중인 앱을 다시 쓰는 흐름의 시작에 넣으세요. `env`에 선택 사항인 `NAME`을 주면 대시보드에 이름이 붙습니다. | 아니요 |
| `node_modules/leaktrail/e2e/maestro-check.js` | 지금 판정합니다. 누수를 찾으면 단계가 실패합니다. | 예: GC 한 번 + 힙 스냅샷 |

```yaml
appId: com.example.app
---
- launchApp
- runScript: ../node_modules/leaktrail/e2e/maestro-reset.js
- repeat:
    times: 3
    commands:
      - tapOn: "Chat"
      - back
- runScript:
    file: ../node_modules/leaktrail/e2e/maestro-check.js
    env:
      NAME: chat flow
      VISITS: 3
```

- `runScript` 경로는 흐름 파일 기준의 상대 경로입니다. 위 경로는 프로젝트의 `.maestro/` 폴더에 있는 흐름 기준입니다.
- `NAME`은 보고서에서 검사의 이름입니다. `VISITS`는 흐름이 화면을 연 횟수입니다.
- `--ctl-port`를 바꿨다면 `env`에 `LEAKTRAIL_CTL_PORT`도 넘기세요.
- 스크립트는 결과를 `output.leaktrail`에 넣으므로, 이후 단계에서 읽을 수 있습니다.
- 검사 뒤에 앱이 닫힌다면, 검사를 `stopApp`이나 `clearState`가 있는 `launchApp` **앞에**, 또는 흐름이 끝나기 전에 두세요.

## 실제 실행 출력 {#what-a-real-run-printed}

테스트 앱에 대해 흐름 세 개를 실행했습니다. 저장소의 `examples/e2e/maestro/`에 있으며, 앱 폴더에서 실행했습니다.

| 흐름 | 하는 일 | 결과 |
|---|---|---|
| `timer-leak.yaml` | 타이머 화면을 3번 연 뒤 `maestro-check.js` | 단계가 타이머 누수와 함께 실패했습니다. 종료 코드 1, 전체 40초. |
| `clean.yaml` | `maestro-reset.js`, 깨끗한 화면 3번, 그다음 `maestro-check.js` | 통과: GC 뒤에 남아 있는 닫힌 것이 없었습니다. 종료 코드 0. |
| iOS 시뮬레이터에서 `timer-leak.yaml`, `clean.yaml`(2026-12-17) | `maestro --device <udid> test …`로 같은 흐름 실행 | 같은 결과: 타이머 누수는 종료 코드 1, 깨끗한 화면은 종료 코드 0. |
| `relaunch.yaml` | `launchApp: stopApp: true`, 리스너 화면 2번, 흐름 안에서는 검사하지 않음 | 재시작 뒤 leaktrail이 다시 붙었습니다. 실행 뒤 검사에서 리스너 누수(`AppStateBadge`, `App.tsx:66`)를 찾았습니다. 종료 코드 1. |

`timer-leak.yaml`에서 실패한 단계:

```text
Run ../../examples/e2e/maestro/timer-leak.yaml...
[leaktrail] LEAKS (1)
[leaktrail]   L1  TickerBadge   timer   3.9 KB  (1.3 KB/visit)  3/3 visits — grows every visit
[leaktrail]       culprit  App.tsx:10 — setInterval callback is still scheduled (never cleared)
maestro.js.JsEvaluationException: leaktrail: TickerBadge (timer) held by App.tsx:10
[leaktrail] 1 leak(s): TickerBadge
```

<details>
<summary>첫 실행에서는 왜 같은 누수를 "library"라고 했나요?</summary>

첫 실행은 앱 폴더가 아니라 `examples/e2e/maestro/`에서 시작했습니다. 그래서 leaktrail은 `app/App.tsx`가 앱 자체의 파일이라는 것을 알 수 없었고, "no code of your app is on the path"와 함께 `library`로 보고했습니다. 앱 폴더에서(또는 `--root <app folder>`로) 실행하자 유형과 이유가 올바르게 나왔습니다. [앱 폴더에서 실행하세요](/ko/e2e/overview/#leaktrail-e2e)를 참고하세요.

</details>

## 참고 {#notes}

- Metro에 연결된 개발 빌드에서만 동작합니다. 시뮬레이터, 에뮬레이터, 또는 `adb reverse`를 쓴 USB 기기에서 실행합니다. Maestro Cloud와 다른 디바이스 팜은 여러분 컴퓨터의 Metro에 닿을 수 없습니다.
- 각 검사는 힙 스냅샷을 위해 앱의 JS 스레드를 멈춥니다. Android 디버그 빌드에서는 네이티브 힙 덤프도 앱 전체를 약 1–2초 멈춥니다. `--no-native`로 건너뛸 수 있습니다. [비용](/ko/concepts/cost/)을 참고하세요.
