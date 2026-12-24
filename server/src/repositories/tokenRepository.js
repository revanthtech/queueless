export function createTokenRepository(db) {
  const tokenDetailSelect = `
    SELECT qt.id, qt.public_id, qt.tracking_token, qt.establishment_id, qt.service_id,
           qt.assigned_counter_id, qt.registration_qr_id, qt.arrival_qr_id,
           qt.service_date, qt.sequence_number, qt.token_code, qt.customer_name,
           qt.source, qt.status, qt.priority_level, qt.queue_order_key,
           qt.travel_time_buffer_minutes, qt.missed_turn_count,
           qt.estimated_return_window_start, qt.estimated_return_window_end,
           qt.recommended_return_prompt_at, qt.last_prediction_updated_at,
           qt.arrival_verified_at, qt.called_at, qt.service_started_at,
           qt.completed_at, qt.cancelled_at, qt.created_at, qt.updated_at,
           e.name AS establishment_name, e.category AS establishment_category,
           e.timezone AS establishment_timezone,
           d.name AS department_name, s.name AS service_name,
           rq.label AS registration_qr_label,
           sc.label AS counter_label
    FROM queue_tokens qt
    JOIN establishments e ON e.id = qt.establishment_id
    JOIN services s ON s.id = qt.service_id
    JOIN departments d ON d.id = s.department_id
    LEFT JOIN qr_codes rq ON rq.id = qt.registration_qr_id
    LEFT JOIN service_counters sc ON sc.id = qt.assigned_counter_id
  `;

  return {
    async nextDailySequence(serviceId, serviceDate) {
      const row = await db.get(
        `INSERT INTO daily_token_sequences (service_id, service_date, last_number)
         VALUES (?, ?, 1)
         ON CONFLICT (service_id, service_date)
         DO UPDATE SET last_number = last_number + 1
         RETURNING last_number`,
        [serviceId, serviceDate],
      );
      return Number(row.last_number);
    },
    async findByIdempotencyKey(idempotencyKey) {
      return db.get(`${tokenDetailSelect} WHERE qt.idempotency_key = ?`, [idempotencyKey]);
    },
    async findByTrackingToken(trackingToken) {
      return db.get(`${tokenDetailSelect} WHERE qt.tracking_token = ?`, [trackingToken]);
    },
    async countActiveWaiting(serviceId, serviceDate) {
      const row = await db.get(
        `SELECT COUNT(*) AS count FROM queue_tokens
         WHERE service_id = ?
           AND service_date = ?
           AND status IN ('WAITING', 'NOTIFIED', 'ARRIVED_VERIFIED', 'DELAYED', 'REQUEUED')`,
        [serviceId, serviceDate],
      );
      return Number(row?.count || 0);
    },
    async countWaitingAhead({ serviceId, serviceDate, priorityLevel, queueOrderKey }) {
      const rank = priorityLevel === 'EMERGENCY' ? 0 : priorityLevel === 'PRIORITY' ? 1 : 2;
      const row = await db.get(
        `SELECT COUNT(*) AS count FROM queue_tokens
         WHERE service_id = ?
           AND service_date = ?
           AND status IN ('WAITING', 'NOTIFIED', 'ARRIVED_VERIFIED', 'DELAYED', 'REQUEUED')
           AND (
             CASE priority_level WHEN 'EMERGENCY' THEN 0 WHEN 'PRIORITY' THEN 1 ELSE 2 END < ?
             OR (
               CASE priority_level WHEN 'EMERGENCY' THEN 0 WHEN 'PRIORITY' THEN 1 ELSE 2 END = ?
               AND queue_order_key < ?
             )
           )`,
        [serviceId, serviceDate, rank, rank, queueOrderKey],
      );
      return Number(row?.count || 0);
    },
    async getCurrentlyServingCodes(serviceId, serviceDate) {
      const rows = await db.all(
        `SELECT token_code FROM queue_tokens
         WHERE service_id = ?
           AND service_date = ?
           AND status IN ('IN_SERVICE', 'CALLED')
         ORDER BY called_at DESC, id DESC
         LIMIT 5`,
        [serviceId, serviceDate],
      );
      return rows.map((r) => r.token_code);
    },
    async insertToken(data) {
      const result = await db.run(
        `INSERT INTO queue_tokens (
           public_id, tracking_token, idempotency_key, establishment_id, service_id,
           registration_qr_id, service_date, sequence_number, token_code, customer_name,
           source, status, priority_level, queue_order_key, travel_time_buffer_minutes,
           estimated_return_window_start, estimated_return_window_end,
           initial_window_start, initial_window_end, recommended_return_prompt_at,
           last_prediction_updated_at, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'WAITING', 'NORMAL', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          data.publicId,
          data.trackingToken,
          data.idempotencyKey,
          data.establishmentId,
          data.serviceId,
          data.registrationQrId,
          data.serviceDate,
          data.sequenceNumber,
          data.tokenCode,
          data.customerName,
          data.source,
          data.queueOrderKey,
          data.travelTimeBufferMinutes,
          data.windowStart,
          data.windowEnd,
          data.windowStart,
          data.windowEnd,
          data.promptAt,
          data.now,
          data.now,
          data.now,
        ],
      );
      return Number(result.lastInsertRowid);
    },
    async insertHistory({ tokenId, fromStatus, toStatus, actorType, actorUserId = null, reason = null, metadata = null, now }) {
      await db.run(
        `INSERT INTO token_status_history (
           token_id, from_status, to_status, actor_type, actor_user_id, reason, metadata_json, created_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [tokenId, fromStatus, toStatus, actorType, actorUserId, reason, metadata ? JSON.stringify(metadata) : null, now],
      );
    },
    async insertNotification({ tokenId, type, title, message, now }) {
      await db.run(
        `INSERT INTO notifications (token_id, notification_type, title, message, channel, is_read, created_at)
         VALUES (?, ?, ?, ?, 'IN_APP', 0, ?)`,
        [tokenId, type, title, message, now],
      );
    },
    async listNotifications(tokenId) {
      const rows = await db.all(
        `SELECT id, notification_type, title, message, is_read, created_at
         FROM notifications
         WHERE token_id = ?
         ORDER BY created_at DESC, id DESC
         LIMIT 20`,
        [tokenId],
      );
      return rows.map((n) => ({ ...n, is_read: n.is_read === 1 }));
    },
    async markArrivalVerified({ tokenId, arrivalQrId, verifiedAt }) {
      await db.run(
        `UPDATE queue_tokens
         SET status = 'ARRIVED_VERIFIED',
             arrival_qr_id = ?,
             arrival_verified_at = ?,
             updated_at = ?
         WHERE id = ?`,
        [arrivalQrId, verifiedAt, verifiedAt, tokenId],
      );
    },
  };
}
