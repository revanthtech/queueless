# QueueLess — Project Overview

## 1. Product Vision

**QueueLess** is a smart QR-based queue management and return-time prediction platform designed to eliminate unnecessary physical waiting at high-footfall establishments such as:

- Hospitals and outpatient departments (OPDs)
- Clinics and dental practices
- Diagnostic centres and labs
- Salons and wellness studios
- Government, banking, and customer service centres

Instead of crowding waiting rooms for long, uncertain periods, customers check in once via QR code, leave freely, monitor live queue progress remotely, return during a predicted **estimated return window**, and verify physical arrival with a second QR scan before being called.

### Core Concept

```text
SCAN → GET TOKEN → LEAVE → TRACK → RETURN → GET SERVED
```

### Guiding Promise Rule

QueueLess **never promises exact waiting times**. Because real-world service durations fluctuate due to complex cases, staff availability, delays, and emergencies, the platform always communicates **estimated return windows** (e.g., *11:15 AM – 11:30 AM*) along with live updates when conditions change.

---

## 2. Problem Statement

Traditional physical queues create four systemic problems:

1. **Wasted Customer Time:** People sit idly in crowded lobbies with little visibility into when they will actually be served.
2. **Overcrowding & Comfort/Safety Risks:** Especially in hospitals, clinics, and diagnostic centres, congested waiting rooms raise stress, noise, and infection-exposure risks.
3. **High No-Show & Late-Arrival Friction:** Customers who step out blindly miss their turns or disrupt staff order, causing rework and arguments.
4. **Opaque Operations for Staff & Admins:** Without live queues, verified arrivals, and service-duration history, staff struggle to balance delays, absences, and urgent cases, while admins lack actionable throughput analytics.

---

## 3. Target Users & Roles

### 3.1 Customer
Visits the establishment physically and uses a mobile web browser (no app installation required).
- Scans the **initial registration QR code** at the establishment.
- Selects a department, doctor, or service.
- Optionally enters a **travel-time buffer** (how many minutes they need to return).
- Receives a **digital queue token** and private tracking link.
- Leaves the waiting area and tracks live queue progress remotely.
- Receives **estimated return window** updates, return prompts, and delay alerts.
- Returns physically and scans the **second arrival-verification QR code**.
- Waits briefly and gets served when called by staff.

### 3.2 Staff
Operates one or more queues/counters at the establishment.
- Views live queue ordered by policy (status, arrival verification, priority, token sequence).
- Verifies customers' physical arrival (automatically reflected from the second QR scan, with manual override/audit when needed).
- Calls the next eligible token.
- Marks tokens as **In Service**, **Completed**, **Delayed**, **Absent**, or **Missed**.
- Handles **re-queueing** under the establishment's missed-turn policy.
- Escalates **emergency / priority** tokens with mandatory reason logging and oversight.

### 3.3 Admin
Manages establishment setup, governance, and performance.
- Creates and manages establishments (multi-establishment capable architecture).
- Manages departments, doctors/specialists, services, and counters.
- Manages staff accounts and counter assignments.
- Configures queue settings (service defaults, travel-buffer defaults, uncertainty window bounds, grace periods, missed-turn limits, priority rules).
- Generates, rotates, and revokes both `REGISTRATION` and `ARRIVAL_VERIFICATION` QR codes.
- Reviews operational analytics (throughput, average actual service duration, peak hours, no-show/absence rates, prediction accuracy against return windows).

---

## 4. End-to-End Customer Workflow

1. **Physical Visit:** Customer arrives at the establishment.
2. **Initial QR Scan:** Customer scans the displayed entry/registration QR code using their phone browser (`html5-qrcode` or camera opening the QueueLess URL).
3. **Service Selection:** Customer selects the required department, doctor, or service (and sees current queue load & an initial estimated wait *range*).
4. **Digital Token Issuance:** System atomically generates a unique digital token (e.g., `OPD-014`) with a secure tracking session and optional travel-time buffer.
5. **Leave Waiting Area:** Customer is free to step out safely.
6. **Remote Live Tracking:** Customer opens the live token screen (powered by Socket.IO) showing current serving token, tokens ahead, status, and **estimated return window**.
7. **Smart Return Prediction:** Server continuously recalculates the estimated return window from historical/rolling service durations, active counters, queue depth, priority insertions, delays, and the customer's travel-time buffer.
8. **Notifications & Alerts:** Customer receives timely in-app/real-time alerts when approaching their return window, when delays shift the window, or if a turn is missed. *(External SMS/WhatsApp/email/push channels are out of scope unless later approved.)*
9. **Second QR Arrival Verification:** Customer returns to the venue and scans the separate physical **arrival-verification QR code** placed at the check-in desk or waiting zone.
10. **Staff Verification & Service:** Token is marked `ARRIVED_VERIFIED`. Staff confirms presence, calls the token to the assigned counter, serves the customer, and marks it `COMPLETED`.

---

## 5. Unique Platform Features

1. **Physical QR-based initial registration** (prevents remote queue stuffing from off-site users; QR codes are rotatable).
2. **Digital token generation** (atomic, daily-resetting human-readable codes paired with opaque tracking tokens).
3. **Real-time queue tracking** (push updates via Socket.IO with resilient HTTP refresh).
4. **Dynamic waiting-time estimation** (adapts continuously to actual completed service times and active counter count).
5. **Smart return-time prediction** (outputs an uncertainty-aware **return window**, never a single exact promise).
6. **Travel-time buffer support** (shifts the recommended departure/return cue earlier by the customer's chosen return travel minutes).
7. **Second QR-based physical arrival verification** (proves the customer is back on-site before calling, drastically reducing wasted call-outs).
8. **Delay alerts** (automatically notifies customers whenever an unexpected slowdown pushes their window past a configurable threshold).
9. **Patient absence and missed-turn management** (grace periods, absent/missed states, configurable re-queue or expiry rules).
10. **Staff-controlled queue management** (live console with call-next, hold/delay, complete, absent, recall actions).
11. **Admin analytics dashboard** (operational metrics and return-window accuracy review).
12. **Emergency and priority handling with staff oversight** (controlled priority elevation with mandatory reason and immutable audit trail).

---

## 6. Scope Boundaries

### In Scope (Planned v1 Roadmap: Phases 1–10)
- Web-based mobile-first customer experience (no native app store apps).
- Staff live queue dashboard and Admin management/analytics dashboard.
- Dual-QR flow (`REGISTRATION` vs `ARRIVAL_VERIFICATION`) with server-side validation.
- Single-server Node.js/Express + SQLite + Socket.IO deployment model.
- In-app / real-time browser notifications and audible/visual alerts while the tracking page is open (plus Web Notification API prompt where supported by browser, requiring no paid service).

### Out of Scope Without Explicit Approval
- Paid SMS, WhatsApp, or commercial email delivery gateways.
- Paid cloud ML/AI APIs for wait-time forecasting (prediction uses deterministic, transparent statistical modeling inside Node.js).
- Payment processing or appointment billing.
- Native iOS / Android apps.
- Biometric / GPS tracking of customers (QueueLess respects privacy and uses the second QR scan to verify physical presence instead of continuous location tracking).
- Electronic Health Records (EHR) or storing sensitive medical diagnoses.

---

## 7. Key Success Metrics (Future Operational KPIs)

- Reduction in average physical dwell time inside the waiting room.
- Percentage of customers who return within their predicted **estimated return window**.
- Percentage of `CALLED` tokens already `ARRIVED_VERIFIED` via the second QR scan.
- Reduction in wasted staff call-outs due to unverified absent customers.
- Staff action latency (time from `ARRIVED_VERIFIED` to `CALLED` when a counter opens).
- Mean prediction window hit-rate (actual turn time falling inside `[window_start, window_end]`).

---

## 8. Glossary

| Term | Definition |
| --- | --- |
| **Establishment** | A physical location operating queues (hospital, clinic, salon, diagnostic centre, service centre). |
| **Department** | A logical grouping within an establishment (e.g., Cardiology, Hair Styling, Lab Collection). |
| **Service** | A specific queueable offering or doctor schedule inside a department. |
| **Counter** | A physical desk, room, chair, or station staffed to serve a queue. |
| **Registration QR** | First physical QR code scanned on arrival to join a queue (`REGISTRATION`). |
| **Arrival Verification QR** | Second physical QR code scanned upon return to confirm physical presence (`ARRIVAL_VERIFICATION`). |
| **Digital Token** | Both the human-readable queue ticket (e.g., `LAB-027`) and its server record. |
| **Estimated Return Window** | A predicted time range (`start`–`end`) when the customer should be back and verified on-site. Never an exact guarantee. |
| **Travel-Time Buffer** | Minutes a customer needs to travel back to the venue, factored into return alerts. |
| **Priority / Emergency Token** | A token elevated ahead of standard FIFO order by authorized staff with a logged reason. |
| **Grace Period** | Configurable time window an alerted/called customer has to verify arrival before being marked absent/missed. |
