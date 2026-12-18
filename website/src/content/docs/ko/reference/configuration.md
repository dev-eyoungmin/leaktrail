---
title: 설정
description: leaktrail.config.json 파일과 leaktrail이 읽는 환경 변수입니다.
sidebar:
  order: 5
---

leaktrail은 설정 없이도 실행됩니다. 받아들인 누수를 위한 프로젝트 파일 하나와 몇 가지 환경 변수가 있습니다.

## `leaktrail.config.json` {#leaktrailconfigjson}

이 파일에는 **무시 목록**, 즉 팀이 일부러 받아들인 누수가 들어 있습니다. 모두가 같이 쓰도록 프로젝트와 함께 커밋하세요.

```json
{
  "ignore": [
    { "signature": "timer:Clock@src/Clock.tsx:12", "reason": "app-wide ticker, by design" },
    { "component": "FeedCache", "reason": "kept on purpose" }
  ]
}
```

| 필드 | 타입 | 의미 |
|---|---|---|
| `ignore` | array | 받아들인 누수. leaktrail이 이 파일에서 읽는 유일한 필드입니다. |
| `ignore[].signature` | string | 정확히 이 시그니처(`type:Component@file:line`)를 가진 누수를 받아들입니다. |
| `ignore[].component` | string | `signature` 대신 씁니다. 정확히 이 이름을 가진 컴포넌트의 누수를 모두 받아들입니다. |
| `ignore[].reason` | string | 받아들이는 이유. `leaktrail ignore`와 `leaktrail_ignore`에서는 필수입니다. |

**파일을 찾는 위치.** leaktrail은 프로젝트 폴더(현재 폴더, 또는 `--root` / MCP `root` 입력)에서 시작해 파일을 찾을 때까지 상위 폴더로 올라갑니다. 파일이 없으면 `leaktrail ignore`가 프로젝트 폴더에 만듭니다.

**수정하는 방법.** `leaktrail ignore`, 대시보드의 **Ignore…** 버튼, MCP 도구 `leaktrail_ignore`를 쓰거나 JSON을 직접 고치세요. 규칙을 지우려면 해당 항목을 삭제합니다.

[누수 받아들이기](/ko/guides/accepting-leaks/)를 참고하세요.

## leaktrail이 쓰는 다른 파일 {#other-files-leaktrail-writes}

| 파일 | 쓰는 주체 | 의미 |
|---|---|---|
| `leaktrail-report.json` | 값 없는 `--json`을 준 `check`, `run`, `e2e` | 리포트. [리포트 JSON](/ko/reference/report-json/)을 참고하세요. |
| `leaktrail-growth.json` | 값 없는 `--json`을 준 `growth` | 커짐 검사 결과. |
| `.leaktrail/last-report.json` | MCP `leaktrail_check` | `leaktrail_get_leak`을 위한 마지막 리포트. |
| `.claude/skills/leaktrail/SKILL.md`, `.agents/skills/leaktrail/SKILL.md`, `.mcp.json` | `leaktrail init` | 에이전트 스킬과 MCP 등록. |

## 환경 변수 {#environment-variables}

### 일반 사용 {#for-normal-use}

| 변수 | 읽는 주체 | 의미 |
|---|---|---|
| `LEAKTRAIL_URL` | 테스트 안 클라이언트(`e2e-client`) | `leaktrail e2e`의 제어 엔드포인트. `leaktrail e2e`가 러너에 설정합니다(기본값 `http://127.0.0.1:4420`). 설정되지 않으면 클라이언트 호출은 아무 일도 하지 않습니다. |
| `LEAKTRAIL_METRO_PORT` | MCP 서버 | 호출에 `port`가 없을 때 MCP 도구가 쓰는 기본 Metro 포트. 기본값 8081. |
| `LEAKTRAIL_CTL_PORT` | Maestro 스크립트(`maestro-check.js`, `maestro-reset.js`) | `leaktrail e2e`의 **제어** 포트(기본값 4420). `--ctl-port`를 바꾸면 `runScript`의 `env`로 넘기세요. |
| `LEAKTRAIL_AUTO_CHECK=0` | 대시보드 | [자동 검사](/ko/guides/dashboard/#auto-check)를 끈 상태로 시작합니다. |
| `LEAKTRAIL_MEMORY=0` | 대시보드 | 앱의 메모리를 10초마다 읽지 않습니다. |
| `CI` | `e2e` | 설정되어 있으면 대시보드 페이지를 브라우저에서 열지 않습니다. |
| `NO_COLOR` | 터미널 UI, `init` | 색을 쓰지 않습니다. |
| `TERM=dumb` | 터미널 UI | 단순한 줄만 출력하고, 키 입력과 애니메이션이 없습니다. |
| `ANDROID_HOME`, `ANDROID_SDK_ROOT` | 네이티브 메모리 소유자 | 앱 자체 라이브러리의 함수 이름을 붙이는 데 쓰는 Android NDK(`llvm-symbolizer`)의 위치. 기본값 `~/Library/Android/sdk`. |
| `WAYLAND_DISPLAY` | 터미널 UI | Linux에서 "copy for agent"에 `xclip` 대신 `wl-copy`를 씁니다. |


### leaktrail 자체 디버깅용 {#for-debugging-leaktrail-itself}

이 변수들은 leaktrail 내부 동작을 바꿉니다. 일반적인 사용에는 필요 없습니다.

| 변수 | 의미 |
|---|---|
| `LEAKTRAIL_NO_WARM` | 대시보드가 연결 직후 소스 맵과 스크립트 텍스트를 불러오지 않습니다. 그러면 Confirm이 이 작업을 직접 합니다. |
| `LEAKTRAIL_NO_DEVONLY` | 개발 전용 참조 필터를 끕니다. 리포트에 "turned off (LEAKTRAIL_NO_DEVONLY)"라고 나옵니다. |
| `LEAKTRAIL_NO_WORKER` | Confirm의 분석을 워커 스레드 대신 메인 스레드에서 실행합니다. |
| `LEAKTRAIL_SAVE_INPUTS=<folder>` | 분석기를 오프라인에서 다시 실행하는 데 필요한 모든 것을 저장합니다. |
| `LEAKTRAIL_DEBUG_DEVONLY`, `LEAKTRAIL_DEBUG_TOOLPATH`, `LEAKTRAIL_DEBUG_PATHS` | 분석기의 추가 디버깅 출력. `LEAKTRAIL_DEBUG_PATHS`는 리포트의 각 누수에 `raw` 경로를 추가합니다. |

## 포트 {#ports}

| 포트 | 기본값 | 바꾸는 방법 |
|---|---|---|
| Metro | 8081 | `--port` |
| 대시보드 | 4410 | `--ui-port` |
| E2E 제어 엔드포인트 | 4420 | `--ctl-port` |

대시보드와 제어 엔드포인트는 `127.0.0.1`에서만 수신합니다.
