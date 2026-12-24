import { useEffect } from 'react';

/**
 * Keeps the browser tab title synchronized with the active route.
 */
export function useDocumentTitle(title) {
  useEffect(() => {
    const base = 'QueueLess';
    document.title = title ? `${title} — ${base}` : `${base} — Smart Queue & Return-Time Management`;
  }, [title]);
}
