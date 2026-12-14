# HOJA 미니게임 — 필수 작업 지침

- 사용자 최신 지시와 [공통 AGENTS.md](https://github.com/xkdtndbrwk111-prog/teacher-tools/blob/main/AGENTS.md)를 우선한다. 작업 전 [최신 인수인계](https://github.com/xkdtndbrwk111-prog/teacher-tools/blob/main/docs/HOJA_MULTIGAME_HANDOFF.md) 상단, 실제 소스·담당 브랜치·SHA를 확인한다.
- 싱글 정본 `src/`를 보존하고 멀티에서 그래픽·물리·필살기·밸런스·사운드를 공유한다. 배포용 `index.html`은 `python3 build.py`로 생성하고 `--check`로 검증한다. 생성물을 직접 고치지 않는다.
- 멀티는 배틀로얄·토너먼트 등 공통 경기 모드를 지원하는 방향으로 개발하되 게임별 적합한 유형/규칙을 적용한다. 개인전·팀전·학급 대항전과 방 공개 범위를 구분한다.
- 명부는 게임별로 새로 구현하지 않고 P5 공통 명부 계약 및 공통 입장 모듈을 재사용한다. 인증된 방별 명부의 번호·이름 선택, 무명부일 때만 번호 선택 후 이름 필수 입력. 명부 실패 자동 전환·명부 이름 임의 변경 금지. 결번·동명이인·타 학급 동일 번호 지원, 학급 내 번호 중복 금지. 재접속 시 신원 유지, 경기 중 변경 금지. 이름은 인증된 경기 범위에만 제공(공개·로그·클라우드 금지). 모든 화면 이름 우선, 공간 부족 시 번호 대체.
- 팀/학급 색상 일관 유지. 토너먼트는 개인전(팀 승패 합산 없음). 다학급 참가 시 1라운드는 다른 학급 우선, 불가피한 동일 학급 대진만 허용. 이후 라운드는 학급 제한 없음.
- 학생 입장·캐릭터 선택창(선택 기능이 있는 게임)·대기실은 현재 퍼즐버블의 공통 규격을 기준으로 파생한다. 게임별 독자 UI를 불필요하게 만들지 않는다.
- HUD는 퍼즐버블을 시각 기준으로 공통 디자인 토큰·크기·간격·상태 표기를 공유한다. 게임별 레이아웃은 허용하되 기존 7종(position-x, position-y, score, duel, notice, survival, coop) 중 적합한 유형을 재사용한다. 학생 화면 강제 가로, HUD와 게임 영역 분리. [HUD 규격](https://github.com/xkdtndbrwk111-prog/hoja-minigames/blob/dcc4e2b32300d52bae3db37ef271dabe3766f23f/multiplayer/platform/HUD_SYSTEM.md) · [공통 학생 화면](https://github.com/xkdtndbrwk111-prog/hoja-minigames/blob/dcc4e2b32300d52bae3db37ef271dabe3766f23f/multiplayer/platform/MATCH_SCENE.md).
- 실제 서버 판정·입력·시간·점수에 따르며 로컬 예측을 결과로 취급하지 않는다. HOJA1.5 독립 엔진 유지.
- **최신 교사 연결 규칙 (2026-12-14): 승인된 전용 서버폰의 USB 디버깅(ADB) 1순위, Supabase 최소 중계 2순위.** [이중 연결 규격](https://github.com/xkdtndbrwk111-prog/teacher-tools/blob/main/docs/HOJA_DUAL_TRANSPORT_CANDIDATE.md) 준수. 교사용 전송로만 다르며 학생은 기존 직접 Wi-Fi로 게임 서버에 접속하고 P5↔게임도 로컬/직접 LAN을 유지한다. 게임 엔진에 ADB 또는 Supabase 클라이언트를 넣지 않는다. USB 인증 성공 시 신규 relay 0; Supabase 모드는 교사 명령/필수 응답/승인된 최종 요약만. 실시간 학생 입력·위치·점수·생존·명부·입장 현황·전광판을 클라우드로 보내지 않는다. USB 단절 시 사전 승인된 Supabase 최소 모드 자동 전환, USB 재연결 시 자동 복귀(경기 중 포함). 교사 제어 경로 전환 중 동일 P5/학급/boot 확인 및 명령 fence·receipt 재조정; 학생 통신/게임 시뮬레이션/방은 변경하지 않는다. 미확정 명령 자동 재발송 금지. 인증·입장 범위·재접속·결과 영속/ACK 유지. 임의 승패/순위/상품 확정 금지.
- 게임별 엔진/전송 계약을 유지한다. 개발용 프록시·시험 토큰·시험 설정을 운영에 노출하지 않는다. 정본과 후보의 경계를 지키고 기존 보안 정책을 약화하지 않는다.
- 싱글/멀티 회귀, 실제 서버·브라우저·실기기 검증을 분리해 보고한다. 에뮬레이션, 음원 재생 시작, ARM 빌드는 실제 태블릿·청취·Android 현장 성능 검증과 다르다.
- 승인된 배포 외 운영 브랜치/실제 게임 파일 변경 금지. 병행 작업은 별도 후보, 검증된 핀 보호. 작업 후 SHA·시험·미완료를 공통 인수인계에 기록한다.
- 상세 규격·진행 상태는 [Notion 통합 개발 계획](https://app.notion.com/p/433db6acf1ea81bd9bfbc8d0b4d0f985)에 둔다. 이 파일은 간결한 규칙만 유지한다.
