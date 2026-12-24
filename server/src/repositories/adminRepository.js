export function createAdminRepository(db) {
  const getEstablishmentStmt = db.prepare(`
    SELECT e.id, e.public_id, e.name, e.category, e.address, e.timezone, e.is_active, e.created_at, e.updated_at,
           (SELECT COUNT(*) FROM departments d WHERE d.establishment_id = e.id AND d.is_active = 1) AS departments_count,
           (SELECT COUNT(*) FROM services s JOIN departments d ON d.id = s.department_id WHERE d.establishment_id = e.id AND d.is_active = 1 AND s.is_active = 1) AS services_count,
           (SELECT COUNT(*) FROM service_counters sc JOIN services s ON s.id = sc.service_id JOIN departments d ON d.id = s.department_id WHERE d.establishment_id = e.id AND sc.is_active = 1) AS counters_count
    FROM establishments e
    WHERE e.id = ?
  `);

  const updateEstablishmentStmt = db.prepare(`
    UPDATE establishments
    SET name = ?, category = ?, address = ?, timezone = ?, updated_at = ?
    WHERE id = ?
  `);

  const listDepartmentsStmt = db.prepare(`
    SELECT id, establishment_id, name, description, sort_order, is_active, created_at, updated_at
    FROM departments
    WHERE establishment_id = ?
    ORDER BY sort_order ASC, name ASC
  `);
  const insertDepartmentStmt = db.prepare(`
    INSERT INTO departments (establishment_id, name, description, sort_order, is_active, created_at, updated_at)
    VALUES (?, ?, ?, ?, 1, ?, ?)
  `);
  const findDepartmentStmt = db.prepare('SELECT * FROM departments WHERE id = ? AND establishment_id = ?');
  const updateDepartmentStmt = db.prepare(`
    UPDATE departments SET name = ?, description = ?, sort_order = ?, is_active = ?, updated_at = ?
    WHERE id = ? AND establishment_id = ?
  `);

  const listServicesStmt = db.prepare(`
    SELECT s.id, s.department_id, d.name AS department_name, s.name, s.token_prefix,
           s.description, s.default_service_minutes, s.current_delay_minutes,
           s.delay_reason, s.is_accepting_tokens, s.is_active, s.created_at, s.updated_at
    FROM services s
    JOIN departments d ON d.id = s.department_id
    WHERE d.establishment_id = ?
    ORDER BY d.sort_order ASC, d.name ASC, s.name ASC
  `);
  const insertServiceStmt = db.prepare(`
    INSERT INTO services (
      department_id, name, token_prefix, description, default_service_minutes,
      is_accepting_tokens, is_active, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)
  `);
  const findServiceStmt = db.prepare(`
    SELECT s.*, d.establishment_id FROM services s
    JOIN departments d ON d.id = s.department_id
    WHERE s.id = ? AND d.establishment_id = ?
  `);
  const updateServiceStmt = db.prepare(`
    UPDATE services
    SET name = ?, token_prefix = ?, description = ?, default_service_minutes = ?,
        is_accepting_tokens = ?, is_active = ?, updated_at = ?
    WHERE id = ?
  `);

  const listCountersStmt = db.prepare(`
    SELECT sc.id, sc.service_id, s.name AS service_name, sc.assigned_user_id,
           u.full_name AS assigned_user_name, sc.label, sc.status, sc.is_active, sc.updated_at
    FROM service_counters sc
    JOIN services s ON s.id = sc.service_id
    JOIN departments d ON d.id = s.department_id
    LEFT JOIN users u ON u.id = sc.assigned_user_id
    WHERE d.establishment_id = ?
    ORDER BY s.name ASC, sc.label ASC
  `);
  const insertCounterStmt = db.prepare(`
    INSERT INTO service_counters (service_id, assigned_user_id, label, status, is_active, updated_at)
    VALUES (?, ?, ?, 'CLOSED', 1, ?)
  `);
  const findCounterStmt = db.prepare(`
    SELECT sc.*, d.establishment_id FROM service_counters sc
    JOIN services s ON s.id = sc.service_id
    JOIN departments d ON d.id = s.department_id
    WHERE sc.id = ? AND d.establishment_id = ?
  `);
  const updateCounterStmt = db.prepare(`
    UPDATE service_counters SET label = ?, status = ?, assigned_user_id = ?, is_active = ?, updated_at = ?
    WHERE id = ?
  `);

  const listStaffStmt = db.prepare(`
    SELECT public_id, establishment_id, full_name, email, role, is_active, last_login_at, created_at, updated_at
    FROM users
    WHERE establishment_id = ?
    ORDER BY role ASC, full_name ASC
  `);
  const findStaffByPublicIdStmt = db.prepare(`
    SELECT id, public_id, establishment_id, full_name, email, role, is_active
    FROM users WHERE public_id = ? AND establishment_id = ?
  `);
  const findStaffByIdStmt = db.prepare(`
    SELECT id, public_id, establishment_id, full_name, email, role, is_active
    FROM users WHERE id = ? AND establishment_id = ?
  `);
  const updateStaffStmt = db.prepare(`
    UPDATE users SET full_name = ?, role = ?, is_active = ?, updated_at = ?
    WHERE id = ? AND establishment_id = ?
  `);

  const upsertSettingsDefaultStmt = db.prepare(`
    INSERT INTO queue_settings (
      establishment_id, service_id, min_window_spread_minutes, max_window_spread_minutes,
      rolling_sample_size, default_travel_buffer_minutes, max_travel_buffer_minutes,
      delay_alert_threshold_minutes, return_alert_lead_minutes, grace_period_minutes,
      missed_turn_policy, requeue_offset_positions, max_missed_turns,
      prefer_verified_on_call, updated_at
    ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (establishment_id, COALESCE(service_id, 0)) DO UPDATE SET
      min_window_spread_minutes = excluded.min_window_spread_minutes,
      max_window_spread_minutes = excluded.max_window_spread_minutes,
      rolling_sample_size = excluded.rolling_sample_size,
      default_travel_buffer_minutes = excluded.default_travel_buffer_minutes,
      max_travel_buffer_minutes = excluded.max_travel_buffer_minutes,
      delay_alert_threshold_minutes = excluded.delay_alert_threshold_minutes,
      return_alert_lead_minutes = excluded.return_alert_lead_minutes,
      grace_period_minutes = excluded.grace_period_minutes,
      missed_turn_policy = excluded.missed_turn_policy,
      requeue_offset_positions = excluded.requeue_offset_positions,
      max_missed_turns = excluded.max_missed_turns,
      prefer_verified_on_call = excluded.prefer_verified_on_call,
      updated_at = excluded.updated_at
  `);

  const summaryAnalyticsStmt = db.prepare(`
    SELECT
      COUNT(*) AS total_issued,
      SUM(CASE WHEN status = 'COMPLETED' THEN 1 ELSE 0 END) AS completed_count,
      SUM(CASE WHEN status = 'CANCELLED' THEN 1 ELSE 0 END) AS cancelled_count,
      SUM(CASE WHEN status IN ('ABSENT', 'MISSED') THEN 1 ELSE 0 END) AS absent_missed_count,
      SUM(CASE WHEN arrival_verified_at IS NOT NULL AND called_at IS NOT NULL AND arrival_verified_at <= called_at THEN 1 ELSE 0 END) AS verified_before_call_count,
      SUM(CASE WHEN called_at IS NOT NULL THEN 1 ELSE 0 END) AS called_total_count,
      SUM(CASE WHEN status = 'COMPLETED' AND initial_window_start IS NOT NULL AND initial_window_end IS NOT NULL THEN 1 ELSE 0 END) AS accuracy_sample_count,
      SUM(CASE WHEN status = 'COMPLETED' AND initial_window_start IS NOT NULL AND initial_window_end IS NOT NULL AND COALESCE(called_at, service_started_at, completed_at) BETWEEN initial_window_start AND initial_window_end THEN 1 ELSE 0 END) AS accuracy_hit_count
    FROM queue_tokens
    WHERE establishment_id = ?
      AND service_date >= ?
      AND service_date <= ?
  `);

  const avgDurationStmt = db.prepare(`
    SELECT AVG(sds.duration_seconds) AS avg_seconds, COUNT(*) AS sample_count
    FROM service_duration_samples sds
    JOIN services s ON s.id = sds.service_id
    JOIN departments d ON d.id = s.department_id
    WHERE d.establishment_id = ?
      AND sds.is_outlier = 0
      AND substr(sds.recorded_at, 1, 10) >= ?
      AND substr(sds.recorded_at, 1, 10) <= ?
  `);

  const priorityCountStmt = db.prepare(`
    SELECT COUNT(*) AS count
    FROM priority_audit_logs pal
    JOIN queue_tokens qt ON qt.id = pal.token_id
    WHERE qt.establishment_id = ?
      AND substr(pal.created_at, 1, 10) >= ?
      AND substr(pal.created_at, 1, 10) <= ?
  `);

  const peakHoursStmt = db.prepare(`
    SELECT substr(created_at, 12, 2) AS hour_utc, COUNT(*) AS token_count
    FROM queue_tokens
    WHERE establishment_id = ?
      AND service_date >= ?
      AND service_date <= ?
    GROUP BY hour_utc
    ORDER BY hour_utc ASC
  `);

  const priorityAuditStmt = db.prepare(`
    SELECT pal.id, qt.token_code, pal.previous_priority, pal.new_priority,
           pal.reason_category, pal.reason_note, pal.created_at,
           u.full_name AS changed_by_name
    FROM priority_audit_logs pal
    JOIN queue_tokens qt ON qt.id = pal.token_id
    JOIN users u ON u.id = pal.changed_by_user_id
    WHERE qt.establishment_id = ?
    ORDER BY pal.created_at DESC, pal.id DESC
    LIMIT ?
  `);

  return {
    getEstablishment(id) {
      return getEstablishmentStmt.get(id) || null;
    },
    updateEstablishment({ id, name, category, address, timezone, now }) {
      updateEstablishmentStmt.run(name, category, address, timezone, now, id);
      return getEstablishmentStmt.get(id);
    },
    listDepartments(establishmentId) {
      return listDepartmentsStmt.all(establishmentId);
    },
    findDepartment(id, establishmentId) {
      return findDepartmentStmt.get(id, establishmentId) || null;
    },
    createDepartment({ establishmentId, name, description, sortOrder, now }) {
      const res = insertDepartmentStmt.run(establishmentId, name, description, sortOrder, now, now);
      return findDepartmentStmt.get(Number(res.lastInsertRowid), establishmentId);
    },
    updateDepartment({ id, establishmentId, name, description, sortOrder, isActive, now }) {
      updateDepartmentStmt.run(name, description, sortOrder, isActive ? 1 : 0, now, id, establishmentId);
      return findDepartmentStmt.get(id, establishmentId);
    },
    listServices(establishmentId) {
      return listServicesStmt.all(establishmentId);
    },
    findService(id, establishmentId) {
      return findServiceStmt.get(id, establishmentId) || null;
    },
    createService({ departmentId, establishmentId, name, tokenPrefix, description, defaultMinutes, accepting, now }) {
      const res = insertServiceStmt.run(departmentId, name, tokenPrefix, description, defaultMinutes, accepting ? 1 : 0, now, now);
      return findServiceStmt.get(Number(res.lastInsertRowid), establishmentId);
    },
    updateService({ id, establishmentId, name, tokenPrefix, description, defaultMinutes, accepting, isActive, now }) {
      updateServiceStmt.run(name, tokenPrefix, description, defaultMinutes, accepting ? 1 : 0, isActive ? 1 : 0, now, id);
      return findServiceStmt.get(id, establishmentId);
    },
    listCounters(establishmentId) {
      return listCountersStmt.all(establishmentId);
    },
    findCounter(id, establishmentId) {
      return findCounterStmt.get(id, establishmentId) || null;
    },
    createCounter({ serviceId, establishmentId, assignedUserId, label, now }) {
      const res = insertCounterStmt.run(serviceId, assignedUserId, label, now);
      return findCounterStmt.get(Number(res.lastInsertRowid), establishmentId);
    },
    updateCounter({ id, establishmentId, label, status, assignedUserId, isActive, now }) {
      updateCounterStmt.run(label, status, assignedUserId, isActive ? 1 : 0, now, id);
      return findCounterStmt.get(id, establishmentId);
    },
    listStaff(establishmentId) {
      return listStaffStmt.all(establishmentId);
    },
    findStaffByPublicId(publicId, establishmentId) {
      return findStaffByPublicIdStmt.get(publicId, establishmentId) || null;
    },
    updateStaff({ id, establishmentId, fullName, role, isActive, now }) {
      updateStaffStmt.run(fullName, role, isActive ? 1 : 0, now, id, establishmentId);
      return findStaffByIdStmt.get(id, establishmentId) || null;
    },
    upsertDefaultSettings(establishmentId, s, now) {
      upsertSettingsDefaultStmt.run(
        establishmentId,
        s.min_window_spread_minutes,
        s.max_window_spread_minutes,
        s.rolling_sample_size,
        s.default_travel_buffer_minutes,
        s.max_travel_buffer_minutes,
        s.delay_alert_threshold_minutes,
        s.return_alert_lead_minutes,
        s.grace_period_minutes,
        s.missed_turn_policy,
        s.requeue_offset_positions,
        s.max_missed_turns,
        s.prefer_verified_on_call ? 1 : 0,
        now,
      );
    },
    getSummaryAnalytics({ establishmentId, fromDate, toDate }) {
      const base = summaryAnalyticsStmt.get(establishmentId, fromDate, toDate) || {};
      const dur = avgDurationStmt.get(establishmentId, fromDate, toDate) || {};
      const prio = priorityCountStmt.get(establishmentId, fromDate, toDate) || {};
      return { base, dur, prio };
    },
    getPeakHours({ establishmentId, fromDate, toDate }) {
      return peakHoursStmt.all(establishmentId, fromDate, toDate);
    },
    getPriorityAudit({ establishmentId, limit = 50 }) {
      return priorityAuditStmt.all(establishmentId, Math.min(200, Math.max(1, limit)));
    },
  };
}
