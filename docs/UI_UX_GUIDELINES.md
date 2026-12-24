# QueueLess — UI/UX Guidelines & Design System

> **Status:** Implemented foundation (Phase 2) using **React + JavaScript + Vite + Tailwind CSS v4 (`@tailwindcss/vite`) + Lucide React**. Tokens live in `client/src/styles/index.css`.

---

## 1. Design Philosophy

QueueLess serves people in stressful or time-sensitive environments (hospitals, clinics, diagnostic labs, busy salons, service desks). The UI must feel **calm, clear, trustworthy, fast, and effortless**.

### Core Principles
1. **Clarity over decoration:** One clear primary action per screen (especially for customers on mobile).
2. **Honest time communication:** Always show **estimated return windows** (`11:20 AM – 11:35 AM`) — never anxiety-inducing exact countdown timers or words like *"guaranteed"* / *"exact"*.
3. **Mobile-first for customers, throughput-first for staff:** Customers scan one-handed on phones; staff manage queues rapidly on tablets/desktops.
4. **Accessible by default:** Target **WCAG 2.1 Level AA** across contrast, keyboard control, focus rings, screen-reader labels, and multi-channel status indicators.
5. **Graceful uncertainty & offline states:** Always show connection status (*Live*, *Reconnecting*, *Offline*) and when estimates were last updated.

---

## 2. Color System (Tailwind CSS Tokens)

Use a calm, clinical-modern neutral base with a reassuring teal/indigo brand accent and unmistakable semantic status colors. Verify final hex pairs against **≥ 4.5:1** text contrast (and ≥ 3:1 for large text/UI borders).

| Role | Light Theme Intent | Tailwind v4 `@theme` Token |
| --- | --- | --- |
| App Background | Soft cool neutral (reduces glare) | `--color-canvas` (`#f7f9fb`) |
| Card / Surface | Crisp white elevated surface | `--color-surface` (`#ffffff`), border `--color-line` (`#e2e8f0`) |
| Primary Text | High-contrast deep navy | `--color-ink-900` (`#0f1f38`) |
| Secondary Text | Calm muted slate-navy | `--color-ink-600` (`#4c627d`) |
| Brand Primary | Trustworthy calm teal-emerald | `--color-brand-600` (`#0d7377`, hover `--color-brand-700` `#0a5c5f`, tint `--color-brand-50` `#eff8f8`) |
| Brand Accent | Focused secondary highlights | `--color-brand-500` (`#149193`) / `sky-700` |

### Semantic Status Colors (Always paired with text + icon)
| Status / Meaning | Color Family | Visual Cue |
| --- | --- | --- |
| `WAITING` | `slate` / `sky` | Clock icon + *"Waiting"* |
| `NOTIFIED` (Return Soon) | `amber` | Bell icon + *"Head Back Soon"* |
| `ARRIVED_VERIFIED` | `emerald` | Check-shield icon + *"Arrival Verified"* |
| `CALLED` | `teal` / `indigo` (prominent highlight) | Megaphone icon + *"Called — Go to Counter"* |
| `IN_SERVICE` | `blue` | User-check icon + *"In Service"* |
| `COMPLETED` | `emerald` | Check-circle icon + *"Completed"* |
| `DELAYED` | `amber` / `orange` | Alert-triangle icon + *"Delayed"* |
| `ABSENT` / `MISSED` | `rose` | Alert-circle icon + *"Absent / Missed Turn"* |
| `PRIORITY` | `purple` | Star/Shield icon + *"Priority"* |
| `EMERGENCY` | `red` (high-contrast badge, never subtle) | Flame/Alert icon + *"Emergency"* |
| `CANCELLED` / `EXPIRED` | `slate` | X-circle icon + *"Cancelled / Expired"* |

---

## 3. Typography & Hierarchy

- **Font stack:** Clean sans-serif system stack (`Inter`, `ui-sans-serif`, `system-ui`, `-apple-system`, `sans-serif`) — avoids mandatory external font CDN requests and keeps mobile loads fast.
- **Numeric display:** Use `tabular-nums` for token codes, queue counts, analytics KPIs, and return windows so live updates never cause jarring layout shifts.

| Element | Size (Mobile → Desktop) | Weight | Usage |
| --- | --- | --- | --- |
| Token Code Hero | `2.5rem` → `3.5rem` | Bold (`700`) | Customer's active digital ticket (`OPD-014`) |
| Return Window Hero | `1.5rem` → `1.875rem` | Semibold (`600`) | `11:20 AM – 11:35 AM` |
| Page Title | `1.25rem` → `1.5rem` | Semibold (`600`) | Section/dashboard headers |
| Card Title / Body | `1rem` | Regular / Medium | Primary readable text (never below `14px` for essential copy) |
| Metadata / Caption | `0.75rem` – `0.875rem` | Medium (`500`) | Last updated, timestamps, helper copy |

---

## 4. Layout, Spacing & Responsiveness

- **Spacing unit:** Standard Tailwind 4px grid (`gap-3`, `gap-4`, `p-4`, `p-6`).
- **Border radii:** Soft modern cards (`rounded-2xl`), buttons/inputs (`rounded-xl`), status pills (`rounded-full`).
- **Shadows:** Subtle elevation (`shadow-sm` for cards, `shadow-md` for sticky action bars/modals) — rely primarily on clean borders and whitespace.
- **Breakpoints:**
  - **Mobile (`360px – 767px`):** Single-column customer flow, centered max-width `480px`, sticky primary bottom CTA (e.g., *"Verify Arrival (Scan QR)"*).
  - **Tablet (`768px – 1279px`):** Split-pane Staff queue list + active counter controls.
  - **Desktop (`1280px+`):** Full multi-column Staff console and Admin analytics grid with persistent sidebar navigation.

- **Role-Based Navigation Isolation (Phase 2 Refinement):** Customer, Staff, and Admin workspaces display **only** their own role navigation plus concise Public Home / How QueueLess Works reference links (`client/src/utils/navigationConfig.js`). Public landing pages expose preview portal links clearly separated from public navigation.
- **Mobile-First & Elderly-Friendly Customer UX:** Large hero token code and prominent estimated return window (`size="prominent"`), plain-language three-step *"What to do next"* guidance, expandable dual-QR explanation, comfortable `min-h-11` / `min-h-12` touch targets, and clear local-only preview travel-time buffer selector.
- **Responsive Staff Queue Presentation:** Card list view below `md:` avoids horizontal pinch-scrolling on mobile; structured table view renders from `md:` upward with live search and filter counts.
- **Keyboard Dismissal:** Public mobile menu and portal slide-over drawer close cleanly on `Escape`.

---

## 5. UX Copy Rules (Non-Negotiable)

| Avoid ❌ | Use Instead ✅ |
| --- | --- |
| "Your exact wait time is 22 minutes." | "Estimated return window: **11:20 AM – 11:35 AM**" |
| "Guaranteed turn at 11:25 AM." | "Please plan to arrive within your estimated window. Times may shift with live queue conditions." |
| "Leave in 7:03." (exact countdown) | "With your 15-min travel buffer, consider heading back around **11:05 AM**." |
| "Error 400: INVALID_QR_TYPE" | "This looks like the registration QR code. Please scan the **arrival verification QR code** at the desk." |
| "You are out of the queue." (abrupt) | "We couldn't confirm your arrival during the grace period. Scan the desk QR or ask staff about re-queueing." |

---

## 6. Key Component Specifications

### 6.1 QR Scanner View (`html5-qrcode`)
- Clear square viewport frame with corner guides and live instruction label explicitly naming **which** QR is expected (*"Scan Registration QR"* vs *"Scan Arrival Verification QR"*).
- Visible camera-permission helper & troubleshooting card (retry camera, switch front/rear camera, fallback note for native phone camera or staff assistance).
- Distinct immediate success confirmation (checkmark + haptic/visual transition) or plain-language error banner without closing out the user's progress.

### 6.2 Digital Token Card (Customer Hero)
- Prominent **token code** (`OPD-014`), establishment & service name, and current status pill.
- Dedicated highlighted **Estimated Return Window** card with helper caption (*"Estimate only — may adjust dynamically"*).
- Compact **Travel-Time Buffer** chip with quick edit button (*"15 min travel buffer → Head back around 11:05 AM"*).
- Queue context strip: `Tokens Ahead` | `Now Serving` | `Active Counters`.
- Subtle connection status indicator + *"Updated 12s ago"* timestamp.
- Persistent primary CTA when appropriate: **Scan Arrival QR to Verify**.

### 6.3 Queue Progress Indicator
- Simple horizontal or vertical step track mirroring QueueLess's journey:
  `Token Issued → Return Soon → Arrival Verified → Called → Served`
- Active step visually distinct with text label and icon (not color alone).

### 6.4 Notification Banners & Alerts
- Delay alerts appear clearly at the top of the tracking screen in amber/orange with the old vs new estimated window and staff's optional reason.
- Turn-called alert takes high visual prominence with counter/room label (e.g., *"Proceed to Room 4"*).
- Optional toggle for browser notification permission / subtle chime — never force loud audio without user interaction.

### 6.5 Staff Queue Console
- Sticky top bar showing assigned service, counter status toggle (`ACTIVE` / `PAUSED` / `CLOSED`), and prominent **Call Next** button.
- Color+text badges clearly highlighting `ARRIVED_VERIFIED` tokens vs away tokens and `EMERGENCY` / `PRIORITY` rows.
- Secondary actions (`Delay`, `Absent`, `Re-queue`, `Cancel`, `Priority`) grouped cleanly to minimize mis-clicks; destructive/priority actions require a short confirmation modal with mandatory reason dropdown/note.

### 6.6 Admin Dashboard & Print-Ready QR Cards
- Clean KPI cards with range filters (Today, 7 Days, 30 Days, Custom).
- Return-window accuracy metric presented plainly (e.g., *"82% of served tokens fell within the predicted window"*).
- Dedicated print stylesheet (`@media print`) for `REGISTRATION` and `ARRIVAL_VERIFICATION` QR posters so establishments can print clear signage with large labels distinguishing **STEP 1: SCAN TO JOIN QUEUE** vs **STEP 2: SCAN WHEN YOU RETURN**.

---

## 7. Accessibility Checklist (WCAG 2.1 AA)

- Visible keyboard focus rings (`focus-visible:ring-2`) on every interactive element.
- Semantic HTML landmarks (`<header>`, `<main>`, `<nav>`, `<section>`, `<button>` — never clickable `<div>`s).
- `aria-live="polite"` for queue count / return window updates and `aria-live="assertive"` for urgent *Turn Called* alerts.
- Touch targets minimum `44 × 44 px` on mobile.
- Support `prefers-reduced-motion` for transitions and pulse indicators.
- Form inputs always have visible `<label>` elements and inline validation messages bound with `aria-describedby`.
- Contrast checked for both light text on semantic badges and muted secondary metadata.

---

## 8. Empty, Loading & Error States

- **Loading:** Calm skeleton placeholders matching final card geometry (avoid jumping layouts).
- **Empty Queue (Staff):** Friendly confirmation (*"No customers waiting right now"* + counter status check + walk-in button).
- **Offline / Reconnecting:** Non-destructive amber strip (*"Reconnecting to live updates — showing last update from 11:04 AM"*) plus manual **Refresh** button.
- **No Active Counters:** Explicitly inform customers (*"Queue temporarily paused — no counters currently active. We'll update your window once service resumes."*) rather than showing misleading times.
