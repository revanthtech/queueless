import {
  Clock,
  Bell,
  ShieldCheck,
  Megaphone,
  UserCheck,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  RotateCcw,
  XCircle,
  Star,
  Flame,
  PauseCircle,
  Radio,
} from 'lucide-react';

/**
 * Single source of truth for status badges & priority indicators.
 * Always pairs semantic color with an icon and plain-language label (WCAG 2.1 AA).
 */
export const TOKEN_STATUS_META = {
  WAITING: {
    label: 'Waiting',
    icon: Clock,
    className: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  NOTIFIED: {
    label: 'Head Back Soon',
    icon: Bell,
    className: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  ARRIVED_VERIFIED: {
    label: 'Arrival Verified',
    icon: ShieldCheck,
    className: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  CALLED: {
    label: 'Called',
    icon: Megaphone,
    className: 'bg-brand-50 text-brand-800 border-brand-200',
  },
  IN_SERVICE: {
    label: 'In Service',
    icon: UserCheck,
    className: 'bg-blue-50 text-blue-800 border-blue-200',
  },
  COMPLETED: {
    label: 'Completed',
    icon: CheckCircle2,
    className: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  DELAYED: {
    label: 'Delayed',
    icon: AlertTriangle,
    className: 'bg-orange-50 text-orange-800 border-orange-200',
  },
  ABSENT: {
    label: 'Absent',
    icon: AlertCircle,
    className: 'bg-rose-50 text-rose-800 border-rose-200',
  },
  REQUEUED: {
    label: 'Re-queued',
    icon: RotateCcw,
    className: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  },
  MISSED: {
    label: 'Missed Turn',
    icon: AlertCircle,
    className: 'bg-rose-50 text-rose-800 border-rose-200',
  },
  CANCELLED: {
    label: 'Cancelled',
    icon: XCircle,
    className: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  EXPIRED: {
    label: 'Expired',
    icon: XCircle,
    className: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  ACTIVE: {
    label: 'Active',
    icon: Radio,
    className: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  PAUSED: {
    label: 'Paused',
    icon: PauseCircle,
    className: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  CLOSED: {
    label: 'Closed',
    icon: XCircle,
    className: 'bg-slate-100 text-slate-700 border-slate-200',
  },
};

export const PRIORITY_META = {
  NORMAL: {
    label: 'Standard',
    icon: null,
    className: 'bg-slate-50 text-ink-600 border-slate-200',
  },
  PRIORITY: {
    label: 'Priority',
    icon: Star,
    className: 'bg-purple-50 text-purple-800 border-purple-200',
  },
  EMERGENCY: {
    label: 'Emergency',
    icon: Flame,
    className: 'bg-red-50 text-red-800 border-red-200',
  },
};
