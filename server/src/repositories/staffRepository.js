export function createStaffRepository(db) {
  const listServicesStmt = db.prepare(`
    SELECT s.id, s.department_id, d.name AS department_name, s.name, s.token_prefix,
           s.default_service_minutes, s.current_delay_minutes, s.delay_reason,
           s.is_accepting_tokens, s.is_active,
           (
             SELECT COUNT(*) FROM queue_tokens qt
             WHERE qt.service_id = s.id
               AND qt.service_date = ?
               AND qt.status IN ('WAITING', 'NOTIFIED', 'ARRIVED_VERIFIED', 'DELAYED', 'REQUEUED')
           ) AS waiting_count,
           (
             SELECT COUNT(*) FROM queue_tokens qt
             WHERE qt.service_id = s.id
               AND qt.service_date = ?
               AND qt.status = 'ARRIVED_VERIFIED'
           ) AS verified_count,
           (
             SELECT COUNT(*) FROM service_counters sc
             WHERE sc.service_id = s.id AND sc.is_active = 1 AND sc.status = 'ACTIVE'
           ) AS active_counters
    FROM services s
    JOIN departments d ON d.id = s.department_id
    WHERE d.establishment_id = ?
      AND d.is_active = 1
      AND s.is_active = 1
    ORDER BY d.sort_order ASC, d.name ASC, s.name ASC
  `);

  const listCountersByEstablishmentStmt = db.prepare(`
    SELECT sc.id, sc.service_id, sc.assigned_user_id, sc.label, sc.status, sc.is_active, sc.updated_at,
           u.full_name AS assigned_user_name,
           (
             SELECT qt.token_code FROM queue_tokens qt
             WHERE qt.assigned_counter_id = sc.id
               AND qt.status IN ('CALLED', 'IN_SERVICE')
             ORDER BY qt.called_at DESC, qt.id DESC
             LIMIT 1
           ) AS current_token_code
    FROM service_counters sc
    JOIN services s ON s.id = sc.service_id
    JOIN departments d ON d.id = s.department_id
    LEFT JOIN users u ON u.id = sc.assigned_user_id
    WHERE d.establishment_id = ?
      AND sc.is_active = 1
    ORDER BY sc.service_id ASC, sc.label ASC
  `);

  const findCounterScopedStmt = db.prepare(`
    SELECT sc.id, sc.service_id, sc.assigned_user_id, sc.label, sc.status, sc.is_active,
           d.establishment_id, e.timezone
    FROM service_counters sc
    JOIN services s ON s.id = sc.service_id
    JOIN departments d ON d.id = s.department_id
    JOIN establishments e ON e.id = d.establishment_id
    WHERE sc.id = ? AND d.establishment_id = ? AND sc.is_active = 1
  `);

  const updateCounterStatusStmt = db.prepare(`
    UPDATE service_counters SET status = ?, assigned_user_id = ?, updated_at = ? WHERE id = ?
  `);

  const listQueueTokensStmt = db.prepare(`
    SELECT qt.id, qt.public_id, qt.token_code, qt.customer_name, qt.source,
           qt.status, qt.priority_level, qt.queue_order_key,
           qt.travel_time_buffer_minutes, qt.missed_turn_count,
           qt.estimated_return_window_start, qt.estimated_return_window_end,
           qt.recommended_return_prompt_at, qt.arrival_verified_at,
           qt.called_at, qt.service_started_at, qt.completed_at, qt.cancelled_at,
           qt.assigned_counter_id, sc.label AS counter_label,
           qt.created_at, qt.updated_at
    FROM queue_tokens qt
    LEFT JOIN service_counters sc ON sc.id = qt.assigned_counter_id
    WHERE qt.service_id = ?
      AND qt.service_date = ?
      AND qt.status NOT IN ('COMPLETED', 'CANCELLED', 'MISSED', 'EXPIRED')
    ORDER BY
      CASE qt.status
        WHEN 'IN_SERVICE' THEN 0
        WHEN 'CALLED' THEN 1
        WHEN 'ARRIVED_VERIFIED' THEN 2
        WHEN 'DELAYED' THEN 3
        WHEN 'NOTIFIED' THEN 4
        WHEN 'WAITING' THEN 5
        WHEN 'REQUEUED' THEN 6
        ELSE 7
      END ASC,
      CASE qt.priority_level WHEN 'EMERGENCY' THEN 0 WHEN 'PRIORITY' THEN 1 ELSE 2 END ASC,
      qt.queue_order_key ASC,
      qt.id ASC
  `);

  const findTokenByPublicIdScopedStmt = db.prepare(`
    SELECT qt.*, e.timezone, sc.label AS counter_label
    FROM queue_tokens qt
    JOIN establishments e ON e.id = qt.establishment_id
    LEFT JOIN service_counters sc ON sc.id = qt.assigned_counter_id
    WHERE qt.public_id = ? AND qt.establishment_id = ?
  `);

  const pickNextPreferVerifiedStmt = db.prepare(`
    SELECT id, public_id, tracking_token, token_code, status, priority_level, queue_order_key
    FROM queue_tokens
    WHERE service_id = ?
      AND service_date = ?
      AND status IN ('ARRIVED_VERIFIED', 'WAITING', 'NOTIFIED', 'DELAYED', 'REQUEUED')
    ORDER BY
      CASE WHEN status = 'ARRIVED_VERIFIED' THEN 0 ELSE 1 END ASC,
      CASE priority_level WHEN 'EMERGENCY' THEN 0 WHEN 'PRIORITY' THEN 1 ELSE 2 END ASC,
      queue_order_key ASC,
      id ASC
    LIMIT 1
  `);

  const pickNextAnyStmt = db.prepare(`
    SELECT id, public_id, tracking_token, token_code, status, priority_level, queue_order_key
    FROM queue_tokens
    WHERE service_id = ?
      AND service_date = ?
      AND status IN ('ARRIVED_VERIFIED', 'WAITING', 'NOTIFIED', 'DELAYED', 'REQUEUED')
    ORDER BY
      CASE priority_level WHEN 'EMERGENCY' THEN 0 WHEN 'PRIORITY' THEN 1 ELSE 2 END ASC,
      queue_order_key ASC,
      id ASC
    LIMIT 1
  `);

  const updateStatusStmt = db.prepare(`
    UPDATE queue_tokens SET status = ?, updated_at = ? WHERE id = ?
  `);

  const setCalledStmt = db.prepare(`
    UPDATE queue_tokens
    SET status = 'CALLED', assigned_counter_id = ?, called_at = ?, updated_at = ?
    WHERE id = ?
  `);

  const setInServiceStmt = db.prepare(`
    UPDATE queue_tokens
    SET status = 'IN_SERVICE', service_started_at = ?, updated_at = ?
    WHERE id = ?
  `);

  const setCompletedStmt = db.prepare(`
    UPDATE queue_tokens
    SET status = 'COMPLETED', completed_at = ?, updated_at = ?
    WHERE id = ?
  `);

  const setAbsentStmt = db.prepare(`
    UPDATE queue_tokens
    SET status = ?, missed_turn_count = missed_turn_count + 1, updated_at = ?
    WHERE id = ?
  `);

  const setRequeuedStmt = db.prepare(`
    UPDATE queue_tokens
    SET status = ?, queue_order_key = ?, assigned_counter_id = NULL, updated_at = ?
    WHERE id = ?
  `);

  const setCancelledStmt = db.prepare(`
    UPDATE queue_tokens
    SET status = 'CANCELLED', cancelled_at = ?, updated_at = ?
    WHERE id = ?
  `);

  const setManualVerifiedStmt = db.prepare(`
    UPDATE queue_tokens
    SET status = 'ARRIVED_VERIFIED', arrival_verified_at = ?, updated_at = ?
    WHERE id = ?
  `);

  const waitingOrderKeysStmt = db.prepare(`
    SELECT id, queue_order_key
    FROM queue_tokens
    WHERE service_id = ?
      AND service_date = ?
      AND id != ?
      AND status IN ('WAITING', 'NOTIFIED', 'ARRIVED_VERIFIED', 'DELAYED', 'REQUEUED')
    ORDER BY queue_order_key ASC, id ASC
  `);

  return {
    listServices(establishmentId, serviceDate) {
      return listServicesStmt.all(serviceDate, serviceDate, establishmentId);
    },
    listCounters(establishmentId) {
      return listCountersByEstablishmentStmt.all(establishmentId);
    },
    findCounterScoped(counterId, establishmentId) {
      return findCounterScopedStmt.get(counterId, establishmentId) || null;
    },
    updateCounterStatus({ counterId, status, assignedUserId, now }) {
      updateCounterStatusStmt.run(status, assignedUserId, now, counterId);
    },
    listQueueTokens(serviceId, serviceDate) {
      return listQueueTokensStmt.all(serviceId, serviceDate);
    },
    findTokenScoped(publicId, establishmentId) {
      return findTokenByPublicIdScopedStmt.get(publicId, establishmentId) || null;
    },
    pickNextEligible({ serviceId, serviceDate, preferVerified }) {
      return (preferVerified ? pickNextPreferVerifiedStmt : pickNextAnyStmt).get(serviceId, serviceDate) || null;
    },
    updateStatus({ tokenId, status, now }) {
      updateStatusStmt.run(status, now, tokenId);
    },
    setCalled({ tokenId, counterId, now }) {
      setCalledStmt.run(counterId, now, now, tokenId);
    },
    setInService({ tokenId, now }) {
      setInServiceStmt.run(now, now, tokenId);
    },
    setCompleted({ tokenId, now }) {
      setCompletedStmt.run(now, now, tokenId);
    },
    setAbsent({ tokenId, targetStatus, now }) {
      setAbsentStmt.run(targetStatus, now, tokenId);
    },
    setRequeued({ tokenId, targetStatus, queueOrderKey, now }) {
      setRequeuedStmt.run(targetStatus, queueOrderKey, now, tokenId);
    },
    setCancelled({ tokenId, now }) {
      setCancelledStmt.run(now, now, tokenId);
    },
    setManualVerified({ tokenId, now }) {
      setManualVerifiedStmt.run(now, now, tokenId);
    },
    computeRequeueOrderKey({ serviceId, serviceDate, tokenId, policy, offset }) {
      const peers = waitingOrderKeysStmt.all(serviceId, serviceDate, tokenId);
      if (peers.length === 0) return 1;
      const lastKey = peers[peers.length - 1].queue_order_key;
      if (policy === 'MOVE_TO_END' || peers.length <= offset) {
        return lastKey + 1;
      }
      const before = peers[offset - 1].queue_order_key;
      const after = peers[offset].queue_order_key;
      return (before + after) / 2;
    },
  };
}
