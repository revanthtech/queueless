import {
  LayoutDashboard,
  Clock,
  Ticket,
  ListChecks,
  Building2,
  QrCode,
  Settings,
  Home,
  BookOpen,
} from 'lucide-react';

/**
 * Role-isolated navigation configuration.
 * Keeps Customer, Staff, and Admin portals focused strictly on their own tasks
 * while preserving clean access to public help/overview pages.
 */
export const PUBLIC_NAV_ITEMS = [
  { to: '/', label: 'Overview', end: true },
  { to: '/how-it-works', label: 'How it works' },
];

export const PUBLIC_PORTAL_LINKS = [
  { to: '/customer', label: 'Customer' },
  { to: '/staff', label: 'Staff' },
  { to: '/admin', label: 'Admin' },
];

export const PORTAL_NAV_CONFIG = {
  customer: {
    label: 'Customer Portal',
    homeTo: '/customer',
    badgeClassName: 'bg-sky-50 text-sky-800 border-sky-200',
    groups: [
      {
        heading: 'My Visit',
        items: [
          { to: '/customer', label: 'My Queue', icon: LayoutDashboard, end: true },
          { to: '/customer/track', label: 'Track Progress', icon: Clock },
          { to: '/customer/token', label: 'Token Details', icon: Ticket },
        ],
      },
      {
        heading: 'Help & Info',
        items: [
          { to: '/how-it-works', label: 'How QueueLess Works', icon: BookOpen },
          { to: '/', label: 'QueueLess Home', icon: Home, end: true },
        ],
      },
    ],
    footerNote: 'Customer view — preview sample only. QR scanning connects in Phases 4 & 7.',
  },
  staff: {
    label: 'Staff Console',
    homeTo: '/staff',
    badgeClassName: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    groups: [
      {
        heading: 'Operations',
        items: [
          { to: '/staff', label: 'Staff Overview', icon: LayoutDashboard, end: true },
          { to: '/staff/queue', label: 'Queue Management', icon: ListChecks },
        ],
      },
      {
        heading: 'Reference',
        items: [
          { to: '/how-it-works', label: 'How QueueLess Works', icon: BookOpen },
          { to: '/', label: 'QueueLess Home', icon: Home, end: true },
        ],
      },
    ],
    footerNote: 'Staff console — sign in at /login for live queue operations.',
  },
  admin: {
    label: 'Admin Console',
    homeTo: '/admin',
    badgeClassName: 'bg-brand-50 text-brand-800 border-brand-200',
    groups: [
      {
        heading: 'Administration',
        items: [
          { to: '/admin', label: 'Admin Overview', icon: LayoutDashboard, end: true },
          { to: '/admin/establishments', label: 'Establishments', icon: Building2 },
          { to: '/admin/qr-codes', label: 'QR Posters', icon: QrCode },
          { to: '/admin/settings', label: 'Settings & Staff', icon: Settings },
        ],
      },
      {
        heading: 'Reference',
        items: [
          { to: '/how-it-works', label: 'How QueueLess Works', icon: BookOpen },
          { to: '/', label: 'QueueLess Home', icon: Home, end: true },
        ],
      },
    ],
    footerNote: 'Admin console — sign in at /login for live setup & analytics.',
  },
};
