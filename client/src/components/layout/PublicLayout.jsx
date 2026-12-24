import { Link } from 'react-router-dom';
import { Navbar } from './Navbar';
import { BrandLogo } from '../common/BrandLogo';

export function PublicLayout({ children }) {
  return (
    <div className="flex min-h-screen flex-col bg-canvas overflow-x-clip">
      <Navbar />
      <main className="flex-1">{children}</main>
      <footer className="border-t border-line bg-surface">
        <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-10 sm:px-6 md:flex-row md:items-center md:justify-between">
          <div>
            <BrandLogo />
            <p className="mt-2.5 max-w-sm text-sm text-ink-600 leading-relaxed">
              Smart QR-based queue management built around honest estimated return windows — never
              exact wait-time promises.
            </p>
          </div>
          <nav
            aria-label="Footer navigation"
            className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink-600"
          >
            <Link to="/" className="hover:text-ink-900">Overview</Link>
            <Link to="/how-it-works" className="hover:text-ink-900">How it works</Link>
            <Link to="/customer" className="hover:text-ink-900">Customer Portal</Link>
            <Link to="/staff" className="hover:text-ink-900">Staff Console</Link>
            <Link to="/admin" className="hover:text-ink-900">Admin Console</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
