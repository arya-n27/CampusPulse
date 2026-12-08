import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { apiRequest } from './api.js';
import { db } from './firebase.js';
import { EVENT_STATUSES, normalizeEventDoc } from '../utils/eventHelpers.js';

function buildQueryString(filters = {}) {
  const params = new URLSearchParams();
  Object.entries(filters).forEach(([key, value]) => {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      params.set(key, String(value).trim());
    }
  });
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export async function fetchPublishedEvents(filters = {}, idToken = null) {
  const qs = buildQueryString(filters);
  const data = await apiRequest(`/api/events${qs}`, {
    method: 'GET',
    ...(idToken ? { token: idToken } : {}),
  });
  return data.events || [];
}

export async function fetchEventById(eventId, idToken = null) {
  const data = await apiRequest(`/api/events/${eventId}`, {
    method: 'GET',
    ...(idToken ? { token: idToken } : {}),
  });
  return data.event;
}

export async function fetchOrganizerEvents(filters = {}, idToken) {
  const qs = buildQueryString(filters);
  const data = await apiRequest(`/api/events/organizer/my-events${qs}`, {
    method: 'GET',
    token: idToken,
  });
  return data.events || [];
}

export async function createEvent(payload, idToken) {
  const data = await apiRequest('/api/events', {
    method: 'POST',
    token: idToken,
    body: JSON.stringify(payload),
  });
  return data.event;
}

export async function updateEvent(eventId, payload, idToken) {
  const data = await apiRequest(`/api/events/${eventId}`, {
    method: 'PUT',
    token: idToken,
    body: JSON.stringify(payload),
  });
  return data.event;
}

export async function publishEvent(eventId, idToken) {
  const data = await apiRequest(`/api/events/${eventId}/publish`, {
    method: 'PATCH',
    token: idToken,
  });
  return data.event;
}

export async function cancelEvent(eventId, idToken) {
  const data = await apiRequest(`/api/events/${eventId}/cancel`, {
    method: 'PATCH',
    token: idToken,
  });
  return data.event;
}

/**
 * Subscribe to real-time updates for published Events in Cloud Firestore.
 * Keeps seat counters synchronized across student cards.
 */
export function subscribeToPublishedEvents(onData, onError) {
  if (!db) {
    return () => {};
  }

  const eventsQuery = query(
    collection(db, 'Events'),
    where('status', '==', EVENT_STATUSES.PUBLISHED)
  );

  return onSnapshot(
    eventsQuery,
    (snapshot) => {
      const list = snapshot.docs.map((d) => normalizeEventDoc(d.id, d.data()));
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
    }
  );
}

/**
 * Subscribe to real-time updates for an organizer's own Events.
 */
export function subscribeToOrganizerEvents(organizerId, onData, onError) {
  if (!db || !organizerId) {
    return () => {};
  }

  const eventsQuery = query(
    collection(db, 'Events'),
    where('organizerId', '==', organizerId)
  );

  return onSnapshot(
    eventsQuery,
    (snapshot) => {
      const list = snapshot.docs.map((d) => normalizeEventDoc(d.id, d.data()));
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
    }
  );
}

/**
 * Subscribe to real-time updates for a single Event document (including seat counts).
 */
export function subscribeToEventById(eventId, onData, onError) {
  if (!db || !eventId) {
    return () => {};
  }

  const eventRef = doc(db, 'Events', eventId);

  return onSnapshot(
    eventRef,
    (snapshot) => {
      if (!snapshot.exists()) {
        onData(null);
        return;
      }
      onData(normalizeEventDoc(snapshot.id, snapshot.data()));
    },
    (error) => {
      if (onError) onError(error);
    }
  );
}
