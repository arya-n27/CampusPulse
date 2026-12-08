import { apiRequest } from './api.js';

export async function fetchCheckInEvents(idToken) {
  const data = await apiRequest('/api/check-in/events', {
    method: 'GET',
    token: idToken,
  });
  return data.events || [];
}

export async function verifyCheckInToken({ eventId, token }, idToken) {
  return apiRequest('/api/check-in/verify', {
    method: 'POST',
    token: idToken,
    body: JSON.stringify({ eventId, token }),
  });
}

export async function fetchEventCheckInStats(eventId, idToken) {
  return apiRequest(`/api/check-in/events/${eventId}/stats`, {
    method: 'GET',
    token: idToken,
  });
}

export async function assignEventVolunteer(eventId, email, idToken) {
  const data = await apiRequest(`/api/events/${eventId}/volunteers`, {
    method: 'POST',
    token: idToken,
    body: JSON.stringify({ email }),
  });
  return data.event;
}

export async function removeEventVolunteer(eventId, volunteerUid, idToken) {
  const data = await apiRequest(
    `/api/events/${eventId}/volunteers/${volunteerUid}`,
    {
      method: 'DELETE',
      token: idToken,
    }
  );
  return data.event;
}
