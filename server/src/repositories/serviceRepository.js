export function createServiceRepository(db) {
  const findSettingsOverrideStmt = db.prepare(`
    SELECT * FROM queue_settings WHERE establishment_id = ? AND service_id = ?
  `);
  const findSettingsDefaultStmt = db.prepare(`
    SELECT * FROM queue_settings WHERE establishment_id = ? AND service_id IS NULL
  `);

  const listActiveByEstablishmentStmt = db.prepare(`
    SELECT s.id AS service_id,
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
    ORDER BY d.sort_order ASC, d.name ASC, s.name ASC
  `);

  const findServiceWithScopeStmt = db.prepare(`
    SELECT s.id, s.department_id, s.name, s.token_prefix, s.default_service_minutes,
           s.current_delay_minutes, s.delay_reason, s.is_accepting_tokens, s.is_active,
           d.establishment_id, d.name AS department_name, d.is_active AS department_is_active,
           e.name AS establishment_name, e.timezone, e.is_active AS establishment_is_active
    FROM services s
    JOIN departments d ON d.id = s.department_id
    JOIN establishments e ON e.id = d.establishment_id
    WHERE s.id = ?
  `);

  const countActiveCountersStmt = db.prepare(`
    SELECT COUNT(*) AS count FROM service_counters
    WHERE service_id = ? AND is_active = 1 AND status = 'ACTIVE'
  `);

  const findDepartmentScopedStmt = db.prepare(`
    SELECT id, establishment_id, is_active FROM departments WHERE id = ? AND establishment_id = ?
  `);

  return {
    getEffectiveSettings(establishmentId, serviceId = null) {
      if (serviceId) {
        const override = findSettingsOverrideStmt.get(establishmentId, serviceId);
        if (override) return override;
      }
      return (
        findSettingsDefaultStmt.get(establishmentId) || {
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
        }
      );
    },
    listActiveByEstablishment(establishmentId, serviceDate) {
      return listActiveByEstablishmentStmt.all(serviceDate, establishmentId);
    },
    findWithScopeById(serviceId) {
      return findServiceWithScopeStmt.get(serviceId) || null;
    },
    countActiveCounters(serviceId) {
      return countActiveCountersStmt.get(serviceId)?.count || 0;
    },
    findDepartmentInEstablishment(departmentId, establishmentId) {
      return findDepartmentScopedStmt.get(departmentId, establishmentId) || null;
    },
  };
}
