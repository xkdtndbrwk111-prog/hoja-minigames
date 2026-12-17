# 게임센터 초기 개발 이력 — 2026-12-15

과거 상태이며 현재 작업 지시가 아니다. [공통 CURRENT](https://github.com/xkdtndbrwk111-prog/teacher-tools/blob/main/docs/CURRENT.md).

## 현재 후보
[고정 UI 후보 63c88ee](https://github.com/xkdtndbrwk111-prog/hoja-minigames/tree/63c88ee6ed407c3f1d7996b5897b4288cb4f5dc6/game-center-candidate)의 `index.html`은 합성 UI 검토용 독립 파일. 후보의 [기존 연결 규격 fa7ce11](https://github.com/xkdtndbrwk111-prog/hoja-minigames/commit/fa7ce11ee53a8b60798bcee641ebef3dc9cc07f5)을 본 문서로 승격하며 이후 설계 변경은 본 문서 기준. 기본은 미연결/미등록/원장 없음으로 잠금. 명시적으로 가상 학급을 활성화하면 게임 선택, 혼자 준비, 친구 방 목록/개설/참가/나가기, 교사 개설 우선 및 종료 경고 상태를 확인할 수 있다. 실제 등록/결제/방 공유/게임 실행/네트워크 요청 없음. 브라우저 및 실기기 시험 미실시. 7개 카드는 초기 검토 범위, 실제 지원 모드 확정 아님. 원본 build.py 산출물과 운영 루트는 수정하지 않는다.

## 후속 게이트
1. USB/APK 자동 연결·해제 실험 완료 및 고정 계약 확인.
2. 기존 보드 원장/환불/수업 금지 API 조사, 보드↔P5 인증된 조회/거래/취소/정산 계약 구현 및 장애·중복·동시 결제 테스트.
3. QR 등록/해제와 브라우저 인증, 교사 개설 자동 입장, 실제 연결 상태 UI.
4. 개인/친구 방 실행권 및 다중 독립 방 및 학교 내 서버풀 학급 간 연결·개별 원장·엄격 시간 정책 검증, 기존 원본 게임·멀티 어댑터 연결.
5. iPad/Chromebook 실제 기기, 학교망, 시간 제한/환불/동시 부하, 기존 전자칠판/교사 개설 회귀 시험. 운영 활성화 별도 승인.

