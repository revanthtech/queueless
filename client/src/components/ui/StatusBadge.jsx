import { cn } from '../../utils/formatters';
import { TOKEN_STATUS_META, PRIORITY_META } from '../../utils/statusConfig';

export function StatusBadge({ status, labelOverride, className }) {
  const meta = TOKEN_STATUS_META[status] || {
    label: status || 'Unknown',
    icon: null,
    className: 'bg-slate-100 text-slate-700 border-slate-200',
  };
  const Icon = meta.icon;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium leading-none whitespace-nowrap',
        meta.className,
        className,
      )}
    >
      {Icon && <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
      <span>{labelOverride || meta.label}</span>
    </span>
  );
}

export function PriorityBadge({ level = 'NORMAL', className }) {
  const meta = PRIORITY_META[level] || PRIORITY_META.NORMAL;
  const Icon = meta.icon;

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium leading-none whitespace-nowrap',
        meta.className,
        className,
      )}
    >
      {Icon && <Icon className="h-3 w-3 shrink-0" aria-hidden="true" />}
      <span>{meta.label}</span>
    </span>
  );
}
