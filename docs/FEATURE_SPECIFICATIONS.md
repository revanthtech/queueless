# QueueLess — Feature Specifications

> **Status:** Planned specifications (Phase 1). None of these features are implemented or tested yet.

Every feature specifies purpose, actors, preconditions, flow, business rules, edge cases, and future acceptance criteria.

---

## F-01: Physical QR-Based Initial Registration

- **Purpose:** Ensure customers physically visit the establishment before joining a queue, preventing remote spam/queue stuffing.
- **Actors:** Customer, Admin (creates/rotates QR).
- **Preconditions:** Active establishment, active department/service, active `REGISTRATION` QR code.
- **Flow:**
  1. Customer scans the venue's printed `REGISTRATION` QR code via phone camera or in-app `html5-qrcode` scanner.
  2. Client requests `GET /api/v1/public/qr/:qrToken`.
  3. Server validates QR exists, is active, is not expired, and has `qr_type === 'REGISTRATION'`.
  4. Customer sees establishment header, active departments/services, waiting count, and initial estimated wait *range*.
  5. Customer selects a service and optionally enters display name/initials and travel-time buffer.
- **Business Rules:**
  - `ARRIVAL_VERIFICATION` QR codes must be rejected for registration.
  - Revoked or expired QR codes return a friendly message instructing the customer to scan the updated QR or ask staff.
  - Services with `is_accepting_tokens = 0` appear unavailable for new registrations.
- **Edge Cases:** Camera denied, poor lighting, blurry QR, expired QR, service paused mid-selection, flaky mobile internet.
- **Future Acceptance Criteria:**
  - Valid `REGISTRATION` QR loads services cleanly.
  - Wrong QR type or revoked QR is rejected server-side with user-friendly message.
  - Camera fallback guidance is shown when camera access fails.

---

## F-02: Digital Token Generation

- **Purpose:** Atomically issue a unique, human-readable queue ticket and a private tracking secret.
- **Actors:** Customer, Staff (assisted walk-in), System.
- **Preconditions:** Valid registration QR (or authenticated staff walk-in action) and open service.
- **Flow:**
  1. Client submits `POST /api/v1/public/tokens` with `idempotency_key`.
  2. Inside a SQLite `BEGIN IMMEDIATE` transaction, server increments `daily_token_sequences`, formats `token_code` (e.g., `OPD-014`), generates opaque `tracking_token`, inserts `queue_tokens` row (`WAITING`, `NORMAL`), inserts `token_status_history`, and computes the initial estimated return window.
  3. Server commits and broadcasts updated service summary & staff queue row over Socket.IO.
  4. Customer is redirected to the live digital token view and prompted to bookmark/keep the link open.
- **Business Rules:**
  - Sequence resets daily per service in the establishment's timezone.
  - Duplicate requests with the same `idempotency_key` return the existing token rather than creating a second one.
  - Customers can never select `PRIORITY` or `EMERGENCY`.
- **Edge Cases:** Simultaneous check-ins on the same service (must never collide), accidental double-tap on Submit, missing optional customer name.
- **Future Acceptance Criteria:**
  - Concurrent token requests produce unique sequential `token_code`s.
  - Double-submit with same `idempotency_key` yields the exact same token.

---

## F-03: Real-Time Queue Tracking

- **Purpose:** Let customers leave the waiting area while staying confidently informed of queue progress.
- **Actors:** Customer, System.
- **Preconditions:** Valid `tracking_token`.
- **Flow:**
  1. Customer opens tracking view; client fetches authoritative snapshot via REST.
  2. Client connects Socket.IO and emits `join:token`.
  3. Server pushes `token:updated`, `service:summary_updated`, and `notification:created` events after DB commits.
  4. On reconnect or tab focus, client automatically re-hydrates via REST.
- **Business Rules:**
  - Public service summary room never broadcasts private customer names or tracking tokens.
  - Connection badge accurately reflects Live / Reconnecting / Offline.
- **Edge Cases:** Phone locks / suspends tab, Wi-Fi ↔ 4G switch, WebSocket blocked (falls back to polling), invalid/unknown `tracking_token`.
- **Future Acceptance Criteria:**
  - Staff action updates customer view in near real time without manual refresh.
  - Reconnecting after simulated offline period restores latest server state.

---

## F-04: Dynamic Waiting-Time Estimation

- **Purpose:** Replace static guesses with live, self-correcting duration estimates based on actual service speed.
- **Actors:** System, Staff (completing services & toggling counters), Admin (configuring baseline).
- **Flow:**
  1. Whenever a token completes (`IN_SERVICE → COMPLETED`), server records `duration_seconds` in `service_duration_samples`.
  2. Prediction service discards extreme outliers (flagged `is_outlier = 1`).
  3. Service blends rolling recent valid durations with `default_service_minutes` when sample count is low.
  4. Estimate scales dynamically by `active_counters`, elapsed time of currently `IN_SERVICE` tokens, priority tokens ahead, and active delay offset.
- **Business Rules:**
  - Never expose raw point estimate as an "exact wait time."
  - When `active_counters === 0`, return paused/unavailable state instead of dividing by zero or faking a time.
- **Edge Cases:** Brand-new service with 0 history, unusually long complex case (outlier), sudden counter closure or second counter opening mid-day.
- **Future Acceptance Criteria:**
  - Adding a second active counter narrows/pulls forward return windows for waiting tokens.
  - Single extreme duration sample does not wildly skew subsequent estimates.

---

## F-05: Smart Return-Time Prediction

- **Purpose:** Tell customers *when* to return using an honest, uncertainty-aware **estimated return window**.
- **Actors:** System, Customer.
- **Flow:**
  1. Using dynamic wait estimate and observed variance + queue depth, prediction engine calculates uncertainty spread clamped between `[min_window_spread_minutes, max_window_spread_minutes]`.
  2. Outputs `estimated_return_window_start` and `estimated_return_window_end` rounded cleanly (e.g., to 5-minute increments).
  3. Stores `initial_window_start` / `initial_window_end` once at creation for Admin accuracy analytics.
- **Business Rules:**
  - Always display a range (e.g., `11:20 AM – 11:35 AM`), never a single promised timestamp.
  - Recalculate on every relevant queue event (registration, completion, delay, priority change, absence, counter status change).
- **Edge Cases:** Customer near front of queue (`Now – 10 mins`), sudden priority insertion pushing window later, end-of-day closeout.
- **Future Acceptance Criteria:**
  - Every customer-facing API response and screen renders a start–end range with an honest estimate disclaimer.

---

## F-06: Travel-Time Buffer Support

- **Purpose:** Personalize return timing so customers living or walking 10–25 minutes away are prompted earlier.
- **Actors:** Customer, Admin (default/max bounds), System.
- **Flow:**
  1. During registration (or later from tracking view), customer sets `travel_time_buffer_minutes` within `[0, max_travel_buffer_minutes]`.
  2. Server computes `recommended_return_prompt_at = estimated_return_window_start - travel_time_buffer_minutes`.
  3. Queue order is **not** altered by travel-time buffer; only the customer's return cue/notification timing shifts.
- **Business Rules:**
  - Server clamps values exceeding `max_travel_buffer_minutes` or negative inputs.
  - If `recommended_return_prompt_at <= now`, UI clearly indicates *"Consider heading back now to arrive within your window."*
- **Edge Cases:** Travel buffer longer than estimated wait window, customer edits buffer after already receiving an early alert.
- **Future Acceptance Criteria:**
  - Updating travel buffer recalculates `recommended_return_prompt_at` without changing `queue_order_key` or `tokens_ahead`.

---

## F-07: Second QR-Based Physical Arrival Verification

- **Purpose:** Confirm the customer has physically returned before staff calls them, drastically reducing wasted call-outs.
- **Actors:** Customer, Staff (manual override option), Admin (QR management).
- **Preconditions:** Active token in verifiable status (`WAITING`, `NOTIFIED`, `DELAYED`, or `ABSENT` within recovery policy) and active `ARRIVAL_VERIFICATION` QR for the **same establishment**.
- **Flow:**
  1. Customer taps **Scan Arrival QR to Verify** from their tracking view.
  2. Customer scans the venue's distinct `ARRIVAL_VERIFICATION` QR code.
  3. Server validates QR type, active status, expiry, establishment match, and token status.
  4. Server sets `status = ARRIVED_VERIFIED`, `arrival_verified_at`, `arrival_qr_id`, logs `token_status_history`, creates notification, and broadcasts update to Staff & Customer rooms.
- **Business Rules:**
  - Scanning the first `REGISTRATION` QR must be rejected with clear guidance.
  - Scanning another establishment's `ARRIVAL_VERIFICATION` QR must be rejected.
  - Re-scanning when already `ARRIVED_VERIFIED` behaves idempotently (returns friendly confirmation, no duplicate history spam).
  - Staff may perform manual arrival verification with a mandatory reason logged for audit.
- **Edge Cases:** Dead phone battery (handled via staff manual override), damaged printed QR (Admin rotates & reprints), early returner verifying ahead of window.
- **Future Acceptance Criteria:**
  - Valid second scan marks token `ARRIVED_VERIFIED` and displays badge live on Staff dashboard.
  - Using `REGISTRATION` QR or wrong establishment QR fails cleanly with `400`/`403`.

---

## F-08: Delay Alerts

- **Purpose:** Protect customer trust by proactively alerting them whenever waits extend materially.
- **Actors:** Staff, Admin, System, Customer.
- **Flow:**
  1. **Manual trigger:** Staff applies a service delay offset (`current_delay_minutes` + optional `delay_reason`).
  2. **Automatic trigger:** Prediction recalculation detects `window_start` moved later by `>= delay_alert_threshold_minutes` compared to last notified estimate.
  3. Server recalculates affected windows, saves `DELAY_ALERT` notifications, and pushes real-time alerts via Socket.IO.
- **Business Rules:**
  - Avoid alert spam on small 1–3 minute fluctuations; only alert above configurable threshold.
  - When Staff clears a delay, windows recalculate downward and tracking view updates cleanly.
- **Edge Cases:** Multiple consecutive delays, delay triggered while customer is offline (banner waits in persisted notifications on return).
- **Future Acceptance Criteria:**
  - Staff delay immediately updates affected windows and creates `DELAY_ALERT` notifications for waiting customers.

---

## F-09: Patient Absence & Missed-Turn Management

- **Purpose:** Keep queues moving fairly when away customers don't return on time, while offering structured recovery.
- **Actors:** Staff, Customer, Admin (configures policy), System.
- **Flow:**
  1. If a `NOTIFIED` or `CALLED` customer has not verified/responded past `grace_period_minutes`, Staff console highlights the token as overdue.
  2. Staff marks token `ABSENT` (increments `missed_turn_count`, records history, alerts customer with recovery instructions).
  3. Based on configured `missed_turn_policy` (`REQUEUE_OFFSET`, `MOVE_TO_END`, or `MARK_MISSED`):
     - If `missed_turn_count < max_missed_turns` and customer returns/requests re-queue (or staff triggers `requeue`), token moves per policy (`REQUEUED → WAITING` or `ARRIVED_VERIFIED`).
     - If `missed_turn_count >= max_missed_turns`, token transitions to terminal `MISSED`.
- **Business Rules:**
  - Every absent/re-queue/missed transition requires server validation and writes `token_status_history`.
  - Customers cannot endlessly reset their turn past `max_missed_turns`.
- **Edge Cases:** Customer scans arrival QR *after* being marked `ABSENT` but still within recovery limit; end-of-day auto-expiry (`EXPIRED`).
- **Future Acceptance Criteria:**
  - Exceeding `max_missed_turns` transitions token to `MISSED` and rejects further calls.
  - `REQUEUE_OFFSET` shifts token behind configured positions accurately.

---

## F-10: Staff-Controlled Queue Management

- **Purpose:** Give front-desk staff fast, reliable, human-in-the-loop control over live queues.
- **Actors:** Staff, Admin.
- **Preconditions:** Authenticated staff assigned to the establishment.
- **Flow:**
  1. Staff opens live queue console, sets their counter `ACTIVE`.
  2. Staff views tokens clearly differentiated by priority and `ARRIVED_VERIFIED` status.
  3. Staff clicks **Call Next** (system selects top eligible token respecting priority and `prefer_verified_on_call`, never auto-calling without staff action).
  4. Staff executes lifecycle actions: `START_SERVICE`, `COMPLETE`, `MARK_DELAYED`, `MARK_ABSENT`, `REQUEUE`, `MARK_MISSED`, `CANCEL`, or assisted walk-in token creation.
- **Business Rules:**
  - Server enforces strict state-transition validity (`409 Conflict` on illegal transitions).
  - Staff can only act on their scoped establishment's queues.
- **Edge Cases:** Two staff counters clicking **Call Next** at the exact same moment (SQLite transaction must prevent assigning the same token to two counters!).
- **Future Acceptance Criteria:**
  - Simultaneous **Call Next** calls never double-assign the same token.
  - Counter status changes immediately reflect in customer predictions.

---

## F-11: Admin Analytics Dashboard

- **Purpose:** Provide establishment leaders with clear operational visibility and prediction performance feedback.
- **Actors:** Admin.
- **Flow:**
  1. Admin selects date range, department, and/or service.
  2. Dashboard queries aggregated metrics: total issued, completed, cancelled, absent/missed rates, average actual service duration, peak arrival hours, % `ARRIVED_VERIFIED` before call, priority override count, and **return-window hit rate** (% called/served inside predicted `[initial_window_start, initial_window_end]`).
- **Business Rules:**
  - Read-only aggregations scoped strictly to Admin's establishment.
  - No sensitive customer details required in summary analytics.
- **Edge Cases:** Empty date range (show friendly zero-state, never `NaN%` or division-by-zero errors).
- **Future Acceptance Criteria:**
  - Analytics handle empty datasets gracefully and match seeded database counts accurately.

---

## F-12: Emergency & Priority Handling (with Staff Oversight)

- **Purpose:** Allow safe, transparent handling of urgent medical or accessibility cases without abusing FIFO fairness.
- **Actors:** Staff, Admin (oversight & audit review).
- **Flow:**
  1. Staff/Admin selects a token and opens **Update Priority** modal.
  2. Staff chooses `PRIORITY` or `EMERGENCY` (or downgrades back to `NORMAL`), selects a mandatory `reason_category` (e.g., `MEDICAL_EMERGENCY`, `ACCESSIBILITY`, `ELDERLY`, `STAFF_CORRECTION`), and adds an optional note.
  3. Server updates `priority_level`, inserts immutable `priority_audit_logs` record + `token_status_history` row, recalculates downstream **estimated return windows**, and triggers delay alerts if threshold exceeded.
  4. Admin can review all priority overrides in the audit log view.
- **Business Rules:**
  - Customers can **never** self-elevate priority.
  - Priority changes without an authenticated Staff/Admin user and valid `reason_category` must be rejected.
  - Emergency/priority order: `EMERGENCY` > `PRIORITY` > `NORMAL`, preserving relative `queue_order_key` within each tier.
- **Edge Cases:** Multiple concurrent emergencies, mistaken elevation corrected back to `NORMAL` (both changes remain in immutable audit log).
- **Future Acceptance Criteria:**
  - Priority elevation logs accountable actor + reason and immediately shifts downstream customer windows.
  - Unauthorized/customer attempts to change priority return `401`/`403`.
