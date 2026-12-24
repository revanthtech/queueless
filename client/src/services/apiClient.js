/**
 * Thin wrapper around the QueueLess Express REST API.
 * Always sends HttpOnly session cookies via `credentials: 'include'`.
 */
const API_BASE = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(status, code, message, details = undefined) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request(path, options = {}) {
  const url = `${API_BASE}${path}`;
  const headers = { ...(options.headers || {}) };
  if (options.body !== undefined && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  let response;
  try {
    response = await fetch(url, {
      ...options,
      headers,
      credentials: 'include',
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  } catch {
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      'Unable to reach the QueueLess server right now. Please check your connection and try again.',
    );
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const err = payload?.error || {};
    throw new ApiError(
      response.status,
      err.code || 'REQUEST_FAILED',
      err.message || 'Something went wrong. Please try again.',
      err.details,
    );
  }

  return payload;
}

export const apiClient = {
  // Public / Customer
  getRegistrationQr(qrToken) {
    return request(`/api/v1/public/qr/${encodeURIComponent(qrToken)}`);
  },
  registerToken(payload) {
    return request('/api/v1/public/tokens', { method: 'POST', body: payload });
  },
  getCustomerToken(trackingToken) {
    return request(`/api/v1/public/tokens/${encodeURIComponent(trackingToken)}`);
  },
  updateTokenPreferences(trackingToken, travelTimeBufferMinutes) {
    return request(`/api/v1/public/tokens/${encodeURIComponent(trackingToken)}/preferences`, {
      method: 'PATCH',
      body: { travel_time_buffer_minutes: travelTimeBufferMinutes },
    });
  },
  verifyArrival(trackingToken, qrToken) {
    return request(`/api/v1/public/tokens/${encodeURIComponent(trackingToken)}/verify-arrival`, {
      method: 'POST',
      body: { qr_token: qrToken },
    });
  },

  // Auth
  login(email, password) {
    return request('/api/v1/auth/login', { method: 'POST', body: { email, password } });
  },
  logout() {
    return request('/api/v1/auth/logout', { method: 'POST' });
  },
  getMe() {
    return request('/api/v1/auth/me');
  },

  // Staff operations
  getStaffServices() {
    return request('/api/v1/staff/services');
  },
  getStaffQueue(serviceId) {
    return request(`/api/v1/staff/services/${serviceId}/queue`);
  },
  updateCounterStatus(counterId, status) {
    return request(`/api/v1/staff/counters/${counterId}/status`, {
      method: 'PATCH',
      body: { status },
    });
  },
  createWalkIn(serviceId, payload) {
    return request(`/api/v1/staff/services/${serviceId}/tokens/walk-in`, {
      method: 'POST',
      body: payload,
    });
  },
  callNext(serviceId, counterId) {
    return request(`/api/v1/staff/services/${serviceId}/call-next`, {
      method: 'POST',
      body: counterId ? { counter_id: counterId } : {},
    });
  },
  postServiceDelay(serviceId, payload) {
    return request(`/api/v1/staff/services/${serviceId}/delay`, {
      method: 'POST',
      body: payload,
    });
  },
  manualVerifyArrival(publicId, reason) {
    return request(`/api/v1/staff/tokens/${encodeURIComponent(publicId)}/verify-arrival`, {
      method: 'POST',
      body: { reason },
    });
  },
  callSpecific(publicId, counterId) {
    return request(`/api/v1/staff/tokens/${encodeURIComponent(publicId)}/call`, {
      method: 'POST',
      body: counterId ? { counter_id: counterId } : {},
    });
  },
  startService(publicId) {
    return request(`/api/v1/staff/tokens/${encodeURIComponent(publicId)}/start-service`, { method: 'POST' });
  },
  completeService(publicId) {
    return request(`/api/v1/staff/tokens/${encodeURIComponent(publicId)}/complete`, { method: 'POST' });
  },
  markAbsent(publicId, reason) {
    return request(`/api/v1/staff/tokens/${encodeURIComponent(publicId)}/mark-absent`, {
      method: 'POST',
      body: reason ? { reason } : {},
    });
  },
  requeueToken(publicId) {
    return request(`/api/v1/staff/tokens/${encodeURIComponent(publicId)}/requeue`, { method: 'POST' });
  },
  markMissed(publicId, reason) {
    return request(`/api/v1/staff/tokens/${encodeURIComponent(publicId)}/mark-missed`, {
      method: 'POST',
      body: reason ? { reason } : {},
    });
  },
  cancelTokenStaff(publicId, reason) {
    return request(`/api/v1/staff/tokens/${encodeURIComponent(publicId)}/cancel`, {
      method: 'POST',
      body: { reason },
    });
  },
  updateTokenPriority(publicId, payload) {
    return request(`/api/v1/staff/tokens/${encodeURIComponent(publicId)}/priority`, {
      method: 'PATCH',
      body: payload,
    });
  },

  // Admin
  getAdminEstablishment() {
    return request('/api/v1/admin/establishment');
  },
  updateAdminEstablishment(payload) {
    return request('/api/v1/admin/establishment', { method: 'PATCH', body: payload });
  },
  getAdminDepartments() {
    return request('/api/v1/admin/departments');
  },
  createAdminDepartment(payload) {
    return request('/api/v1/admin/departments', { method: 'POST', body: payload });
  },
  updateAdminDepartment(id, payload) {
    return request(`/api/v1/admin/departments/${id}`, { method: 'PATCH', body: payload });
  },
  getAdminServices() {
    return request('/api/v1/admin/services');
  },
  createAdminService(departmentId, payload) {
    return request(`/api/v1/admin/departments/${departmentId}/services`, { method: 'POST', body: payload });
  },
  updateAdminService(id, payload) {
    return request(`/api/v1/admin/services/${id}`, { method: 'PATCH', body: payload });
  },
  getAdminCounters() {
    return request('/api/v1/admin/counters');
  },
  createAdminCounter(serviceId, payload) {
    return request(`/api/v1/admin/services/${serviceId}/counters`, { method: 'POST', body: payload });
  },
  updateAdminCounter(id, payload) {
    return request(`/api/v1/admin/counters/${id}`, { method: 'PATCH', body: payload });
  },
  getAdminStaff() {
    return request('/api/v1/admin/staff');
  },
  createAdminStaff(payload) {
    return request('/api/v1/admin/staff', { method: 'POST', body: payload });
  },
  updateAdminStaff(publicId, payload) {
    return request(`/api/v1/admin/staff/${encodeURIComponent(publicId)}`, { method: 'PATCH', body: payload });
  },
  getAdminSettings() {
    return request('/api/v1/admin/settings');
  },
  updateAdminSettings(payload) {
    return request('/api/v1/admin/settings', { method: 'PUT', body: payload });
  },
  getAdminQrCodes(includeImages = true) {
    return request(`/api/v1/admin/qr-codes?include_images=${includeImages ? 'true' : 'false'}&format=svg`);
  },
  createAdminQrCode(payload) {
    return request('/api/v1/admin/qr-codes', { method: 'POST', body: { ...payload, format: 'svg' } });
  },
  rotateAdminQrCode(id) {
    return request(`/api/v1/admin/qr-codes/${id}/rotate`, { method: 'POST', body: { format: 'svg' } });
  },
  revokeAdminQrCode(id) {
    return request(`/api/v1/admin/qr-codes/${id}/revoke`, { method: 'PATCH' });
  },
  getAdminAnalyticsSummary(params = '') {
    return request(`/api/v1/admin/analytics/summary${params ? `?${params}` : ''}`);
  },
  getAdminPeakHours(params = '') {
    return request(`/api/v1/admin/analytics/peak-hours${params ? `?${params}` : ''}`);
  },
  getAdminPriorityAudit() {
    return request('/api/v1/admin/analytics/priority-audit');
  },
};
