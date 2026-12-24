export function createServiceRepository(db) {
  const DEFAULT_SETTINGS = {
    min_window_spread_minutes: 10,
    max_window_spread_minutes: 30,
    rolling_sample_size: 20,
    default_travel_buffer_minutes: 10,
    max_travel_buffer_minutes: 60,
    delay_alert_threshold_minutes: 10,
    return_alert_lead_minutes: 10,
    grace_period_minutes: 10,
    missed_turn_policy: 'REQUEUE_OFFSET',
    requeue_offset_positions: 3,
    max_missed_turns: 2,
    prefer_verified_on_call: 1,
  };

  return {
    async getEffectiveSettings(establishmentId, serviceId = null) {
      if (serviceId) {
        const override = await db.get(
          'SELECT * FROM queue_settings WHERE establishment_id = ? AND service_id = ?',
          [establishmentId, serviceId],
        );
        if (override) return override;
      }
      return (
        (await db.get(
          'SELECT * FROM queue_settings WHERE establishment_id = ? AND service_id IS NULL',
          [establishmentId],
        )) || { ...DEFAULT_SETTINGS }
      );
    },
    async listActiveByEstablishment(establishmentId, serviceDate) {
      return db.all(
        `SELECT s.id AS service_id,
                s.department_id,
                d.name AS department_name,
                d.description AS department_description,
                d.sort_order AS department_sort_order,
                s.name AS service_name,
                s.token_prefix,
                s.description AS service_description,
                s.default_service_minutes,
                s.current_delay_minutes,
                s.delay_reason,
                s.is_accepting_tokens,
                (
                  SELECT COUNT(*) FROM service_counters sc
                  WHERE sc.service_id = s.id AND sc.is_active = 1 AND sc.status = 'ACTIVE'
                ) AS active_counters,
                (
                  SELECT COUNT(*) FROM queue_tokens qt
                  WHERE qt.service_id = s.id
                    AND qt.service_date = ?
                    AND qt.status IN ('WAITING', 'NOTIFIED', 'ARRIVED_VERIFIED', 'DELAYED', 'REQUEUED')
                ) AS waiting_count
         FROM services s
         JOIN departments d ON d.id = s.department_id
         WHERE d.establishment_id = ?
           AND d.is_active = 1
           AND s.is_active = 1
         ORDER BY d.sort_order ASC, d.name ASC, s.name ASC`,
        [serviceDate, establishmentId],
      );
    },
    async findWithScopeById(serviceId) {
      return db.get(
        `SELECT s.id, s.department_id, s.name, s.token_prefix, s.default_service_minutes,
                s.current_delay_minutes, s.delay_reason, s.is_accepting_tokens, s.is_active,
                d.establishment_id, d.name AS department_name, d.is_active AS department_is_active,
                e.name AS establishment_name, e.timezone, e.is_active AS establishment_is_active
         FROM services s
         JOIN departments d ON d.id = s.department_id
         JOIN establishments e ON e.id = d.establishment_id
         WHERE s.id = ?`,
        [serviceId],
      );
    },
    async countActiveCounters(serviceId) {
      const row = await db.get(
        `SELECT COUNT(*) AS count FROM service_counters
         WHERE service_id = ? AND is_active = 1 AND status = 'ACTIVE'`,
        [serviceId],
      );
      return Number(row?.count || 0);
    },
    async findDepartmentInEstablishment(departmentId, establishmentId) {
      return db.get(
        'SELECT id, establishment_id, is_active FROM departments WHERE id = ? AND establishment_id = ?',
        [departmentId, establishmentId],
      );
    },
  };
}
