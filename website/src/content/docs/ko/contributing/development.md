---
title: 개발
description: 저장소 구조, 테스트와 타입 검사 실행 방법, 앱 내 런타임을 다시 빌드하는 방법.
sidebar:
  order: 1
---

이 페이지는 leaktrail 자체를 개발하는 사람을 위한 것입니다.

## 저장소 구조 {#repository-layout}

```
packages/cli        CLI, analyzer, dashboard (ui/index.html + src/ui/app.ts), MCP server, E2E helpers
packages/runtime    the in-app runtime (TypeScript → dist/inject.js, sent over the debugger)
packages/native-ios iOS simulator dylib for native views
skills/leaktrail    agent skill written by `leaktrail init`
```

`packages/cli` 안의 구성:

| 경로 | 설명 |
|---|---|
| `src/bin/leaktrail.ts` | CLI 진입점과 인자 파싱입니다. |
| `src/lib/` | 나머지 전부입니다. Metro/CDP 연결, 분석기, 커짐, 앱 메모리, 네이티브 도구, 대시보드 서버, 터미널 UI, MCP 서버, E2E 래퍼가 있습니다. |
| `ui/` | 대시보드 페이지(`index.html`, `src/ui/app.ts`)입니다. |
| `e2e-client.cjs`, `src/e2e-client.ts`, `e2e/` | 테스트 안에서 검사하기 위한 헬퍼입니다(Jest, Detox, Maestro). |
| `test/` | 테스트입니다(기기 필요 없음). |

## 설정 {#set-up}

```sh
npm install          # at the repo root: react + react-test-renderer for the runtime tests
```

CLI 자체 의존성을 위해 `packages/cli`에서도 `npm install`을 실행하세요. [설치](/ko/getting-started/install/)를 참고하세요.

## 테스트 실행 {#run-the-tests}

```sh
npm test             # node --test, no device needed (about 20 s)
```

테스트는 기기를 쓰지 않습니다.

| 파일 | 다루는 내용 |
|---|---|
| `packages/cli/test/analyze.test.ts` | Hermes 형식으로 만든 힙 스냅샷(`test/helpers/heap.ts`)에서 분석기를 시험합니다. 누수가 아닌 것(프로브만, React DevTools, 약한 참조), 소스 맵에서 얻은 `file:line`이 있는 타이머 / 모듈 변수 / 라이브러리 누수, 라이브러리가 worklet에 넘긴 콜백(더 이상 호출되지 않으면 누수 아님, 아직 호출되면 `animation` 누수), 방문에 따른 커짐, 표시용 객체가 없는 경우 |
| `packages/cli/test/snapshot.test.ts` | 어떤 청크 크기에서든 `JSON.parse`와 비교한 스트리밍 스냅샷 파서, 잘린 전송, 엉뚱한 Hermes 엣지 복구 |
| `packages/cli/test/config.test.ts` | 시그니처, `leaktrail.config.json` 찾기, 무시 항목, 기준선 |
| `packages/cli/test/format.test.ts` | 보고서 텍스트 |
| `packages/cli/test/native-heap.test.ts` | 테스트 안에서 만든 heapprofd 트레이스에서의 네이티브 메모리 소유자(소유자, 해제된 메모리와 한 번만 쓰인 메모리 제외, 디버그 전용 종류), iOS `heap` 클래스 비교 |
| `packages/cli/test/device.test.ts` | 여러 앱이 Metro를 함께 쓸 때 앱 하나 고르기 |
| `packages/cli/test/devices.test.ts` | 대시보드 하나에 여러 앱: 가짜 Metro에서 앱마다 세션 하나, 한가한 포트, 앱별 요청, 페이지와 그 스크립트(`/app.js`), 터미널의 태그 붙은 줄과 누수 링크 |
| `packages/cli/test/errors.test.ts` | `asError`: catch 블록이 받은 무엇이든 읽을 수 있는 메시지를 가진 Error로 바꾸고, `code`와 `targets`를 유지 |
| `packages/cli/test/analyze-pool.test.ts` | 워커 스레드에서 실행하는 Confirm의 분석: 메인 스레드와 같은 결과, 두 개 동시 실행, 스냅샷 배열을 복사하지 않고 옮기기 |
| `packages/cli/test/cli.test.ts` | 프로세스로서의 CLI: 도움말, `e2e` 종료 코드와 제어 엔드포인트, 테스트 안에서 쓰는 클라이언트, stdio로 동작하는 MCP 서버 |
| `packages/runtime/test/runtime.test.mjs` | 실제 React 렌더러 안의 런타임과 Hermes GC 카운터 대역: 누수되는 컴포넌트는 GC 뒤 의심 항목이 되고, 깨끗한 컴포넌트는 해제됨, `collect()` / `release()` |

`packages/cli/test/` 폴더에는 `choose-text.test.ts`, `core.test.ts`, `format-nosnapshot.test.ts`, `growth.test.ts`, `memory.test.ts`, `newest-pages.test.ts`, `terminal.test.ts`도 있는데, 위 표에는 아직 설명이 없습니다. 모두 합쳐 테스트 67개입니다(2026-12-17).

## 타입 검사 {#type-check}

```sh
npm run typecheck
```

CLI의 TypeScript 소스(`packages/cli/src`), 대시보드 페이지의 스크립트(`src/ui/app.ts`), 테스트를 `strict` 모드로 검사하며 파일은 만들지 않습니다. `npm run build:cli`는 `src/`를 `dist/`로 컴파일하고, npm 패키지에는 이 결과가 들어갑니다. 테스트는 `.ts` 파일을 바로 실행합니다(Node.js 22.18 이상이 타입을 제거합니다).

## 런타임 다시 빌드하기 {#rebuild-the-runtime}

앱 내 런타임은 `packages/runtime/src/index.ts`에 TypeScript로 작성되어 있습니다. leaktrail은 빌드된 파일인 `packages/runtime/dist/inject.js`를 앱에 보냅니다.

```sh
npm run build:runtime  # after editing packages/runtime/src/index.ts
```

아직 이전 런타임을 실행 중인 앱은 버전 경고를 출력합니다. 앱을 다시 로드해 새 런타임을 불러오세요.

## iOS 네이티브 라이브러리 {#the-ios-native-library}

네이티브 뷰를 위한 iOS 시뮬레이터 라이브러리는 `packages/native-ios`에 있습니다. `packages/native-ios/build.sh`로 빌드합니다. `leaktrail native --launch`는 `packages/native-ios/dist/leaktrail-native.dylib`를 로드합니다.

## CI {#ci}

`.github/workflows/ci.yml`은 Linux와 macOS에서 Node 22와 24로 다음을 실행합니다.

- `npm ci`(저장소와 `packages/cli`), `npm run build:runtime`, 그다음 저장소에 있는 빌드된 런타임이 소스와 일치하는지 확인
- `npm test`와 `npm run typecheck`
- macOS에서만: `packages/native-ios/build.sh`, 그다음 `packages/cli`에서 `npm pack --dry-run`을 실행하고 패키지에 CLI, 런타임, dylib, 스킬이 들어 있는지 확인
- 문서 사이트 빌드(`website/`)

이 워크플로는 아직 GitHub에서 실행된 적이 없습니다. 단계들은 저장소의 깨끗한 사본에서 손으로 실행했습니다(macOS, Node 22, 2026-12-17). 테스트 67개 통과, 타입 오류 없음, 패키지 파일 42개, 사이트 빌드 성공이었습니다. Linux와 Node 24는 해 보지 않았습니다. 기기 검사는 CI에 없습니다. 앱과 Metro가 실행 중인 시뮬레이터나 에뮬레이터가 필요하기 때문입니다.

## 번역 {#translations}

문서는 영어, 한국어, 일본어, 중국어(간체)로 되어 있습니다. 원본은 영어 페이지이고, 번역은 `ko/`, `ja/`, `zh-cn/` 아래에 같은 파일 이름으로 있습니다. CLI 출력, 터미널 UI, 대시보드는 영어로만 나오므로, 도구가 출력하는 글자는 모든 언어에서 영어로 둡니다.

영어 페이지를 고치면 같은 커밋에서 번역 세 개도 고칩니다. 스크립트 두 개가 확인합니다(둘 다 CI에서 돕니다).

- `node scripts/check-i18n.mjs`(`website/`에서): 모든 페이지가 언어마다 있는지, frontmatter가 올바른지, 제목이 같고 영어 id를 유지하는지(`## 제목 {#english-id}`, 그래야 `#anchor` 링크가 모든 언어에서 동작), 코드 블록이 같은지, 링크가 그 페이지의 언어로 가는지.
- `npm run build` 뒤 `node scripts/check-rendered.mjs`: 화면에 `**`가 글자로 보이지 않는지. 닫는 `**`가 문장 부호 바로 뒤에 있고 바로 뒤에 글자가 붙으면(`**Ignore…**를`) 굵게 표시되지 않습니다.

번역은 2026-12-17에 AI 모델로 만들고 이 스크립트로 확인했습니다. 각 언어를 잘하는 사람이 검토하지는 않았습니다.

## 기기 검사 {#on-device-checks}

기기 검사(연결, Hermes에서 Confirm, Android 힙 덤프, 대시보드)는 지금은 **수동**입니다. 그 스크립트는 `bench/`에 있습니다.
