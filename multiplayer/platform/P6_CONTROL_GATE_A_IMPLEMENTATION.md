# P6 control listener candidate (Gate A)

This is an isolated candidate. No production service, board pairing, P5
coordinator or real-device validation is included.

Set `HOJA_CONTROL_CONFIG` to a private 0600 JSON file with `bind` (an
assigned RFC1918 IPv4 and distinct port), `cert`, `key` (0600 PEM),
`controlSecret` (base64 32-byte secret distinct from discovery key), and
`receiptDir` (private 0700 directory distinct from the result directory).
`HOJA_RESULT_DIR`, `HOJA_STUDENT_BIND` and `HOJA_POOL_CONFIG` must also
be explicitly configured. The certificate must be currently valid and contain
the exact IP SAN. No listener is started when control is not configured.

Only POST /pool/v1/control is accepted. Status and capabilities may use an
empty reservation ID. Setup and prepare require the exact reservation binding.
Invitations require that binding. Waiting cancellation, team, four classes,
multi-round, active end and rematch are unsupported. Results and resultAck use
`{"resultId":"<session>-1"}` and
`{"resultId":"<session>-1","digest":"<game digest>"}`, respectively.
They require a previously persisted successful setup binding; a newly
authenticated boot may recover a result without reviving the prior match.
Results contain exact original durable record bytes in `recordJson`. This
candidate supports individual record retrieval only, not result enumeration.

The signed request array adds `issuedAt` immediately before `expiresAt`
relative to the original proposal. Both are Unix milliseconds. The expiry must
be strictly later than issue time and at most 5000 ms later. The receiver
accepts issue time at most 3000 ms ahead or behind its own current clock and
accepts expiry only until expiry+3000 ms; a nonce is retained through that same
expiry+3000 ms. This limits useful network delay to at most three seconds and
does not prove wall-clock synchronization. Signed response input is
`["hoja-pool-control-response-v1",schema,serverId,hostBoot,commandId,status,payloadSha256,requestMac]`.
The request MAC binds the response to the request, including nonce, action and
reservation. Payload digests cover exact compact JSON bytes on the wire.
Cross-language test vectors are in `internal/poolcontrol/response_test.go`.
`VerifyBoundResponse` checks the server ID, boot, command ID, original request
MAC, payload digest and response MAC, and rejects unknown or duplicate keys.
The caller still has to pin and verify the TLS certificate and retain the
exact request MAC it sent. This function has not yet been integrated into P5.

Receipts are stored in `control-receipts.json` as schema 1, ordered records
and a SHA-256 digest of their compact JSON array. Each mutation persists a
pending intent before invoking the host, then atomically persists its final
receipt. Records contain command/action/reservation/payload digest/boot and
stable result. Identical commands return the same receipt; conflicting reuse
is rejected. A pending intent or changed boot quarantines its reservation.
The match room itself is not persisted or resumed on host reboot. This store
requires exclusive use by one game-host process.

Result recovery requires the old durable setup receipt to match reservation,
boot, session and setup digest. The result store validates the result digest
and game/session identity. No P5-side result import, revision fencing or
three-process recovery claim follows from this host candidate alone.


