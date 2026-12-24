import { ActiveTokenLookup } from '../../components/customer/ActiveTokenLookup';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export function TokenDetailsPage() {
  useDocumentTitle('Token Details');
  return (
    <ActiveTokenLookup
      eyebrow="Digital Ticket"
      title="Your token details"
      description="Scan an entrance QR code or open your private tracking link to view live ticket details and arrival verification."
      targetBasePath="/customer/token"
    />
  );
}
