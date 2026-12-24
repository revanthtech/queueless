# QueueLess — Testing Strategy & Quality Plan

> **Status:** Planned testing strategy + Phase 2 frontend verification recorded (2026-12-24). Automated unit/integration/E2E test suites in `tests/` are not yet implemented.

---

## 1. Testing Principles

1. **No false completion:** Never mark a feature or task `Completed` until its relevant tests/verifications have actually been run and passed.
2. **Test isolation:** Automated tests must always run against a fresh, ephemeral SQLite database (in-memory or temp path) — never against developer or production data.
3. **High-value coverage first:** Prioritize concurrency safety, state-machine correctness, QR security, prediction math, RBAC, and real-time sync.
4. **No unapproved frameworks:** Exact test-runner packages must be confirmed before installation. Node.js includes a zero-dependency built-in test runner (`node:test` + `node:assert`), which is a candidate for backend unit/integration tests alongside any separately approved UI/E2E tools.

---

## 2. Planned Testing Pyramid (`tests/` Layout Suggestion)

When testing begins (Phase 9 or incrementally from Phase 3 onward), keep tests inside `tests/`:
- **Unit Tests:** Pure logic (prediction window math, outlier filtering, travel-time buffer shifts, state-transition matrix, token code formatting, QR validation helpers, input validators).
- **Integration Tests:** Express REST routes + SQLite transactions + Socket.IO room broadcasts (verifying persistence, foreign keys, concurrency, RBAC, error envelopes).
- **End-to-End (E2E) Tests:** Full browser workflows simulating Customer → Staff → Admin across real-time updates (tooling choice pending approval).
- **Manual Real-Device Tests:** Physical QR scanning with `html5-qrcode` on Android Chrome and iOS Safari over HTTPS (camera permissions, low light, screen rotation, weak mobile network).
- **Security & Accessibility Audits:** Authorization bypass checks, SQL injection payloads, XSS escaping, rate-limit behavior, keyboard navigation, contrast, screen-reader `aria-live` announcements.

---

## 3. Critical Test Scenarios Matrix

### 3.1 QR Registration & Token Generation
- Valid `REGISTRATION` QR returns active services and wait *ranges*.
- Expired, revoked, or unknown QR returns safe error (`400`/`404`).
- `ARRIVAL_VERIFICATION` QR submitted to registration endpoint is rejected (`INVALID_QR_TYPE`).
- **Concurrency:** 20 simultaneous registration requests on the same service produce 20 unique sequential `token_code`s with zero duplicates.
- **Idempotency:** Duplicate submission with same `idempotency_key` returns the original token.
- Service with `is_accepting_tokens = 0` rejects new tokens.

### 3.2 Real-Time Queue Tracking
- Private `tracking_token` allows access only to that token; guessing or using integer IDs fails.
- Service summary Socket.IO room never leaks customer names or `tracking_token`s.
- Events are **not** emitted if a SQLite transaction rolls back.
- Reconnect after drop triggers REST resync and eliminates stale state.

### 3.3 Dynamic Estimation & Return-Time Prediction
- Returns `estimated_return_window_start` ≤ `estimated_return_window_end` (never exact single promised time).
- Low-sample service smoothly blends rolling duration with `default_service_minutes`.
- Extreme outlier duration (e.g., 3-hour accidental unclosed ticket) is flagged and does not blow up predictions.
- `active_counters = 0` returns paused state (no division-by-zero / `NaN` / `Infinity`).
- Adding a second active counter pulls forward downstream windows appropriately.
- Updating `travel_time_buffer_minutes` shifts `recommended_return_prompt_at` without changing `queue_order_key`.
- Travel buffer beyond `max_travel_buffer_minutes` or negative values are rejected/clamped.

### 3.4 Second QR Arrival Verification
- Valid `ARRIVAL_VERIFICATION` QR for same establishment marks token `ARRIVED_VERIFIED` and records `arrival_verified_at`.
- Using `REGISTRATION` QR fails with clear message.
- Using `ARRIVAL_VERIFICATION` QR from a *different* establishment fails.
- Verifying a `COMPLETED`, `CANCELLED`, or `MISSED` token returns `409 Conflict`.
- Duplicate valid arrival scan is safe/idempotent.
- Manual staff override requires authenticated Staff and non-empty reason; logs audit entry.

### 3.5 Absence, Missed Turns & State Machine
- Illegal transitions (e.g., `WAITING → COMPLETED`, `CANCELLED → CALLED`) return `409 Conflict`.
- Marking `ABSENT` increments `missed_turn_count` and logs `token_status_history`.
- `REQUEUE_OFFSET` places token behind the configured offset accurately.
- Reaching `max_missed_turns` transitions token to terminal `MISSED`.
- Two staff counters clicking **Call Next** simultaneously never assign the same token twice.

### 3.6 Priority & Emergency Oversight
- Customer endpoint cannot pass or escalate `priority_level`.
- Staff/Admin elevation requires valid `reason_category` and creates immutable `priority_audit_logs` entry.
- `EMERGENCY` orders ahead of `PRIORITY`, which orders ahead of `NORMAL`.
- Inserting an emergency token recalculates downstream return windows and triggers delay alerts when shift ≥ threshold.

### 3.7 Security, RBAC & Privacy
- Unauthenticated requests to `/api/v1/staff/*` and `/api/v1/admin/*` return `401`.
- `STAFF` token accessing `/api/v1/admin/*` returns `403`.
- Staff scoped to Establishment A cannot read/mutate Establishment B queues (`403`/`404`).
- Unauthorized Socket.IO `join:staff_service` / `join:admin_establishment` attempts are denied.
- SQL injection strings in search/name/reason inputs are safely stored/escaped via parameterized queries.
- Production error handler never returns stack traces.

### 3.8 UI / Accessibility / Responsive Checks
- Customer screens usable cleanly at `360px` width with touch targets ≥ `44px`.
- Staff/Admin dashboards fully navigable by keyboard (`Tab`, `Enter`, `Escape`).
- Status badges show icon/text in addition to color.
- No copy anywhere promises an *"exact"* or *"guaranteed"* wait time.
- Return window accuracy handles zero completed tokens without showing `NaN%`.

---

## 4. Phase-by-Phase Verification Expectations

| Phase | Expected Verification |
| --- | --- |
| Phase 1 | File tree & documentation completeness check (no app tests exist). |
| Phase 2 | Responsive UI review, accessibility basics, build check. *(Refinement pass executed 2026-12-24: `npm.cmd --prefix client run build` passed in `6.69s`; Vite HTTP probes returned `200` on all 10 routes; automated SSR verification passed `formatMinutesAsTime` checks, all 10 route renders, 14 role-based navigation isolation assertions, Staff `ARRIVED_VERIFIED` priority sorting & active grouping, and removal of Admin perpetual spinner; static audit found 0 TS files and 0 `fetch`/`axios` calls. Automated live Chrome visual/responsive/interaction testing was **not** executed because `DevToolsActivePort` was unavailable — user performed manual browser review before refinement; a quick visual re-check at `390px`/`768px`/`1280px` is recommended after refinement.)* |
| Phase 3 | SQLite schema, FK/constraint, auth, health, seed & migration checks. *(Executed 2026-12-24: `npm.cmd --prefix server test` passed **19/19** across `tests/server/p3-02-health.test.js`, `p3-03-database.test.js`, and `p3-04-auth.test.js`; `db:migrate` verified on file-backed SQLite; `seedDatabase` verified placeholder rejection + idempotency; `client/` production build verified green in `6.44s`.)* |
| Phase 4 | QR validation & concurrent/idempotent token issuance integration tests. *(Executed 2026-12-24: `npm.cmd --prefix server test` passed **26/26** across `p3-02`–`p4-03` suites covering zero-PII `qrcode` generation, wrong-type/unknown/expired/revoked/cross-establishment checks, atomic rotation, priority spoofing rejection, buffer clamping, idempotency, 15 unique atomic tokens, paused service rejection, full URL arrival scan, idempotent re-scan, and terminal status `409`. Frontend build passed in `15.24s` (`1703` modules) and `verify-phase4.mjs` passed all **15** SSR routes + `extractQrToken` + role-isolation checks. Real mobile camera testing over HTTPS remains scheduled for Phase 7/9 (`ENV-002`).)* |
| Phase 5 | Socket.IO room authorization, commit-after-emit & reconnect resync checks. *(Executed 2026-12-24: `npm.cmd --prefix server test` passed **30/30** including `tests/server/p5-realtime.test.js` verifying live delivery to customer/public/staff/admin rooms, zero PII/tracking-token leaks in public summary, no raw `tracking_token` in staff deltas, unauthorized & cross-establishment denials, zero events on failed mutation, disconnect/reconnect + REST resync, and duplicate/stale `seq` rejection via `shouldAcceptRealtimeEvent`. Frontend build and `15/15` SSR routes checked.)* |
| Phase 6 | Comprehensive unit tests for prediction math, outliers, buffer & delay alerts. *(Executed 2026-12-24: `npm.cmd --prefix server test` passed **36/36** including `tests/server/p6-prediction.test.js` verifying outlier filtering (IQR + 3h/invalid sample rejection), normal/long/zero-counter conservative windows, `< 5 min` hysteresis, duplicate `DELAY_ALERT` prevention, `PATCH /preferences` buffer clamping without reordering, staff delay Socket.IO delivery & RBAC/scoping, and audited `EMERGENCY` priority elevation + `priority:alert`.)* |
| Phase 7 | Dual-QR security tests + real mobile device camera tests over HTTPS. *(Executed 2026-12-24: `P7-01`/`P7-02` verified in Phase 4; `P7-03` manual staff arrival override verified in `tests/server/p7-p8-staff.test.js` — mandatory reason, immutable audit history, duplicate/cross-establishment/invalid transition rejection. Real mobile device camera testing over HTTPS remains manual under `ENV-002`.)* |
| Phase 8 | RBAC, staff call-next concurrency, priority audit & analytics aggregation tests. *(Executed 2026-12-24: `npm.cmd --prefix server test` passed **40/40** including `tests/server/p7-p8-staff.test.js` and `tests/server/p8-admin.test.js` covering full staff lifecycle, verified-first Call Next, absence/requeue/max missed turns, walk-in assist, counter pause recalc, Admin CRUD, settings validation, RBAC, and session revocation on staff deactivation. `npm.cmd --prefix client run build` passed (`9.17s`, `1741` modules) and `verify-phase8.mjs` rendered **18/18 SSR routes** with role navigation isolation checks. Automated live Chrome QA remains unavailable under `ENV-004`.)* |
| Phase 9 | Full regression suite, security audit, E2E flow & performance smoke check. *(Executed 2026-12-24: `npm.cmd --prefix server test` passed **45/45** (`11041.76ms`) including `tests/server/p9-security-e2e.test.js` covering security headers/CSP/HSTS, CSRF without Origin, IP login spray (`429`), oversized password/payload (`401`/`413`), SQLi/XSS parameterization, zero-data analytics (`null` not `NaN`), secret-leak audit, full dual-QR → Socket.IO (`counter:updated` + `priority:alert` via `server.js`-mirrored `emitterProxy`) → concurrent `Call Next` → staff lifecycle → admin analytics E2E, 20 concurrent registrations, read limiter (`429`), idempotency replay, and cross-establishment isolation. Static audits verified `0` dangerous DOM sinks, `0` hardcoded secrets, and `0` exact wait-time promises. `npm.cmd --prefix client run build` passed (`15.25s`, `1741` modules) and `verify-phase8.mjs` passed all **18/18 SSR routes** + role-isolation checks. Physical mobile HTTPS camera scan (`ENV-002`) and live Chrome DevTools QA (`ENV-004`) remain manual release checks.)* |
| Phase 10 | Production staging smoke test, HTTPS/camera verification, backup/restore drill. *(Local production-readiness tooling verified 2026-12-24: `48/48` passed in Phase 10; re-verified in Phase 11.)* |
| Phase 12 | Production integration fixes, one-time `bootstrapAdmin.js` CLI, removal of all demo fallbacks from Customer/Staff/Admin routes, and strict arrival-verification enforcement before calling. *(Executed 2026-12-24: `node --test --test-timeout=15000 tests/server/*.test.js` passed **53/53**, **0 failed**, **1 skipped** (`12096.43ms`) including `p12-bootstrap-and-live.test.js`, updated `p7-p8-staff.test.js` (new dedicated arrival-verification enforcement test covering unverified `Call`/`Call Next`/`EMERGENCY` bypass `409 ARRIVAL_VERIFICATION_REQUIRED`, `404 QUEUE_EMPTY`, QR 2 + manual override, verified priority order), and updated `p9-security-e2e.test.js` (`verified_before_call_pct: 100`). `npm.cmd --prefix client run build` passed (`24.83s`, `1740` modules) and `node tests/client/ssr-smoke.mjs` passed **18/18 routes**.)* |
| Customer UX Redesign (`p13-customer-ux`) | Sticky staff-call alert (`YOUR TURN NOW`), call cancellation, `IN_SERVICE → COMPLETED`, offline reconnect + REST resync, establishment IANA timezone departure guidance & `HEAD BACK NOW` floor, and `formatDelayShiftMessage` timezone formatting. *(Executed 2026-12-24: `npm.cmd --prefix client run build` passed (`8.34s`, `1741` modules); `node tests/client/ssr-smoke.mjs` passed **18/18 routes**; `node --test --test-timeout=15000 tests/server/*.test.js` passed **58 passed, 0 failed, 1 skipped** (`11120.17ms`).)* |
| Customer Audio Alerts (`p14-audio-alerts`) | Persistent reusable `AudioContext` lifecycle, louder `E5 → A5` two-tone bell chime with harmonics & `DynamicsCompressor` (`peakGain = 0.55`), 3× repeat with `0.38s` gaps, `Test sound` independence, vibration fallback, blocked/unsupported state reporting, `sessionStorage` dedupe & acknowledgement across refresh/reconnect, and live `token:updated.called_at === TURN_CALLED.created_at` parity. *(Executed 2026-12-24: `npm.cmd --prefix client run build` passed (`8.93s`, `1742` modules); `node tests/client/ssr-smoke.mjs` passed **18/18 routes**; `node --test --test-timeout=15000 tests/server/*.test.js` passed **63 passed, 0 failed, 1 skipped** (`11377.31ms`). Note: physical speaker loudness & mobile vibration must still be spot-checked on real Android/iOS/desktop devices (`ENV-002`/`ENV-004`).)* |
