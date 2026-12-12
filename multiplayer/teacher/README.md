# 호자보드 교사용 경기 관리 후보

Go host의 /teacher.html (동일 origin)에서 관리 키를 직접 입력한다. 실제 호자보드 설치판이 아니다. 운영 서버/DB와 Supabase에 연결하지 않는다. 게임 서버의 물리/학생 입력 경로는 수정하지 않았다. 기존 호스트 최대 좌석 내 1학급 개인 생존 또는 2학급 대항, 10~300초, 선택적 목표 인원을 설정한다. 설정은 첫 입장 전에만 변경할 수 있다. 기존 입장권은 새 세션에서 무효화된다. 링크는 loopback 검증용이다. 학교 LAN, QR, 다학급 전광판, 실제 호자보드 설치판/코인 정산은 아직 미완료.

- DirectTeacherTransport: status/setup/invitations/start/results. 관리 키는 JS 메모리만, URL·저장소에 기록하지 않음. 학생 공개 roster에는 이름 없음. teacher-status는 관리 bearer 전용.
- 로컬 직접 연결은 1Hz polling. 학생 명단은 고유 좌석, 연결은 인증된 WebSocket 수. 목표 인원은 단순 표시이며 start는 기존 게임 최소 인원/학급 조건을 서버가 검증. cloud projection은 승인된 완료 batch가 없으면 null (0명으로 표시하지 않음); 실제 Supabase adapter는 구현하지 않음.
- 결과는 Go durable outbox에서 읽기만 하고 코인 지급/ACK하지 않는다. 시간 종료의 승자를 임의 결정하지 않는다. 별도 메인 서버 개발은 Codex 담당.

## Admission revision
Teacher setup can accept optional class-scoped numbered roster (test paste UI). Linked name is resolved by the server; client name ignored. No stable classroom student ID is sent to the phone. Classroom Manager native adapter is not wired yet. Manual mode unchanged. Student can correct within own class until start reservation; same credential now points to updated seat, no old slot ownership. Collision or invalid name leaves existing seat intact. Teacher release invalidates token and closes old WS (4003); participant re-enters. No edit after admission lock. No entry fee or reward implementation. No Supabase changes.
