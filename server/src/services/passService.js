import crypto from 'node:crypto';
import { getAdminDb } from '../config/firebaseAdmin.js';
import { EVENT_STATUSES, HttpError } from '../utils/eventValidation.js';
import { EVENTS_COLLECTION, sanitizeEvent } from './eventService.js';
import {
  REGISTRATION_STATUSES,
  REGISTRATION_TYPES,
  REGISTRATIONS_COLLECTION,
  sanitizeRegistration,
} from './registrationService.js';
import { ROLES } from './userService.js';

export const EVENT_PASSES_COLLECTION = 'EventPasses';

export const PASS_STATUSES = Object.freeze({
  VALID: 'valid',
  CHECKED_IN: 'checked_in',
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

/**
 * Generate a cryptographically secure, unpredictable pass token (256-bit CSPRNG).
 * Contains zero PII or guessable identifiers.
 */
export function generateSecureQrToken() {
  return crypto.randomBytes(32).toString('base64url');
}

/**
 * Compute SHA-256 hex digest for storing/verifying pass tokens.
 */
export function hashQrToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

/**
 * Strip sensitive qrTokenHash before returning any pass object to a client.
 */
export function sanitizePass(data) {
  if (!data) return null;

  return {
    passId: data.passId,
    eventId: data.eventId,
    registrationId: data.registrationId,
    participantId: data.participantId,
    participantName: data.participantName || '',
    participantEmail: data.participantEmail || '',
    status: data.status || PASS_STATUSES.VALID,
    issuedAt: formatTimestamp(data.issuedAt),
    checkedInAt: formatTimestamp(data.checkedInAt),
    checkedInBy: data.checkedInBy || null,
    checkedInByName: data.checkedInByName || null,
    updatedAt: formatTimestamp(data.updatedAt),
  };
}

function getParticipantsFromRegistration(reg) {
  if (
    reg.registrationType === REGISTRATION_TYPES.TEAM &&
    Array.isArray(reg.teamMembers) &&
    reg.teamMembers.length > 0
  ) {
    return reg.teamMembers.map((m) => ({
      uid: m.uid,
      name: m.name,
      email: m.email,
    }));
  }

  return [
    {
      uid: reg.userId,
      name: reg.studentName,
      email: reg.studentEmail,
    },
  ];
}

async function generatePassesForSingleRegistration(
  reg,
  actingStudent,
  { reissue = false } = {},
  db
) {
  if (reg.registrationStatus !== REGISTRATION_STATUSES.CONFIRMED) {
    throw new HttpError(
      400,
      'Cannot generate passes for a cancelled registration.'
    );
  }

  const eventSnap = await db.collection(EVENTS_COLLECTION).doc(reg.eventId).get();
  if (!eventSnap.exists) {
    throw new HttpError(404, 'Associated event not found.');
  }
  const event = sanitizeEvent({ eventId: eventSnap.id, ...eventSnap.data() });
  if (event.status === EVENT_STATUSES.CANCELLED) {
    throw new HttpError(400, 'Cannot generate passes for a cancelled event.');
  }

  const participants = getParticipantsFromRegistration(reg);

  const existingSnap = await db
    .collection(EVENT_PASSES_COLLECTION)
    .where('registrationId', '==', reg.registrationId)
    .get();

  const existingPassIds = existingSnap.docs.map((d) => d.id);

  return db.runTransaction(async (transaction) => {
    const now = new Date();
    const regRef = db
      .collection(REGISTRATIONS_COLLECTION)
      .doc(reg.registrationId);
    const latestRegSnap = await transaction.get(regRef);
    if (!latestRegSnap.exists) {
      throw new HttpError(404, 'Registration not found.');
    }

    const latestReg = sanitizeRegistration({
      registrationId: latestRegSnap.id,
      ...latestRegSnap.data(),
    });
    if (latestReg.registrationStatus !== REGISTRATION_STATUSES.CONFIRMED) {
      throw new HttpError(
        400,
        'Cannot generate passes for a cancelled registration.'
      );
    }

    const existingSnaps = await Promise.all(
      existingPassIds.map((id) =>
        transaction.get(db.collection(EVENT_PASSES_COLLECTION).doc(id))
      )
    );

    const byParticipant = new Map();
    for (const snap of existingSnaps) {
      if (snap.exists) {
        const d = snap.data();
        byParticipant.set(d.participantId, { passId: snap.id, ...d });
      }
    }

    const resultPasses = [];

    for (const participant of participants) {
      const existing = byParticipant.get(participant.uid);

      if (!existing) {
        const passRef = db.collection(EVENT_PASSES_COLLECTION).doc();
        const rawToken = generateSecureQrToken();
        const qrTokenHash = hashQrToken(rawToken);

        const passData = {
          passId: passRef.id,
          eventId: latestReg.eventId,
          registrationId: latestReg.registrationId,
          participantId: participant.uid,
          participantName: participant.name,
          participantEmail: participant.email,
          qrTokenHash,
          status: PASS_STATUSES.VALID,
          issuedAt: now,
          checkedInAt: null,
          checkedInBy: null,
          checkedInByName: null,
          updatedAt: now,
        };

        transaction.set(passRef, passData);
        resultPasses.push({
          ...sanitizePass(passData),
          qrToken: rawToken,
        });
      } else if (
        reissue &&
        participant.uid === actingStudent.uid &&
        existing.status === PASS_STATUSES.VALID
      ) {
        const rawToken = generateSecureQrToken();
        const qrTokenHash = hashQrToken(rawToken);
        const passRef = db
          .collection(EVENT_PASSES_COLLECTION)
          .doc(existing.passId);

        transaction.update(passRef, {
          qrTokenHash,
          updatedAt: now,
        });

        resultPasses.push({
          ...sanitizePass({ ...existing, updatedAt: now }),
          qrToken: rawToken,
        });
      } else {
        resultPasses.push(sanitizePass(existing));
      }
    }

    return resultPasses;
  });
}

/**
 * Generate QR passes for a specific registrationId or all confirmed registrations of a student.
 */
export async function generatePasses(
  { registrationId, reissue = false } = {},
  actingStudent,
  db = getAdminDb()
) {
  if (!db) {
    throw new HttpError(503, 'Firestore Admin SDK is not configured on the server.');
  }

  if (registrationId) {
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

    const isMember =
      reg.userId === actingStudent.uid ||
      reg.memberUids.includes(actingStudent.uid);
    if (!isMember) {
      throw new HttpError(
        403,
        'Forbidden: You cannot generate passes for another student registration.'
      );
    }

    return generatePassesForSingleRegistration(
      reg,
      actingStudent,
      { reissue },
      db
    );
  }

  const regsSnap = await db
    .collection(REGISTRATIONS_COLLECTION)
    .where('memberUids', 'array-contains', actingStudent.uid)
    .get();

  const confirmedRegs = regsSnap.docs
    .map((d) => sanitizeRegistration({ registrationId: d.id, ...d.data() }))
    .filter((r) => r.registrationStatus === REGISTRATION_STATUSES.CONFIRMED);

  const allPasses = [];
  for (const reg of confirmedRegs) {
    const passes = await generatePassesForSingleRegistration(
      reg,
      actingStudent,
      { reissue: false },
      db
    );
    allPasses.push(...passes);
  }

  return allPasses;
}

async function enrichPassesWithEventAndRegistration(passes, db) {
  const eventIds = Array.from(new Set(passes.map((p) => p.eventId)));
  const regIds = Array.from(new Set(passes.map((p) => p.registrationId)));

  const [eventEntries, regEntries] = await Promise.all([
    Promise.all(
      eventIds.map(async (id) => {
        const snap = await db.collection(EVENTS_COLLECTION).doc(id).get();
        return [
          id,
          snap.exists ? sanitizeEvent({ eventId: snap.id, ...snap.data() }) : null,
        ];
      })
    ),
    Promise.all(
      regIds.map(async (id) => {
        const snap = await db.collection(REGISTRATIONS_COLLECTION).doc(id).get();
        return [
          id,
          snap.exists
            ? sanitizeRegistration({ registrationId: snap.id, ...snap.data() })
            : null,
        ];
      })
    ),
  ]);

  const eventMap = new Map(eventEntries);
  const regMap = new Map(regEntries);

  return passes.map((pass) => {
    const event = eventMap.get(pass.eventId);
    const reg = regMap.get(pass.registrationId);
    return {
      ...pass,
      eventTitle: event?.title || reg?.eventTitle || 'Campus Event',
      eventCategory: event?.category || '',
      startDate: event?.startDate || '',
      endDate: event?.endDate || '',
      startTime: event?.startTime || '',
      endTime: event?.endTime || '',
      venue: event?.venue || '',
      eventStatus: event?.status || '',
      registrationType: reg?.registrationType || REGISTRATION_TYPES.INDIVIDUAL,
      teamName: reg?.teamName || '',
      registrationStatus: reg?.registrationStatus || REGISTRATION_STATUSES.CONFIRMED,
    };
  });
}

/**
 * Retrieve all passes belonging to the authenticated student.
 */
export async function listMyPasses(studentUid, db = getAdminDb()) {
  if (!db) {
    throw new HttpError(503, 'Firestore Admin SDK is not configured on the server.');
  }

  const snap = await db
    .collection(EVENT_PASSES_COLLECTION)
    .where('participantId', '==', studentUid)
    .get();

  const passes = snap.docs.map((d) =>
    sanitizePass({ passId: d.id, ...d.data() })
  );

  const enriched = await enrichPassesWithEventAndRegistration(passes, db);
  return enriched.sort((a, b) =>
    (b.issuedAt || '').localeCompare(a.issuedAt || '')
  );
}

/**
 * Retrieve an authorized single pass (student owner, event organizer, or assigned volunteer).
 */
export async function getPassById(passId, viewerUser, db = getAdminDb()) {
  if (!db) {
    throw new HttpError(503, 'Firestore Admin SDK is not configured on the server.');
  }

  const passSnap = await db.collection(EVENT_PASSES_COLLECTION).doc(passId).get();
  if (!passSnap.exists) {
    throw new HttpError(404, 'Pass not found.');
  }

  const pass = sanitizePass({ passId: passSnap.id, ...passSnap.data() });

  const [eventSnap, regSnap] = await Promise.all([
    db.collection(EVENTS_COLLECTION).doc(pass.eventId).get(),
    db.collection(REGISTRATIONS_COLLECTION).doc(pass.registrationId).get(),
  ]);

  const event = eventSnap.exists
    ? sanitizeEvent({ eventId: eventSnap.id, ...eventSnap.data() })
    : null;
  const reg = regSnap.exists
    ? sanitizeRegistration({ registrationId: regSnap.id, ...regSnap.data() })
    : null;

  let authorized = false;
  if (viewerUser.role === ROLES.STUDENT) {
    authorized =
      pass.participantId === viewerUser.uid || reg?.userId === viewerUser.uid;
  } else if (viewerUser.role === ROLES.ORGANIZER) {
    authorized = Boolean(event && event.organizerId === viewerUser.uid);
  } else if (viewerUser.role === ROLES.VOLUNTEER) {
    authorized = Boolean(
      event && event.assignedVolunteerIds.includes(viewerUser.uid)
    );
  }

  if (!authorized) {
    throw new HttpError(
      403,
      'Forbidden: You are not authorized to access this pass.'
    );
  }

  const [enriched] = await enrichPassesWithEventAndRegistration([pass], db);
  return enriched;
}
