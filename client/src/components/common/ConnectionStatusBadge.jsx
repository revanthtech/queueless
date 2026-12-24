import { Wifi, WifiOff, RefreshCw } from 'lucide-react';
import { cn } from '../../utils/formatters';

const STATES = {
  live: {
    label: 'Live',
    icon: Wifi,
    className: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    spin: false,
  },
  connecting: {
    label: 'Connecting…',
    icon: RefreshCw,
    className: 'border-sky-200 bg-sky-50 text-sky-800',
    spin: true,
  },
  reconnecting: {
    label: 'Reconnecting…',
    icon: RefreshCw,
    className: 'border-amber-200 bg-amber-50 text-amber-800',
    spin: true,
  },
  offline: {
    label: 'Offline',
    icon: WifiOff,
    className: 'border-slate-200 bg-slate-100 text-slate-700',
    spin: false,
  },
};

export function ConnectionStatusBadge({ state = 'connecting', className }) {
  const meta = STATES[state] || STATES.connecting;
  const Icon = meta.icon;

  return (
    <span
      role="status"
      aria-live="polite"
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium whitespace-nowrap',
        meta.className,
        className,
      )}
    >
      <Icon className={cn('h-3.5 w-3.5 shrink-0', meta.spin && 'animate-spin')} aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}
