/**
 * STATIC DEMO PREVIEW DATA ONLY — Phase 2 UI Foundation.
 * There is NO backend connection, NO API call, and NO real-time queue data here.
 * Every screen displaying this data must include the DemoNoticeBanner component.
 */

export const DEMO_CUSTOMER_TOKEN = {
  tokenCode: 'OPD-014',
  establishmentName: 'Alderwood Health Clinic',
  establishmentCategory: 'Outpatient Clinic',
  departmentName: 'General Medicine',
  serviceName: 'Dr. Priya Menon — Consultation',
  status: 'NOTIFIED',
  priorityLevel: 'NORMAL',
  tokensAhead: 4,
  currentlyServingCodes: ['OPD-009', 'OPD-010'],
  activeCounters: 2,
  counterLabel: 'Assigned on call',
  issuedAt: '10:35 AM',
  estimatedWindowStart: '11:20 AM',
  estimatedWindowStartMinutes: 11 * 60 + 20,
  estimatedWindowEnd: '11:35 AM',
  travelTimeBufferMinutes: 15,
  recommendedPromptAt: '11:05 AM',
  registrationQrLabel: 'Main Entrance Stand (Step 1)',
  arrivalQrRequired: true,
  lastUpdatedLabel: 'Static preview sample',
  timeline: [
    { id: 'issued', label: 'Token Issued', detail: '10:35 AM · Entry QR scanned', state: 'done' },
    { id: 'notify', label: 'Return Soon', detail: 'Window estimated: 11:20 – 11:35 AM', state: 'current' },
    { id: 'verify', label: 'Arrival Verified', detail: 'Scan check-in desk QR on return', state: 'upcoming' },
    { id: 'called', label: 'Called to Counter', detail: 'Staff calls after verification', state: 'upcoming' },
    { id: 'served', label: 'Completed', detail: 'Consultation finished', state: 'upcoming' },
  ],
  alerts: [
    {
      id: 'al-1',
      type: 'window',
      title: 'Plan your return soon',
      message:
        'With your 15-minute travel-time buffer, consider heading back around 11:05 AM to arrive within the 11:20 AM – 11:35 AM estimated window.',
      time: 'Preview alert',
    },
    {
      id: 'al-2',
      type: 'delay',
      title: 'Minor queue shift noted',
      message:
        'A priority case was logged earlier. Estimated window adjusted from 11:10 – 11:25 AM to 11:20 – 11:35 AM.',
      time: 'Preview alert',
    },
  ],
};

export const DEMO_CUSTOMER_SERVICES = [
  {
    id: 'svc-1',
    department: 'General Medicine',
    name: 'Dr. Priya Menon — Consultation',
    waitingCount: 6,
    activeCounters: 2,
    estimatedRange: '25 – 40 min range',
    status: 'ACTIVE',
  },
  {
    id: 'svc-2',
    department: 'Diagnostics',
    name: 'Blood Sample Collection',
    waitingCount: 3,
    activeCounters: 1,
    estimatedRange: '10 – 20 min range',
    status: 'ACTIVE',
  },
  {
    id: 'svc-3',
    department: 'Pharmacy',
    name: 'Prescription Pickup',
    waitingCount: 0,
    activeCounters: 0,
    estimatedRange: 'Temporarily paused',
    status: 'PAUSED',
  },
];

export const DEMO_STAFF_QUEUE = [
  {
    id: 'tk-1',
    tokenCode: 'OPD-009',
    initials: 'R. K.',
    status: 'IN_SERVICE',
    priorityLevel: 'NORMAL',
    counter: 'Room 2',
    windowRange: '10:45 – 11:00 AM',
    verifiedAt: '10:48 AM',
  },
  {
    id: 'tk-2',
    tokenCode: 'OPD-010',
    initials: 'M. S.',
    status: 'CALLED',
    priorityLevel: 'PRIORITY',
    counter: 'Room 4',
    windowRange: '10:50 – 11:05 AM',
    verifiedAt: '10:51 AM',
  },
  {
    id: 'tk-3',
    tokenCode: 'OPD-011',
    initials: 'A. T.',
    status: 'ARRIVED_VERIFIED',
    priorityLevel: 'EMERGENCY',
    counter: 'Pending',
    windowRange: 'Immediate review',
    verifiedAt: '10:58 AM',
  },
  {
    id: 'tk-4',
    tokenCode: 'OPD-012',
    initials: 'S. D.',
    status: 'ARRIVED_VERIFIED',
    priorityLevel: 'NORMAL',
    counter: 'Pending',
    windowRange: '11:05 – 11:20 AM',
    verifiedAt: '11:01 AM',
  },
  {
    id: 'tk-5',
    tokenCode: 'OPD-013',
    initials: 'N. P.',
    status: 'DELAYED',
    priorityLevel: 'NORMAL',
    counter: 'Pending',
    windowRange: '11:15 – 11:30 AM',
    verifiedAt: null,
  },
  {
    id: 'tk-6',
    tokenCode: 'OPD-014',
    initials: 'P. V.',
    status: 'NOTIFIED',
    priorityLevel: 'NORMAL',
    counter: 'Pending',
    windowRange: '11:20 – 11:35 AM',
    verifiedAt: null,
  },
  {
    id: 'tk-7',
    tokenCode: 'OPD-015',
    initials: 'J. L.',
    status: 'ABSENT',
    priorityLevel: 'NORMAL',
    counter: 'Pending',
    windowRange: 'Grace period active',
    verifiedAt: null,
  },
];

export const DEMO_COUNTERS = [
  { id: 'cnt-1', label: 'Room 2', operator: 'Dr. Priya Menon', status: 'ACTIVE', currentToken: 'OPD-009' },
  { id: 'cnt-2', label: 'Room 4', operator: 'Dr. Arjun Nair', status: 'ACTIVE', currentToken: 'OPD-010' },
  { id: 'cnt-3', label: 'Room 5', operator: 'Unassigned', status: 'PAUSED', currentToken: '—' },
];

export const DEMO_ADMIN_STATS = [
  { label: 'Tokens Issued', value: '148', note: 'Sample daily total' },
  { label: 'Verified Before Call', value: '86%', note: '2nd QR arrival check' },
  { label: 'Return-Window Hit Rate', value: '81%', note: 'Within predicted range' },
  { label: 'Missed / Absent Rate', value: '6.8%', note: 'After grace period' },
];

export const DEMO_ESTABLISHMENTS = [
  {
    id: 'est-1',
    name: 'Alderwood Health Clinic',
    category: 'Clinic',
    departments: 4,
    services: 9,
    counters: 6,
    qrStatus: 'Dual-QR Active',
    status: 'ACTIVE',
    timezone: 'Asia/Kolkata',
  },
  {
    id: 'est-2',
    name: 'Northgate Diagnostics Lab',
    category: 'Diagnostic Centre',
    departments: 3,
    services: 7,
    counters: 5,
    qrStatus: 'Dual-QR Active',
    status: 'ACTIVE',
    timezone: 'Asia/Kolkata',
  },
  {
    id: 'est-3',
    name: 'Harborview Citizen Desk',
    category: 'Service Centre',
    departments: 5,
    services: 11,
    counters: 8,
    qrStatus: 'Paused for setup',
    status: 'PAUSED',
    timezone: 'Asia/Kolkata',
  },
];

export const DEMO_PRIORITY_AUDIT = [
  {
    id: 'pa-1',
    tokenCode: 'OPD-011',
    change: 'Standard → Emergency',
    reason: 'MEDICAL_EMERGENCY',
    staff: 'Nurse Kavitha R.',
    time: '10:58 AM (sample)',
  },
  {
    id: 'pa-2',
    tokenCode: 'OPD-010',
    change: 'Standard → Priority',
    reason: 'ACCESSIBILITY',
    staff: 'Desk Officer Amit K.',
    time: '10:42 AM (sample)',
  },
];
