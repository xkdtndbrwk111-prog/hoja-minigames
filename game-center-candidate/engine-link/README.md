# 게임센터 실제 엔진 연결 후보 — 2026-12-16

기반: 검증된 입력 후보 6c5f03f, 실행 계약/driver 및 registry 9e0f249에서 복사. 운영 정본·APK·P5·승인된 실기 핀 변경 없음.

- review.html/css/mjs: 격리 연결 화면, 기존 캐릭터 picker와 mountMatchScene, bubbleAdapter/hockeyAdapter 및 createMatchTransport 재사용. 별도 학생 입장 번호 입력 없이 시험 코디네이터가 가상 좌석을 배정. 선택→준비→승인→실제 호스트 playing→호스트 영속 결과 조회→가상 정산→복귀 및 장면/WS 정리.
- browser-e2e.mjs: Chromium 두 독립 학생 컨텍스트, 실제 Go loopback 호스트(퍼즐버블과 hockey-class), 임시 결과 디렉터리. Playwright가 해당 origin의 /__gc/ 전용 경로만 응답하며 실제 서버에 그 경로는 추가하지 않음. 시험 시작 승인/가상 코인 및 학생 좌석은 Node 시험 코디네이터, admin 권한은 브라우저에 전달하지 않음. 양쪽 준비 전 무차감, 양쪽 승인 후 단 한 번 prepare, 실제 결과 ID/digest 조회, 양쪽 정산 후 호스트 ACK 및 복귀 확인. 게임별 실제 입력 회귀 검증은 이전 6c5f03f CI 근거 사용.
- 실제 운영 UI V0.4는 아직 이 연결부를 호출하지 않음. 후보는 시각 검토판이 아닌 E2E용 페이지. 실제 코인, 인증, 학생 데이터, P5, 배포, 학교망/기기 시험 없음. 로컬 메모리 journal 및 상대 시각은 가상값. 멀티 장애, offline shutdown, 교사 개설, 동적 정책 변경, 재접속, 실제 정산 재시도 및 탭 종료는 별도 연결 시험 필요. 브라우저의 종료 뷰만으로 정상 결제를 확정하지 않으며 호스트의 영속 결과를 확인하는 시험이다. 경기 결과가 pending이면 가상 환불 경로(실제 환불 정책 미확정).
- 재현: [CI 49575586057](https://github.com/xkdtndbrwk111-prog/hoja-minigames/actions/runs/49575586057), 대상 bd9a0d4. 이 문서 작성 시 queued; 결과 조회 후 판단. 후보 승인 또는 배포 아님.

## V0.5 원본 UI 연결 — 2026-12-16
- 이전 bd9a0d4의 [CI 49575586057](https://github.com/xkdtndbrwk111-prog/hoja-minigames/actions/runs/49575586057) SUCCESS. 실제 Go/Chromium 두 게임의 선택·원본 picker·경기·영속 결과 ACK·양쪽 가상 정상 정산·복귀 통과.
- V0.5 [a43858f](https://github.com/xkdtndbrwk111-prog/hoja-minigames/commit/a43858fd6aad3979b628e8a98a23960a3ee48852)는 V0.4 9e0f249의 카드/글꼴/캐릭터/안내 UI를 추출 재사용한 별도 HTML/CSS/JS. 실제 fixture 연결 게임만 표시, 입력 감지·태그, 친구와 하기/학급 내 시험 방 선택 및 참가. 두 게임은 각각 별도 2인 호스트 시험으로 구동, 동시에 게임 선택/방 개설/다른 학급/개인전/교사 개설/재경기/실제 등록은 미연결. 미연결 상태 안내, 이전 장면/WS 정리 및 종료 후 방 재사용 차단. 운영 grant 0 유지.
- 브라우저 E2E: node game-center-candidate/engine-link/browser-e2e.mjs --v05. 퍼즐버블은 개별전 방식의 단일 학급 2인 설정, 에어하키는 기존 2인 hockey-class 경로. 원본 picker/engine/transport, 방 선택, 준비, 실제 경기, 영속 결과, 가상 정산, UI 복귀 후 잔액·장면 정리·방 재사용 차단 확인. [CI 49577321832](https://github.com/xkdtndbrwk111-prog/hoja-minigames/actions/runs/49577321832) in_progress 미확정.
- V0.5는 Playwright가 제공하는 loopback 전용 경로를 사용. 운영 Pages 게시 또는 실제 사용 가능 판본이 아니다. 승인된 USB/APK/P5/운영/실기 핀은 유지. 다음: V0.5 CI 확인, 실제 경기 중 연결 장애/시간 제한/교사 개설 및 재접속·영속 journal·정산 경합 검증. APK 게이트 전 실제 원장/인증 연결 금지.
