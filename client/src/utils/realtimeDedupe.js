/**
 * Deduplicates and rejects stale out-of-order Socket.IO events using monotonic sequence numbers.
 */
export function shouldAcceptRealtimeEvent(stateRef, streamKey, payload) {
  if (!payload || typeof payload !== 'object') return false;
  if (payload.event_id && stateRef.seenIds.has(payload.event_id)) return false;

  if (typeof payload.seq === 'number') {
    const lastSeq = stateRef.lastSeq.get(streamKey) ?? 0;
    if (payload.seq <= lastSeq) return false;
    stateRef.lastSeq.set(streamKey, payload.seq);
  }

  if (payload.event_id) {
    stateRef.seenIds.add(payload.event_id);
    if (stateRef.seenIds.size > 100) {
      const oldest = stateRef.seenIds.values().next().value;
      stateRef.seenIds.delete(oldest);
    }
  }
  return true;
}
