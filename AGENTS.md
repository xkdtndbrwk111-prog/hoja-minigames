# HOJA 미니게임 — 필수 작업 지침

- 사용자 최신 지시와 [공통 AGENTS.md](https://github.com/xkdtndbrwk111-prog/teacher-tools/blob/main/AGENTS.md)를 우선한다. 작업 전 [최신 인수인계](https://github.com/xkdtndbrwk111-prog/teacher-tools/blob/main/docs/HOJA_MULTIGAME_HANDOFF.md) 상단, 실제 소스·담당 브랜치·SHA를 확인한다.
- 싱글 정본 `src/`를 보존하고 멀티에서 그래픽·물리·필살기·밸런스·사운드를 공유한다. 배포용 `index.html`은 `python3 build.py`로 생성하고 `--check`로 검증한다. 생성물을 직접 고치지 않는다.
- 멀티는 배틀로얄·토너먼트 등 공통 경기 모드를 지원하는 방향으로 개발하되 게임별 적합한 유형/규칙을 적용한다. 개인전·팀전·학급 대항전과 방 공개 범위를 구분한다.
- 호자보드의 실제 학급 명부를 받아 번호·이름 선택, 명부가 없으면 번호 선택 후 이름 필수 입력. 모든 학생/교사 화면은 이름 우선, 공간 부족 시 번호 대체. 재접속 시 기존 신원 유지.
- 팀/학급 색상 일관 유지. 팀·학급 대항 토너먼트 1라운드는 다른 팀(학급) 우선 대진, 인원 불균형 등 불가피할 때만 최소 동일팀 대진 허용. 상위 라운드는 동일팀 대진 가능.
- 학생 입장·캐릭터 선택창(선택 기능이 있는 게임)·대기실은 현재 퍼즐버블의 공통 규격을 기준으로 파생한다. 게임별 독자 UI를 불필요하게 만들지 않는다.
- HUD는 퍼즐버블을 시각 기준으로 공통 디자인 토큰·크기·간격·상태 표기를 공유한다. 게임별 레이아웃은 허용하되 기존 7종(position-x, position-y, score, duel, notice, survival, coop) 중 적합한 유형을 재사용한다. 학생 화면 강제 가로, HUD와 게임 영역 분리. [HUD 규격](https://github.com/xkdtndbrwk111-prog/hoja-minigames/blob/dcc4e2b32300d52bae3db37ef271dabe3766f23f/multiplayer/platform/HUD_SYSTEM.md) · [공통 학생 화면](https://github.com/xkdtndbrwk111-prog/hoja-minigames/blob/dcc4e2b32300d52bae3db37ef271dabe3766f23f/multiplayer/platform/MATCH_SCENE.md).
- 실제 서버 판정·입력·시간·점수에 따르며 로컬 예측을 결과로 취급하지 않는다. HOJA1.5 독립 엔진 유지.
- 직접 LAN이 기본, 학생은 게임 서버로 접속. 인증·입장 범위·재접속·결과 영속/ACK 유지. 학생 클라우드 실시간 우회, 임의 승패/순위/상품 확정 금지.
- 게임별 엔진/전송 계약을 유지한다. 개발용 프록시·시험 토큰·시험 설정을 운영에 노출하지 않는다. 정본과 후보의 경계를 지키고 기존 보안 정책을 약화하지 않는다.
- 싱글/멀티 회귀, 실제 서버·브라우저·실기기 검증을 분리해 보고한다. 에뮬레이션, 음원 재생 시작, ARM 빌드는 실제 태블릿·청취·Android 현장 성능 검증과 다르다.
- 승인된 배포 외 운영 브랜치/실제 게임 파일 변경 금지. 병행 작업은 별도 후보, 검증된 핀 보호. 작업 후 SHA·시험·미완료를 공통 인수인계에 기록한다.
- 상세 규격·진행 상태는 [Notion 통합 개발 계획](https://app.notion.com/p/433db6acf1ea81bd9bfbc8d0b4d0f985)에 둔다. 이 파일은 간결한 규칙만 유지한다.
