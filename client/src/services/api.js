const rawBaseUrl = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000';
export const API_BASE_URL = rawBaseUrl.replace(/\/+$/, '');

/**
 * Reusable JSON HTTP request helper built on fetch.
 * Supports optional Bearer token authorization via `options.token`.
 *
 * @param {string} endpoint - API path starting with '/' (e.g. '/api/health')
 * @param {RequestInit & { token?: string }} [options] - Optional fetch options
 * @returns {Promise<any>} Parsed JSON response payload
 */
export async function apiRequest(endpoint, options = {}) {
  const { token, headers: customHeaders, ...fetchOptions } = options;
  const path = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const url = `${API_BASE_URL}${path}`;

  const headers = {
    Accept: 'application/json',
    ...(fetchOptions.body ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...customHeaders,
  };

  let response;
  try {
    response = await fetch(url, {
      ...fetchOptions,
      headers,
    });
  } catch {
    throw new Error(
      `Unable to reach the CampusPulse API at ${API_BASE_URL}. Ensure the backend server is running.`
    );
  }

  const contentType = response.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const data = isJson ? await response.json().catch(() => null) : null;

  if (!response.ok) {
    const message =
      data?.message ||
      data?.error ||
      `Request failed with status ${response.status} (${response.statusText || 'Error'})`;
    const error = new Error(message);
    error.status = response.status;
    error.data = data;
    throw error;
  }

  return data;
}

/**
 * Check backend API health status.
 * @returns {Promise<{success: boolean, message: string, environment: string}>}
 */
export function checkBackendHealth() {
  return apiRequest('/api/health', { method: 'GET' });
}
