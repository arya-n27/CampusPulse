import { API_BASE_URL, apiRequest } from './api.js';

function buildQuery(filters = {}) {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (
      value !== undefined &&
      value !== null &&
      String(value).trim() !== '' &&
      String(value).trim() !== 'all'
    ) {
      params.set(key, String(value).trim());
    }
  });
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export function fetchOrganizerDashboard(filters = {}, idToken) {
  return apiRequest(`/api/organizer/dashboard${buildQuery(filters)}`, {
    method: 'GET',
    token: idToken,
  });
}

export function fetchOrganizerEventsOverview(filters = {}, idToken) {
  return apiRequest(`/api/organizer/events${buildQuery(filters)}`, {
    method: 'GET',
    token: idToken,
  });
}

export function fetchRegistrationAnalytics(filters = {}, idToken) {
  return apiRequest(
    `/api/organizer/analytics/registrations${buildQuery(filters)}`,
    {
      method: 'GET',
      token: idToken,
    }
  );
}

export function fetchAttendanceAnalytics(filters = {}, idToken) {
  return apiRequest(
    `/api/organizer/analytics/attendance${buildQuery(filters)}`,
    {
      method: 'GET',
      token: idToken,
    }
  );
}

function extractFilenameFromHeader(headerValue, fallbackFilename) {
  if (!headerValue) return fallbackFilename;
  const match = /filename="?([^";]+)"?/i.exec(headerValue);
  return match?.[1] || fallbackFilename;
}

async function downloadCsvEndpoint(endpoint, filters, idToken, fallbackFilename) {
  const url = `${API_BASE_URL}${endpoint}${buildQuery(filters)}`;
  let response;
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    });
  } catch {
    throw new Error(
      `Unable to reach the CampusPulse API at ${API_BASE_URL} for CSV export.`
    );
  }

  if (!response.ok) {
    const errJson = await response.json().catch(() => null);
    throw new Error(
      errJson?.message || `CSV export failed with status ${response.status}.`
    );
  }

  const blob = await response.blob();
  const filename = extractFilenameFromHeader(
    response.headers.get('content-disposition'),
    fallbackFilename
  );

  const objectUrl = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(objectUrl);

  return filename;
}

export function downloadRegistrationsCsv(filters = {}, idToken) {
  return downloadCsvEndpoint(
    '/api/organizer/export/registrations',
    filters,
    idToken,
    `campuspulse-registrations-${new Date().toISOString().slice(0, 10)}.csv`
  );
}

export function downloadAttendanceCsv(filters = {}, idToken) {
  return downloadCsvEndpoint(
    '/api/organizer/export/attendance',
    filters,
    idToken,
    `campuspulse-attendance-${new Date().toISOString().slice(0, 10)}.csv`
  );
}
