import { Card } from './Card';
import { cn } from '../../utils/formatters';

export function StatCard({ label, value, note, icon: Icon, className }) {
  return (
    <Card padding="sm" className={cn('flex flex-col justify-between', className)}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium text-ink-600 uppercase tracking-wide">{label}</p>
        {Icon && (
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-brand-700 shrink-0">
            <Icon className="h-4 w-4" aria-hidden="true" />
          </span>
        )}
      </div>
      <p className="mt-3 text-2xl sm:text-3xl font-semibold tracking-tight text-ink-900 tabular-nums">
        {value}
      </p>
      {note && <p className="mt-1 text-xs text-ink-500">{note}</p>}
    </Card>
  );
}
