# QueueLess — System Architecture

> **Status:** Planned architecture (Phase 1). No application code exists yet.

---

## 1. Architecture Overview

QueueLess follows a clean, modular **three-tier + real-time** architecture using only the approved stack:

- **Client (`client/`):** React (JavaScript) + Tailwind CSS SPA with `html5-qrcode` for camera scanning and Socket.IO client for live updates.
- **Server (`server/`):** Node.js + Express.js REST API + Socket.IO server hosting business logic, authorization, QR validation, queue state machine, and the dynamic return-time prediction engine.
- **Database (SQLite):** Single embedded relational database with strict foreign keys, transactions, and indexed access patterns, isolated behind repository modules.

---

## 2. High-Level Component Diagram

```mermaid
flowchart LR
    subgraph Devices["User Devices (HTTPS Browser)"]
        C["Customer Mobile Browser\n(React + Tailwind + html5-qrcode)"]
        S["Staff Dashboard\n(React + Tailwind)"]
        A["Admin Dashboard\n(React + Tailwind)"]
    end

    subgraph Backend["Node.js + Express.js Server (server/)"]
        API["REST API Layer\n(/api/v1/*)"]
        AUTH["Auth & RBAC Middleware"]
        VAL["Request Validation"]
        WS["Socket.IO Server\n(Rooms & Live Broadcasts)"]

        subgraph Domain["Domain Services"]
            QRM["QR Validation Service\n(REGISTRATION vs ARRIVAL_VERIFICATION)"]
            QSM["Queue State Machine\n& Priority Service"]
            PRED["Return-Time Prediction\nEngine (Window Model)"]
            NOTIF["Notification & Delay\nAlert Service"]
            ANLYT["Analytics Service"]
        end

        REPO["Data Access / Repository Layer"]
    end

    DB[("SQLite Database\n(WAL mode, FK enforced)")]

    C -->|HTTPS REST| API
    S -->|HTTPS REST| API
    A -->|HTTPS REST| API

    C <-->|WebSocket / Polling| WS
    S <-->|WebSocket / Polling| WS
    A <-->|WebSocket / Polling| WS

    API --> AUTH --> VAL
    VAL --> QRM
    VAL --> QSM
    VAL --> ANLYT
    QSM --> PRED
    QSM --> NOTIF
    QSM -->|Emit events after commit| WS
    NOTIF -->|Emit alerts after commit| WS
    QRM --> REPO
    QSM --> REPO
    PRED --> REPO
    NOTIF --> REPO
    ANLYT --> REPO
    REPO --> DB
```

---

## 3. Core Workflow Sequence (Dual-QR + Live Prediction)

```mermaid
sequenceDiagram
    actor Cust as Customer
    participant FE as React Client
    participant API as Express API
    participant SVC as Queue + Prediction Services
    participant DB as SQLite
    participant WS as Socket.IO
    actor Staff as Staff Console

    Cust->>FE: Scan Entry QR (REGISTRATION)
    FE->>API: GET /api/v1/public/qr/:code
    API->>DB: Verify active REGISTRATION QR & list services
    API-->>FE: Establishment + services + initial wait range

    Cust->>FE: Pick service + optional travel-time buffer
    FE->>API: POST /api/v1/public/tokens
    API->>SVC: Issue token (atomic transaction)
    SVC->>DB: Insert queue_token + history + initial window
    SVC->>WS: Broadcast queue updated to service & staff rooms
    API-->>FE: Token card + tracking_token + return window
    FE->>WS: Join private token room + service summary room

    Note over Cust,FE: Customer leaves waiting area and tracks remotely

    Staff->>FE: Complete preceding token / mark delay / elevate priority
    API->>SVC: Commit transition in SQLite
    SVC->>SVC: Recalculate affected return windows
    SVC->>DB: Persist updated windows + notifications
    SVC->>WS: Emit token:updated & notification:created

    Cust->>FE: Return & scan 2nd QR (ARRIVAL_VERIFICATION)
    FE->>API: POST /api/v1/public/tokens/:trackingToken/verify-arrival
    API->>SVC: Validate ARRIVAL_VERIFICATION QR + same establishment
    SVC->>DB: Set status = ARRIVED_VERIFIED + arrival_verified_at
    SVC->>WS: Notify Staff room & Customer room

    Staff->>API: POST /api/v1/staff/tokens/:id/call
    API->>SVC: Transition to CALLED + emit alerts
    WS-->>Cust: Turn called banner (counter assignment)
```

---

## 4. Layer Responsibilities

### 4.1 Frontend (`client/`) — Phase 2 Foundation Implemented
- **Tooling:** Vite + React (JavaScript) + React Router (`react-router-dom`) + Tailwind CSS v4 (`@tailwindcss/vite`) + Lucide React icons + npm.
- **Directory Structure:**
  - `client/src/pages/public/` — `LandingPage`, `HowItWorksPage`
  - `client/src/pages/customer/` — `CustomerDashboardPage`, `QueueTrackingPage`, `TokenDetailsPage`
  - `client/src/pages/staff/` — `StaffDashboardPage`, `QueueManagementPage`
  - `client/src/pages/admin/` — `AdminDashboardPage`, `EstablishmentManagementPage`
  - `client/src/components/layout/` — `Navbar`, `Sidebar`, `PublicLayout`, `DashboardLayout`
  - `client/src/components/ui/` — `Button`, `Card`, `StatusBadge`, `PriorityBadge`, `PageHeader`, `LoadingState`, `EmptyState`, `StatCard`
  - `client/src/components/common/` — `BrandLogo`, `DemoNoticeBanner`, `ReturnWindowDisplay`
  - `client/src/routes/AppRoutes.jsx` — Centralized React Router route configuration
  - `client/src/hooks/`, `client/src/utils/`, `client/src/styles/index.css` (Tailwind v4 `@theme` design tokens)
  - `client/src/services/demoData.js` — Static Phase 2 preview fixtures only (no fake API calls or network mocks)
- **Planned Future Additions (Phases 3–8):** API client wrapper, Socket.IO client hook with reconnect resync, `html5-qrcode` registration & arrival-verification scanners, authentication screens, and operational CRUD modals.

### 4.2 Backend (`server/`) — Planned Layered Layout
*(To be created starting in Phase 3 — kept empty during Phase 1.)*
- **`routes/`:** HTTP route definitions and middleware binding.
- **`controllers/`:** Thin handlers parsing HTTP requests, calling services, formatting responses.
- **`services/`:** All business rules, independent of HTTP:
  - `qrService`: Validates QR type (`REGISTRATION` vs `ARRIVAL_VERIFICATION`), active flag, expiry, establishment match.
  - `queueService`: Atomic token generation, server-authoritative state machine transitions, call-next recommendation, absence/re-queue logic.
  - `predictionService`: Calculates estimated return windows from rolling durations, active counters, priority impact, delays, and travel-time buffer.
  - `notificationService`: Persists notification records and dispatches live alerts.
  - `analyticsService`: Read-only aggregations for Admin dashboards.
  - `authService`: Password hashing verification, session/token issuance, RBAC enforcement.
- **`repositories/`:** Parameterized SQLite queries and transaction helpers.
- **`realtime/`:** Socket.IO setup, authentication middleware, room authorization, typed event emitters.
- **`middleware/`:** Auth, RBAC, establishment scoping, rate limiting, validation, centralized error handler.
- **`config/`:** Environment loader with startup validation (fails fast if required secrets are missing).

### 4.3 Database (`SQLite`)
- Single file stored outside the repository (configured via `DATABASE_PATH`).
- **PRAGMAs at startup:**
  - `PRAGMA foreign_keys = ON;`
  - `PRAGMA journal_mode = WAL;` (recommended so concurrent customer reads don't block brief writes)
  - `PRAGMA busy_timeout = 5000;`
- **Transactions:** Token numbering (`daily_sequence`), status transitions + audit history inserts, and batch window recalculations run cleanly inside SQLite transactions.
- **Post-Commit Real-Time Emission:** Socket.IO events are emitted **only after** the SQLite transaction commits, ensuring clients never see phantom state from rolled-back transactions.

---

## 5. Real-Time Architecture (Socket.IO)

### 5.1 Room Strategy
- `token:<tracking_token>` — Private room for one customer's digital token (receives full token status, personalized return window, travel-buffer cue, and notifications).
- `service:<service_id>:public` — Sanitized broadcast room (receives only current serving token code, waiting count, active counter count, and service-level delay status — **never** private customer names or tracking tokens).
- `staff:service:<service_id>` — Authenticated room for assigned Staff/Admin (receives full queue row updates, arrival verification badges, overdue alerts, priority changes).
- `admin:establishment:<establishment_id>` — Authenticated Admin room for live establishment-wide summaries.

### 5.2 Resilience & Source of Truth
- Socket.IO is a **delivery accelerator**, not the source of truth.
- On initial load, browser tab refocus (`visibilitychange`), or Socket.IO `reconnect`, the client always executes a REST `GET` to hydrate the latest authoritative state from SQLite.
- If WebSockets are blocked on a strict mobile/corporate network, Socket.IO gracefully falls back to HTTP long-polling.

---

## 6. Return-Time Prediction Engine (Window Model)

### 6.1 Inputs
- Baseline service duration (`default_service_minutes`) configured by Admin.
- Rolling sample of recent valid `COMPLETED` durations for that service (excluding outliers and paused/corrupted timings).
- Number of **active counters** (`C_active >= 1`) serving the queue (when `C_active == 0`, status communicates paused/no active counter rather than projecting fake times).
- Position ahead considering **priority order** (`EMERGENCY` > `PRIORITY` > `NORMAL`, then arrival verification/policy order) plus elapsed time of currently `IN_SERVICE` tokens.
- Active staff-declared delay offset (`delay_minutes`).
- Per-token `travel_time_buffer_minutes`.

### 6.2 Core Calculation Concept (Transparent & Deterministic)
1. Compute effective per-token duration estimate $\hat{d}$ (weighted blend of recent rolling median/trimmed mean and baseline when sample size is small).
2. Compute expected wait for position ahead $k$ across $C$ active counters, plus any remaining estimate for currently active services and active delay offset:
   $$W_{expected} \approx \left(\frac{k \cdot \hat{d}}{C}\right) + R_{active} + D_{delay}$$
3. Compute uncertainty spread $U$ (widens with observed duration variance, queue depth $k$, and low historical sample count; clamped between configured `min_window_spread_minutes` and `max_window_spread_minutes`, rounded neatly to 5-minute intervals for calm readability).
4. Emit **Estimated Return Window**:
   - `window_start = now + max(0, W_expected - U_low)`
   - `window_end = now + W_expected + U_high`
5. Emit **Recommended Departure / Leave Cue** (not altering queue position):
   - `return_prompt_at = window_start - travel_time_buffer_minutes`

> Notice: Even when $W_{expected}$ is small, QueueLess displays a short range (e.g., *"Estimated return window: Now – 10 mins"*), never an exact promised minute.

---

## 7. Security & Trust Boundaries

1. **QR Separation:** `REGISTRATION` and `ARRIVAL_VERIFICATION` codes have random unguessable strings (`qr_code_token`) and explicit `qr_type`. Rotating a code immediately invalidates printed old codes server-side.
2. **Untrusted Client:** Client never supplies token numbers, queue order, status transitions, priority levels, or calculated wait windows.
3. **Private Token Access:** Customer routes use high-entropy `tracking_token` instead of auto-increment integer IDs.
4. **Staff/Admin Auth:** Hashed passwords, protected cookies or signed tokens (exact mechanism recorded as an open decision in `KNOWN_ISSUES.md` / `TECHNICAL_DECISIONS.md` prior to Phase 3), strict RBAC and establishment scoping on both REST and Socket.IO handshake.
5. **Production HTTPS:** Required to protect credentials, tracking tokens, and enable browser camera permissions for `html5-qrcode`.
6. **Error Hygiene:** Centralized Express error middleware logs details server-side and returns safe structured error messages to clients.

---

## 8. Error Handling & Observability Plan

- Standardized JSON error envelope (`{ error: { code, message, details? } }`).
- Structured request & state-transition logging (excluding secrets, passwords, and full tracking tokens in plain logs).
- Health endpoints (`/api/v1/health` and readiness check verifying SQLite connectivity).
