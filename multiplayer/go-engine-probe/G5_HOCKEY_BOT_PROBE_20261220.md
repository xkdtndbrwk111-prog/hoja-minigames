# G5 Hockey bot feasibility probe — 2026-12-20

Status: **isolated software probe, not a 21-human + bot native integration**.
Base: `d654ee51e9a8a2a93e2eb50d8f9272af6c757e71` (existing game-center test host, not operating pin). All existing game and server source/physics preserved.

## Confirmed current contract by source inspection
- `hockey_class.go` and `hockey_class_control.go` admit even 2–22 human seats; fixed sorted adjacent registered numbers. 21 is rejected by construction/setup, not rounded up.
- `hockey_class_control.go` scoped seat routing and `platform/admission.mjs` currently accept real authenticated class seats only. Linked roster length equals class capacity. Class preparation insists on both assigned players connected in each duel; signed host-entry preparation also insists on 2 real connected seats. Creating a fake 22nd student or synthetic student credential is NOT a valid bot route.
- `hockey-game.mjs` creates the canonical simulation with `aiLevel:0`; requires two participants, both presence/input tracked. Canonical `src/js/hockey.js` already implements CPU on side 1 and three existing AI levels, no need to invent physics or new difficulty. This probe exercises all levels, selects none for classroom policy.
- `hockey_class_ledger.go` manifest and result validators require two distinct human-like ids and valid human numbers; no explicit bot identity or human-only projections. P5/board must agree on capacity vs human count, trusted non-human identity, result/durable recovery/ACK and no bot registration, debit/refund, prize, human score/rank. No bot represented as a student number in production.
- The 22-human boundary (11 duels) existed in the pinned host already; existing Go capacity test `TestClass22CapacityBoundary` and new linked human roster boundary test exercise positive 22 and negative 21/missing/unsupported bot metadata. This is a safety regression, not implementation of bots.

## Remaining required native integration before 21-human PASS
1. Confirm product rule: fixed adjacent human pairing, unmatched human gets one server-only bot; existing AI difficulty and treatment of human results in bot match require PO decision/approval. No automatic change to 22-human pairing.
2. P5/host signed setup contract must describe explicit bot side separately from human roster, advertise support, reject fake/extra human records, allow exactly one bot only when approved odd mode calls for it. Host reserves capacity 22 while human admission/connection count is 21; no bot credential or external input endpoint. Keep known human IDs/numbers.
3. Reuse canonical CPU physics without copying the engine; host owns AI character, side and fixed level, human input/identity and reconnect unchanged. Verify only authenticated human required on mixed duel; other ten duels retain current two-human behavior.
4. Versioned durable manifest/result contract with non-human marker, exact aggregate and ACK on recovery, reject spoofed bot/human identity, explicit bot exclusion in human records and any ledger/reward path; human receipt only where actual policy allows.
5. Tests: real signed host and P5, 21 authenticated human WS clients + exactly one server-owned bot (11 duels), 22 actual human clients zero bots; disconnection/reload/recovery; no fake credential/debit; existing 2/20/22 regressions. Other game bot behavior separately audited; no scope expansion.

## Evidence
- Canonical CPU probe locally ran 4/4 PASS (levels 0 control, 1/2/3 actual seeded CPU movement; Node v24.24.0; generator from same pinned source). No claim of networked bot, result or field operation.
- CI workflow is limited to this candidate branch and checks the canonical probe / existing portable tests plus the Go human-only capacity/linked roster tests. CI evidence to be read after run. No APK, P5, Windows, deployed or frozen source/manifest changes.
