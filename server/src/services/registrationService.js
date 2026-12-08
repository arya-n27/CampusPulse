import { getAdminDb } from '../config/firebaseAdmin.js';
import {
  computeSeatMetrics,
  EVENT_STATUSES,
  HttpError,
  PARTICIPATION_MODES,
} from '../utils/eventValidation.js';
import { eventsOverlap, parseDeadlineDate, parseEventDateTime } from '../utils/scheduleConflict.js';
import { EVENTS_COLLECTION, sanitizeEvent } from './eventService.js';
import { ROLES, sanitizeUserProfile, USERS_COLLECTION } from './userService.js';

export const REGISTRATIONS_COLLECTION = 'Registrations';
export const REGISTRATION_LOCKS_COLLECTION = 'EventRegistrationLocks';

export const REGISTRATION_TYPES = Object.freeze({
  INDIVIDUAL: 'individual',
  TEAM: 'team',
});

export const REGISTRATION_STATUSES = Object.freeze({
  CONFIRMED: 'confirmed',
  CANCELLED: 'cancelled',
});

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

export function sanitizeRegistration(data) {
  if (!data) return null;

  return {
    registrationId: data.registrationId,
    eventId: data.eventId,
    eventTitle: data.eventTitle || '',
    userId: data.userId,
    studentName: data.studentName || '',
    studentEmail: data.studentEmail || '',
    registrationType: data.registrationType || REGISTRATION_TYPES.INDIVIDUAL,
    teamName: data.teamName || '',
    teamLeaderId: data.teamLeaderId || null,
    teamMembers: Array.isArray(data.teamMembers) ? data.teamMembers : [],
    memberUids: Array.isArray(data.memberUids) ? data.memberUids : [data.userId],
    participantCount: Math.max(1, Number(data.participantCount) || 1),
    registrationStatus:
      data.registrationStatus || REGISTRATION_STATUSES.CONFIRMED,
    conflictAcknowledged: data.conflictAcknowledged === true,
    conflictingEvents: Array.isArray(data.conflictingEvents)
      ? data.conflictingEvents
      : [],
    registeredAt: formatTimestamp(data.registeredAt),
    updatedAt: formatTimestamp(data.updatedAt),
    cancelledAt: formatTimestamp(data.cancelledAt),
    cancelledBy: data.cancelledBy || null,
  };
}

function lockDocId(eventId, uid) {
  return `${eventId}_${uid}`;
}

async function findUserByEmail(email, db) {
  const normalized = email.trim().toLowerCase();
  const snapLower = await db
    .collection(USERS_COLLECTION)
    .where('email', '==', normalized)
    .get();

  if (snapLower.docs.length > 0) {
    const doc = snapLower.docs[0];
    return sanitizeUserProfile({ uid: doc.id, ...doc.data() });
  }

  if (email.trim() !== normalized) {
    const snapExact = await db
      .collection(USERS_COLLECTION)
      .where('email', '==', email.trim())
      .get();
    if (snapExact.docs.length > 0) {
      const doc = snapExact.docs[0];
      return sanitizeUserProfile({ uid: doc.id, ...doc.data() });
    }
  }

  return null;
}

/**
 * Verify team name, team size, duplicate emails, and every teammate's CampusPulse student account.
 */
async function resolveVerifiedTeamMembers(
  leaderUser,
  teamNameRaw,
  memberEmailsRaw,
  event,
  db
) {
  const teamName = typeof teamNameRaw === 'string' ? teamNameRaw.trim() : '';
  if (teamName.length < 2 || teamName.length > 80) {
    throw new HttpError(
      400,
      'Team name must be between 2 and 80 characters.'
    );
  }

  if (!Array.isArray(memberEmailsRaw)) {
    throw new HttpError(400, 'Teammate email list is required for team registration.');
  }

  const leaderEmailLower = (leaderUser.email || '').trim().toLowerCase();
  const seenEmails = new Set([leaderEmailLower]);
  const cleanedEmails = [];

  for (const rawEmail of memberEmailsRaw) {
    const raw = typeof rawEmail === 'string' ? rawEmail.trim() : '';
    const lower = raw.toLowerCase();
    if (!lower || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lower)) {
      throw new HttpError(400, `Invalid teammate email address: "${raw || '(empty)'}".`);
    }
    if (seenEmails.has(lower)) {
      throw new HttpError(
        400,
        lower === leaderEmailLower
          ? 'Team leader is automatically included and cannot be added again as a teammate.'
          : `Duplicate teammate email detected: ${lower}.`
      );
    }
    seenEmails.add(lower);
    cleanedEmails.push(raw);
  }

  const totalTeamCount = 1 + cleanedEmails.length;
  const minSize = event.minTeamSize || 2;
  const maxSize = event.maxTeamSize || 4;

  if (totalTeamCount < minSize || totalTeamCount > maxSize) {
    throw new HttpError(
      400,
      `Team size must be between ${minSize} and ${maxSize} members (including the team leader). Current size: ${totalTeamCount}.`
    );
  }

  const verifiedTeammates = [];
  for (const email of cleanedEmails) {
    const account = await findUserByEmail(email, db);
    if (!account) {
      throw new HttpError(
        400,
        `Teammate "${email}" does not have a CampusPulse account. Every teammate must sign in at least once before joining a team.`
      );
    }
    if (account.isActive !== true) {
      throw new HttpError(
        400,
        `Teammate "${email}" has an inactive account and cannot join.`
      );
    }
    if (account.role !== ROLES.STUDENT) {
      throw new HttpError(
        400,
        `Teammate "${email}" is not registered with a student account.`
      );
    }
    if (account.uid === leaderUser.uid) {
      throw new HttpError(400, 'Duplicate team member detected.');
    }

    verifiedTeammates.push({
      uid: account.uid,
      name: account.name,
      email: account.email,
      isLeader: false,
    });
  }

  const teamMembers = [
    {
      uid: leaderUser.uid,
      name: leaderUser.name,
      email: leaderUser.email,
      isLeader: true,
    },
    ...verifiedTeammates,
  ];

  return {
    teamName,
    teamMembers,
    memberUids: teamMembers.map((m) => m.uid),
  };
}

/**
 * Detect schedule clashes across all participant UIDs for the target event.
 */
export async function detectScheduleConflicts(targetEvent, participants, db) {
  const conflictMap = new Map();
  const eventCache = new Map();

  for (const member of participants) {
    const regSnap = await db
      .collection(REGISTRATIONS_COLLECTION)
      .where('memberUids', 'array-contains', member.uid)
      .get();

    for (const docSnap of regSnap.docs) {
      const reg = docSnap.data();
      if (
        reg.registrationStatus !== REGISTRATION_STATUSES.CONFIRMED ||
        reg.eventId === targetEvent.eventId
      ) {
        continue;
      }

      let otherEvent = eventCache.get(reg.eventId);
      if (otherEvent === undefined) {
        const evtSnap = await db
          .collection(EVENTS_COLLECTION)
          .doc(reg.eventId)
          .get();
        otherEvent = evtSnap.exists
          ? sanitizeEvent({ eventId: evtSnap.id, ...evtSnap.data() })
          : null;
        eventCache.set(reg.eventId, otherEvent);
      }

      if (
        !otherEvent ||
        otherEvent.status === EVENT_STATUSES.CANCELLED
      ) {
        continue;
      }

      if (eventsOverlap(targetEvent, otherEvent)) {
        if (!conflictMap.has(otherEvent.eventId)) {
          conflictMap.set(otherEvent.eventId, {
            eventId: otherEvent.eventId,
            title: otherEvent.title,
            startDate: otherEvent.startDate,
            endDate: otherEvent.endDate,
            startTime: otherEvent.startTime,
            endTime: otherEvent.endTime,
            venue: otherEvent.venue,
            affectedMembers: [],
          });
        }

        const entry = conflictMap.get(otherEvent.eventId);
        if (!entry.affectedMembers.some((m) => m.uid === member.uid)) {
          entry.affectedMembers.push({
            uid: member.uid,
            name: member.name,
            email: member.email,
          });
        }
      }
    }
  }

  const conflicts = Array.from(conflictMap.values());
  return {
    hasConflicts: conflicts.length > 0,
    conflicts,
  };
}

function validateEventParticipationAndDeadline(event, registrationType, now = new Date()) {
  if (event.status !== EVENT_STATUSES.PUBLISHED) {
    throw new HttpError(
      400,
      'Registration is only available for published events.'
    );
  }

  const deadlineDate = parseDeadlineDate(event.registrationDeadline);
  if (deadlineDate && now > deadlineDate) {
    throw new HttpError(400, 'The registration deadline for this event has passed.');
  }

  if (
    registrationType === REGISTRATION_TYPES.INDIVIDUAL &&
    event.participationMode === PARTICIPATION_MODES.TEAM
  ) {
    throw new HttpError(
      400,
      'This event only accepts team registrations.'
    );
  }

  if (
    registrationType === REGISTRATION_TYPES.TEAM &&
    event.participationMode === PARTICIPATION_MODES.INDIVIDUAL
  ) {
    throw new HttpError(
      400,
      'This event only accepts individual registrations.'
    );
  }
}

async function prepareRegistrationContext(payload, studentUser, db) {
  const input = payload && typeof payload === 'object' ? payload : {};
  const eventId = typeof input.eventId === 'string' ? input.eventId.trim() : '';
  if (!eventId) {
    throw new HttpError(400, 'Event ID is required.');
  }

  const registrationType = input.registrationType || REGISTRATION_TYPES.INDIVIDUAL;
  if (
    registrationType !== REGISTRATION_TYPES.INDIVIDUAL &&
    registrationType !== REGISTRATION_TYPES.TEAM
  ) {
    throw new HttpError(
      400,
      'Registration type must be "individual" or "team".'
    );
  }

  const eventSnap = await db.collection(EVENTS_COLLECTION).doc(eventId).get();
  if (!eventSnap.exists) {
    throw new HttpError(404, 'Event not found.');
  }

  const event = sanitizeEvent({ eventId: eventSnap.id, ...eventSnap.data() });
  validateEventParticipationAndDeadline(event, registrationType);

  let teamName = '';
  let teamLeaderId = null;
  let teamMembers = [];
  let participants = [
    {
      uid: studentUser.uid,
      name: studentUser.name,
      email: studentUser.email,
      isLeader: true,
    },
  ];

  if (registrationType === REGISTRATION_TYPES.TEAM) {
    const resolved = await resolveVerifiedTeamMembers(
      studentUser,
      input.teamName,
      input.memberEmails,
      event,
      db
    );
    teamName = resolved.teamName;
    teamLeaderId = studentUser.uid;
    teamMembers = resolved.teamMembers;
    participants = resolved.teamMembers;
  }

  const conflictReport = await detectScheduleConflicts(event, participants, db);

  return {
    event,
    registrationType,
    teamName,
    teamLeaderId,
    teamMembers,
    participants,
    memberUids: participants.map((p) => p.uid),
    participantCount: participants.length,
    conflictReport,
    confirmScheduleConflict: input.confirmScheduleConflict === true,
  };
}

/**
 * Pre-check teammate verification and schedule clashes before confirming registration.
 */
export async function checkConflictsForRegistration(
  payload,
  studentUser,
  db = getAdminDb()
) {
  if (!db) {
    throw new HttpError(503, 'Firestore Admin SDK is not configured on the server.');
  }

  const context = await prepareRegistrationContext(payload, studentUser, db);
  return {
    event: context.event,
    registrationType: context.registrationType,
    verifiedMembers: context.participants,
    participantCount: context.participantCount,
    hasConflicts: context.conflictReport.hasConflicts,
    conflicts: context.conflictReport.conflicts,
  };
}

/**
 * Atomically allocate seats and create a confirmed individual or team registration.
 */
export async function createRegistration(
  payload,
  studentUser,
  db = getAdminDb()
) {
  if (!db) {
    throw new HttpError(503, 'Firestore Admin SDK is not configured on the server.');
  }

  const context = await prepareRegistrationContext(payload, studentUser, db);

  if (context.conflictReport.hasConflicts && !context.confirmScheduleConflict) {
    throw new HttpError(
      409,
      'Schedule conflict detected with one or more of your confirmed events. Please confirm to proceed.',
      {
        code: 'SCHEDULE_CONFLICT',
        conflicts: context.conflictReport.conflicts,
      }
    );
  }

  const eventRef = db.collection(EVENTS_COLLECTION).doc(context.event.eventId);
  const regRef = db.collection(REGISTRATIONS_COLLECTION).doc();

  return db.runTransaction(async (transaction) => {
    const now = new Date();
    const eventSnap = await transaction.get(eventRef);
    if (!eventSnap.exists) {
      throw new HttpError(404, 'Event not found.');
    }

    const latestEvent = sanitizeEvent({
      eventId: eventSnap.id,
      ...eventSnap.data(),
    });
    validateEventParticipationAndDeadline(
      latestEvent,
      context.registrationType,
      now
    );

    const lockRefs = context.memberUids.map((uid) =>
      db
        .collection(REGISTRATION_LOCKS_COLLECTION)
        .doc(lockDocId(latestEvent.eventId, uid))
    );
    const lockSnaps = await Promise.all(
      lockRefs.map((ref) => transaction.get(ref))
    );

    for (let i = 0; i < lockSnaps.length; i += 1) {
      const lockSnap = lockSnaps[i];
      if (lockSnap.exists && lockSnap.data()?.active === true) {
        const member = context.participants[i];
        throw new HttpError(
          409,
          member.uid === studentUser.uid
            ? 'You are already registered for this event.'
            : `Teammate ${member.email} is already registered for this event.`
        );
      }
    }

    const currentRegistered = Math.max(0, Number(latestEvent.registeredCount) || 0);
    const totalSeats = Math.max(0, Number(latestEvent.totalSeats) || 0);

    if (currentRegistered + context.participantCount > totalSeats) {
      const remaining = Math.max(0, totalSeats - currentRegistered);
      throw new HttpError(
        409,
        `Not enough seats available. Required: ${context.participantCount}, Available: ${remaining}.`
      );
    }

    const newRegisteredCount = currentRegistered + context.participantCount;
    const seatMetrics = computeSeatMetrics(totalSeats, newRegisteredCount);

    const registrationData = {
      registrationId: regRef.id,
      eventId: latestEvent.eventId,
      eventTitle: latestEvent.title,
      userId: studentUser.uid,
      studentName: studentUser.name,
      studentEmail: studentUser.email,
      registrationType: context.registrationType,
      teamName: context.teamName,
      teamLeaderId: context.teamLeaderId,
      teamMembers: context.teamMembers,
      memberUids: context.memberUids,
      participantCount: context.participantCount,
      registrationStatus: REGISTRATION_STATUSES.CONFIRMED,
      conflictAcknowledged: context.conflictReport.hasConflicts,
      conflictingEvents: context.conflictReport.conflicts.map((c) => ({
        eventId: c.eventId,
        title: c.title,
        startDate: c.startDate,
        endDate: c.endDate,
        startTime: c.startTime,
        endTime: c.endTime,
      })),
      registeredAt: now,
      updatedAt: now,
      cancelledAt: null,
      cancelledBy: null,
    };

    transaction.update(eventRef, {
      registeredCount: seatMetrics.registeredCount,
      availableSeats: seatMetrics.availableSeats,
      updatedAt: now,
    });
    transaction.set(regRef, registrationData);

    for (let i = 0; i < lockRefs.length; i += 1) {
      transaction.set(lockRefs[i], {
        eventId: latestEvent.eventId,
        userId: context.memberUids[i],
        registrationId: regRef.id,
        active: true,
        updatedAt: now,
      });
    }

    return sanitizeRegistration(registrationData);
  });
}

/**
 * Retrieve all registrations (individual & team memberships) for the authenticated student.
 */
export async function listMyRegistrations(studentUid, db = getAdminDb()) {
  if (!db) {
    throw new HttpError(503, 'Firestore Admin SDK is not configured on the server.');
  }

  const snap = await db
    .collection(REGISTRATIONS_COLLECTION)
    .where('memberUids', 'array-contains', studentUid)
    .get();

  const registrations = snap.docs.map((doc) =>
    sanitizeRegistration({ registrationId: doc.id, ...doc.data() })
  );

  // Enrich with event schedule details cleanly
  const eventMap = new Map();
  await Promise.all(
    Array.from(new Set(registrations.map((r) => r.eventId))).map(async (evtId) => {
      const evtSnap = await db.collection(EVENTS_COLLECTION).doc(evtId).get();
      if (evtSnap.exists) {
        eventMap.set(
          evtId,
          sanitizeEvent({ eventId: evtSnap.id, ...evtSnap.data() })
        );
      }
    })
  );

  return registrations
    .map((reg) => ({
      ...reg,
      event: eventMap.get(reg.eventId) || null,
    }))
    .sort((a, b) => (b.registeredAt || '').localeCompare(a.registeredAt || ''));
}

/**
 * Retrieve all registrations for a specific event (restricted to owning organizer).
 */
export async function listEventRegistrations(
  eventId,
  organizerUser,
  db = getAdminDb()
) {
  if (!db) {
    throw new HttpError(503, 'Firestore Admin SDK is not configured on the server.');
  }

  const eventSnap = await db.collection(EVENTS_COLLECTION).doc(eventId).get();
  if (!eventSnap.exists) {
    throw new HttpError(404, 'Event not found.');
  }

  const event = sanitizeEvent({ eventId: eventSnap.id, ...eventSnap.data() });
  if (event.organizerId !== organizerUser.uid) {
    throw new HttpError(
      403,
      'Forbidden: You can only view registrations for events you created.'
    );
  }

  const snap = await db
    .collection(REGISTRATIONS_COLLECTION)
    .where('eventId', '==', eventId)
    .get();

  const registrations = snap.docs
    .map((doc) => sanitizeRegistration({ registrationId: doc.id, ...doc.data() }))
    .sort((a, b) => (b.registeredAt || '').localeCompare(a.registeredAt || ''));

  return {
    event,
    registrations,
  };
}

/**
 * Retrieve a single registration if viewer is a participant or the event's owning organizer.
 */
export async function getRegistrationById(
  registrationId,
  viewerUser,
  db = getAdminDb()
) {
  if (!db) {
    throw new HttpError(503, 'Firestore Admin SDK is not configured on the server.');
  }

  const regSnap = await db
    .collection(REGISTRATIONS_COLLECTION)
    .doc(registrationId)
    .get();

  if (!regSnap.exists) {
    throw new HttpError(404, 'Registration not found.');
  }

  const reg = sanitizeRegistration({
    registrationId: regSnap.id,
    ...regSnap.data(),
  });

  const isParticipant =
    reg.userId === viewerUser.uid || reg.memberUids.includes(viewerUser.uid);

  let event = null;
  const eventSnap = await db.collection(EVENTS_COLLECTION).doc(reg.eventId).get();
  if (eventSnap.exists) {
    event = sanitizeEvent({ eventId: eventSnap.id, ...eventSnap.data() });
  }

  const isOwningOrganizer =
    viewerUser.role === ROLES.ORGANIZER &&
    event &&
    event.organizerId === viewerUser.uid;

  if (!isParticipant && !isOwningOrganizer) {
    throw new HttpError(
      403,
      'Forbidden: You do not have access to this registration.'
    );
  }

  return {
    ...reg,
    event,
  };
}

/**
 * Cancel an eligible registration atomically, preserving history and releasing seats once.
 */
export async function cancelRegistration(
  registrationId,
  actingUser,
  db = getAdminDb()
) {
  if (!db) {
    throw new HttpError(503, 'Firestore Admin SDK is not configured on the server.');
  }

  const regRef = db.collection(REGISTRATIONS_COLLECTION).doc(registrationId);
  const existingPassesSnap = await db
    .collection('EventPasses')
    .where('registrationId', '==', registrationId)
    .get();
  const passRefs = existingPassesSnap.docs.map((d) =>
    db.collection('EventPasses').doc(d.id)
  );

  return db.runTransaction(async (transaction) => {
    const now = new Date();
    const regSnap = await transaction.get(regRef);
    if (!regSnap.exists) {
      throw new HttpError(404, 'Registration not found.');
    }

    const reg = sanitizeRegistration({
      registrationId: regSnap.id,
      ...regSnap.data(),
    });

    const eventRef = db.collection(EVENTS_COLLECTION).doc(reg.eventId);
    const eventSnap = await transaction.get(eventRef);
    const passSnaps = await Promise.all(
      passRefs.map((ref) => transaction.get(ref))
    );
    const event = eventSnap.exists
      ? sanitizeEvent({ eventId: eventSnap.id, ...eventSnap.data() })
      : null;

    const isStudentOwner =
      actingUser.role === ROLES.STUDENT && reg.userId === actingUser.uid;
    const isOwningOrganizer =
      actingUser.role === ROLES.ORGANIZER &&
      event &&
      event.organizerId === actingUser.uid;

    if (!isStudentOwner && !isOwningOrganizer) {
      throw new HttpError(
        403,
        'Forbidden: You do not have permission to cancel this registration.'
      );
    }

    if (reg.registrationStatus === REGISTRATION_STATUSES.CANCELLED) {
      throw new HttpError(400, 'Registration is already cancelled.');
    }

    if (event) {
      if (event.status === EVENT_STATUSES.COMPLETED) {
        throw new HttpError(
          400,
          'Cannot cancel registration for a completed event.'
        );
      }

      if (isStudentOwner && event.status === EVENT_STATUSES.PUBLISHED) {
        const eventStart = parseEventDateTime(
          event.startDate,
          event.startTime,
          '00:00'
        );
        if (eventStart && now >= eventStart) {
          throw new HttpError(
            400,
            'Cancellation deadline has passed because the event has already started.'
          );
        }
      }

      const currentRegistered = Math.max(0, Number(event.registeredCount) || 0);
      const releasedRegistered = Math.max(
        0,
        currentRegistered - reg.participantCount
      );
      const seatMetrics = computeSeatMetrics(
        event.totalSeats,
        releasedRegistered
      );

      transaction.update(eventRef, {
        registeredCount: seatMetrics.registeredCount,
        availableSeats: seatMetrics.availableSeats,
        updatedAt: now,
      });
    }

    transaction.update(regRef, {
      registrationStatus: REGISTRATION_STATUSES.CANCELLED,
      cancelledAt: now,
      cancelledBy: actingUser.uid,
      updatedAt: now,
    });

    const memberIds =
      Array.isArray(reg.memberUids) && reg.memberUids.length > 0
        ? reg.memberUids
        : [reg.userId];

    for (const uid of memberIds) {
      const lockRef = db
        .collection(REGISTRATION_LOCKS_COLLECTION)
        .doc(lockDocId(reg.eventId, uid));
      transaction.delete(lockRef);
    }

    for (const passSnap of passSnaps) {
      if (passSnap.exists) {
        transaction.update(db.collection('EventPasses').doc(passSnap.id), {
          status: 'cancelled',
          updatedAt: now,
        });
      }
    }

    return sanitizeRegistration({
      ...reg,
      registrationStatus: REGISTRATION_STATUSES.CANCELLED,
      cancelledAt: now,
      cancelledBy: actingUser.uid,
      updatedAt: now,
    });
  });
}
