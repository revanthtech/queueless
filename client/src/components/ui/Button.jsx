import { cn } from '../../utils/formatters';

const VARIANTS = {
  primary:
    'bg-brand-600 text-white border border-brand-600 hover:bg-brand-700 hover:border-brand-700 focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2',
  secondary:
    'bg-white text-ink-900 border border-line-strong hover:bg-surface-muted focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2',
  ghost:
    'bg-transparent text-ink-700 border border-transparent hover:bg-surface-muted hover:text-ink-900 focus-visible:ring-2 focus-visible:ring-brand-500',
  danger:
    'bg-rose-600 text-white border border-rose-600 hover:bg-rose-700 focus-visible:ring-2 focus-visible:ring-rose-500 focus-visible:ring-offset-2',
  subtle:
    'bg-brand-50 text-brand-700 border border-brand-200 hover:bg-brand-100 focus-visible:ring-2 focus-visible:ring-brand-500',
};

const SIZES = {
  sm: 'min-h-9 px-3 py-1.5 text-sm rounded-lg gap-1.5',
  md: 'min-h-11 px-4 py-2.5 text-sm rounded-xl gap-2',
  lg: 'min-h-12 px-5 py-3 text-base rounded-xl gap-2',
};

export function Button({
  as: Component = 'button',
  variant = 'primary',
  size = 'md',
  className,
  type,
  children,
  ...props
}) {
  const resolvedType = Component === 'button' ? type || 'button' : undefined;

  return (
    <Component
      type={resolvedType}
      className={cn(
        'inline-flex items-center justify-center font-medium transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none',
        VARIANTS[variant] || VARIANTS.primary,
        SIZES[size] || SIZES.md,
        className,
      )}
      {...props}
    >
      {children}
    </Component>
  );
}
