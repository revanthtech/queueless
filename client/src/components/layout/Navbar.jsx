import { useEffect, useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Menu, X, ArrowLeft } from 'lucide-react';
import { BrandLogo } from '../common/BrandLogo';
import { Button } from '../ui/Button';
import { PUBLIC_NAV_ITEMS, PUBLIC_PORTAL_LINKS } from '../../utils/navigationConfig';
import { cn } from '../../utils/formatters';

export function Navbar({
  onOpenSidebar,
  showSidebarToggle = false,
  portalLabel,
  portalHomeTo = '/',
  portalBadgeClassName,
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  const isPortal = showSidebarToggle;

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-surface/95 backdrop-blur-sm">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          {showSidebarToggle && (
            <button
              type="button"
              onClick={onOpenSidebar}
              aria-label="Open navigation menu"
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line text-ink-700 hover:bg-surface-muted lg:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 cursor-pointer"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
          )}

          <Link
            to={isPortal ? portalHomeTo : '/'}
            className="inline-flex items-center gap-2.5 rounded-lg min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            <BrandLogo />
          </Link>

          {portalLabel && (
            <span
              className={cn(
                'hidden sm:inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap',
                portalBadgeClassName || 'border-line bg-surface-muted text-ink-600',
              )}
            >
              {portalLabel}
            </span>
          )}
        </div>

        {/* Public site navigation (never leaks unrelated portals inside a role workspace) */}
        {!isPortal && (
          <>
            <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-1">
              {PUBLIC_NAV_ITEMS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cn(
                      'rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                      isActive
                        ? 'bg-brand-50 text-brand-700'
                        : 'text-ink-600 hover:bg-surface-muted hover:text-ink-900',
                    )
                  }
                >
                  {item.label}
                </NavLink>
              ))}
              <span className="mx-2 h-4 w-px bg-line" aria-hidden="true" />
              <span className="text-[11px] font-medium uppercase tracking-wider text-ink-400 px-1.5">
                Portals
              </span>
              {PUBLIC_PORTAL_LINKS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  className={({ isActive }) =>
                    cn(
                      'rounded-lg px-2.5 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                      isActive
                        ? 'bg-brand-50 text-brand-700'
                        : 'text-ink-600 hover:bg-surface-muted hover:text-ink-900',
                    )
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>

            <div className="hidden md:flex items-center gap-2 shrink-0">
              <Button as={Link} to="/customer/track" size="sm">
                Track demo token
              </Button>
            </div>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((open) => !open)}
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-line text-ink-700 hover:bg-surface-muted md:hidden focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 cursor-pointer"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </>
        )}

        {/* Minimal right action inside role-scoped workspaces */}
        {isPortal && (
          <div className="flex items-center gap-2 shrink-0">
            <Button as={Link} to="/" variant="secondary" size="sm">
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Public home</span>
              <span className="sm:hidden">Home</span>
            </Button>
          </div>
        )}
      </div>

      {/* Mobile dropdown menu for public site */}
      {!isPortal && mobileMenuOpen && (
        <nav
          aria-label="Mobile navigation"
          className="border-t border-line bg-surface px-4 py-3 md:hidden"
        >
          <div className="flex flex-col gap-1">
            {PUBLIC_NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-11 items-center rounded-xl px-3 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-brand-50 text-brand-700'
                      : 'text-ink-700 hover:bg-surface-muted hover:text-ink-900',
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}

            <p className="mt-2 px-3 pt-2 border-t border-line text-[11px] font-semibold uppercase tracking-wider text-ink-500">
              Preview Portals
            </p>
            {PUBLIC_PORTAL_LINKS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileMenuOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-11 items-center rounded-xl px-3 text-sm font-medium transition-colors',
                    isActive
                      ? 'bg-brand-50 text-brand-700'
                      : 'text-ink-700 hover:bg-surface-muted hover:text-ink-900',
                  )
                }
              >
                {item.label}
              </NavLink>
            ))}

            <div className="pt-2 mt-1 border-t border-line">
              <Button
                as={Link}
                to="/customer/track"
                className="w-full"
                onClick={() => setMobileMenuOpen(false)}
              >
                Track demo token
              </Button>
            </div>
          </div>
        </nav>
      )}
    </header>
  );
}
