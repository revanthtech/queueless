export function createPredictionRepository(db) {
  const insertSampleStmt = db.prepare(`
    INSERT INTO service_duration_samples (service_id, token_id, duration_seconds, is_outlier, recorded_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (token_id) DO UPDATE SET
      duration_seconds = excluded.duration_seconds,
      is_outlier = excluded.is_outlier,
      recorded_at = excluded.recorded_at
  `);

  const listRecentSamplesStmt = db.prepare(`
    SELECT id, service_id, token_id, duration_seconds, is_outlier, recorded_at
    FROM service_duration_samples
    WHERE service_id = ?
    ORDER BY recorded_at DESC, id DESC
    LIMIT ?
  `);

  const listWaitingTokensStmt = db.prepare(`
    SELECT qt.id, qt.public_id, qt.tracking_token, qt.establishment_id, qt.service_id,
           qt.service_date, qt.token_code, qt.status, qt.priority_level,
           qt.queue_order_key, qt.travel_time_buffer_minutes,
           qt.estimated_return_window_start, qt.estimated_return_window_end,
           qt.recommended_return_prompt_at
    FROM queue_tokens qt
    WHERE qt.service_id = ?
      AND qt.service_date = ?
      AND qt.status IN ('WAITING', 'NOTIFIED', 'ARRIVED_VERIFIED', 'DELAYED', 'REQUEUED')
    ORDER BY
      CASE qt.priority_level WHEN 'EMERGENCY' THEN 0 WHEN 'PRIORITY' THEN 1 ELSE 2 END ASC,
      qt.queue_order_key ASC,
      qt.id ASC
  `);

  const listInServiceTokensStmt = db.prepare(`
    SELECT id, service_started_at, called_at
    FROM queue_tokens
    WHERE service_id = ?
      AND service_date = ?
      AND status = 'IN_SERVICE'
  `);

  const updatePredictionStmt = db.prepare(`
    UPDATE queue_tokens
    SET estimated_return_window_start = ?,
        estimated_return_window_end = ?,
        recommended_return_prompt_at = ?,
        last_prediction_updated_at = ?,
        updated_at = ?
    WHERE id = ?
  `);

  const updateTravelBufferStmt = db.prepare(`
    UPDATE queue_tokens
    SET travel_time_buffer_minutes = ?,
        recommended_return_prompt_at = ?,
        updated_at = ?
    WHERE id = ?
  `);

  const findLatestDelayAlertStmt = db.prepare(`
    SELECT id, message, created_at
    FROM notifications
    WHERE token_id = ? AND notification_type = 'DELAY_ALERT'
    ORDER BY created_at DESC, id DESC
    LIMIT 1
  `);

  const updateServiceDelayStmt = db.prepare(`
    UPDATE services
    SET current_delay_minutes = ?,
        delay_reason = ?,
        updated_at = ?
    WHERE id = ?
  `);

  const findTokenByPublicIdScopedStmt = db.prepare(`
    SELECT qt.id, qt.public_id, qt.tracking_token, qt.establishment_id, qt.service_id,
           qt.service_date, qt.token_code, qt.status, qt.priority_level,
           qt.queue_order_key, qt.travel_time_buffer_minutes,
           qt.estimated_return_window_start, qt.estimated_return_window_end,
           qt.recommended_return_prompt_at
    FROM queue_tokens qt
    WHERE qt.public_id = ? AND qt.establishment_id = ?
  `);

  const updateTokenPriorityStmt = db.prepare(`
    UPDATE queue_tokens
    SET priority_level = ?, updated_at = ?
    WHERE id = ?
  `);

  const insertPriorityAuditStmt = db.prepare(`
    INSERT INTO priority_audit_logs (
      token_id, previous_priority, new_priority, reason_category,
      reason_note, changed_by_user_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  return {
    recordDurationSample({ serviceId, tokenId, durationSeconds, isOutlier, recordedAt }) {
      insertSampleStmt.run(serviceId, tokenId, durationSeconds, isOutlier ? 1 : 0, recordedAt);
    },
    getRecentSamples(serviceId, limit = 20) {
      return listRecentSamplesStmt.all(serviceId, limit);
    },
    listWaitingTokens(serviceId, serviceDate) {
      return listWaitingTokensStmt.all(serviceId, serviceDate);
    },
    listInServiceTokens(serviceId, serviceDate) {
      return listInServiceTokensStmt.all(serviceId, serviceDate);
    },
    updateTokenPrediction({ tokenId, windowStart, windowEnd, promptAt, now }) {
      updatePredictionStmt.run(windowStart, windowEnd, promptAt, now, now, tokenId);
    },
    updateTokenTravelBuffer({ tokenId, bufferMinutes, promptAt, now }) {
      updateTravelBufferStmt.run(bufferMinutes, promptAt, now, tokenId);
    },
    findLatestDelayAlert(tokenId) {
      return findLatestDelayAlertStmt.get(tokenId) || null;
    },
    setServiceDelay({ serviceId, delayMinutes, delayReason, now }) {
      updateServiceDelayStmt.run(delayMinutes, delayReason, now, serviceId);
    },
    findTokenScopedByPublicId(publicId, establishmentId) {
      return findTokenByPublicIdScopedStmt.get(publicId, establishmentId) || null;
    },
    updateTokenPriority({ tokenId, priorityLevel, now }) {
      updateTokenPriorityStmt.run(priorityLevel, now, tokenId);
    },
    insertPriorityAudit({
      tokenId,
      previousPriority,
      newPriority,
      reasonCategory,
      reasonNote = null,
      changedByUserId,
      now,
    }) {
      insertPriorityAuditStmt.run(
        tokenId,
        previousPriority,
        newPriority,
        reasonCategory,
        reasonNote,
        changedByUserId,
        now,
      );
    },
  };
}
