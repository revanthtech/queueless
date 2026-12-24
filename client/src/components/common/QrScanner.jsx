import { useEffect, useId, useRef, useState } from 'react';
import { Camera, CameraOff, Keyboard, RefreshCw, AlertCircle } from 'lucide-react';
import { Button } from '../ui/Button';
import { Card } from '../ui/Card';
import { extractQrToken } from '../../utils/qrInput';

/**
 * Accessible, mobile-first QR scanner powered by `html5-qrcode`.
 * Dynamically imports html5-qrcode so non-browser/SSR checks never fail.
 * Always provides a manual fallback code/URL input when camera permission is unavailable.
 */
export function QrScanner({
  expectedTitle = 'Scan QR Code',
  helperText = 'Point your camera at the QueueLess QR code.',
  manualPlaceholder = 'Paste QR code or link (e.g. reg_...)',
  onScan,
  busy = false,
}) {
  const scannerId = `ql-qr-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const scannerRef = useRef(null);
  const handledRef = useRef(false);

  const [cameraState, setCameraState] = useState('idle'); // idle | starting | active | error
  const [cameraError, setCameraError] = useState('');
  const [manualValue, setManualValue] = useState('');
  const [manualError, setManualError] = useState('');

  async function stopScanner() {
    const instance = scannerRef.current;
    scannerRef.current = null;
    if (!instance) return;
    try {
      if (instance.isScanning) {
        await instance.stop();
      }
    } catch {
      // Ignore stop errors during unmount/cleanup
    }
    try {
      instance.clear();
    } catch {
      // Ignore clear errors during cleanup
    }
  }

  async function startCamera() {
    setCameraError('');
    setCameraState('starting');
    handledRef.current = false;

    await stopScanner();

    try {
      const { Html5Qrcode } = await import('html5-qrcode');
      const instance = new Html5Qrcode(scannerId);
      scannerRef.current = instance;

      await instance.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 220, height: 220 } },
        async (decodedText) => {
          if (handledRef.current) return;
          const token = extractQrToken(decodedText);
          if (!token) return;
          handledRef.current = true;
          await stopScanner();
          setCameraState('idle');
          onScan(token);
        },
        () => {
          // Ignore normal per-frame "QR not found" callbacks
        },
      );
      setCameraState('active');
    } catch (err) {
      await stopScanner();
      setCameraState('error');
      const rawMessage = err?.message || '';
      if (/permission|denied|notallowed/i.test(rawMessage)) {
        setCameraError(
          'Camera permission was denied. Allow camera access in your browser settings, or enter the code manually below.',
        );
      } else if (/https|secure/i.test(rawMessage)) {
        setCameraError(
          'Camera scanning requires HTTPS on mobile browsers. Use the manual code box below or open the link from your phone camera.',
        );
      } else {
        setCameraError(
          'No usable camera was found on this device. You can paste or type the QR code manually below.',
        );
      }
    }
  }

  useEffect(() => {
    return () => {
      stopScanner();
    };
  }, []);

  function handleManualSubmit(event) {
    event.preventDefault();
    const token = extractQrToken(manualValue);
    if (!token || token.length < 10) {
      setManualError('Please enter a valid QueueLess QR code or link.');
      return;
    }
    setManualError('');
    stopScanner();
    setCameraState('idle');
    onScan(token);
  }

  return (
    <Card className="max-w-lg mx-auto">
      <div className="mb-4">
        <h2 className="text-lg font-semibold text-ink-900">{expectedTitle}</h2>
        <p className="mt-1 text-sm text-ink-600 leading-relaxed">{helperText}</p>
      </div>

      {/* Camera viewport */}
      <div className="rounded-2xl border border-dashed border-line-strong bg-surface-muted/60 overflow-hidden">
        <div
          id={scannerId}
          className={cameraState === 'active' || cameraState === 'starting' ? 'min-h-[260px] w-full' : 'hidden'}
        />

        {(cameraState === 'idle' || cameraState === 'error') && (
          <div className="flex flex-col items-center justify-center text-center px-6 py-10">
            <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-50 text-brand-700">
              {cameraState === 'error' ? (
                <CameraOff className="h-6 w-6 text-amber-700" aria-hidden="true" />
              ) : (
                <Camera className="h-6 w-6" aria-hidden="true" />
              )}
            </span>
            <p className="text-sm font-medium text-ink-800">
              {cameraState === 'error' ? 'Camera unavailable' : 'Ready to scan'}
            </p>
            {cameraError && (
              <p role="alert" className="mt-1.5 max-w-sm text-xs sm:text-sm text-amber-800 leading-relaxed">
                {cameraError}
              </p>
            )}
            <div className="mt-4">
              <Button onClick={startCamera} disabled={busy} size="lg">
                {cameraState === 'error' ? (
                  <>
                    <RefreshCw className="h-4 w-4" aria-hidden="true" />
                    Try camera again
                  </>
                ) : (
                  <>
                    <Camera className="h-4 w-4" aria-hidden="true" />
                    Start camera scan
                  </>
                )}
              </Button>
            </div>
          </div>
        )}

        {cameraState === 'active' && (
          <div className="flex items-center justify-between gap-2 border-t border-line bg-surface px-4 py-3">
            <span className="text-xs font-medium text-emerald-700">Camera active — align QR inside box</span>
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                await stopScanner();
                setCameraState('idle');
              }}
            >
              Stop camera
            </Button>
          </div>
        )}
      </div>

      {/* Accessible manual fallback */}
      <form onSubmit={handleManualSubmit} className="mt-6 pt-5 border-t border-line">
        <label
          htmlFor={`${scannerId}-manual`}
          className="flex items-center gap-2 text-sm font-semibold text-ink-900"
        >
          <Keyboard className="h-4 w-4 text-brand-600" aria-hidden="true" />
          Can&apos;t use the camera? Enter code manually
        </label>
        <p className="mt-1 text-xs text-ink-600">
          Paste the link from your phone&apos;s camera app or the code printed beneath the QR sign.
        </p>
        <div className="mt-3 flex flex-col gap-2.5 sm:flex-row">
          <input
            id={`${scannerId}-manual`}
            type="text"
            value={manualValue}
            onChange={(e) => {
              setManualValue(e.target.value);
              if (manualError) setManualError('');
            }}
            placeholder={manualPlaceholder}
            autoComplete="off"
            aria-invalid={manualError ? 'true' : undefined}
            aria-describedby={manualError ? `${scannerId}-manual-err` : undefined}
            className="min-h-11 flex-1 rounded-xl border border-line-strong bg-surface px-3.5 py-2 text-sm text-ink-900 placeholder:text-ink-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
          />
          <Button type="submit" variant="secondary" disabled={busy} size="md">
            Validate code
          </Button>
        </div>
        {manualError && (
          <p
            id={`${scannerId}-manual-err`}
            role="alert"
            className="mt-2 flex items-center gap-1.5 text-xs text-rose-700"
          >
            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {manualError}
          </p>
        )}
      </form>
    </Card>
  );
}
