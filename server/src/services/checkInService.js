import crypto from 'node:crypto';
import { getAdminDb } from '../config/firebaseAdmin.js';
import { EVENT_STATUSES, HttpError } from '../utils/eventValidation.js';
import { EVENTS_COLLECTION, sanitizeEvent } from './eventService.js';
import {
  EVENT_PASSES_COLLECTION,
  hashQrToken,
  PASS_STATUSES,
  sanitizePass,
} from './passService.js';
import {
  REGISTRATION_STATUSES,
  REGISTRATIONS_COLLECTION,
  sanitizeRegistration,
} from './registrationService.js';
import { ROLES } from './userService.js';

function computeEventStatsFromDocs(event, regDocs, passDocs) {
  const confirmedRegs = regDocs
    .map((d) => sanitizeRegistration({ registrationId: d.id, ...d.data() }))
    .filter((r) => r.registrationStatus === REGISTRATION_STATUSES.CONFIRMED);

  const expectedFromRegs = confirmedRegs.reduce(
    (sum, r) => sum + (r.participantCount || 0),
    0
  );

  const passes = passDocs.map((d) => sanitizePass({ passId: d.id, ...d.data() }));
  const checkedInPasses = passes.filter(
    (p) => p.status === PASS_STATUSES.CHECKED_IN
  );
  const validPasses = passes.filter((p) => p.status === PASS_STATUSES.VALID);
  const cancelledPasses = passes.filter(
    (p) => p.status === PASS_STATUSES.CANCELLED
  );

  const totalExpected = Math.max(
    expectedFromRegs,
    validPasses.length + checkedInPasses.length
  );
  const checkedInCount = checkedInPasses.length;
  const remainingCount = Math.max(0, totalExpected - checkedInCount);
  const progressPercent =
    totalExpected > 0 ? Math.round((checkedInCount / totalExpected) * 100) : 0;

  const regLookup = new Map(confirmedRegs.map((r) => [r.registrationId, r]));
  const recentCheckIns = [...checkedInPasses]
    .sort((a, b) => (b.checkedInAt || '').localeCompare(a.checkedInAt || ''))
    .slice(0, 20)
    .map((p) => {
      const reg = regLookup.get(p.registrationId);
      return {
        ...p,
        registrationType: reg?.registrationType || 'individual',
        teamName: reg?.teamName || '',
      };
    });

  return {
    event,
    stats: {
      totalExpected,
      checkedInCount,
      remainingCount,
      progressPercent,
      issuedValidPasses: validPasses.length,
      cancelledPassesCount: cancelledPasses.length,
    },
    recentCheckIns,
  };
}

/**
 * List events that the authenticated volunteer or organizer is authorized to view for check-in.
 */
export async function listAuthorizedCheckInEvents(
  actingUser,
  db = getAdminDb()
) {
  if (!db) {
    throw new HttpError(503, 'Firestore Admin SDK is not configured on the server.');
  }

  let snap;
  if (actingUser.role === ROLES.ORGANIZER) {
    snap = await db
      .collection(EVENTS_COLLECTION)
      .where('organizerId', '==', actingUser.uid)
      .get();
  } else if (actingUser.role === ROLES.VOLUNTEER) {
    snap = await db
      .collection(EVENTS_COLLECTION)
      .where('assignedVolunteerIds', 'array-contains', actingUser.uid)
      .get();
  } else {
    throw new HttpError(403, 'Forbidden: Check-in access is restricted.');
  }

  const events = snap.docs
    .map((d) => sanitizeEvent({ eventId: d.id, ...d.data() }))
    .filter((e) =>
      actingUser.role === ROLES.VOLUNTEER
        ? e.status === EVENT_STATUSES.PUBLISHED
        : true
    )
    .sort((a, b) => (a.startDate || '').localeCompare(b.startDate || ''));

  const enriched = await Promise.all(
    events.map(async (event) => {
      const [regSnap, passSnap] = await Promise.all([
        db
          .collection(REGISTRATIONS_COLLECTION)
          .where('eventId', '==', event.eventId)
          .get(),
        db
          .collection(EVENT_PASSES_COLLECTION)
          .where('eventId', '==', event.eventId)
          .get(),
      ]);
      const { stats } = computeEventStatsFromDocs(
        event,
        regSnap.docs,
        passSnap.docs
      );
      return {
        ...event,
        checkInStats: stats,
      };
    })
  );

  return enriched;
}

/**
 * Atomically validate a scanned QR token and mark the pass as checked_in inside a Firestore transaction.
 */
export async function verifyAndCheckInPass(
  { eventId, token },
  volunteerUser,
  db = getAdminDb()
) {
  if (!db) {
    throw new HttpError(503, 'Firestore Admin SDK is not configured on the server.');
  }

  const cleanEventId = typeof eventId === 'string' ? eventId.trim() : '';
  const cleanToken = typeof token === 'string' ? token.trim() : '';

  if (!cleanEventId) {
    throw new HttpError(400, 'Event ID is required for check-in.');
  }
  if (!cleanToken) {
    throw new HttpError(400, 'QR pass token is required.');
  }

  const tokenHash = hashQrToken(cleanToken);
  const matchSnap = await db
    .collection(EVENT_PASSES_COLLECTION)
    .where('qrTokenHash', '==', tokenHash)
    .get();

  if (matchSnap.docs.length === 0) {
    throw new HttpError(404, 'Invalid or unrecognized QR pass token.');
  }

  const passDocId = matchSnap.docs[0].id;
  const passRef = db.collection(EVENT_PASSES_COLLECTION).doc(passDocId);
  const eventRef = db.collection(EVENTS_COLLECTION).doc(cleanEventId);

  return db.runTransaction(async (transaction) => {
    const now = new Date();
    const passSnap = await transaction.get(passRef);
    const eventSnap = await transaction.get(eventRef);

    if (!passSnap.exists) {
      throw new HttpError(404, 'Invalid or unrecognized QR pass token.');
    }

    const rawPass = passSnap.data() || {};
    const storedHashBuf = Buffer.from(String(rawPass.qrTokenHash || ''), 'utf8');
    const candidateHashBuf = Buffer.from(tokenHash, 'utf8');
    const hashMatches =
      storedHashBuf.length === candidateHashBuf.length &&
      crypto.timingSafeEqual(storedHashBuf, candidateHashBuf);

    if (!hashMatches) {
      throw new HttpError(404, 'Invalid or unrecognized QR pass token.');
    }

    if (!eventSnap.exists) {
      throw new HttpError(404, 'Event not found.');
    }

    const event = sanitizeEvent({ eventId: eventSnap.id, ...eventSnap.data() });
    if (!event.assignedVolunteerIds.includes(volunteerUser.uid)) {
      throw new HttpError(
        403,
        'Forbidden: You are not assigned to check in participants for this event.'
      );
    }

    if (rawPass.eventId !== cleanEventId) {
      throw new HttpError(
        400,
        'This QR pass belongs to a different event.'
      );
    }

    if (event.status !== EVENT_STATUSES.PUBLISHED) {
      throw new HttpError(
        400,
        `Check-in is unavailable because this event is ${event.status}.`
      );
    }

    const regRef = db
      .collection(REGISTRATIONS_COLLECTION)
      .doc(rawPass.registrationId);
    const regSnap = await transaction.get(regRef);
    if (!regSnap.exists) {
      throw new HttpError(404, 'Associated registration record not found.');
    }

    const reg = sanitizeRegistration({
      registrationId: regSnap.id,
      ...regSnap.data(),
    });

    if (
      reg.registrationStatus !== REGISTRATION_STATUSES.CONFIRMED ||
      rawPass.status === PASS_STATUSES.CANCELLED
    ) {
      throw new HttpError(
        400,
        'This pass is cancelled and cannot be used for check-in.'
      );
    }

    if (rawPass.status === PASS_STATUSES.CHECKED_IN) {
      const existingPass = sanitizePass({ passId: passSnap.id, ...rawPass });
      throw new HttpError(
        409,
        `Duplicate scan: ${existingPass.participantName} was already checked in.`,
        {
          code: 'ALREADY_CHECKED_IN',
          pass: existingPass,
          eventTitle: event.title,
        }
      );
    }

    if (rawPass.status !== PASS_STATUSES.VALID) {
      throw new HttpError(400, 'This pass is not valid for check-in.');
    }

    const updateFields = {
      status: PASS_STATUSES.CHECKED_IN,
      checkedInAt: now,
      checkedInBy: volunteerUser.uid,
      checkedInByName: volunteerUser.name,
      updatedAt: now,
    };

    transaction.update(passRef, updateFields);

    const updatedPass = sanitizePass({
      passId: passSnap.id,
      ...rawPass,
      ...updateFields,
    });

    return {
      pass: updatedPass,
      event: {
        eventId: event.eventId,
        title: event.title,
        venue: event.venue,
        startDate: event.startDate,
        startTime: event.startTime,
      },
      registration: {
        registrationId: reg.registrationId,
        registrationType: reg.registrationType,
        teamName: reg.teamName,
      },
    };
  });
}

/**
 * Retrieve check-in statistics and recent check-in activity for an event.
 */
export async function getEventCheckInStats(
  eventId,
  actingUser,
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

  const isOwningOrganizer =
    actingUser.role === ROLES.ORGANIZER && event.organizerId === actingUser.uid;
  const isAssignedVolunteer =
    actingUser.role === ROLES.VOLUNTEER &&
    event.assignedVolunteerIds.includes(actingUser.uid);

  if (!isOwningOrganizer && !isAssignedVolunteer) {
    throw new HttpError(
      403,
      'Forbidden: You are not authorized to view check-in stats for this event.'
    );
  }

  const [regSnap, passSnap] = await Promise.all([
    db
      .collection(REGISTRATIONS_COLLECTION)
      .where('eventId', '==', eventId)
      .get(),
    db
      .collection(EVENT_PASSES_COLLECTION)
      .where('eventId', '==', eventId)
      .get(),
  ]);

  return computeEventStatsFromDocs(event, regSnap.docs, passSnap.docs);
}
