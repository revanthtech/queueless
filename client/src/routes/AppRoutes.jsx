import { Routes, Route, Link } from 'react-router-dom';
import { ArrowLeft, Compass } from 'lucide-react';
import { LandingPage } from '../pages/public/LandingPage';
import { HowItWorksPage } from '../pages/public/HowItWorksPage';
import { LoginPage } from '../pages/public/LoginPage';
import { CustomerDashboardPage } from '../pages/customer/CustomerDashboardPage';
import { QueueTrackingPage } from '../pages/customer/QueueTrackingPage';
import { TokenDetailsPage } from '../pages/customer/TokenDetailsPage';
import { RegisterPage } from '../pages/customer/RegisterPage';
import { LiveTokenPage } from '../pages/customer/LiveTokenPage';
import { VerifyArrivalPage } from '../pages/customer/VerifyArrivalPage';
import { StaffDashboardPage } from '../pages/staff/StaffDashboardPage';
import { QueueManagementPage } from '../pages/staff/QueueManagementPage';
import { AdminDashboardPage } from '../pages/admin/AdminDashboardPage';
import { EstablishmentManagementPage } from '../pages/admin/EstablishmentManagementPage';
import { AdminQrPostersPage } from '../pages/admin/AdminQrPostersPage';
import { AdminSettingsPage } from '../pages/admin/AdminSettingsPage';
import { PublicLayout } from '../components/layout/PublicLayout';
import { EmptyState } from '../components/ui/EmptyState';
import { Button } from '../components/ui/Button';
import { useDocumentTitle } from '../hooks/useDocumentTitle';

function NotFoundPage() {
  useDocumentTitle('Page Not Found');
  return (
    <PublicLayout>
      <div className="mx-auto max-w-xl px-4 py-20">
        <EmptyState
          icon={Compass}
          title="Page not found"
          description="The route you requested does not exist in QueueLess."
          action={
            <Button as={Link} to="/">
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Return to overview
            </Button>
          }
        />
      </div>
    </PublicLayout>
  );
}

export function AppRoutes() {
  return (
    <Routes>
      {/* Public */}
      <Route path="/" element={<LandingPage />} />
      <Route path="/how-it-works" element={<HowItWorksPage />} />
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />
      <Route path="/register/:qrToken" element={<RegisterPage />} />
      <Route path="/verify-arrival/:qrToken" element={<VerifyArrivalPage />} />

      {/* Customer */}
      <Route path="/customer" element={<CustomerDashboardPage />} />
      <Route path="/customer/track" element={<QueueTrackingPage />} />
      <Route path="/customer/track/:trackingToken" element={<LiveTokenPage />} />
      <Route path="/customer/token" element={<TokenDetailsPage />} />
      <Route path="/customer/token/:trackingToken" element={<LiveTokenPage />} />

      {/* Staff */}
      <Route path="/staff" element={<StaffDashboardPage />} />
      <Route path="/staff/queue" element={<QueueManagementPage />} />

      {/* Admin */}
      <Route path="/admin" element={<AdminDashboardPage />} />
      <Route path="/admin/establishments" element={<EstablishmentManagementPage />} />
      <Route path="/admin/qr-codes" element={<AdminQrPostersPage />} />
      <Route path="/admin/settings" element={<AdminSettingsPage />} />

      {/* Fallback */}
      <Route path="*" element={<NotFoundPage />} />
    </Routes>
  );
}
