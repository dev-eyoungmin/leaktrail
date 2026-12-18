---
title: 에이전트와 MCP
description: '`leaktrail init`과 MCP 서버로 코딩 에이전트를 leaktrail에 연결하는 방법과, 일반적인 에이전트 작업 흐름을 설명합니다.'
sidebar:
  order: 5
---

코딩 에이전트는 leaktrail의 **MCP 서버**를 통해 leaktrail을 쓸 수 있습니다. 에이전트는 실시간 의심 항목을 읽고, 힙 스냅샷으로 누수를 확인하고, 누수 하나를 자세히 보고, 커짐 검사를 실행하고, 받아들인 누수를 기록할 수 있습니다.

## `leaktrail init`으로 설정하기 {#set-up-with-leaktrail-init}

앱의 프로젝트 폴더에서 실행합니다.

```sh
leaktrail init
```

파일 세 개를 작성합니다. 앱 코드에는 아무것도 추가되지 않습니다.

| 파일 | 설명 |
|---|---|
| `.claude/skills/leaktrail/SKILL.md` | Claude Code용 에이전트 스킬입니다. |
| `.agents/skills/leaktrail/SKILL.md` | 다른 에이전트용으로 같은 스킬입니다. |
| `.mcp.json` | `leaktrail`이라는 이름의 MCP 서버를 등록합니다. |

프로젝트에 leaktrail을 설치했다면 `.mcp.json` 항목은 `npx`로 실행합니다.

```json
{
  "mcpServers": {
    "leaktrail": { "command": "npx", "args": ["leaktrail", "mcp"] }
  }
}
```

저장소 체크아웃에서 실행하면 항목은 `npx` 대신 `node`와 `src/bin/leaktrail.ts`의 전체 경로를 씁니다.

- `.mcp.json`에 이미 `leaktrail` 서버가 있으면 `init`은 그대로 둡니다.
- 스킬 파일은 `init`을 실행할 때마다 다시 복사됩니다.
- `--root <folder>`를 쓰면 현재 폴더 대신 다른 폴더에 작성합니다.

스킬은 에이전트에게 언제 leaktrail을 실행할지, 누수를 어떻게 보고할지(위치, 유형, 크기, 근거) 알려 주고, 사용자가 요청할 때만 코드를 바꾸라고 안내합니다.

## 다른 MCP 클라이언트 {#other-mcp-clients}

stdio로 서버를 실행합니다.

```sh
npx leaktrail mcp
```

줄 단위로 구분된 JSON-RPC 2.0으로 통신하며, 추가 의존성은 없습니다.

## 도구 {#the-tools}

서버에는 도구가 여섯 개 있습니다. 모든 입력과 각 도구가 반환하는 내용은 [MCP 도구](/ko/reference/mcp-tools/)를 참고하세요.

| 도구 | 하는 일 | 앱을 멈추나요? |
|---|---|---|
| `leaktrail_status` | 실시간 의심 항목과 닫힌 뒤에도 하는 작업. | 기본적으로 앱이 한가할 때 GC 한 번(수십 ms). `checkNow: false`면 읽기만 합니다. |
| `leaktrail_check` | 힙 스냅샷과 보고서: 위치, 유형, 크기, 경로가 포함된 누수. | 예, 1–5초 |
| `leaktrail_get_leak` | 마지막 검사의 누수 하나를 경로의 모든 단계와 함께 보여 줍니다. | 아니요 |
| `leaktrail_ignore` | 이유와 함께 누수를 `leaktrail.config.json`에 받아들입니다. | 아니요 |
| `leaktrail_growth_start` | 커짐 검사의 첫 번째 스냅샷. | 예, 스냅샷 한 번 |
| `leaktrail_growth_check` | 두 번째 스냅샷: 방문마다 커지는 것과 방문당 앱 메모리. | 예, 스냅샷 한 번 |

앱과 통신하는 모든 도구는 `port`(기본 8081)와 `device`(여러 앱이 Metro를 함께 쓸 때)를 받습니다. 앱이 여러 개인데 `device`가 없으면 호출이 실패하고 앱 목록을 보여 줍니다.

## 일반적인 에이전트 작업 흐름 {#a-typical-agent-loop}

1. **앱이 Metro에서 실행 중인지 확인합니다.** 시뮬레이터나 에뮬레이터의 개발 빌드여야 합니다. Android에서는 leaktrail이 `adb reverse`를 직접 추가합니다.
2. **빠르게 보기:** `leaktrail_status`를 호출합니다. 의심 항목을 나열합니다. 의심 항목은 증거가 아닙니다.
3. **화면을 조작합니다.** 화면을 열고, 쓰고, 뒤로 갑니다. 기기 자동화 도구나 E2E 도구 등으로 3번 반복합니다.
4. **확인:** `leaktrail_check`를 호출합니다. 앱이 몇 초 동안 멈추므로 테스트용 인스턴스를 쓰세요. 방문할 때마다 커지는 누수가 가장 강한 근거입니다. `flow` 파일을 넘겨 도구가 방문을 대신 실행하게 할 수도 있습니다.
5. **자세히 보기:** `"L1"` 같은 id로 `leaktrail_get_leak`를 호출하면 전체 경로와 힌트를 얻습니다.
6. **사람에게 보고합니다:** 위치(컴포넌트, 화면, 원인 위치 `file:line`), 유형, 크기, 줄인 경로.
7. **요청받았을 때만 고칩니다.** 고친 뒤에는 같은 흐름을 다시 실행해 시그니처가 사라졌는지 확인합니다.

닫힌 화면이 남아 있지 않은데도 커지는 메모리는 다음과 같이 봅니다.

1. 화면을 한 번 엽니다(캐시는 첫 방문에서 채워집니다).
2. `leaktrail_growth_start`를 호출합니다.
3. 화면을 3번 이상 열고 닫습니다. 앱을 다시 로드하지 마세요.
4. `visits`를 그 횟수로 설정해 `leaktrail_growth_check`를 호출합니다.

커짐은 누수와 따로 "방문마다 커짐(관찰됨)"으로 보고하세요. 아직 채워지는 중인 캐시도 똑같이 보입니다.

:::caution[무시 규칙에는 사람이 필요합니다]
`leaktrail_ignore`는 사람이 받아들이기로 결정한 누수를 그 사람의 이유와 함께 기록하는 도구입니다. 에이전트가 검사를 통과시키려고 무시 규칙을 추가하면 안 됩니다.
:::

## Copy for agent {#copy-for-agent}

대시보드(**Copy for agent**)와 터미널 UI(`a`)에서 leaktrail은 세션의 텍스트 요약을 복사합니다. 시그니처가 있는 확인된 누수, 실시간 의심 항목, 방문마다 커지는 메모리가 들어 있습니다. 에이전트에 붙여 넣으세요. 요약은 다음 문장으로 끝납니다. "Report each leak to me (where, type, size, evidence). Do not change code unless I ask."
