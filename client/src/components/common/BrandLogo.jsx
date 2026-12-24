import { QrCode } from 'lucide-react';
import { cn } from '../../utils/formatters';

export function BrandLogo({ compact = false, className }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-600 text-white shadow-xs shrink-0">
        <QrCode className="h-4.5 w-4.5" aria-hidden="true" />
      </span>
      {!compact && (
        <span className="flex flex-col leading-none">
          <span className="text-base font-semibold tracking-tight text-ink-900">QueueLess</span>
          <span className="text-[10px] font-medium tracking-wide text-ink-500 mt-0.5">
            SMART RETURN WINDOWS
          </span>
        </span>
      )}
    </span>
  );
}
