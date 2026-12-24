# QueueLess — Requirements Specification

This document defines the functional (`FR`) and non-functional (`NFR`) requirements for **QueueLess**. Every requirement maps to the approved stack (React, JavaScript, Tailwind CSS, Node.js, Express.js, SQLite, Socket.IO, `html5-qrcode`, Git/GitHub) and will be verified before corresponding tasks are marked `Completed`.

> **Core Policy:** QueueLess must **never** display or guarantee an exact waiting time. All time projections must be expressed as **estimated return windows**.

---

## 1. Functional Requirements

### 1.1 Physical QR Registration & Token Generation

| ID | Requirement | Role(s) | Priority |
| --- | --- | --- | --- |
| FR-001 | System shall support generating unique, rotatable physical QR codes scoped to an establishment (and optionally a department/service) with explicit type `REGISTRATION`. | Admin | Must |
| FR-002 | Customer shall be able to scan a `REGISTRATION` QR code using the in-browser camera (`html5-qrcode`) or by opening the QR's encoded QueueLess URL. | Customer | Must |
| FR-003 | System shall validate on the server that the scanned QR code exists, is active, is not expired/revoked, and has type `REGISTRATION` (rejecting `ARRIVAL_VERIFICATION` codes for registration). | System | Must |
| FR-004 | After a valid registration scan, Customer shall see active departments, doctors, or services with current waiting count and an initial **estimated wait range** (never an exact number). | Customer | Must |
| FR-005 | System shall allow Customer to enter optional minimal check-in details (e.g., display name or initials, optional contact label if needed, and optional travel-time buffer in minutes) without requiring mandatory account creation. | Customer | Must |
| FR-006 | System shall atomically issue a unique digital token code (e.g., `SER-001`, reset daily per establishment/service) inside a SQLite transaction to prevent duplicate numbers under concurrent requests. | System | Must |
| FR-007 | System shall return a high-entropy, unguessable `tracking_token` so only the token holder can access their private live tracking view and return-verification flow. | System | Must |
| FR-008 | System shall prevent accidental double-submission (idempotency handling) when a customer taps submit multiple times on a slow mobile network. | System | Should |
| FR-009 | System shall provide a clear manual/error fallback if camera permission is denied or the device lacks a camera (e.g., instructing user to use their native camera to open the printed URL or ask staff for assisted registration). | Customer, Staff | Should |

### 1.2 Real-Time Queue Tracking

| ID | Requirement | Role(s) | Priority |
| --- | --- | --- | --- |
| FR-010 | Customer shall be able to view their digital token status remotely via a mobile-friendly live tracking page. | Customer | Must |
| FR-011 | Tracking view shall display: token code, establishment & service name, current status, tokens currently ahead, currently serving token code(s), **estimated return window** (`start`–`end`), travel-time buffer, and last-updated timestamp. | Customer | Must |
| FR-012 | System shall push real-time queue updates to subscribed customers and staff over Socket.IO whenever relevant queue state changes occur. | System | Must |
| FR-013 | Client shall automatically reconnect after temporary network drops and re-fetch authoritative state from the REST API to eliminate stale displays. | System | Must |
| FR-014 | System shall visually indicate connection state (Live / Reconnecting / Offline) and when the displayed estimate was last recalculated. | Customer, Staff | Must |

### 1.3 Dynamic Waiting-Time Estimation & Smart Return-Time Prediction

| ID | Requirement | Role(s) | Priority |
| --- | --- | --- | --- |
| FR-015 | Server shall dynamically estimate service duration per service using a configurable fallback baseline plus a rolling window of recent valid `COMPLETED` service durations (filtering extreme outliers). | System | Must |
| FR-016 | Server shall factor in: eligible tokens ahead, active serving counters for that service, current in-service elapsed time, priority/emergency tokens ahead, and active delay overrides. | System | Must |
| FR-017 | Server shall compute an uncertainty margin (based on duration variance, queue depth, and configurable minimum/maximum spread) and return an **estimated return window** (`estimated_return_window_start`, `estimated_return_window_end`). | System | Must |
| FR-018 | System shall support a per-token **travel-time buffer** (minutes, bounded by establishment min/max settings) and calculate a **recommended "leave to return" cue** shifted earlier by that buffer without altering the customer's actual queue position. | Customer, System | Must |
| FR-019 | System shall recalculate affected tokens' estimated return windows whenever: a token is added, completed, cancelled, delayed, marked absent/missed, elevated to priority, or when active counter count changes. | System | Must |
| FR-020 | UI and API responses shall never label any predicted time as "exact", "guaranteed", or a fixed countdown promising immediate service. | System | Must |

### 1.4 Notifications & Delay Alerts

| ID | Requirement | Role(s) | Priority |
| --- | --- | --- | --- |
| FR-021 | System shall generate persistent in-app notification records for key events: token issued, approaching return window (accounting for travel-time buffer), delay shift exceeding threshold, arrival verified, turn called, marked absent/missed, re-queued, and cancelled. | System | Must |
| FR-022 | System shall deliver notifications instantly via Socket.IO to active tracking views and display clear, dismissible visual banners (plus optional user-enabled sound/browser notification prompt). | Customer | Must |
| FR-023 | Staff or Admin shall be able to trigger a service-level delay notice (with optional reason and estimated added delay range) that updates affected windows and sends delay alerts to all waiting customers in that queue. | Staff, Admin | Must |
| FR-024 | System shall automatically alert customers if prediction recalculation shifts `estimated_return_window_start` later than a configurable delay-alert threshold (to avoid noisy micro-alerts). | System | Should |
| FR-025 | Notification delivery outside the browser (e.g., SMS, WhatsApp, email, push gateway) shall remain abstracted as a future optional adapter and not be implemented with paid services without approval. | System | Could |

### 1.5 Second QR-Based Physical Arrival Verification

| ID | Requirement | Role(s) | Priority |
| --- | --- | --- | --- |
| FR-026 | System shall support distinct, rotatable physical QR codes with type `ARRIVAL_VERIFICATION` scoped to an establishment (and optionally department/check-in zone). | Admin | Must |
| FR-027 | Returning Customer shall scan the `ARRIVAL_VERIFICATION` QR code from their live tracking screen (or open the verification URL tied to their token). | Customer | Must |
| FR-028 | Server shall verify: QR exists, is active, is not expired/revoked, matches type `ARRIVAL_VERIFICATION`, belongs to the **same establishment** as the token, and token is in a verifiable status (e.g., `WAITING`, `NOTIFIED`, `DELAYED`, `ABSENT` within grace period). | System | Must |
| FR-029 | Server shall reject using a `REGISTRATION` QR code to verify physical arrival, and reject cross-establishment or already-completed/cancelled tokens. | System | Must |
| FR-030 | Upon successful second scan, token transitions to `ARRIVED_VERIFIED` with `arrival_verified_at` timestamp, emits real-time update to Staff queue view and Customer view, and records an entry in `token_status_history`. | System | Must |
| FR-031 | Staff shall see clear visual badges distinguishing `ARRIVED_VERIFIED` customers from customers still away (`WAITING`/`NOTIFIED`). | Staff | Must |
| FR-032 | Staff shall have an audited manual arrival-verification override option (with required reason) for edge cases like dead phone battery or damaged QR printouts. | Staff | Should |

### 1.6 Absence & Missed-Turn Management

| ID | Requirement | Role(s) | Priority |
| --- | --- | --- | --- |
| FR-033 | If a called or notified customer does not verify arrival or respond within the configurable **grace period**, Staff shall be able to mark the token `ABSENT` (and/or system highlights overdue tokens for staff action). | Staff, System | Must |
| FR-034 | System shall support configurable missed-turn policies per establishment/service: **re-queue N positions behind**, **move to end of verified/waiting queue**, or **mark `MISSED`/`EXPIRED`** after exceeding `max_missed_turns`. | Admin, System | Must |
| FR-035 | Customers marked `ABSENT` within the allowed recovery window shall see clear instructions on how to verify arrival and request re-queueing. | Customer | Must |
| FR-036 | Every absence, recall, re-queue, and missed-turn transition shall be logged in `token_status_history` with timestamp, actor, and reason. | System | Must |

### 1.7 Staff-Controlled Queue Management

| ID | Requirement | Role(s) | Priority |
| --- | --- | --- | --- |
| FR-037 | Staff shall authenticate securely and access only establishments/queues assigned to them. | Staff | Must |
| FR-038 | Staff dashboard shall display live queues grouped by assigned services/counters, showing token code, status, priority level, arrival-verification badge, wait duration, and estimated return window. | Staff | Must |
| FR-039 | Staff shall be able to toggle their counter status (`ACTIVE`, `PAUSED`, `CLOSED`), immediately affecting dynamic predictions. | Staff | Must |
| FR-040 | Staff shall be able to invoke **Call Next**, which recommends the next eligible token (respecting priority order and preferring `ARRIVED_VERIFIED` tokens according to queue policy) while keeping final human control. | Staff | Must |
| FR-041 | Staff shall be able to perform explicit token actions: `CALL`, `START_SERVICE`, `COMPLETE`, `MARK_DELAYED`, `MARK_ABSENT`, `REQUEUE`, `MARK_MISSED`, `CANCEL` (subject to allowed state transitions enforced server-side). | Staff | Must |
| FR-042 | System shall allow Staff to issue an assisted walk-in token (with logged staff actor) for customers who cannot use a smartphone. | Staff | Should |

### 1.8 Emergency & Priority Handling (with Staff Oversight)

| ID | Requirement | Role(s) | Priority |
| --- | --- | --- | --- |
| FR-043 | System shall support controlled priority levels: `NORMAL` (default), `PRIORITY` (e.g., elderly/accessibility/special need per policy), and `EMERGENCY` (urgent clinical/safety escalation). | System | Must |
| FR-044 | Customers shall **never** be able to self-assign `PRIORITY` or `EMERGENCY` status. | System | Must |
| FR-045 | Only authorized Staff or Admin shall be able to elevate or downgrade a token's priority level, and must provide a structured category/reason. | Staff, Admin | Must |
| FR-046 | Every priority change shall create an immutable audit record (`priority_audit_logs` and/or `token_status_history`) capturing previous level, new level, actor user ID, reason, and timestamp. | System | Must |
| FR-047 | When a priority/emergency token is inserted, server shall immediately recalculate downstream **estimated return windows** and send delay alerts to affected waiting customers if their window shifts beyond threshold. | System | Must |

### 1.9 Admin Management & Analytics Dashboard

| ID | Requirement | Role(s) | Priority |
| --- | --- | --- | --- |
| FR-048 | Admin shall be able to create, view, update, and activate/deactivate establishments. | Admin | Must |
| FR-049 | Admin shall be able to manage departments, services/doctors, and service counters per establishment. | Admin | Must |
| FR-050 | Admin shall be able to create, update, assign, and deactivate Staff accounts (never deleting historical audit links). | Admin | Must |
| FR-051 | Admin shall be able to configure queue settings per establishment/service: baseline service duration, uncertainty window bounds, default/max travel-time buffer, delay alert threshold, grace period, missed-turn policy, max missed turns, and token prefix. | Admin | Must |
| FR-052 | Admin shall be able to generate, view, print-export (browser print CSS), rotate, and revoke `REGISTRATION` and `ARRIVAL_VERIFICATION` QR codes. | Admin | Must |
| FR-053 | Admin analytics dashboard shall display (filterable by date range, department, and service): total tokens issued, completed, cancelled, absent/missed rates, average actual service duration, peak arrival hours, percentage of `ARRIVED_VERIFIED` before call, priority override count, and **return-window accuracy** (% completed/called inside predicted window). | Admin | Must |

### 1.10 Authentication & Authorization

| ID | Requirement | Role(s) | Priority |
| --- | --- | --- | --- |
| FR-054 | Staff and Admin accounts shall authenticate using securely hashed passwords (never plaintext). | Staff, Admin | Must |
| FR-055 | Server shall enforce role-based access control (`STAFF`, `ADMIN`) and establishment-scoping on every protected REST endpoint and Socket.IO room join. | System | Must |
| FR-056 | Customers shall access only their own token using the high-entropy `tracking_token`; sequential numeric IDs must never expose other customers' data. | System | Must |

---

## 2. Non-Functional Requirements

### 2.1 Performance
- **NFR-001:** Standard REST API reads/writes under normal single-establishment load should target `< 300 ms` p95 on local/standard server hardware.
- **NFR-002:** Real-time Socket.IO queue state updates should propagate to connected clients within `1 second` of transaction commit under normal network conditions.
- **NFR-003:** Customer mobile web views must stay lightweight (minimal bundle, fast initial paint on 3G/4G networks).

### 2.2 Reliability & Data Integrity
- **NFR-004:** Token numbering and status transitions must execute inside atomic SQLite transactions with foreign-key enforcement (`PRAGMA foreign_keys = ON`).
- **NFR-005:** Invalid state transitions (e.g., completing a `CANCELLED` token, verifying a `COMPLETED` token) must be rejected server-side with `409 Conflict`.
- **NFR-006:** Server must recover cleanly from restarts without losing persisted queue state, notifications, or audit trails.
- **NFR-007:** SQLite backups must be supported cleanly (checkpointing WAL if enabled).

### 2.3 Security & Privacy
- **NFR-008:** All production deployments must run over **HTTPS** (also required by mobile browsers for camera access via `html5-qrcode`).
- **NFR-009:** All user inputs must be validated and sanitized server-side; SQLite queries must strictly use parameterized statements (preventing SQL injection).
- **NFR-010:** Secrets (signing keys, session secrets, initial admin credentials) must be supplied via environment variables and never hardcoded or committed.
- **NFR-011:** Data minimization: do not collect sensitive medical diagnoses, government IDs, or continuous GPS tracking.
- **NFR-012:** Rate limiting should protect QR registration, login, and tracking endpoints from brute-force or queue-spam abuse.
- **NFR-013:** Security headers, CORS restrictions, and safe error responses (no stack traces in production) must be configured.

### 2.4 Usability & Accessibility
- **NFR-014:** Customer workflows must be mobile-first and usable one-handed with touch targets ≥ `44 × 44 px`.
- **NFR-015:** Target **WCAG 2.1 Level AA** compliance (contrast ratios, keyboard navigation for staff/admin desks, ARIA live regions for dynamic queue updates, reduced motion support).
- **NFR-016:** Statuses must never rely on color alone; always combine color with clear text labels and/or icons.
- **NFR-017:** UX copy must be calm, plain-language, and transparent about return-window uncertainty.

### 2.5 Compatibility & Responsiveness
- **NFR-018:** Support modern evergreen mobile browsers (Chrome on Android, Safari on iOS) and desktop browsers (Chrome, Edge, Firefox, Safari).
- **NFR-019:** Support responsive layouts across mobile (`360px+`), tablet (`768px+`), and desktop (`1280px+`).

### 2.6 Maintainability & Portability
- **NFR-020:** Keep project documentation, `AGENTS.md`, `TASK_TRACKER.md`, and `HANDOFF.md` strictly up to date so any developer or AI coding IDE can resume seamlessly.
- **NFR-021:** Separate concerns cleanly across routes, controllers, services (prediction, queue state machine, QR validation), and SQLite repositories.
- **NFR-022:** Avoid introducing unapproved frameworks, vendor lock-in, or paid services.

### 2.7 Scalability Expectations (SQLite Awareness)
- **NFR-023:** Designed primarily for single-instance deployment supporting establishments/clinics comfortably with SQLite (WAL mode recommended for concurrent reads alongside serialized writes).
- **NFR-024:** Data-access layer should isolate SQLite queries behind repository modules so future scaling (if ever approved) requires minimal business-logic changes.
