import { Loader2 } from 'lucide-react';
import { cn } from '../../utils/formatters';

export function LoadingState({ label = 'Loading view…', variant = 'cards', className }) {
  if (variant === 'inline') {
    return (
      <div
        role="status"
        aria-live="polite"
        className={cn('inline-flex items-center gap-2 text-sm text-ink-600', className)}
      >
        <Loader2 className="h-4 w-4 animate-spin text-brand-600" aria-hidden="true" />
        <span>{label}</span>
      </div>
    );
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'rounded-2xl border border-line bg-surface p-6 shadow-[var(--shadow-card)]',
        className,
      )}
    >
      <div className="flex items-center gap-2.5 text-sm font-medium text-ink-700 mb-5">
        <Loader2 className="h-4 w-4 animate-spin text-brand-600" aria-hidden="true" />
        <span>{label}</span>
      </div>
      <div className="space-y-3" aria-hidden="true">
        <div className="h-4 w-1/3 rounded-md bg-slate-200/80 animate-pulse" />
        <div className="h-10 w-full rounded-xl bg-slate-100 animate-pulse" />
        <div className="h-10 w-5/6 rounded-xl bg-slate-100 animate-pulse" />
      </div>
    </div>
  );
}
