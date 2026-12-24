import { useEffect, useRef, useState } from 'react';
import { shouldAcceptRealtimeEvent } from '../utils/realtimeDedupe.js';

const SOCKET_URL = (import.meta.env.VITE_SOCKET_URL || '').replace(/\/+$/, '');

/**
 * Manages an authorized Socket.IO subscription for a customer's private token view.
 * REST remains the authoritative source of truth: reconnect, tab focus, and `online`
 * events always trigger `onResync()`.
 */
export function useTokenRealtime({
  trackingToken,
  enabled = true,
  onTokenUpdated,
  onSummaryUpdated,
  onNotificationCreated,
  onResync,
}) {
  const [connectionState, setConnectionState] = useState(enabled ? 'connecting' : 'offline');
  const callbacksRef = useRef({ onTokenUpdated, onSummaryUpdated, onNotificationCreated, onResync });
  callbacksRef.current = { onTokenUpdated, onSummaryUpdated, onNotificationCreated, onResync };

  const dedupeRef = useRef({ lastSeq: new Map(), seenIds: new Set() });

  useEffect(() => {
    if (!enabled || !trackingToken || typeof window === 'undefined') {
      setConnectionState('offline');
      return undefined;
    }

    let cancelled = false;
    let socket = null;
    let hasConnectedOnce = false;
    dedupeRef.current = { lastSeq: new Map(), seenIds: new Set() };

    setConnectionState(navigator.onLine ? 'connecting' : 'offline');

    function joinTokenRoom() {
      if (!socket || cancelled) return;
      socket.emit('join:token', { tracking_token: trackingToken }, (ack) => {
        if (cancelled) return;
        if (ack?.ok) {
          if (typeof ack.token_seq === 'number') {
            const current = dedupeRef.current.lastSeq.get('token') ?? 0;
            dedupeRef.current.lastSeq.set('token', Math.max(current, ack.token_seq));
          }
          if (typeof ack.summary_seq === 'number') {
            const current = dedupeRef.current.lastSeq.get('summary') ?? 0;
            dedupeRef.current.lastSeq.set('summary', Math.max(current, ack.summary_seq));
          }
          setConnectionState('live');
        } else {
          setConnectionState('offline');
        }
      });
    }

    function handleVisibilityChange() {
      if (document.visibilityState === 'visible') {
        callbacksRef.current.onResync?.();
      }
    }

    function handleOnline() {
      setConnectionState('reconnecting');
      if (socket && !socket.connected) {
        socket.connect();
      }
      callbacksRef.current.onResync?.();
    }

    function handleOffline() {
      setConnectionState('offline');
    }

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Lazy dynamic import keeps SSR/non-browser checks completely clean
    import('socket.io-client')
      .then(({ io }) => {
        if (cancelled) return;
        socket = io(SOCKET_URL || undefined, {
          withCredentials: true,
          transports: ['websocket', 'polling'],
          reconnection: true,
          reconnectionAttempts: Infinity,
          reconnectionDelay: 1000,
          reconnectionDelayMax: 8000,
        });

        socket.on('connect', () => {
          if (cancelled) return;
          const isReconnect = hasConnectedOnce;
          hasConnectedOnce = true;
          joinTokenRoom();
          if (isReconnect) {
            callbacksRef.current.onResync?.();
          }
        });

        socket.io.on('reconnect_attempt', () => {
          if (!cancelled) setConnectionState('reconnecting');
        });

        socket.on('disconnect', () => {
          if (!cancelled) {
            setConnectionState(navigator.onLine ? 'reconnecting' : 'offline');
          }
        });

        socket.on('connect_error', () => {
          if (!cancelled) {
            setConnectionState(navigator.onLine ? 'reconnecting' : 'offline');
          }
        });

        socket.on('token:updated', (payload) => {
          if (cancelled) return;
          if (!shouldAcceptRealtimeEvent(dedupeRef.current, 'token', payload)) return;
          callbacksRef.current.onTokenUpdated?.(payload);
        });

        socket.on('service:summary_updated', (payload) => {
          if (cancelled) return;
          if (!shouldAcceptRealtimeEvent(dedupeRef.current, 'summary', payload)) return;
          callbacksRef.current.onSummaryUpdated?.(payload);
        });

        socket.on('notification:created', (payload) => {
          if (cancelled) return;
          if (!shouldAcceptRealtimeEvent(dedupeRef.current, 'notification', payload)) return;
          callbacksRef.current.onNotificationCreated?.(payload);
        });
      })
      .catch(() => {
        if (!cancelled) setConnectionState('offline');
      });

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      if (socket) {
        socket.emit('leave:token');
        socket.removeAllListeners();
        socket.disconnect();
      }
    };
  }, [trackingToken, enabled]);

  return { connectionState };
}
