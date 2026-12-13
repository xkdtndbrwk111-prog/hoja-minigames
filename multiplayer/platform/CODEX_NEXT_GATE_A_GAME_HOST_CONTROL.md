# Codex Next Gate — P6-C game-host TLS control listener + durable command receipts

Status: next implementation milestone after isolated envelope foundation.  
Target repository: `xkdtndbrwk111-prog/hoja-minigames`  
Target branch: `candidate/p6-control-plane-20261213`  
Current known base: `f1825e378243bf49e6aea69ffa0f607a28ea0089`  
Related issue: teacher-tools #178.

## Mission

Turn the isolated `poolcontrol` authentication package into a real, separately bound, private-LAN game-host control endpoint. This is **Gate A only**. Do not start P5 orchestration or Windows Native Bridge in this milestone; those are Gate B/C after Gate A is proven.

## Preserve current work first

1. Inspect `git status`, current branch, HEAD and uncommitted changes before any checkout, rebase, reset, cherry-pick or file replacement.
2. Preserve all local/uncommitted work. If the local tree is not on the target branch or differs from the pinned base, report it and reconcile without discarding anything.
3. Do not edit the stable/production branch, student game rules, game rendering, audio, official APK or operating HojaBoard.
4. Claude Code is running an independent read-only P6-C security/stability audit. Do not duplicate that audit as the main task and do not wait for it to finish before implementing this Gate A. Record any concrete audit finding later and fix only after confirming it applies.

## Source anchors to inspect before coding

- `multiplayer/go-engine-probe/host.go`: process startup, listeners, request routing, current host boot and shutdown lifecycle.
- `multiplayer/go-engine-probe/host-entry.mjs`: authoritative JS match operations and reservation/setup state.
- `multiplayer/go-engine-probe/result-store.go`: existing atomic result persistence and ACK.
- `multiplayer/go-engine-probe/pool-discovery.go`: P2 identity proof (preserve wire compatibility).
- `multiplayer/go-engine-probe/pool-display.go`: existing read-only projection (preserve wire compatibility).
- `multiplayer/go-engine-probe/internal/poolcontrol/{envelope.go,nonce.go,response.go}`: newly added protocol foundation.

Do not infer a host operation from its name. In particular, existing player `release` is not automatically equivalent to a safe teacher `cancel-waiting`.

## A1. Separate private TLS listener

Add a dedicated control listener separate from both:
- student HTTP/WebSocket listener;
- existing loopback-only admin listener.

Requirements:
- bind only to an explicitly configured private Wi-Fi IPv4 address and dedicated control port;
- reject loopback, wildcard, link-local, multicast and public addresses;
- TLS 1.2 or later; configured certificate must have IP SAN matching the bind IP;
- exact Host validation, no redirects, reject proxy/forwarded headers, reject any Origin, bounded body, strict JSON, rate limit and short read/write deadlines;
- expose only `POST /pool/v1/control`; all other paths/methods return a generic not-found/forbidden response;
- do not expose `/api/admin/*`, shell, file access, generic engine dispatch, or student tokens;
- keep P2 `/pool/v1/hello`, `/pool/v1/prove`, pool display and student HTTP/WS wire behaviour unchanged;
- no CORS and no browser access.

The control listener must fail closed if TLS cert/key, bind IP, ControlSecret or required persistent store is missing/invalid. Do not silently fall back to HTTP, loopback admin, ADB or Supabase.

## A2. Independent control identity and authentication

- Load a dedicated 32-byte per-host ControlSecret from a protected host configuration file. It must be distinct from P2 discovery secret, display MAC key, student player tokens, P5 admin token and Windows board token.
- Bind control `serverId` and `hostBoot` to the actual running process identity. A caller-supplied boot value is never authoritative.
- Use the existing `poolcontrol.Verify` and `NonceCache.Accept` after verifying the exact request framing. Preserve strict duplicate-key rejection at all JSON nesting levels.
- Enforce one-use nonce, expiry no more than 5 seconds in the future, command ID format, action allowlist, reservation binding and payload digest.
- Response must be signed using the separate response domain `hoja-pool-control-response-v1`. Include the matching serverId, hostBoot and commandId. Ensure the response payload digest byte/canonicalization rule is explicitly documented and matches the protocol; add deterministic cross-language test vectors so the later P5 implementation cannot guess.
- Never log ControlSecret, MAC, nonce, player tokens, entry tokens, student names or raw payloads.

## A3. Durable idempotency receipts and boot fencing

Add a separate durable command-receipt store; do not overload the game result store.

For every mutation:
- persist command ID, action, reservation ID, payload digest, original hostBoot, final status and the exact stable receipt before returning success;
- same commandId + same action + same reservation + same payload digest returns the same receipt without re-executing the operation;
- same commandId with any differing field returns conflict;
- persist atomically (temp file, fsync, rename, directory fsync) and validate records on read;
- corruption, partial write, unknown schema or storage failure fails closed;
- concurrent identical requests must execute the mutation at most once;
- read-only capabilities/status may be served without a mutation receipt, but still require signed request, fresh nonce and signed response.

Boot fencing:
- generate a fresh hostBoot on every process start;
- each durable receipt retains the boot ID under which it was created;
- a replay after process restart must never execute the old mutation again on the new boot;
- if an old receipt is found, return an explicit stale-boot/quarantined outcome tied to its original receipt; do not manufacture a new session or imply that the old reservation is still active;
- old reservations must not be automatically reassigned to the new boot;
- add tests for lost response, restart, replay of same command, and same command ID with changed body.

## A4. Connect only safe authoritative host operations

Implement the strict allowlist from the protocol, with action-to-host operation mapping verified against current source:

- `capabilities`: actual runtime capabilities of this compiled host build.
- `status`: actual hostBoot, session, reservation, phase, round, readiness and fault state; do not expose student secrets.
- `setup`: invoke the existing setup operation only after validating the exact reservation/session/setup digest. Persist receipt and binding safely.
- `invitations`: return invitations for the bound room only; P5 will filter each board to its own class later.
- `prepare`: invoke the existing authoritative prepare/start path once, with durable idempotency.
- `results`: return exact original durable result record bytes, resultId and digest from result store.
- `resultAck`: call existing idempotent result-store ACK with exact resultId + digest.
- `cancel-waiting`: implement only if the host can prove phase=waiting and zero admitted students/active participants. If no safe host ABI exists, return unsupported and advertise false. Never map this to per-player `release` or fake success.

Do not add active `end`, `rematch`, generic process controls or arbitrary engine dispatch. Advertise them unsupported.

Setup persistence:
- inspect how `host-entry.mjs` currently holds `reservation` in memory and how the current process boot/session is generated;
- ensure a successful setup receipt is durably recorded before the response is sent;
- if a crash occurs between engine setup and receipt persistence, the restarted host must fence the old boot and must not replay the setup against a new session;
- do not claim the in-memory game room itself survives a process restart. A restart may quarantine the old room; it must not silently resume or reassign it.

## A5. Honest runtime capability response

Derive capabilities from the actual compiled host adapter, not from underlying JS engine features or static UI settings.

At minimum:
- individual, one class, one round: advertise only if current setup adapter accepts it;
- class battle, two classes, one round: advertise only if current setup adapter accepts it;
- team mode: unsupported until Go host setup explicitly supports and tests it;
- 4+ classes: unsupported;
- tournament/multi-round: unsupported;
- active end/rematch: unsupported;
- safe waiting cancellation: advertise only if implemented and tested.

Unknown means false. Include a capability schema version.

## A6. Tests required before Gate A is called complete

### Listener/security tests
- valid signed request accepted;
- wrong ControlSecret rejected;
- wrong Host, public/wildcard/loopback bind, Origin, forwarded headers rejected;
- invalid TLS configuration fails startup;
- wrong serverId/hostBoot, expired request, >5s expiry, duplicate nonce, duplicate JSON key, tampered payload, unknown action, wrong reservation, oversized body rejected;
- response MAC, commandId, serverId and hostBoot are deterministic and verifiable;
- P2 hello/prove and read-only display tests remain unchanged.

### Durability/idempotency tests
- same command ID/body returns same receipt;
- same command ID/different action, reservation or payload digest conflicts;
- concurrent duplicate setup/prepare executes once;
- process restart + same command does not execute again;
- old-boot receipt is explicitly quarantined/stale;
- corrupted receipt store prevents control mutations;
- crash/fault between operation and receipt write fails closed without inventing success;
- result fetch returns exact original result/digest;
- resultAck remains idempotent.

### Integration and build
- test control listener as a separate process using a generated test certificate with matching IP SAN and pinned client;
- assert student HTTP/WS listener is still direct and unchanged;
- run `go test ./...`, `go test -race ./...`, game JS/host tests, Android arm64 cross-build and full GitHub Actions CI;
- do not install on physical phones yet.

## Gate A exit report

Return:
1. exact branch and commit SHA;
2. exact control bind/listener config and routes;
3. action/capability matrix;
4. receipt persistence format and boot-fencing semantics;
5. security, idempotency, race and integration test counts;
6. CI run ID and job-level result;
7. artifact SHA-256 and embedded source commit;
8. remaining blockers for P5 integration.

Gate A is complete only when the listener is wired into the running game host and tests exercise actual signed HTTP requests against that listener. A package-only unit test or successful build is not Gate A completion.

Do not install, deploy, or run a live student match. After Gate A passes, proceed to the P5 coordinator/board API as a separately reported Gate B.
