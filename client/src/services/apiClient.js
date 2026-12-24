/**
 * Thin wrapper around the QueueLess Express REST API.
 * Never swallows server errors or fakes offline responses.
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
  getRegistrationQr(qrToken) {
    return request(`/api/v1/public/qr/${encodeURIComponent(qrToken)}`);
  },
  registerToken(payload) {
    return request('/api/v1/public/tokens', {
      method: 'POST',
      body: payload,
    });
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
};
