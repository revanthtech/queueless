# QueueLess — API & Real-Time Contract Specification

> **Status:** Implemented across Phases 3–11 on Express + unified async `@libsql/client` (local `file:local.db` & Turso-compatible) + Socket.IO. All existing REST envelopes, status codes, cookie semantics, RBAC, and Socket.IO room contracts remain preserved.

---

## 1. General Conventions

- **Base URL:** `/api/v1`
- **Content-Type:** `application/json`
- **Timestamps:** ISO-8601 UTC strings (e.g., `2026-12-24T11:20:00.000Z`).
- **Time Estimates Rule:** Endpoints must return `estimated_return_window_start` and `estimated_return_window_end` (never a single field implying an exact guaranteed wait time).
- **Success Response Envelope:**
  ```json
  {
    "data": {},
    "meta": {}
  }
  ```
- **Error Response Envelope:**
  ```json
  {
    "error": {
      "code": "INVALID_QR_TYPE",
      "message": "Please scan the arrival verification QR code at the check-in desk.",
      "details": {}
    }
  }
  ```
- **Standard HTTP Status Codes:** `200 OK`, `201 Created`, `400 Bad Request`, `401 Unauthorized`, `403 Forbidden`, `404 Not Found`, `409 Conflict` (invalid state transition / duplicate), `422 Unprocessable Entity`, `429 Too Many Requests`, `500 Internal Server Error`.
- **Auth Mechanism (`ADR-014`):** Staff/Admin endpoints authenticate via an **`HttpOnly`, `SameSite=Lax` session cookie** (`ql_session`, `Secure` in production) backed by hashed tokens in SQLite (`sessions` table). State-changing authenticated requests validate the `Origin` header against `CLIENT_ORIGIN` (CSRF protection), and login applies rate limiting. Customer private endpoints authenticate via opaque `tracking_token`.

---

## 2. Planned REST Endpoints

### 2.1 Health
| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/v1/health` | Public | Liveness & SQLite connectivity check |

### 2.2 Authentication (Staff & Admin)
| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `POST` | `/api/v1/auth/login` | Public | Authenticate Staff or Admin user |
| `POST` | `/api/v1/auth/logout` | Staff/Admin | End current session |
| `GET` | `/api/v1/auth/me` | Staff/Admin | Return current authenticated user profile & establishment |

### 2.3 Public / Customer — Registration QR & Token Issuance
| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/v1/public/qr/:qrToken` | Public | Validate `REGISTRATION` QR & return establishment, departments, services, waiting counts, and initial estimated wait ranges |
| `POST` | `/api/v1/public/tokens` | Public | Register a digital token after valid `REGISTRATION` QR scan |

**Example: `POST /api/v1/public/tokens`**
- Request:
  ```json
  {
    "qr_token": "reg_8f9c2a...",
    "service_id": 12,
    "customer_name": "A. Rao",
    "travel_time_buffer_minutes": 15,
    "idempotency_key": "5f9b8c7d-..."
  }
  ```
- Response (`201 Created`):
  ```json
  {
    "data": {
      "token_code": "OPD-014",
      "tracking_token": "trk_9a21f4...",
      "status": "WAITING",
      "priority_level": "NORMAL",
      "establishment_name": "City Care Clinic",
      "service_name": "General Medicine - Dr. Mehta",
      "tokens_ahead": 6,
      "currently_serving_codes": ["OPD-008"],
      "travel_time_buffer_minutes": 15,
      "estimated_return_window_start": "2026-12-24T11:30:00.000Z",
      "estimated_return_window_end": "2026-12-24T11:50:00.000Z",
      "recommended_return_prompt_at": "2026-12-24T11:15:00.000Z",
      "prediction_note": "Estimated window only; times may shift based on live queue conditions.",
      "last_prediction_updated_at": "2026-12-24T10:45:00.000Z"
    }
  }
  ```

### 2.4 Customer — Live Tracking, Travel Buffer, Cancel & Arrival Verification
| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| `GET` | `/api/v1/public/tokens/:trackingToken` | Token Holder | Fetch authoritative live token state, window, notifications, and service summary |
| `PATCH` | `/api/v1/public/tokens/:trackingToken/preferences` | Token Holder | Update `travel_time_buffer_minutes` (clamped by policy) |
| `POST` | `/api/v1/public/tokens/:trackingToken/verify-arrival` | Token Holder | Validate **second QR (`ARRIVAL_VERIFICATION`)** and mark `ARRIVED_VERIFIED` |
| `POST` | `/api/v1/public/tokens/:trackingToken/notifications/:id/read` | Token Holder | Mark in-app notification as read |
| `POST` | `/api/v1/public/tokens/:trackingToken/cancel` | Token Holder | Customer voluntarily cancels active token |

**Example: `POST /api/v1/public/tokens/:trackingToken/verify-arrival`**
- Request:
  ```json
  {
    "qr_token": "arr_3e7b11..."
  }
  ```
- Response (`200 OK`):
  ```json
  {
    "data": {
      "token_code": "OPD-014",
      "status": "ARRIVED_VERIFIED",
      "arrival_verified_at": "2026-12-24T11:22:05.000Z",
      "message": "Your arrival is verified. Please stay nearby; staff will call you when ready."
    }
  }
  ```
- Error (`400 Bad Request` if customer scans the first `REGISTRATION` QR instead):
  ```json
  {
    "error": {
      "code": "INVALID_QR_TYPE",
      "message": "This is a registration QR code. Please scan the arrival verification QR code at the desk."
    }
  }
  ```

### 2.5 Staff — Queue Operations & Counter Controls
All routes require `STAFF` or `ADMIN` role scoped to the assigned establishment.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/v1/staff/services` | List assigned services and counters |
| `GET` | `/api/v1/staff/services/:serviceId/queue` | Fetch full live queue (tokens, statuses, arrival verification, overdue flags, priority) |
| `PATCH` | `/api/v1/staff/counters/:counterId/status` | Set counter status: `ACTIVE`, `PAUSED`, or `CLOSED` |
| `POST` | `/api/v1/staff/services/:serviceId/tokens/walk-in` | Create staff-assisted token (`STAFF_ASSISTED`) |
| `POST` | `/api/v1/staff/services/:serviceId/call-next` | Select & call next eligible token (respects priority + `prefer_verified_on_call`) |
| `POST` | `/api/v1/staff/services/:serviceId/delay` | Apply or clear service-level delay offset and notify waiting customers |
| `POST` | `/api/v1/staff/tokens/:publicId/verify-arrival` | Audited manual arrival verification (requires `reason`) |
| `POST` | `/api/v1/staff/tokens/:publicId/call` | Call a specific eligible token to a counter |
| `POST` | `/api/v1/staff/tokens/:publicId/start-service` | Transition token `CALLED → IN_SERVICE` |
| `POST` | `/api/v1/staff/tokens/:publicId/complete` | Transition `IN_SERVICE → COMPLETED` & record duration sample |
| `POST` | `/api/v1/staff/tokens/:publicId/mark-absent` | Mark overdue/unresponsive token `ABSENT` |
| `POST` | `/api/v1/staff/tokens/:publicId/requeue` | Apply missed-turn policy to re-queue token |
| `POST` | `/api/v1/staff/tokens/:publicId/mark-missed` | Mark token `MISSED` |
| `POST` | `/api/v1/staff/tokens/:publicId/cancel` | Cancel token with reason |
| `PATCH` | `/api/v1/staff/tokens/:publicId/priority` | Elevate/downgrade `NORMAL`/`PRIORITY`/`EMERGENCY` (requires `reason_category`) |

### 2.6 Admin — Management, QR Codes, Settings & Analytics
All routes require `ADMIN` role.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` / `POST` | `/api/v1/admin/establishments` | List / create establishments |
| `GET` / `PATCH` | `/api/v1/admin/establishments/:id` | Read / update / deactivate establishment |
| `GET` / `POST` | `/api/v1/admin/establishments/:id/departments` | List / create departments |
| `PATCH` | `/api/v1/admin/departments/:id` | Update / deactivate department |
| `GET` / `POST` | `/api/v1/admin/departments/:id/services` | List / create services |
| `PATCH` | `/api/v1/admin/services/:id` | Update / pause / deactivate service |
| `GET` / `POST` | `/api/v1/admin/services/:id/counters` | List / create counters |
| `PATCH` | `/api/v1/admin/counters/:id` | Update / reassign / deactivate counter |
| `GET` / `POST` | `/api/v1/admin/staff` | List / create Staff accounts |
| `PATCH` | `/api/v1/admin/staff/:publicId` | Update role/assignment/active state |
| `GET` / `PUT` | `/api/v1/admin/settings` | Read / update queue & prediction settings (establishment or service override) |
| `GET` / `POST` | `/api/v1/admin/qr-codes` | List / generate `REGISTRATION` or `ARRIVAL_VERIFICATION` QR codes |
| `POST` | `/api/v1/admin/qr-codes/:id/rotate` | Revoke old code and issue fresh QR token at same label/scope |
| `PATCH` | `/api/v1/admin/qr-codes/:id/revoke` | Deactivate a QR code immediately |
| `GET` | `/api/v1/admin/analytics/summary` | KPIs: issued, completed, absent/missed, avg actual duration, verified-before-call %, window accuracy % |
| `GET` | `/api/v1/admin/analytics/peak-hours` | Arrival volume grouped by hour/day |
| `GET` | `/api/v1/admin/analytics/priority-audit` | Paginated emergency/priority override audit log |

---

## 3. Planned Socket.IO Events

### 3.1 Client → Server (Join/Leave Rooms)
| Event | Payload | Authorization |
| --- | --- | --- |
| `join:token` | `{ tracking_token }` | Server validates token exists; joins `token:<tracking_token>` and `service:<service_id>:public` |
| `join:staff_service` | `{ service_id }` | Authenticated `STAFF`/`ADMIN` assigned to that establishment/service |
| `join:admin_establishment` | `{ establishment_id }` | Authenticated `ADMIN` |
| `leave:room` | `{ room }` | Unsubscribe cleanly |

### 3.2 Server → Client (Emitted Only After SQLite Commit)
| Event | Room(s) | Summary Payload |
| --- | --- | --- |
| `service:summary_updated` | `service:<id>:public` | `{ service_id, waiting_count, active_counters, currently_serving_codes, current_delay_minutes, delay_reason, updated_at }` |
| `token:updated` | `token:<tracking_token>` | Updated customer token DTO (status, tokens ahead, return window range, arrival verification, counter label) |
| `notification:created` | `token:<tracking_token>` | `{ id, notification_type, title, message, created_at }` |
| `queue:snapshot_delta` | `staff:service:<id>` | `{ service_id, action, affected_token_public_ids, timestamp }` (or updated token row DTO) |
| `counter:updated` | `staff:service:<id>`, `admin:establishment:<id>` | `{ counter_id, label, status, assigned_user_name }` |
| `priority:alert` | `staff:service:<id>`, `admin:establishment:<id>` | `{ token_code, previous_priority, new_priority, reason_category, changed_by }` |
| `analytics:tick` | `admin:establishment:<id>` | Lightweight trigger to refresh dashboard KPIs (throttled) |

---

## 4. Rate Limiting & Abuse Protection Plan (Planned)

- Strict IP + route rate limits on `/api/v1/auth/login` and `/api/v1/public/tokens`.
- Moderate rate limit on `/api/v1/public/qr/:qrToken` and `verify-arrival`.
- Payload size caps (`express.json({ limit: '100kb' })`).
- All query/body/param inputs validated explicitly before reaching domain services.
