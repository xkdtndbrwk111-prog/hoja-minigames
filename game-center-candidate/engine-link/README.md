# 게임센터 실제 엔진 연결 후보 — 2026-12-16

기반: 검증된 입력 후보 6c5f03f, 실행 계약/driver 및 registry 9e0f249에서 복사. 운영 정본·APK·P5·승인된 실기 핀 변경 없음.

- review.html/css/mjs: 격리 연결 화면, 기존 캐릭터 picker와 mountMatchScene, bubbleAdapter/hockeyAdapter 및 createMatchTransport 재사용. 별도 학생 입장 번호 입력 없이 시험 코디네이터가 가상 좌석을 배정. 선택→준비→승인→실제 호스트 playing→호스트 영속 결과 조회→가상 정산→복귀 및 장면/WS 정리.
- browser-e2e.mjs: Chromium 두 독립 학생 컨텍스트, 실제 Go loopback 호스트(퍼즐버블과 hockey-class), 임시 결과 디렉터리. Playwright가 해당 origin의 /__gc/ 전용 경로만 응답하며 실제 서버에 그 경로는 추가하지 않음. 시험 시작 승인/가상 코인 및 학생 좌석은 Node 시험 코디네이터, admin 권한은 브라우저에 전달하지 않음. 양쪽 준비 전 무차감, 양쪽 승인 후 단 한 번 prepare, 실제 결과 ID/digest 조회, 양쪽 정산 후 호스트 ACK 및 복귀 확인. 게임별 실제 입력 회귀 검증은 이전 6c5f03f CI 근거 사용.
- 실제 운영 UI V0.4는 아직 이 연결부를 호출하지 않음. 후보는 시각 검토판이 아닌 E2E용 페이지. 실제 코인, 인증, 학생 데이터, P5, 배포, 학교망/기기 시험 없음. 로컬 메모리 journal 및 상대 시각은 가상값. 멀티 장애, offline shutdown, 교사 개설, 동적 정책 변경, 재접속, 실제 정산 재시도 및 탭 종료는 별도 연결 시험 필요. 브라우저의 종료 뷰만으로 정상 결제를 확정하지 않으며 호스트의 영속 결과를 확인하는 시험이다. 경기 결과가 pending이면 가상 환불 경로(실제 환불 정책 미확정).
- 재현: [CI 49575586057](https://github.com/xkdtndbrwk111-prog/hoja-minigames/actions/runs/49575586057), 대상 bd9a0d4. 이 문서 작성 시 queued; 결과 조회 후 판단. 후보 승인 또는 배포 아님.
