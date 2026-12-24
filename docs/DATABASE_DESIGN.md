# QueueLess — Database Design (SQLite)

> **Status:** Implemented via unified async **`@libsql/client`** (Phase 11 — supports local `file:local.db` and remote Turso via `TURSO_DATABASE_URL` + `TURSO_AUTH_TOKEN`). All 14 domain tables, constraints, indexes, and `schema_migrations` are active and verified.

---

## 1. SQLite / libSQL Conventions & Design Principles

- **Unified Driver (`ADR-018`):** Single async `@libsql/client` codebase (`server/src/db/client.js`) providing `execute`, `get`, `all`, `run`, `executeMultiple`, `verifyForeignKeys`, and `runInTransaction`.
- **Foreign Keys:** Always run `PRAGMA foreign_keys = ON;` on startup (verified via `PRAGMA foreign_keys;` on local SQLite).
- **Concurrency & Atomicity:** Local `file:` databases enable `PRAGMA journal_mode = WAL;` and `PRAGMA busy_timeout = 5000;` plus a single-connection FIFO `opChain`. All multi-step writes execute inside explicit `@libsql/client` `transaction('write')` blocks with automatic rollback and transient-conflict retries.
- **Primary Keys:** Integer `id INTEGER PRIMARY KEY AUTOINCREMENT` for internal relational joins, paired with opaque UUID/random strings (`public_id`, `tracking_token`, `qr_token`) on externally exposed entities so clients cannot enumerate records.
- **Timestamps:** Store all timestamps as **ISO-8601 UTC strings** (e.g., `2026-12-24T10:45:00.000Z`). Store operational date buckets (`service_date`) as `YYYY-MM-DD` in the establishment's configured timezone.
- **Booleans:** Store as `INTEGER NOT NULL` with `CHECK (col IN (0, 1))`.
- **Enums:** Enforce allowed text values with SQLite `CHECK (...)` constraints.
- **Soft Deactivation:** Use `is_active = 0` for establishments, departments, services, counters, QR codes, and users so historical queue records and audit logs remain intact.
- **Atomic Daily Sequences:** Maintain a dedicated `daily_token_sequences` table updated inside explicit write transactions (`INSERT ... ON CONFLICT DO UPDATE ... RETURNING last_number`) to prevent duplicate token codes under concurrent check-ins.

---

## 2. Entity-Relationship Diagram

```mermaid
erDiagram
    establishments ||--o{ departments : has
    establishments ||--o{ users : employs
    establishments ||--o{ qr_codes : displays
    establishments ||--o{ queue_settings : configures
    departments ||--o{ services : groups
    services ||--o{ service_counters : served_by
    services ||--o{ queue_tokens : queues
    services ||--o{ daily_token_sequences : tracks
    services ||--o{ service_duration_samples : measures
    services ||--o| queue_settings : overrides
    users ||--o{ sessions : authenticates
    users ||--o{ service_counters : operates
    users ||--o{ token_status_history : performs
    users ||--o{ priority_audit_logs : authorizes
    queue_tokens ||--o{ token_status_history : records
    queue_tokens ||--o{ priority_audit_logs : logs
    queue_tokens ||--o{ notifications : triggers
    queue_tokens ||--o{ service_duration_samples : yields
    qr_codes ||--o{ queue_tokens : registers_or_verifies
```

---

## 3. Token Lifecycle State Machine

```mermaid
stateDiagram-v2
    [*] --> WAITING : Initial REGISTRATION QR scan
    WAITING --> NOTIFIED : Approaching return window
    WAITING --> ARRIVED_VERIFIED : Second QR scan (early return)
    WAITING --> DELAYED : Delay declared
    WAITING --> CANCELLED : Customer/Staff cancel

    NOTIFIED --> ARRIVED_VERIFIED : Second QR scan
    NOTIFIED --> DELAYED : Delay declared
    NOTIFIED --> ABSENT : Grace period elapsed / staff mark
    NOTIFIED --> CANCELLED : Customer/Staff cancel

    DELAYED --> NOTIFIED : Updated window approaching
    DELAYED --> ARRIVED_VERIFIED : Second QR scan
    DELAYED --> ABSENT : Grace period elapsed after alert
    DELAYED --> CANCELLED : Customer/Staff cancel

    ARRIVED_VERIFIED --> CALLED : Staff calls next
    ARRIVED_VERIFIED --> DELAYED : Unexpected counter hold
    ARRIVED_VERIFIED --> ABSENT : Customer stepped out / no response
    ARRIVED_VERIFIED --> CANCELLED : Customer/Staff cancel

    CALLED --> IN_SERVICE : Customer reaches counter
    CALLED --> ABSENT : No response within grace period
    CALLED --> ARRIVED_VERIFIED : Returned to waiting briefly

    IN_SERVICE --> COMPLETED : Service finished
    IN_SERVICE --> CANCELLED : Aborted by staff with reason

    ABSENT --> REQUEUED : Staff/policy re-queues customer
    ABSENT --> ARRIVED_VERIFIED : Verified within recovery window
    ABSENT --> MISSED : Exceeded recovery / max missed turns

    REQUEUED --> WAITING : Returned to active queue
    REQUEUED --> ARRIVED_VERIFIED : On-site re-queue

    WAITING --> EXPIRED : End-of-day closeout
    NOTIFIED --> EXPIRED : End-of-day closeout
    DELAYED --> EXPIRED : End-of-day closeout
    ABSENT --> EXPIRED : End-of-day closeout

    COMPLETED --> [*]
    MISSED --> [*]
    CANCELLED --> [*]
    EXPIRED --> [*]
```

---

## 4. Table Definitions

### 4.1 `establishments`
Physical venues running QueueLess.

| Column | Type | Constraints | Description |
| --- | --- | --- | --- |
| `id` | INTEGER | PK, AUTOINCREMENT | Internal identifier |
| `public_id` | TEXT | UNIQUE, NOT NULL | External opaque ID |
| `name` | TEXT | NOT NULL | Venue name |
| `category` | TEXT | NOT NULL, CHECK | `HOSPITAL`, `CLINIC`, `SALON`, `DIAGNOSTIC`, `SERVICE_CENTRE`, `OTHER` |
| `address` | TEXT | NULL | Optional display address |
| `timezone` | TEXT | NOT NULL, DEFAULT `'UTC'` | IANA timezone for `service_date` and displayed windows |
| `is_active` | INTEGER | NOT NULL, DEFAULT 1, CHECK (0,1) | Active flag |
| `created_at` | TEXT | NOT NULL | ISO-8601 UTC |
| `updated_at` | TEXT | NOT NULL | ISO-8601 UTC |

### 4.2 `departments`
Logical units inside an establishment (e.g., Cardiology, Hair Styling, Pathology).

| Column | Type | Constraints | Description |
| --- | --- | --- | --- |
| `id` | INTEGER | PK, AUTOINCREMENT | Internal identifier |
| `establishment_id` | INTEGER | NOT NULL, FK → `establishments(id)` | Owning establishment |
| `name` | TEXT | NOT NULL | Department name |
| `description` | TEXT | NULL | Short customer-facing description |
| `sort_order` | INTEGER | NOT NULL, DEFAULT 0 | Display ordering |
| `is_active` | INTEGER | NOT NULL, DEFAULT 1, CHECK (0,1) | Active flag |
| `created_at` | TEXT | NOT NULL | ISO-8601 UTC |
| `updated_at` | TEXT | NOT NULL | ISO-8601 UTC |

*Unique constraint:* `(establishment_id, name)`.

### 4.3 `services`
Specific queueable services, procedures, or doctor consultations.

| Column | Type | Constraints | Description |
| --- | --- | --- | --- |
| `id` | INTEGER | PK, AUTOINCREMENT | Internal identifier |
| `department_id` | INTEGER | NOT NULL, FK → `departments(id)` | Owning department |
| `name` | TEXT | NOT NULL | Service or doctor display name |
| `token_prefix` | TEXT | NOT NULL | Short prefix (e.g., `OPD`, `LAB`, `CUT`) |
| `description` | TEXT | NULL | Optional notes shown during selection |
| `default_service_minutes` | INTEGER | NOT NULL, CHECK (> 0) | Baseline duration used when history is sparse |
| `current_delay_minutes` | INTEGER | NOT NULL, DEFAULT 0, CHECK (>= 0) | Active staff-declared delay offset |
| `delay_reason` | TEXT | NULL | Optional customer-facing delay message |
| `is_accepting_tokens` | INTEGER | NOT NULL, DEFAULT 1, CHECK (0,1) | Temporarily pause new registrations |
| `is_active` | INTEGER | NOT NULL, DEFAULT 1, CHECK (0,1) | Active flag |
| `created_at` | TEXT | NOT NULL | ISO-8601 UTC |
| `updated_at` | TEXT | NOT NULL | ISO-8601 UTC |

*Indexes:* `(department_id, is_active)`.

### 4.4 `users`
Authenticated `STAFF` and `ADMIN` accounts. Customers do **not** require rows here.

| Column | Type | Constraints | Description |
| --- | --- | --- | --- |
| `id` | INTEGER | PK, AUTOINCREMENT | Internal identifier |
| `public_id` | TEXT | UNIQUE, NOT NULL | External opaque ID |
| `establishment_id` | INTEGER | NULL, FK → `establishments(id)` | Scoped establishment (`NULL` allowed only for global super-admin if ever used) |
| `full_name` | TEXT | NOT NULL | Display name |
| `email` | TEXT | UNIQUE, NOT NULL | Login identifier (normalized lowercase) |
| `password_hash` | TEXT | NOT NULL | Salted password hash (never plaintext) |
| `role` | TEXT | NOT NULL, CHECK | `STAFF` or `ADMIN` |
| `is_active` | INTEGER | NOT NULL, DEFAULT 1, CHECK (0,1) | Deactivation flag |
| `last_login_at` | TEXT | NULL | Last successful login |
| `created_at` | TEXT | NOT NULL | ISO-8601 UTC |
| `updated_at` | TEXT | NOT NULL | ISO-8601 UTC |

### 4.5 `service_counters`
Physical desks, rooms, or stations serving a queue.

| Column | Type | Constraints | Description |
| --- | --- | --- | --- |
| `id` | INTEGER | PK, AUTOINCREMENT | Internal identifier |
| `service_id` | INTEGER | NOT NULL, FK → `services(id)` | Assigned service queue |
| `assigned_user_id` | INTEGER | NULL, FK → `users(id)` | Currently operating staff member |
| `label` | TEXT | NOT NULL | Display label (e.g., `Room 4`, `Chair 2`) |
| `status` | TEXT | NOT NULL, DEFAULT `'CLOSED'`, CHECK | `ACTIVE`, `PAUSED`, `CLOSED` |
| `is_active` | INTEGER | NOT NULL, DEFAULT 1, CHECK (0,1) | Active flag |
| `updated_at` | TEXT | NOT NULL | ISO-8601 UTC |

*Indexes:* `(service_id, status)`.

### 4.6 `qr_codes`
Physical printed/displayed QR codes for both initial registration and second-scan arrival verification.

| Column | Type | Constraints | Description |
| --- | --- | --- | --- |
| `id` | INTEGER | PK, AUTOINCREMENT | Internal identifier |
| `establishment_id` | INTEGER | NOT NULL, FK → `establishments(id)` | Owning establishment |
| `department_id` | INTEGER | NULL, FK → `departments(id)` | Optional scope filter |
| `service_id` | INTEGER | NULL, FK → `services(id)` | Optional pre-selected service |
| `qr_token` | TEXT | UNIQUE, NOT NULL | High-entropy random payload encoded in QR |
| `qr_type` | TEXT | NOT NULL, CHECK | `REGISTRATION` or `ARRIVAL_VERIFICATION` |
| `label` | TEXT | NOT NULL | Human-readable location label (e.g., `Main Entrance Desk`) |
| `is_active` | INTEGER | NOT NULL, DEFAULT 1, CHECK (0,1) | Revocation / rotation control |
| `expires_at` | TEXT | NULL | Optional expiry timestamp |
| `created_by_user_id` | INTEGER | NULL, FK → `users(id)` | Admin creator |
| `created_at` | TEXT | NOT NULL | ISO-8601 UTC |

*Indexes:* `(qr_token)`, `(establishment_id, qr_type, is_active)`.

### 4.7 `queue_settings`
Configurable queue & prediction parameters. Supports establishment-wide defaults (`service_id IS NULL`) and per-service overrides.

| Column | Type | Constraints | Description |
| --- | --- | --- | --- |
| `id` | INTEGER | PK, AUTOINCREMENT | Internal identifier |
| `establishment_id` | INTEGER | NOT NULL, FK → `establishments(id)` | Establishment |
| `service_id` | INTEGER | NULL, FK → `services(id)` | Optional service override |
| `min_window_spread_minutes` | INTEGER | NOT NULL, DEFAULT 10 | Minimum width of estimated return window |
| `max_window_spread_minutes` | INTEGER | NOT NULL, DEFAULT 30 | Maximum width of estimated return window |
| `rolling_sample_size` | INTEGER | NOT NULL, DEFAULT 20 | Recent completed services averaged |
| `default_travel_buffer_minutes` | INTEGER | NOT NULL, DEFAULT 10 | Pre-filled customer travel-time buffer |
| `max_travel_buffer_minutes` | INTEGER | NOT NULL, DEFAULT 60 | Upper bound customer can enter |
| `delay_alert_threshold_minutes` | INTEGER | NOT NULL, DEFAULT 10 | Minimum shift before sending delay alert |
| `return_alert_lead_minutes` | INTEGER | NOT NULL, DEFAULT 10 | Extra cue buffer before `window_start` |
| `grace_period_minutes` | INTEGER | NOT NULL, DEFAULT 10 | Time before overdue token can be marked `ABSENT` |
| `missed_turn_policy` | TEXT | NOT NULL, DEFAULT `'REQUEUE_OFFSET'`, CHECK | `REQUEUE_OFFSET`, `MOVE_TO_END`, `MARK_MISSED` |
| `requeue_offset_positions` | INTEGER | NOT NULL, DEFAULT 3 | Positions shifted when `REQUEUE_OFFSET` applies |
| `max_missed_turns` | INTEGER | NOT NULL, DEFAULT 2 | Threshold before token becomes `MISSED` |
| `prefer_verified_on_call` | INTEGER | NOT NULL, DEFAULT 1, CHECK (0,1) | Prefer `ARRIVED_VERIFIED` tokens in Call Next |
| `updated_at` | TEXT | NOT NULL | ISO-8601 UTC |

*Unique index:* `(establishment_id, COALESCE(service_id, 0))`.

### 4.8 `daily_token_sequences`
Guarantees collision-free token numbering per service per operational day.

| Column | Type | Constraints | Description |
| --- | --- | --- | --- |
| `service_id` | INTEGER | NOT NULL, FK → `services(id)` | Service queue |
| `service_date` | TEXT | NOT NULL | Local date `YYYY-MM-DD` |
| `last_number` | INTEGER | NOT NULL, DEFAULT 0 | Last issued integer sequence |

*Primary key:* `(service_id, service_date)`.

### 4.9 `queue_tokens`
Core operational record representing a customer's place in a queue.

| Column | Type | Constraints | Description |
| --- | --- | --- | --- |
| `id` | INTEGER | PK, AUTOINCREMENT | Internal identifier |
| `public_id` | TEXT | UNIQUE, NOT NULL | External ID for staff/admin API |
| `tracking_token` | TEXT | UNIQUE, NOT NULL | High-entropy customer secret for private tracking |
| `idempotency_key` | TEXT | UNIQUE, NULL | Deduplicates accidental double-submit |
| `establishment_id` | INTEGER | NOT NULL, FK → `establishments(id)` | Establishment |
| `service_id` | INTEGER | NOT NULL, FK → `services(id)` | Service queue |
| `assigned_counter_id` | INTEGER | NULL, FK → `service_counters(id)` | Counter calling/serving token |
| `registration_qr_id` | INTEGER | NULL, FK → `qr_codes(id)` | Entry QR used (`NULL` for assisted walk-ins) |
| `arrival_qr_id` | INTEGER | NULL, FK → `qr_codes(id)` | Second QR used to verify arrival |
| `service_date` | TEXT | NOT NULL | `YYYY-MM-DD` in establishment timezone |
| `sequence_number` | INTEGER | NOT NULL | Daily numeric sequence |
| `token_code` | TEXT | NOT NULL | Display code (e.g., `OPD-014`) |
| `customer_name` | TEXT | NULL | Optional short name/initials |
| `source` | TEXT | NOT NULL, CHECK | `QR_SELF`, `STAFF_ASSISTED` |
| `status` | TEXT | NOT NULL, CHECK | `WAITING`, `NOTIFIED`, `ARRIVED_VERIFIED`, `CALLED`, `IN_SERVICE`, `COMPLETED`, `DELAYED`, `ABSENT`, `REQUEUED`, `MISSED`, `CANCELLED`, `EXPIRED` |
| `priority_level` | TEXT | NOT NULL, DEFAULT `'NORMAL'`, CHECK | `NORMAL`, `PRIORITY`, `EMERGENCY` |
| `queue_order_key` | REAL | NOT NULL | Server-maintained ordering key supporting re-queue offsets |
| `travel_time_buffer_minutes` | INTEGER | NOT NULL, DEFAULT 0, CHECK (>= 0) | Customer's return travel buffer |
| `missed_turn_count` | INTEGER | NOT NULL, DEFAULT 0 | Times marked absent/missed |
| `estimated_return_window_start` | TEXT | NULL | Predicted start of return window (UTC) |
| `estimated_return_window_end` | TEXT | NULL | Predicted end of return window (UTC) |
| `initial_window_start` | TEXT | NULL | Baseline initial start (for accuracy analytics) |
| `initial_window_end` | TEXT | NULL | Baseline initial end (for accuracy analytics) |
| `recommended_return_prompt_at` | TEXT | NULL | `window_start - travel_time_buffer` |
| `last_prediction_updated_at` | TEXT | NULL | When estimate was last recalculated |
| `arrival_verified_at` | TEXT | NULL | Timestamp of second QR scan / manual verify |
| `called_at` | TEXT | NULL | Timestamp when called |
| `service_started_at` | TEXT | NULL | Timestamp when `IN_SERVICE` began |
| `completed_at` | TEXT | NULL | Timestamp when `COMPLETED` |
| `cancelled_at` | TEXT | NULL | Timestamp when `CANCELLED` |
| `created_at` | TEXT | NOT NULL | Registration timestamp (UTC) |
| `updated_at` | TEXT | NOT NULL | Last update timestamp (UTC) |

*Unique constraint:* `(service_id, service_date, sequence_number)`.
*Indexes:*
- `(service_id, service_date, status, priority_level, queue_order_key)`
- `(establishment_id, service_date, status)`
- `(tracking_token)`

### 4.10 `token_status_history`
Immutable audit trail of every queue transition.

| Column | Type | Constraints | Description |
| --- | --- | --- | --- |
| `id` | INTEGER | PK, AUTOINCREMENT | Internal identifier |
| `token_id` | INTEGER | NOT NULL, FK → `queue_tokens(id)` | Target token |
| `from_status` | TEXT | NULL | Previous status (`NULL` on creation) |
| `to_status` | TEXT | NOT NULL | New status |
| `actor_type` | TEXT | NOT NULL, CHECK | `CUSTOMER`, `STAFF`, `ADMIN`, `SYSTEM` |
| `actor_user_id` | INTEGER | NULL, FK → `users(id)` | Staff/Admin actor if applicable |
| `reason` | TEXT | NULL | Optional/required reason (e.g., manual verify, absent, cancel) |
| `metadata_json` | TEXT | NULL | Small structured context JSON |
| `created_at` | TEXT | NOT NULL | ISO-8601 UTC |

*Indexes:* `(token_id, created_at)`.

### 4.11 `priority_audit_logs`
Dedicated oversight log for every emergency/priority elevation or downgrade.

| Column | Type | Constraints | Description |
| --- | --- | --- | --- |
| `id` | INTEGER | PK, AUTOINCREMENT | Internal identifier |
| `token_id` | INTEGER | NOT NULL, FK → `queue_tokens(id)` | Affected token |
| `previous_priority` | TEXT | NOT NULL, CHECK | `NORMAL`, `PRIORITY`, `EMERGENCY` |
| `new_priority` | TEXT | NOT NULL, CHECK | `NORMAL`, `PRIORITY`, `EMERGENCY` |
| `reason_category` | TEXT | NOT NULL | e.g., `MEDICAL_EMERGENCY`, `ACCESSIBILITY`, `ELDERLY`, `STAFF_CORRECTION` |
| `reason_note` | TEXT | NULL | Short staff explanation |
| `changed_by_user_id` | INTEGER | NOT NULL, FK → `users(id)` | Mandatory accountable Staff/Admin |
| `created_at` | TEXT | NOT NULL | ISO-8601 UTC |

*Indexes:* `(token_id, created_at)`, `(changed_by_user_id, created_at)`.

### 4.12 `notifications`
Persistent in-app notification log pushed via Socket.IO.

| Column | Type | Constraints | Description |
| --- | --- | --- | --- |
| `id` | INTEGER | PK, AUTOINCREMENT | Internal identifier |
| `token_id` | INTEGER | NOT NULL, FK → `queue_tokens(id)` | Recipient token |
| `notification_type` | TEXT | NOT NULL, CHECK | `TOKEN_ISSUED`, `RETURN_WINDOW_APPROACHING`, `DELAY_ALERT`, `ARRIVAL_VERIFIED`, `TURN_CALLED`, `MARKED_ABSENT`, `REQUEUED`, `MISSED_TURN`, `CANCELLED` |
| `title` | TEXT | NOT NULL | Concise heading |
| `message` | TEXT | NOT NULL | Plain-language message (range only, never exact promises) |
| `channel` | TEXT | NOT NULL, DEFAULT `'IN_APP'` | Currently `IN_APP` only |
| `is_read` | INTEGER | NOT NULL, DEFAULT 0, CHECK (0,1) | Read flag on customer view |
| `created_at` | TEXT | NOT NULL | ISO-8601 UTC |

*Indexes:* `(token_id, created_at)`.

### 4.13 `service_duration_samples`
Clean historical duration samples feeding the dynamic return-time prediction engine and analytics.

| Column | Type | Constraints | Description |
| --- | --- | --- | --- |
| `id` | INTEGER | PK, AUTOINCREMENT | Internal identifier |
| `service_id` | INTEGER | NOT NULL, FK → `services(id)` | Service |
| `token_id` | INTEGER | UNIQUE, NOT NULL, FK → `queue_tokens(id)` | Source completed token |
| `duration_seconds` | INTEGER | NOT NULL, CHECK (> 0) | Measured `completed_at - service_started_at` |
| `is_outlier` | INTEGER | NOT NULL, DEFAULT 0, CHECK (0,1) | Flagged excluded from rolling average if extreme |
| `recorded_at` | TEXT | NOT NULL | ISO-8601 UTC |

*Indexes:* `(service_id, is_outlier, recorded_at)`.

### 4.14 `sessions` *(Added in Phase 3 — `ADR-014`)*
Server-side `HttpOnly` cookie sessions for authenticated `STAFF` and `ADMIN` users. Raw session tokens are **never** stored in SQLite; only SHA-256 digests are persisted.

| Column | Type | Constraints | Description |
| --- | --- | --- | --- |
| `id` | INTEGER | PK, AUTOINCREMENT | Internal identifier |
| `token_hash` | TEXT | UNIQUE, NOT NULL | Hex SHA-256 hash of random 32-byte session token |
| `user_id` | INTEGER | NOT NULL, FK → `users(id)` ON DELETE CASCADE | Authenticated Staff/Admin user |
| `expires_at` | TEXT | NOT NULL | ISO-8601 UTC expiry timestamp |
| `created_at` | TEXT | NOT NULL | ISO-8601 UTC creation timestamp |
| `last_seen_at` | TEXT | NOT NULL | ISO-8601 UTC last authenticated access |
| `user_agent` | TEXT | NULL | Optional truncated client user-agent for audit visibility |

*Indexes:* `(token_hash)`, `(user_id)`, `(expires_at)`.

---

## 5. Planned Integrity & Data-Retention Notes

- Never delete `queue_tokens`, `token_status_history`, or `priority_audit_logs` during normal operation; retain for analytics and oversight.
- Run a daily closeout routine (configurable) to mark leftover open tokens from past dates as `EXPIRED`.
- Re-check privacy retention period as an unresolved business decision before production deployment (see `project-management/KNOWN_ISSUES.md`).
