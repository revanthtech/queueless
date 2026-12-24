import { useEffect, useRef, useState } from 'react';

const SOCKET_URL = (import.meta.env.VITE_SOCKET_URL || '').replace(/\/+$/, '');

/**
 * Authorized Staff Socket.IO subscription scoped strictly to a single serviceId.
 * Always triggers REST `onRefresh` on delta/priority/counter/reconnect events.
 */
export function useStaffRealtime({ serviceId, enabled, onRefresh, onPriorityAlert }) {
  const [connectionState, setConnectionState] = useState(enabled ? 'connecting' : 'offline');
  const cbRef = useRef({ onRefresh, onPriorityAlert });
  cbRef.current = { onRefresh, onPriorityAlert };

  useEffect(() => {
    if (!enabled || !serviceId || typeof window === 'undefined') {
      setConnectionState('offline');
      return undefined;
    }

    let cancelled = false;
    let socket = null;

    function joinRoom() {
      if (!socket || cancelled) return;
      socket.emit('join:staff_service', { service_id: serviceId }, (ack) => {
        if (cancelled) return;
        setConnectionState(ack?.ok ? 'live' : 'offline');
      });
    }

    import('socket.io-client')
      .then(({ io }) => {
        if (cancelled) return;
        socket = io(SOCKET_URL || undefined, {
          withCredentials: true,
          transports: ['websocket', 'polling'],
          reconnection: true,
        });

        socket.on('connect', () => {
          joinRoom();
          cbRef.current.onRefresh?.();
        });
        socket.on('disconnect', () => {
          if (!cancelled) setConnectionState(navigator.onLine ? 'reconnecting' : 'offline');
        });
        socket.on('queue:snapshot_delta', () => cbRef.current.onRefresh?.());
        socket.on('counter:updated', () => cbRef.current.onRefresh?.());
        socket.on('priority:alert', (payload) => {
          cbRef.current.onPriorityAlert?.(payload);
          cbRef.current.onRefresh?.();
        });
      })
      .catch(() => {
        if (!cancelled) setConnectionState('offline');
      });

    return () => {
      cancelled = true;
      if (socket) {
        socket.emit('leave:staff_service', { service_id: serviceId });
        socket.removeAllListeners();
        socket.disconnect();
      }
    };
  }, [serviceId, enabled]);

  return { connectionState };
}
