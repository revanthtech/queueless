import { ActiveTokenLookup } from '../../components/customer/ActiveTokenLookup';
import { useDocumentTitle } from '../../hooks/useDocumentTitle';

export function QueueTrackingPage() {
  useDocumentTitle('Track Progress');
  return (
    <ActiveTokenLookup
      eyebrow="Live Tracking"
      title="Track your queue progress"
      description="Open your live tracking link to receive real-time status, delay alerts, and estimated return-window updates."
      targetBasePath="/customer/track"
    />
  );
}
