# HOJA 미니게임 — 필수 작업 지침

- 사용자 최신 지시와 [공통 AGENTS.md](https://github.com/xkdtndbrwk111-prog/teacher-tools/blob/main/AGENTS.md)를 우선한다. 작업 전 [CURRENT](https://github.com/xkdtndbrwk111-prog/teacher-tools/blob/main/docs/CURRENT.md)에서 담당·후보·고정 SHA·검증 상태를 확인하고 실제 소스/manifest를 읽는다. 역할·권한·정본·배포 승인 경계는 공통 AGENTS 기준.
- 싱글 정본 `src/`를 보존하고 멀티에서 그래픽·물리·필살기·밸런스·사운드를 공유한다. 배포용 `index.html`은 `python3 build.py`로 생성하고 `--check`로 검증한다. 생성물을 직접 고치지 않는다.
- 멀티는 배틀로얄·토너먼트 등 공통 경기 모드를 지원하는 방향으로 개발하되 게임별 적합한 유형/규칙을 적용한다. 개인전·팀전·학급 대항전과 방 공개 범위를 구분한다.
- 명부는 게임별로 새로 구현하지 않고 P5 공통 명부 계약 및 공통 입장 모듈을 재사용한다. 인증된 방별 명부의 번호·이름 선택, 무명부일 때만 번호 선택 후 이름 필수 입력. 명부 실패 자동 전환·명부 이름 임의 변경 금지. 결번·동명이인·타 학급 동일 번호 지원, 학급 내 번호 중복 금지. 재접속 시 신원 유지, 경기 중 변경 금지. 이름은 인증된 경기 범위에만 제공(공개·로그·클라우드 금지). 모든 화면 이름 우선, 공간 부족 시 번호 대체.
- 팀/학급 색상 일관 유지. 토너먼트는 개인전(팀 승패 합산 없음). 다학급 참가 시 1라운드는 다른 학급 우선, 불가피한 동일 학급 대진만 허용. 이후 라운드는 학급 제한 없음.
- 학생 입장·캐릭터 선택창(선택 기능이 있는 게임)·대기실은 현재 퍼즐버블의 공통 규격을 기준으로 파생한다. 게임별 독자 UI를 불필요하게 만들지 않는다.
- HUD는 퍼즐버블을 시각 기준으로 공통 디자인 토큰·크기·간격·상태 표기를 공유한다. 게임별 레이아웃은 허용하되 기존 7종(position-x, position-y, score, duel, notice, survival, coop) 중 적합한 유형을 재사용한다. 학생 화면 강제 가로, HUD와 게임 영역 분리. [HUD 규격](https://github.com/xkdtndbrwk111-prog/hoja-minigames/blob/dcc4e2b32300d52bae3db37ef271dabe3766f23f/multiplayer/platform/HUD_SYSTEM.md) · [공통 학생 화면](https://github.com/xkdtndbrwk111-prog/hoja-minigames/blob/dcc4e2b32300d52bae3db37ef271dabe3766f23f/multiplayer/platform/MATCH_SCENE.md).
- 실제 서버 판정·입력·시간·점수에 따르며 로컬 예측을 결과로 취급하지 않는다. HOJA1.5 독립 엔진 유지.
- 교사 연결/자동 전환은 [공통 AGENTS](https://github.com/xkdtndbrwk111-prog/teacher-tools/blob/main/AGENTS.md) 및 [이중 연결 규격](https://github.com/xkdtndbrwk111-prog/teacher-tools/blob/main/docs/HOJA_DUAL_TRANSPORT_CANDIDATE.md) 기준. 게임 엔진에는 ADB 또는 Supabase 클라이언트를 넣지 않는다. 학생↔게임 및 P5↔게임은 직접 Wi-Fi/동일 기기. 교사 경로가 바뀌어도 게임·방·학생 통신은 유지한다. 실시간 학생 입력·위치·점수·생존·명부·입장 현황·전광판 클라우드 전송 금지. 서버 권위·인증·입장 범위·재접속·결과 영속/ACK 유지, 임의 승패/순위/상품 확정 금지.
- **학생용 게임센터:** [PO 확정 설계](docs/HOJA_GAME_CENTER.md) 필독. 전자칠판·등록 학생 자유 플레이·교사 무료 다인전만 허용. 직접 주소 실행 금지. 공통 등록·입장·입력 감지·기존 원장/시간표 재사용.
- 자유 플레이는 0코인 포함 서버폰·원장 연결 필수. 실제 시작 시 차감, 영속 거래 및 중복 방지, 장애·환불·시간 제한은 제품 설계서 준수. 오프라인 신규 실행 금지.
- **후속 목표 — 전국 미니게임 기록(정기 서버 이용료 0원):** 학교 간 실시간 대전 없이 동일 학교 내 게임을 유지한다. 호자보드는 당일 최초 실행 시 게임별 전국 TOP 100을 1회 받아 캐시하고, 경기 종료 후 100위 진입 후보만 제출한다. 외부 DB가 최신 기록과 원자적으로 대조·확정하고 해당 게임의 갱신 순위를 반환한다. 주간/역대 기록을 검토하되 게임별 기록 기준은 별도 확정한다.
- 전국 기록은 무료 Supabase 우선 검토, 실시간 구독·폴링 금지. 월 무료 전송 한도 50% 도달 시 순위 다운로드를 하루 1회로 제한(제출은 최소 응답), 추가 소진 시 일괄/지연 동기화 및 한도 도달 전 중단. 유료 전환 금지. 실패 시 로컬 보존·재시도, 경기 영향 없음. 실제 무료 사용량/공유 예산 검증, 인증된 최종 인간 기록만 제출(봇 제외·중복 방지), 실명·명부 외부 전송 금지, 공개 별명 등 개인정보 및 계약 별도 승인. 현 단계는 목표 기록만이며 구현·운영 활성화는 별도 승인 후 진행한다.
- 게임별 엔진/전송 계약을 유지한다. 개발용 프록시·시험 토큰·시험 설정을 운영에 노출하지 않는다. 정본과 후보의 경계를 지키고 기존 보안 정책을 약화하지 않는다.
- 싱글/멀티 회귀, 실제 서버·브라우저·실기기 검증을 분리해 보고한다. 에뮬레이션, 음원 재생 시작, ARM 빌드는 실제 태블릿·청취·Android 현장 성능 검증과 다르다.
- 승인된 배포 외 운영 브랜치/실제 게임 파일 변경 금지. 병행 작업은 별도 후보, 검증된 핀 보호. 작업 시작/종료 시 [공통 CURRENT](https://github.com/xkdtndbrwk111-prog/teacher-tools/blob/main/docs/CURRENT.md)에 담당·핀·상태·다음 작업을 갱신하고, SHA·시험·미완료 근거는 공통 변경 이력에 기록한다. CURRENT에는 최신 상태만 교체하고 과거 상세 기록은 [공통 HISTORY](https://github.com/xkdtndbrwk111-prog/teacher-tools/blob/main/docs/HOJA_MULTIGAME_HANDOFF.md)에 연결한다.
- 교사 전광판은 학생 HUD와 별개이며 [공통 V3 디자인](https://github.com/xkdtndbrwk111-prog/teacher-tools/blob/main/docs/HOJA_COMMON_SCOREBOARD_V3.md)을 참조한다(디자인 승인, 실제 연동/배포와 구분).
- 게임센터 상세 확정 규격은 위 설계서, 그 외 상세 규격은 [Notion 통합 개발 계획](https://app.notion.com/p/433db6acf1ea81bd9bfbc8d0b4d0f985)에 둔다. 이 파일은 간결한 규칙만 유지한다.

- GitHub Actions 결과물 보관은 [공통 AGENTS.md](https://github.com/xkdtndbrwk111-prog/teacher-tools/blob/main/AGENTS.md)의 1/3/7일 정책을 준수한다. 정식 배포 및 22인 실기 고정 후보 보호, 자동시험 축소 금지.
