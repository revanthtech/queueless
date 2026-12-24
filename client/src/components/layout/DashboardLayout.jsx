import { useState } from 'react';
import { Navbar } from './Navbar';
import { Sidebar } from './Sidebar';
import { PORTAL_NAV_CONFIG } from '../../utils/navigationConfig';

export function DashboardLayout({ role = 'customer', portalLabel, children }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const config = PORTAL_NAV_CONFIG[role] || PORTAL_NAV_CONFIG.customer;

  return (
    <div className="flex min-h-screen flex-col bg-canvas overflow-x-clip">
      <Navbar
        showSidebarToggle
        portalLabel={portalLabel || config.label}
        portalHomeTo={config.homeTo}
        portalBadgeClassName={config.badgeClassName}
        onOpenSidebar={() => setSidebarOpen(true)}
      />
      <div className="flex flex-1 min-h-0">
        <Sidebar
          role={role}
          isOpen={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
        />
        <main className="flex-1 min-w-0">
          <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6 sm:py-6 lg:px-8 lg:py-8">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
