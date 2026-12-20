# Registered document generation fence (isolated rehearsal)

2026-12-20. Scope: a trusted Game Center document whose automatic HttpOnly
cookie has changed because a teacher revoked and re-registered a browser.
Not a production API approval, native host release, or real classroom test.

- Backend candidate teacher-tools `ba14bf7962f9fe5e1fa8bbaffdb5e5a12e0d66b0`
  has an explicit `newFencedStudentPhoneEndpointParts` constructor. Existing
  endpoint/listener wiring is unchanged. Cookie, origin and route remain independently
  validated. The namespace is non-bearer. Initial `getRecoveryScope` is the only
  unbound operation. All other calls require exactly one
  `X-Hoja-Recovery-Scope` header matching the currently authenticated binding.
- Frontend candidate `createGenerationFencedPhoneTransport()` binds once in
  memory from authenticated `getRecoveryScope`. Its boot sequence must bind
  before bootstrap/journal acquisition; never adopt a scope from local storage,
  and never construct a replacement transport inside the same document on
  mismatch. A 401 or conflicting scope response permanently poisons the transport
  and does not retry. Existing transport remains unchanged unless explicitly
  opted in. No persisted credential, automated re-registration or journal reset.
- Backend lifecycle lock serializes synchronous test callback against roster
  replacement, confirmation and teacher revocation. This is only a rehearsal of
  synchronous linearization. The callback must not acquire inverse locks, call
  registration writers or wait on those writers. Request-body read is capped
  outside the lifecycle guard. Real listener write/read deadlines and lock order,
  host/board/ledger call duration and generation-aware transaction commit checks
  require separate review; do not hold this guard over long or asynchronous work.
- Stale application after cookie replacement cannot send a matching old header.
  A fresh document can obtain the new current namespace. This is a cooperative
  stale-document safeguard, not a hostile same-origin JS or compromised browser
  defense. A newly authorized document can intentionally discover fresh scope.
- A response already accepted under the old generation can arrive late; the
  transport discards a pending response after it observes a denial, not
  omnisciently at the revocation instant. Native host tokens/WebSockets already
  issued, async authority/settlement effects already accepted, restoration of
  active native play, browser-wide propagation of revocation, explicit journal
  retirement/migration, and three-mode production composition remain HOLD.
  Existing transactions require reconciliation, not automatic re-charge or
  refund. No operating pin, APK or real ledger changed.
