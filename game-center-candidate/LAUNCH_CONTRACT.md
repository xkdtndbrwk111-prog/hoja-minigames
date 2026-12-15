# 학생 게임센터 공통 실행 계약 — 격리 후보 1차

정본 제품 정책: [HOJA_GAME_CENTER.md](../docs/HOJA_GAME_CENTER.md). 이 문서는 실행 연결부 후보이며 운영 API·보안·원장 계약 확정이 아니다. 기존 전자칠판 coins.js protocol 4와 lesson-end.js, P5 및 게임 호스트를 변경하지 않는다.

## 공통 상태
center → preparing(캐릭터/설정/리소스 준비, 무차감) → authorizing(서버 시작 승인 요청) → starting(승인·차감 완료 실행권, 단일 mount) → playing / recovering → settling(종료/장애 보고, 정산 영수증 대기) → result → center.
준비 취소·시작 거부는 center, 시작 실패 또는 불명확 결제는 settling. 새 경기는 새로운 attemptId. 늦은 신호·다른 경기/실행권 거부, 연결 단절 후 새 경기 금지. 초기 멀티 호스트 장애는 유한 복구 유예 뒤 장애 보고·자동 환불 정책, 서버 인계 후순위. 개인전은 연결 단절에도 현재 경기만 계속. 시간 종료는 별도 종료 사유이며 환불 정책은 기존 원장과 대조 후 확정.

## 채널 및 권한
- UI: select/cancel/return. 준비와 캐릭터 선택은 엔진의 기존 화면 재사용.
- Engine adapter: engine-ready, engine-started, engine-end(개인/보드만), start-failed. 공통 effect prepare-engine/mount-engine/stop-engine/dispose-engine/warning/pause-engine/resume-engine를 구현한다. 명시적인 정리, 타이머/입력/음원/WS 해제, 중복 mount 금지. 로컬 엔진은 결제·멀티 결과 결정 금지.
- Authenticated authority: grant/start-denied/host-end/reconnect/tighten/settlement/teacher-offer/teacher-clear. 실제 권한은 P5·호자보드·게임 호스트 검증에 있음. 채널 구분은 JS 프로그래밍 경계이지 인증이 아님. client JS 임의 호출을 보안으로 간주 금지.
- Grant: attemptId, gameId, mode, grantId, matchId, startBy, warningAt, stopAt, payment. 학생 자유 플레이는 서버/원장 승인 및 참가자별 차감 완료(0코인 포함), 교사 개설 free, 전자칠판 기존 계약 board-authorized. grantId는 opaque 식별자이지 bearer credential 아님. 실제 토큰/서명·대상/호스트/기기 바인딩 검증은 transport 담당.
- Server effect: request-start, started, report-end, query-host, reconcile. 공통 attemptId/matchId에 원장별 txId와 idempotency key 결합. 정상 종료는 서버 영수증으로 확정, 멀티는 host-end만 권위 결과. 클라이언트의 time-limit/장애/시작실패 보고는 환불 요구가 아닌 정산 확인 요청. 정산 상태·영수증 ID는 authority만 공급. 거래당 단일 확정, ACK 지연/중복/부분 차감 보상은 기존 원장 및 P5 연결 시 검증.
- teacher-offer: 신규 자유 플레이 차단, 기존 자유 경기 안전 종료 후 정산 및 대기실 전환 후보. 구체적 강제 전환 유예/환불은 아직 승인된 정책값 아님. 교사 개설 무료. 이전 결과를 강제 유실하지 않는다.

## 시간 및 재시작
- 시간 기준은 주입 clock, 실제 연결에서는 인증된 서버 시각과 monotonic 경과 시간/절전 복귀 검사. 자유 플레이 시작 제한·경고·강제 종료(경고+30초), 다학급 최솟값, tighten으로 단축만 가능. 브라우저 시간을 신뢰하지 않는다. 오프라인 조작 방지의 물리적 한계 및 서버 검증 별도.
- 상태 변경은 journal.save 성공 뒤에만 effect 노출. 저장 실패 시 차단. journal은 원자적 내구성 저장 구현을 주입해야 하며 현재 테스트는 메모리. 외부 효과는 effectId/attemptId로 멱등 처리해야 한다. journal에는 bearer/명부/이름/잔액 저장하지 않는다. 시작/마운트 효과를 재시작 후 자동 재전송하지 않고 reconcile부터. 정산 보고/ACK 재시도 가능. 실제 crash window·복수 탭 single-owner·로그 제한/삭제·권한·저장 실패 후 복구는 연결 단계 필수.
- 공통 상태기계에는 운영 게임/원장/네트워크 연결 없음. 상태 모델은 게임 장면을 보여주는 것과 권위 있는 실제 결과를 구분한다.

## 코드/검증
- launch-contract.mjs + test: 순수 상태 전이, 만료 우선, 재사용 거부, 정상 종료/장애/시간 제한/교사 우선/재시작.
- launch-driver.mjs + test: journal 우선, 채널 분리, 기존 trial-model.mjs 가상 원장과 시작/종료/환불 흐름. 실제 서버/원장/기기·브라우저 저장 구현 아님.
- 다음: 기존 game registry와 UI를 이 driver에 연결하는 별도 검토판, 실제 엔진별 adapter 연결/정리와 browser E2E. 운영 원장/P5 승인·영수증, HTTPS/WSS 및 학생 등록은 APK 게이트 이후. 기존 coin protocol 4의 실제 board 계약을 새로 구현하지 않고 매핑 검토.
