import { apiRequest } from './api.js';

export async function checkRegistrationConflicts(payload, idToken) {
  return apiRequest('/api/registrations/check-conflicts', {
    method: 'POST',
    token: idToken,
    body: JSON.stringify(payload),
  });
}

export async function createRegistration(payload, idToken) {
  const data = await apiRequest('/api/registrations', {
    method: 'POST',
    token: idToken,
    body: JSON.stringify(payload),
  });
  return data.registration;
}

export async function fetchMyRegistrations(idToken) {
  const data = await apiRequest('/api/registrations/my', {
    method: 'GET',
    token: idToken,
  });
  return data.registrations || [];
}

export async function fetchEventRegistrations(eventId, idToken) {
  return apiRequest(`/api/registrations/event/${eventId}`, {
    method: 'GET',
    token: idToken,
  });
}

export async function fetchRegistrationById(registrationId, idToken) {
  const data = await apiRequest(`/api/registrations/${registrationId}`, {
    method: 'GET',
    token: idToken,
  });
  return data.registration;
}

export async function cancelRegistration(registrationId, idToken) {
  const data = await apiRequest(`/api/registrations/${registrationId}`, {
    method: 'DELETE',
    token: idToken,
  });
  return data.registration;
}
