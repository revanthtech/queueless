import { Info } from 'lucide-react';
import { cn } from '../../utils/formatters';

/**
 * Clearly marks Phase 2 UI preview fixtures so users never mistake demo data
 * for a live connected backend queue.
 */
export function DemoNoticeBanner({ compact = false, className }) {
  return (
    <div
      role="note"
      className={cn(
        'flex items-start gap-2.5 rounded-xl border border-amber-200/90 bg-amber-50/80 text-amber-900',
        compact ? 'px-3 py-2 text-xs' : 'px-4 py-3 text-sm mb-6',
        className,
      )}
    >
      <Info className="h-4 w-4 mt-0.5 shrink-0 text-amber-700" aria-hidden="true" />
      <p className="leading-snug">
        <span className="font-semibold">Demo preview data.</span> Backend APIs and live Socket.IO
        updates are not connected yet — sample entries are shown for Phase 2 UI layout only.
      </p>
    </div>
  );
}
