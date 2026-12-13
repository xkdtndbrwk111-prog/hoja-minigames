# P6 game-host control plane — candidate protocol

Status: design contract for isolated P6-C implementation. Not a production endpoint.  
Base branch: candidate/bubble-team-76-20261213, starting HEAD d936b27c0e3730fd2252caa52ef7d916c43bca5a.

## 1. Why this is separate from existing P2 discovery

Current pool discovery exposes only:
- GET /pool/v1/hello
- POST /pool/v1/prove

The P2 key proves the game server identity and current process boot. The pool-display protocol is read-only aggregate projection. Neither grants authority to change a match.

Do not reuse:
- P2 discovery secret;
- pool-display MAC key;
- student player tokens;
- P5 admin token;
- Windows board token.

Add a new per-host ControlSecret (32 random bytes) and a TLS-pinned control listener. General /api/admin routes remain loopback-only. Student HTTP/WS remains direct and unchanged.

## 2. Control listener

- Bind only to the configured private Wi-Fi IPv4, on a dedicated control port.
- TLS 1.2+; certificate SAN must match the exact private IP; P5 pins the certificate SHA-256.
- No redirects, proxy, forwarded headers, browser Origin/CORS, public interfaces, or arbitrary host headers.
- Strict body limits, strict JSON decoding, rate limits, and short deadlines.
- The control listener is not the student listener and does not accept student player tokens.
- The P2 hello/prove and pool-display routes retain their existing wire compatibility.

## 3. Signed request envelope

Required fields:
- schema: 1
- serverId: enrolled game host ID
- hostBoot: actual current process boot ID
- commandId: stable random 48-hex idempotency key
- nonce: random 48-hex, one use
- expiresAt: Unix milliseconds, maximum 5 seconds in the future
- action: strict allowlist
- reservationId: 48-hex bound reservation
- payload: action-specific strict JSON object
- payloadSha256: SHA-256 of canonical payload bytes
- mac: HMAC-SHA256 with ControlSecret

Canonical HMAC input is a JSON array with this exact order:
["hoja-pool-control-v1", "POST", "/pool/v1/control", schema, serverId, hostBoot, commandId, nonce, expiresAt, action, reservationId, payloadSha256]

Response envelope:
- schema, serverId, hostBoot, commandId, status, payload, payloadSha256, mac
- response HMAC domain: hoja-pool-control-response-v1
- canonical input:
["hoja-pool-control-response-v1", schema, serverId, hostBoot, commandId, status, payloadSha256]

P5 verifies both TLS pin and response MAC. A valid HMAC without the correct current hostBoot is not sufficient.

## 4. Replay and idempotency

- Reject expired requests, nonce replay, duplicate nonce with different body, wrong boot, wrong serverId, wrong reservation binding, invalid signature, unknown action, malformed or oversized payload.
- Keep a bounded nonce cache and rate limit by authenticated peer.
- Persist mutation command receipts durably. Same commandId + same action + same payload digest returns the same receipt. Same commandId with any difference returns conflict.
- A retry after a lost response must never execute setup/start twice.
- Boot change invalidates old command authority and all reservations bound to the old boot. Do not auto-reassign an active match.

## 5. Allowed actions

Initial allowlist:
- capabilities/status
- setup
- invitations
- prepare (teacher start)
- cancel-waiting (only before start and before any admitted student)
- results
- resultAck

No generic engine dispatch, shell, file access, arbitrary admin path, or client-selected process control.

Add end/rematch only after canonical host ABI provides explicit safe semantics and durable result/interrupted-state behavior. Otherwise return unsupported.

## 6. Setup binding

Setup payload retains existing P6 binding fields:
- reservationId: 48-hex, distinct from prior game session
- priorSessionId: 48-hex
- mode, classes, duration, expected, game settings
- setupDigest: SHA-256 over the exact raw setup body bytes, calculated and verified by P5 and host

Host returns a durable receipt:
- reservationId
- priorSessionId
- setupDigest
- sessionId
- hostBoot

Byte-identical retries return the same receipt, including after students join. Different body or session conflicts. A host process restart generates a new hostBoot; old binding cannot be reused.

## 7. Results

- Host stores the original game result durably before exposing phase finished/result.
- results returns exact original record text, resultId, sessionId, gameId, round, rulesBuild, digest.
- resultAck requires exact resultId + game digest. It is idempotent.
- P5 must durably store the original game record and its own envelope digest before sending resultAck.
- Do not recompute winner, score, ranks, or digest in P5.
- Unknown or corrupt results fail closed. No synthetic winner or automatic payout.

## 8. Capability declaration — do not overclaim

Current host-entry setup source accepts:
- individual mode with exactly one class;
- class mode with exactly two classes;
- one round.

It currently rejects team mode even though BubbleSurvival core contains team logic. It does not support four-class public matches or tournament/multi-round binding. Until host-entry, result store, and tests are extended:
- team = unsupported;
- classCount > 2 = unsupported;
- rounds > 1 / tournament = unsupported;
- active end/rematch = unsupported.

The control listener must return capabilities from the actual compiled host build. P5/UI must disable unsupported combinations. Do not edit canonical physics/rules to force support as part of this network-control task.

## 9. Student data and privacy

- Only P5 control traffic may configure the host; student browser traffic remains direct.
- If roster names are sent in setup, they travel only over the pinned TLS control channel.
- The pool-display response remains aggregate/number-only and contains no names, player IDs, tokens, or admin data.
- Never return one class's entry token to another board. Each teacher board receives only its own class invitation from P5.
- Do not log names, tokens, private IPs, request MACs, or raw result payloads.

## 10. Required tests

- Valid signed request succeeds.
- Wrong ControlSecret, wrong pin, wrong host, wrong boot, wrong serverId, expired timestamp, nonce replay, tampered payload, duplicate command conflict, unknown action, forwarded headers, Origin, oversized body, redirect all fail closed.
- Same mutation ID/body returns same receipt after restart; different body conflicts.
- Setup receipt is stable after student join and cannot bind another session.
- P2 discovery vectors and pool-display tests remain unchanged.
- Student HTTP/WS remains accessible directly and is unaffected by control listener.
- Go race tests, game JS tests, Go host tests, and full CI pass.
- Physical test only after user approval; no ADB forward for live control.
