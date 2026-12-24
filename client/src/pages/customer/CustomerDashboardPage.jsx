import { ActiveTokenLookup } from '../../components/customer/ActiveTokenLookup';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export function CustomerDashboardPage() {
  useDocumentTitle('My Queue');
  return (
    <ActiveTokenLookup
      eyebrow="My Visit"
      title="Your digital token"
      description="Scan an entrance QR code to join a live queue, or open your existing private tracking link."
      targetBasePath="/customer/token"
    />
  );
}
