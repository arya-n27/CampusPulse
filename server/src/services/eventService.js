import { getAdminDb } from '../config/firebaseAdmin.js';
import {
  computeSeatMetrics,
  EVENT_STATUSES,
  HttpError,
  PARTICIPATION_MODES,
  VALID_EVENT_STATUSES,
  VALID_PARTICIPATION_MODES,
  validateEventInput,
} from '../utils/eventValidation.js';
import { ROLES, sanitizeUserProfile, USERS_COLLECTION } from './userService.js';

export const EVENTS_COLLECTION = 'Events';

function formatTimestamp(value) {
  if (!value) return null;
  if (typeof value.toDate === 'function') {
    return value.toDate().toISOString();
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  return value;
}

export function sanitizeEvent(data) {
  if (!data) return null;

  const { totalSeats, registeredCount, availableSeats } = computeSeatMetrics(
    data.totalSeats,
    data.registeredCount
  );

  return {
    eventId: data.eventId,
    title: data.title || '',
    description: data.description || '',
    category: data.category || 'Other',
    bannerImage: data.bannerImage || '',
    venue: data.venue || '',
    startDate: data.startDate || '',
    endDate: data.endDate || '',
    startTime: data.startTime || '',
    endTime: data.endTime || '',
    registrationDeadline: data.registrationDeadline || '',
    totalSeats,
    registeredCount,
    availableSeats,
    participationMode: VALID_PARTICIPATION_MODES.includes(data.participationMode)
      ? data.participationMode
      : PARTICIPATION_MODES.INDIVIDUAL,
    minTeamSize: Number.isInteger(Number(data.minTeamSize))
      ? Math.max(2, Number(data.minTeamSize))
      : 2,
    maxTeamSize: Number.isInteger(Number(data.maxTeamSize))
      ? Math.max(2, Number(data.maxTeamSize))
      : 4,
    organizerId: data.organizerId || '',
    organizerName: data.organizerName || 'Campus Organizer',
    assignedVolunteerIds: Array.isArray(data.assignedVolunteerIds)
      ? data.assignedVolunteerIds
      : [],
    assignedVolunteers: Array.isArray(data.assignedVolunteers)
      ? data.assignedVolunteers
      : [],
    status: VALID_EVENT_STATUSES.includes(data.status)
      ? data.status
      : EVENT_STATUSES.DRAFT,
    createdAt: formatTimestamp(data.createdAt),
    updatedAt: formatTimestamp(data.updatedAt),
  };
}

/**
 * Remove internal volunteer assignment details from public/student event responses.
 */
export function toPublicEventView(event) {
  if (!event) return null;
  const { assignedVolunteerIds, assignedVolunteers, ...publicFields } = event;
  return publicFields;
}

function sortByUpcomingDate(events) {
  return [...events].sort((a, b) => {
    const dateCompare = (a.startDate || '').localeCompare(b.startDate || '');
    if (dateCompare !== 0) return dateCompare;
    return (a.startTime || '').localeCompare(b.startTime || '');
  });
}

function matchesEventFilters(event, filters = {}) {
  const search =
    typeof filters.search === 'string' ? filters.search.trim().toLowerCase() : '';
  const category =
    typeof filters.category === 'string' ? filters.category.trim().toLowerCase() : '';
  const date = typeof filters.date === 'string' ? filters.date.trim() : '';
  const venue =
    typeof filters.venue === 'string' ? filters.venue.trim().toLowerCase() : '';
  const status =
    typeof filters.status === 'string' ? filters.status.trim().toLowerCase() : '';

  if (search && !event.title.toLowerCase().includes(search)) {
    return false;
  }

  if (category && category !== 'all' && event.category.toLowerCase() !== category) {
    return false;
  }

  if (date) {
    const startsOnOrBefore = event.startDate <= date;
    const endsOnOrAfter = (event.endDate || event.startDate) >= date;
    if (!startsOnOrBefore || !endsOnOrAfter) {
      return false;
    }
  }

  if (venue && !event.venue.toLowerCase().includes(venue)) {
    return false;
  }

  if (status && status !== 'all' && event.status.toLowerCase() !== status) {
    return false;
  }

  return true;
}

/**
 * Create a new event owned by the authenticated organizer.
 */
export async function createEvent(payload, organizerUser, db = getAdminDb()) {
  if (!db) {
    throw new HttpError(503, 'Firestore Admin SDK is not configured on the server.');
  }

  const validation = validateEventInput(payload, { isUpdate: false });
  if (!validation.valid) {
    throw new HttpError(400, validation.errors[0], { errors: validation.errors });
  }

  const docRef = db.collection(EVENTS_COLLECTION).doc();
  const now = new Date();
  const seatMetrics = computeSeatMetrics(validation.data.totalSeats, 0);

  const eventData = {
    eventId: docRef.id,
    ...validation.data,
    totalSeats: seatMetrics.totalSeats,
    registeredCount: 0,
    availableSeats: seatMetrics.availableSeats,
    organizerId: organizerUser.uid,
    organizerName: organizerUser.name || 'Campus Organizer',
    assignedVolunteerIds: [],
    assignedVolunteers: [],
    createdAt: now,
    updatedAt: now,
  };

  await docRef.set(eventData);
  return sanitizeEvent(eventData);
}

/**
 * Retrieve published events with combined search and filtering, sorted by upcoming date.
 * Never returns draft or cancelled events.
 */
export async function listPublishedEvents(filters = {}, db = getAdminDb()) {
  if (!db) {
    throw new HttpError(503, 'Firestore Admin SDK is not configured on the server.');
  }

  const requestedStatus =
    typeof filters.status === 'string' ? filters.status.trim().toLowerCase() : '';

  if (
    requestedStatus &&
    requestedStatus !== 'all' &&
    requestedStatus !== EVENT_STATUSES.PUBLISHED
  ) {
    return [];
  }

  const snapshot = await db
    .collection(EVENTS_COLLECTION)
    .where('status', '==', EVENT_STATUSES.PUBLISHED)
    .get();

  const events = snapshot.docs
    .map((doc) => sanitizeEvent({ eventId: doc.id, ...doc.data() }))
    .filter((event) => event.status === EVENT_STATUSES.PUBLISHED)
    .filter((event) =>
      matchesEventFilters(event, { ...filters, status: EVENT_STATUSES.PUBLISHED })
    )
    .map(toPublicEventView);

  return sortByUpcomingDate(events);
}

/**
 * Retrieve all events created by the authenticated organizer.
 */
export async function listOrganizerEvents(
  organizerId,
  filters = {},
  db = getAdminDb()
) {
  if (!db) {
    throw new HttpError(503, 'Firestore Admin SDK is not configured on the server.');
  }

  const snapshot = await db
    .collection(EVENTS_COLLECTION)
    .where('organizerId', '==', organizerId)
    .get();

  const events = snapshot.docs
    .map((doc) => sanitizeEvent({ eventId: doc.id, ...doc.data() }))
    .filter((event) => matchesEventFilters(event, filters));

  return sortByUpcomingDate(events);
}

/**
 * Retrieve event details by ID.
 * Draft/cancelled/completed events are only visible to the owning organizer.
 */
export async function getEventById(
  eventId,
  viewerUser = null,
  db = getAdminDb()
) {
  if (!db) {
    throw new HttpError(503, 'Firestore Admin SDK is not configured on the server.');
  }

  const docSnap = await db.collection(EVENTS_COLLECTION).doc(eventId).get();
  if (!docSnap.exists) {
    throw new HttpError(404, 'Event not found.');
  }

  const event = sanitizeEvent({ eventId: docSnap.id, ...docSnap.data() });
  const isOwner = Boolean(viewerUser && viewerUser.uid === event.organizerId);

  if (event.status !== EVENT_STATUSES.PUBLISHED && !isOwner) {
    throw new HttpError(404, 'Event not found.');
  }

  return isOwner ? event : toPublicEventView(event);
}

/**
 * Update an organizer's own event inside a transaction to preserve registeredCount.
 */
export async function updateEvent(
  eventId,
  payload,
  organizerUser,
  db = getAdminDb()
) {
  if (!db) {
    throw new HttpError(503, 'Firestore Admin SDK is not configured on the server.');
  }

  const docRef = db.collection(EVENTS_COLLECTION).doc(eventId);

  return db.runTransaction(async (transaction) => {
    const docSnap = await transaction.get(docRef);
    if (!docSnap.exists) {
      throw new HttpError(404, 'Event not found.');
    }

    const existing = docSnap.data() || {};
    if (existing.organizerId !== organizerUser.uid) {
      throw new HttpError(
        403,
        'Forbidden: You can only edit events that you created.'
      );
    }

    if (
      existing.status === EVENT_STATUSES.CANCELLED ||
      existing.status === EVENT_STATUSES.COMPLETED
    ) {
      throw new HttpError(
        400,
        `Cannot edit an event with status "${existing.status}".`
      );
    }

    const currentRegistered = Math.max(0, Number(existing.registeredCount) || 0);
    const validation = validateEventInput(payload, {
      isUpdate: true,
      existingRegisteredCount: currentRegistered,
    });

    if (!validation.valid) {
      throw new HttpError(400, validation.errors[0], {
        errors: validation.errors,
      });
    }

    const seatMetrics = computeSeatMetrics(
      validation.data.totalSeats,
      currentRegistered
    );
    const now = new Date();

    const updateFields = {
      ...validation.data,
      totalSeats: seatMetrics.totalSeats,
      availableSeats: seatMetrics.availableSeats,
      updatedAt: now,
    };

    transaction.update(docRef, updateFields);

    return sanitizeEvent({
      eventId: docSnap.id,
      ...existing,
      ...updateFields,
    });
  });
}

async function transitionEventStatus(
  eventId,
  targetStatus,
  organizerUser,
  db = getAdminDb()
) {
  if (!db) {
    throw new HttpError(503, 'Firestore Admin SDK is not configured on the server.');
  }

  const docRef = db.collection(EVENTS_COLLECTION).doc(eventId);

  return db.runTransaction(async (transaction) => {
    const docSnap = await transaction.get(docRef);
    if (!docSnap.exists) {
      throw new HttpError(404, 'Event not found.');
    }

    const existing = docSnap.data() || {};
    if (existing.organizerId !== organizerUser.uid) {
      throw new HttpError(
        403,
        'Forbidden: You can only modify events that you created.'
      );
    }

    if (existing.status === EVENT_STATUSES.COMPLETED) {
      throw new HttpError(400, 'Completed events cannot change status.');
    }

    if (
      targetStatus === EVENT_STATUSES.PUBLISHED &&
      existing.status === EVENT_STATUSES.CANCELLED
    ) {
      throw new HttpError(400, 'Cancelled events cannot be published.');
    }

    const now = new Date();
    const updateFields = {
      status: targetStatus,
      updatedAt: now,
    };

    transaction.update(docRef, updateFields);

    return sanitizeEvent({
      eventId: docSnap.id,
      ...existing,
      ...updateFields,
    });
  });
}

export function publishEvent(eventId, organizerUser, db = getAdminDb()) {
  return transitionEventStatus(
    eventId,
    EVENT_STATUSES.PUBLISHED,
    organizerUser,
    db
  );
}

export function cancelEvent(eventId, organizerUser, db = getAdminDb()) {
  return transitionEventStatus(
    eventId,
    EVENT_STATUSES.CANCELLED,
    organizerUser,
    db
  );
}

/**
 * Assign an active volunteer account (by email) to check in participants for an event.
 */
export async function assignVolunteerToEvent(
  eventId,
  volunteerEmail,
  organizerUser,
  db = getAdminDb()
) {
  if (!db) {
    throw new HttpError(503, 'Firestore Admin SDK is not configured on the server.');
  }

  const rawEmail = typeof volunteerEmail === 'string' ? volunteerEmail.trim() : '';
  const normalizedEmail = rawEmail.toLowerCase();
  if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    throw new HttpError(400, 'Please enter a valid volunteer email address.');
  }

  let userSnap = await db
    .collection(USERS_COLLECTION)
    .where('email', '==', normalizedEmail)
    .get();

  if (userSnap.docs.length === 0 && rawEmail !== normalizedEmail) {
    userSnap = await db
      .collection(USERS_COLLECTION)
      .where('email', '==', rawEmail)
      .get();
  }

  if (userSnap.docs.length === 0) {
    throw new HttpError(
      404,
      `No CampusPulse account found for "${rawEmail}".`
    );
  }

  const volDoc = userSnap.docs[0];
  const volunteer = sanitizeUserProfile({ uid: volDoc.id, ...volDoc.data() });

  if (volunteer.isActive !== true) {
    throw new HttpError(400, 'Volunteer account is inactive.');
  }

  if (volunteer.role !== ROLES.VOLUNTEER) {
    throw new HttpError(
      400,
      `Account "${volunteer.email}" does not have the volunteer role.`
    );
  }

  const eventRef = db.collection(EVENTS_COLLECTION).doc(eventId);
  return db.runTransaction(async (transaction) => {
    const eventSnap = await transaction.get(eventRef);
    if (!eventSnap.exists) {
      throw new HttpError(404, 'Event not found.');
    }

    const existing = eventSnap.data() || {};
    if (existing.organizerId !== organizerUser.uid) {
      throw new HttpError(
        403,
        'Forbidden: Only the event organizer can assign volunteers.'
      );
    }

    const currentIds = Array.isArray(existing.assignedVolunteerIds)
      ? existing.assignedVolunteerIds
      : [];
    const currentList = Array.isArray(existing.assignedVolunteers)
      ? existing.assignedVolunteers
      : [];

    if (currentIds.includes(volunteer.uid)) {
      throw new HttpError(
        409,
        `${volunteer.email} is already assigned to this event.`
      );
    }

    const updatedIds = [...currentIds, volunteer.uid];
    const updatedList = [
      ...currentList,
      {
        uid: volunteer.uid,
        name: volunteer.name,
        email: volunteer.email,
      },
    ];
    const now = new Date();

    transaction.update(eventRef, {
      assignedVolunteerIds: updatedIds,
      assignedVolunteers: updatedList,
      updatedAt: now,
    });

    return sanitizeEvent({
      eventId: eventSnap.id,
      ...existing,
      assignedVolunteerIds: updatedIds,
      assignedVolunteers: updatedList,
      updatedAt: now,
    });
  });
}

/**
 * Remove an assigned volunteer from an organizer's event.
 */
export async function removeVolunteerFromEvent(
  eventId,
  volunteerUid,
  organizerUser,
  db = getAdminDb()
) {
  if (!db) {
    throw new HttpError(503, 'Firestore Admin SDK is not configured on the server.');
  }

  const eventRef = db.collection(EVENTS_COLLECTION).doc(eventId);
  return db.runTransaction(async (transaction) => {
    const eventSnap = await transaction.get(eventRef);
    if (!eventSnap.exists) {
      throw new HttpError(404, 'Event not found.');
    }

    const existing = eventSnap.data() || {};
    if (existing.organizerId !== organizerUser.uid) {
      throw new HttpError(
        403,
        'Forbidden: Only the event organizer can manage volunteers.'
      );
    }

    const currentIds = Array.isArray(existing.assignedVolunteerIds)
      ? existing.assignedVolunteerIds
      : [];
    const currentList = Array.isArray(existing.assignedVolunteers)
      ? existing.assignedVolunteers
      : [];

    const updatedIds = currentIds.filter((id) => id !== volunteerUid);
    const updatedList = currentList.filter((v) => v.uid !== volunteerUid);
    const now = new Date();

    transaction.update(eventRef, {
      assignedVolunteerIds: updatedIds,
      assignedVolunteers: updatedList,
      updatedAt: now,
    });

    return sanitizeEvent({
      eventId: eventSnap.id,
      ...existing,
      assignedVolunteerIds: updatedIds,
      assignedVolunteers: updatedList,
      updatedAt: now,
    });
  });
}
