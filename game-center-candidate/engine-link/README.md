# 게임센터 실제 엔진 연결 후보 — 2026-12-16

기반: 검증된 입력 후보 6c5f03f, 실행 계약/driver 및 registry 9e0f249에서 복사. 운영 정본·APK·P5·승인된 실기 핀 변경 없음.

- review.html/css/mjs: 격리 연결 화면, 기존 캐릭터 picker와 mountMatchScene, bubbleAdapter/hockeyAdapter 및 createMatchTransport 재사용. 별도 학생 입장 번호 입력 없이 시험 코디네이터가 가상 좌석을 배정. 선택→준비→승인→실제 호스트 playing→호스트 영속 결과 조회→가상 정산→복귀 및 장면/WS 정리.
- browser-e2e.mjs: Chromium 두 독립 학생 컨텍스트, 실제 Go loopback 호스트(퍼즐버블과 hockey-class), 임시 결과 디렉터리. Playwright가 해당 origin의 /__gc/ 전용 경로만 응답하며 실제 서버에 그 경로는 추가하지 않음. 시험 시작 승인/가상 코인 및 학생 좌석은 Node 시험 코디네이터, admin 권한은 브라우저에 전달하지 않음. 양쪽 준비 전 무차감, 양쪽 승인 후 단 한 번 prepare, 실제 결과 ID/digest 조회, 양쪽 정산 후 호스트 ACK 및 복귀 확인. 게임별 실제 입력 회귀 검증은 이전 6c5f03f CI 근거 사용.
- 실제 운영 UI V0.4는 아직 이 연결부를 호출하지 않음. 후보는 시각 검토판이 아닌 E2E용 페이지. 실제 코인, 인증, 학생 데이터, P5, 배포, 학교망/기기 시험 없음. 로컬 메모리 journal 및 상대 시각은 가상값. 멀티 장애, offline shutdown, 교사 개설, 동적 정책 변경, 재접속, 실제 정산 재시도 및 탭 종료는 별도 연결 시험 필요. 브라우저의 종료 뷰만으로 정상 결제를 확정하지 않으며 호스트의 영속 결과를 확인하는 시험이다. 경기 결과가 pending이면 가상 환불 경로(실제 환불 정책 미확정).
- 재현: [CI 49575586057](https://github.com/xkdtndbrwk111-prog/hoja-minigames/actions/runs/49575586057), 대상 bd9a0d4. 이 문서 작성 시 queued; 결과 조회 후 판단. 후보 승인 또는 배포 아님.

## V0.5 장애 대응 격리 후보 — 2026-12-16
정상 판본 a43858f / CI 49577321832 SUCCESS 고정, 새 branch candidate/game-center-resilience-20261216. 기존 게임 엔진·서버·P5·USB/APK·운영판 불변.
- 브라우저 transport의 연결 단절을 launch-driver에 연결: 준비 승인/시작 중 단절은 정산 확인, 진행 중 단절은 복구 유예 뒤 정산. 재연결은 같은 sessionId의 실제 playing view 확인 뒤 재개. 정상 종료 view뿐 아니라 별도 가상 authority 결과 조회로 영속 결과 확인. 정산 pending/통신 오류는 재시도하고 영수증 전 결과 확정 금지. 학생에게는 경기 위의 경고/카운트다운 표시 및 종료 시 장면/WS 제거. 실제 신뢰 authority/인증 및 내구성 journal 구현은 아님.
- 새 CI의 E2E 시나리오: Bubble 종료 view 누락(실제 호스트 결과 조회/ACK 정상 정산), Bubble/Hockey 실제 Go 프로세스 SIGKILL, Bubble 가상 차감 직후/prepare 이전 SIGKILL, Bubble 30초 경고 후 학생 장면·WS 종료/정산 pending, Hockey 정상 회귀. 중복 정산은 같은 영수증/잔액 검증. 호스트가 죽은 상황의 시험 원장은 프로세스 종료 및 실제 결과 파일 부재 확인 후 시험 환불. 결과 파일이 존재하면 무조건 환불하지 않고 시험 실패로 처리(실제 복구/검증 미구현).
- 시한 테스트의 호스트 종료는 시험 코디네이터가 클라이언트 종료를 확인한 뒤 SIGKILL로 모사. 실제 서버 자체 셧다운 강제, 권위 있는 절대 시각, 시간 제한 환불 정책은 별도 구현/승인 필요. 복구 유예 2초와 결과 확인 유예 1.5초는 가상값이며 정식 정책 아님. 실제 서버폰/P5 분리 장애, 교사 개설 전환, 재경기, 브라우저 재시작, 실제 다학급 원장 및 인증은 미검증. 공개 Pages 없음.
- 검증 대상 [7b21078](https://github.com/xkdtndbrwk111-prog/hoja-minigames/commit/7b21078195e837f43f2e176c16a9cdeaa138d4cf), [CI 49579469185](https://github.com/xkdtndbrwk111-prog/hoja-minigames/actions/runs/49579469185) in_progress 미확정. 결과를 확인하기 전 PASS/승인 금지.
