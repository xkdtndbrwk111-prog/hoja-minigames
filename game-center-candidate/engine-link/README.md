# 게임센터 실제 엔진 연결 후보 — 2026-12-16

기반: 검증된 입력 후보 6c5f03f, 실행 계약/driver 및 registry 9e0f249에서 복사. 운영 정본·APK·P5·승인된 실기 핀 변경 없음.

- review.html/css/mjs: 격리 연결 화면, 기존 캐릭터 picker와 mountMatchScene, bubbleAdapter/hockeyAdapter 및 createMatchTransport 재사용. 별도 학생 입장 번호 입력 없이 시험 코디네이터가 가상 좌석을 배정. 선택→준비→승인→실제 호스트 playing→호스트 영속 결과 조회→가상 정산→복귀 및 장면/WS 정리.
- browser-e2e.mjs: Chromium 두 독립 학생 컨텍스트, 실제 Go loopback 호스트(퍼즐버블과 hockey-class), 임시 결과 디렉터리. Playwright가 해당 origin의 /__gc/ 전용 경로만 응답하며 실제 서버에 그 경로는 추가하지 않음. 시험 시작 승인/가상 코인 및 학생 좌석은 Node 시험 코디네이터, admin 권한은 브라우저에 전달하지 않음. 양쪽 준비 전 무차감, 양쪽 승인 후 단 한 번 prepare, 실제 결과 ID/digest 조회, 양쪽 정산 후 호스트 ACK 및 복귀 확인. 게임별 실제 입력 회귀 검증은 이전 6c5f03f CI 근거 사용.
- 실제 운영 UI V0.4는 아직 이 연결부를 호출하지 않음. 후보는 시각 검토판이 아닌 E2E용 페이지. 실제 코인, 인증, 학생 데이터, P5, 배포, 학교망/기기 시험 없음. 로컬 메모리 journal 및 상대 시각은 가상값. 멀티 장애, offline shutdown, 교사 개설, 동적 정책 변경, 재접속, 실제 정산 재시도 및 탭 종료는 별도 연결 시험 필요. 브라우저의 종료 뷰만으로 정상 결제를 확정하지 않으며 호스트의 영속 결과를 확인하는 시험이다. 경기 결과가 pending이면 가상 환불 경로(실제 환불 정책 미확정).
- 재현: [CI 49575586057](https://github.com/xkdtndbrwk111-prog/hoja-minigames/actions/runs/49575586057), 대상 bd9a0d4. 이 문서 작성 시 queued; 결과 조회 후 판단. 후보 승인 또는 배포 아님.

## 재경기 및 교사 개설 자동 전환 후보 — 2026-12-16
- 장애 대응 7b21078/CI 49579469185 SUCCESS(6 시나리오). 이 검증 핀을 보존하고 별도 branch candidate/game-center-repeat-teacher-20261216에서 개발. 새 방 ID, 새 attemptId, 별도 native host sessionId 발급. 소속/학생 번호 재입력 없음(가상 좌석), 이전 scene/WS 정리 및 사용한 방 재사용 차단.
- 교사 개설은 가상 authority lobby에서 제공. 활성 센터에서 무료 교사 방 자동 선택 및 원본 캐릭터 선택. 유료 경기 진행 중 offer는 신규 자유 경기 차단, 정상 정산 완료 후 결과 안내 1.5초 뒤 교사 방으로 자동 전환하는 시험 후보. 진행 중 강제 중단/환불 여부 및 유예는 PO 미확정; 기존 교사 개설 정책 변경 아님. 교사 경기는 차감 0, 종료 후 센터 복귀.
- repeat-teacher-e2e.mjs: loopback 읽기 전용 asset/WS 테스트 proxy, 3개 실제 Go 퍼즐버블 호스트, 2개 Chromium 학생 창, 유료 2회→무료 교사 1회→복귀, 새 경기/영수증 ID와 3회 결과 ACK, 좌석 및 잔액 검증. proxy는 실제 배포/학교망/인증/서버풀 구현 아님. 기존 6종 장애 E2E는 고정 핀에서 PASS, 새 후보 CI는 [49660727848](https://github.com/xkdtndbrwk111-prog/hoja-minigames/actions/runs/49660727848) in_progress 미확정; [코드 c0953b5](https://github.com/xkdtndbrwk111-prog/hoja-minigames/commit/c0953b55ebf955937f7d7503c1eb5338d9ec0fd1). 정상/장애 시험 핀·실제 운영·APK/P5 불변. 실제 원장, 등록, 영속 저널, 호스트 자체 강제 종료, 교사 개설 즉시 선점/환불 정책, 물리 기기 및 학교 네트워크 검증은 남음.

## 실제 경기 + 디스크 정산 통합 후보
- 선행 재경기/교사 전환 [49662795779](https://github.com/xkdtndbrwk111-prog/hoja-minigames/actions/runs/49662795779) SUCCESS, 영속 저널 단독 [49663082271](https://github.com/xkdtndbrwk111-prog/hoja-minigames/actions/runs/49663082271) SUCCESS.
- [ba59d12](https://github.com/xkdtndbrwk111-prog/hoja-minigames/commit/ba59d126a36467d9b790ccb631494e6fdbaeb2f4)는 두 후보를 결합한 시험 전용 브랜치. 3개 실제 Go 호스트, 2개 Chromium 학생 창, 유료 2경기 후 무료 교사 1경기. 가상 원장은 매 호출 별도 Node 프로세스로 열고 단일 writer로 순차 처리한다. 차감 중복 호출, 6개 정산 응답의 첫 응답을 pending으로 모사, 재조회 영수증 일치 및 양쪽 정산 후 호스트 ACK. 각 50→40코인·유료 차감 4건·0가격 교사 기록 2건·영속 거래 6건 검사.
- [CI 49666065670](https://github.com/xkdtndbrwk111-prog/hoja-minigames/actions/runs/49666065670) 최초 in_progress. 실제 브라우저 새로고침/전원 장애·정산 coordinator 자체 재시작·복수 writer·실제 P5/TTCoins/인증은 검증 범위 아님. 시험용 프로세스 재열기와 pending 응답은 실제 장애 복구를 대체하지 않는다. 기존 운영·APK·실기 고정 핀 및 선행 성공 핀 보존.
