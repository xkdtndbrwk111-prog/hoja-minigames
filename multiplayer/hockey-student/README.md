# 에어하키 학생 클라이언트 후보

서버 기준 `a4036dadefa17d87c55211e9a3931535366a02db`, 발표 계약 V2. 정본 경기장의 배경, 말렛, 퍽, 초상화, 특수 컷인과 음향 자산을 사용한다. 공통 학생 입장, 선택, 대기실과 WebSocket 전송을 사용하며, 서버 권위 상태·이벤트만으로 점수와 충돌을 표현한다. `requestAnimationFrame` 보간과 60 Hz 입력, 로컬 말렛 표시, 좌석 1의 180도 변환, 접속 중단·재개·판정 보류 표시를 구현했다.

## 로컬 후보 실행

Go 후보 호스트를 먼저 빌드하고 `HOCKEY_HOST_BIN=/절대경로/호스트 node multiplayer/hockey-student/demo.mjs`를 실행한다. 출력된 주소를 **서로 다른 브라우저 프로필 또는 일반 창과 시크릿 창**에서 열어 번호 1과 2로 입장한다. 두 학생이 연결되면 15초 뒤 자동 시작한다. Ctrl+C로 종료한다. 로컬 프록시는 127.0.0.1 전용이며 Go 호스트의 `/` 503과 배포 파일은 변경하지 않는다. 모바일 실기기 또는 학교망 배포용이 아니다.

## 시험

`node --test multiplayer/hockey-student/*.test.mjs multiplayer/go-engine-probe/hockey-portable.test.mjs`

`PLAYWRIGHT_MODULE=/절대경로/playwright-core/index.mjs HOCKEY_HOST_BIN=/절대경로/호스트 node multiplayer/hockey-student/browser-e2e.mjs`

E2E는 실제 Goja 호스트와 분리된 Chrome 두 화면에서 입장, 선택, 양 좌석 입력 방향, 당시 점수 일치, 연결 중단 및 일시 정지, 재개 카운트다운, 새로고침 복귀, 연결 시간 초과에 따른 판정 보류를 확인한다. 별도 DOM 검사로 정본 컷인 글자와 초상화 로딩을 확인한다.

## 미완료 및 한계

- 위 기본 E2E의 점수 비교만으로는 득점이 보장되지 않는다. 아래의 추가 경기 E2E에서 실제 득점과 수막새 필살기를 확인했다. 전체 경기의 승패 화면은 아래 종료 E2E에서 확인했다.
- 원본 컷인 자산과 주요 렌더링을 재사용하지만 모든 스테이지·아이템·골 캠프·특수 효과의 시각적 동등성과 소리 청취는 아직 검증하지 않았다. 기본 E2E의 컷인 검사는 DOM 로딩 검사이며, 실제 수막새 발동은 아래 추가 경기 E2E에서 확인했다.
- 실제 태블릿 및 휴대전화 입력, 네트워크 지연·장시간 FPS, LAN 및 배포 안전성은 검증하지 않았다. 서버 후보 루트는 계속 503이다.
- 로컬 말렛은 손가락 위치를 화면에 즉시 표시한다. 이는 시각적 반응성용으로, 서버의 이동 제한·충돌 결과와 순간적으로 차이가 날 수 있다.
- 서버 계약 V2는 이전 요청의 아이템 소유자·조준·이벤트 인자·재접속 시 입력 시퀀스 초기화를 제공한다. 기초 입력 배처는 연결이 끊길 때 새로 만들어 새 welcome의 시퀀스 0을 사용한다.

## 2026-12-13 학급 서버 호환 및 추가 E2E

학급 서버 `5bf0e9dd00ca8e6e59a2bb6edc2d183494ec5f44`를 별도 사본에서 빌드해 `serve-hockey-class`, 2명/1대전으로 연결했다. 공통 초대, 학생 세션 라우팅, 양쪽 입력, 일시 정지·재접속·판정 보류가 통과했다. 이 시험은 20명 동시 부하나 LAN 배포 검증이 아니다.

`HOCKEY_CLASS=1`과 위 환경 변수를 지정해 다음 시험을 실행한다.

- `node multiplayer/hockey-student/browser-e2e.mjs`: 실제 학급 서버와 두 화면 연결 및 재접속 흐름.
- `node multiplayer/hockey-student/tablet-touch-e2e.mjs`: 양쪽 좌석 각각 가로·세로로 전환하며 Chrome 터치 이벤트의 전송 좌표와 서버 말렛 이동을 검증.
- `node multiplayer/hockey-student/goal-special-e2e.mjs`: 상태 주입 없이 자동 서브로 서버가 4:0을 판정하고 오른쪽 게이지가 100에 도달한 후 스와이프한다. 서버의 필살기 상태 및 충전 효과음 이벤트, 두 화면의 정본 컷인과 `force0.mp3` 재생 시작을 검증한다. 경기 진행에 약 75초가 걸린다.

이 시험의 화면 크기와 터치는 Chrome 에뮬레이션이다. 실제 기기, 음성 청취, 다른 캐릭터의 필살기·모든 아이템 및 스테이지, 불안정한 네트워크는 추가 검증이 필요하다. 프록시는 로컬 개발 전용이며 실제 배포용 Go 정적 자산 제공은 구현하지 않았다.

## 실제 전체 경기 종료 E2E

`HOCKEY_CLASS=1`과 위의 Playwright·호스트 경로 환경 변수를 지정하고 `node multiplayer/hockey-student/full-match-e2e.mjs`를 실행한다. 실제 학급 Go 서버에서 자동 서브로 경기를 끝까지 진행하며, 서버 최종 결과·저장 결과와 두 화면의 점수 및 승리/패배 문구를 비교한다. 학급 서버 `5bf0e9d`에서 `score-5`, 5:0, 승리/패배를 확인했다. 약 90초가 소요된다. 무승부 경기, 실기기 화면과 음향 청취는 이 시험에 포함되지 않는다.

## 공통 UI 후속 후보

기준 서버 후보 `dcc4e2b`. 학생 입장·캐릭터 선택·대기실은 퍼즐버블의 공통 구성과 전송을 사용한다. 명부가 있는 `linked` 초대에서는 서버가 준 이름을 번호와 함께 선택하고, 없는 경우 번호를 고르고 이름을 입력한다. 현재 에어하키 class host는 linked 명부를 지원하지 않으므로 이 UI가 실제 보드 명부 연결 완료를 뜻하지는 않는다.

학생 경기 화면에는 다른 경기나 대진표를 추가하지 않는다. 공통 duel HUD를 기존 가로 경기장 바깥 슬롯에 배치하고 양쪽 점수·시간·양쪽 기세를 표시한다. 이름은 인증된 본인 `/self` 응답을 우선한다. 상대방 이름을 현 계약에서 받지 못하므로 경기 중 `상대`, 최종 결과에 번호가 있으면 번호로 표시한다. 공통 HUD와 대기실은 좁은 공간에서 번호로 대체한다. 원본 엔진·퍽·필살기·음원은 수정하지 않았다.

`review/rounds.html`은 가상 데이터로만 구성한 팀 색상·라운드 대기/결과·교사용 대진표 화면 검토 모형이다. 서버에 연결하지 않고, 진출·팀 결과·다음 상대를 판정하거나 기능을 활성화하지 않는다. 실제 이름/팀/대진/상위 라운드 정보는 담당 서버 계약과 인증된 투영이 준비된 뒤 연결한다. 실제 기기와 음향 청취 검증은 별도다.

## Locked duel identity integration candidate
Authenticated WS views for a locked hockey duel now include exactly two `duelIdentity` rows in engine side order: id,classId,classLabel,color,number,name. No credentials, other matches, or open admission roster names. Own and opponent HUD use this projection with legacy fallback, including reconnect. Single-class existing pilot only; board-linked roster and tournament transport remain separate. No production deployment.
