import { useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import { X } from 'lucide-react';
import { BrandLogo } from '../common/BrandLogo';
import { PORTAL_NAV_CONFIG } from '../../utils/navigationConfig';
import { cn } from '../../utils/formatters';

function SidebarContent({ config, onNavigate }) {
  return (
    <div className="flex h-full flex-col">
      <div className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
        {config.groups.map((group) => (
          <div key={group.heading}>
            <p className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-500">
              {group.heading}
            </p>
            <ul className="space-y-1">
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.to}>
                    <NavLink
                      to={item.to}
                      end={item.end}
                      onClick={onNavigate}
                      className={({ isActive }) =>
                        cn(
                          'flex min-h-11 items-center gap-2.5 rounded-xl px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                          isActive
                            ? 'bg-brand-50 text-brand-700 border border-brand-200/80'
                            : 'text-ink-700 border border-transparent hover:bg-surface-muted hover:text-ink-900',
                        )
                      }
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{item.label}</span>
                    </NavLink>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>

      <div className="border-t border-line p-4 bg-canvas/50">
        <p className="text-xs font-semibold text-ink-800">{config.label}</p>
        <p className="mt-1 text-[11px] text-ink-500 leading-relaxed">{config.footerNote}</p>
      </div>
    </div>
  );
}

export function Sidebar({ role = 'customer', isOpen, onClose }) {
  const config = PORTAL_NAV_CONFIG[role] || PORTAL_NAV_CONFIG.customer;

  useEffect(() => {
    if (!isOpen) return;
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  return (
    <>
      {/* Desktop persistent role-scoped sidebar */}
      <aside
        aria-label={`${config.label} navigation`}
        className="hidden lg:flex lg:w-64 lg:shrink-0 lg:flex-col border-r border-line bg-surface"
      >
        <SidebarContent config={config} />
      </aside>

      {/* Mobile slide-over drawer */}
      {isOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={`${config.label} navigation menu`}
        >
          <button
            type="button"
            aria-label="Close navigation overlay"
            onClick={onClose}
            className="fixed inset-0 bg-ink-950/35 backdrop-blur-[1px]"
          />
          <aside className="fixed inset-y-0 left-0 flex w-72 max-w-[85vw] flex-col bg-surface shadow-[var(--shadow-elevated)] border-r border-line">
            <div className="flex h-16 items-center justify-between border-b border-line px-4">
              <BrandLogo />
              <button
                type="button"
                onClick={onClose}
                aria-label="Close navigation menu"
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl text-ink-600 hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 cursor-pointer"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <SidebarContent config={config} onNavigate={onClose} />
          </aside>
        </div>
      )}
    </>
  );
}
