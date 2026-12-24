import { Clock, Navigation } from 'lucide-react';
import {
  formatReturnWindow,
  formatTravelBufferNote,
  formatWindowDisclaimer,
  cn,
} from '../../utils/formatters';

/**
 * Standardized display for estimated return windows.
 * Enforces range presentation, generous readability for mobile/elderly visitors,
 * and honest uncertainty messaging across all screens.
 */
export function ReturnWindowDisplay({
  startLabel,
  endLabel,
  travelTimeBufferMinutes,
  recommendedPromptAt,
  tone = 'default',
  size = 'default',
  className,
}) {
  const isHighlighted = tone === 'highlight';
  const isProminent = size === 'prominent';

  return (
    <div
      className={cn(
        'rounded-2xl border',
        isProminent ? 'p-5 sm:p-6' : 'p-4 sm:p-5',
        isHighlighted
          ? 'border-brand-200 bg-brand-50/80 text-ink-900'
          : 'border-line bg-surface-muted/60 text-ink-900',
        className,
      )}
    >
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-brand-700">
        <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>Estimated Return Window</span>
      </div>
      <p
        className={cn(
          'mt-2 font-semibold tracking-tight text-ink-900 tabular-nums leading-tight',
          isProminent ? 'text-2xl sm:text-4xl' : 'text-xl sm:text-3xl',
        )}
      >
        {formatReturnWindow(startLabel, endLabel)}
      </p>
      <p className={cn('mt-1.5 text-ink-700 leading-relaxed', isProminent ? 'text-sm' : 'text-xs')}>
        {formatWindowDisclaimer()}
      </p>

      {(travelTimeBufferMinutes > 0 || recommendedPromptAt) && (
        <div className="mt-3.5 flex items-start gap-2.5 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-sm text-ink-800">
          <Navigation className="h-4 w-4 mt-0.5 shrink-0 text-brand-600" aria-hidden="true" />
          <span className="leading-snug">
            {formatTravelBufferNote(travelTimeBufferMinutes, recommendedPromptAt)}
          </span>
        </div>
      )}
    </div>
  );
}
