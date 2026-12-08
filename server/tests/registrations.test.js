import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { EVENTS_COLLECTION } from '../src/services/eventService.js';
import {
  REGISTRATION_LOCKS_COLLECTION,
  REGISTRATIONS_COLLECTION,
} from '../src/services/registrationService.js';
import { ROLES, USERS_COLLECTION } from '../src/services/userService.js';

function createSerializedFirestore({ users = {}, events = {}, registrations = {} } = {}) {
  const collections = {
    [USERS_COLLECTION]: new Map(
      Object.entries(users).map(([id, data]) => [id, { ...data }])
    ),
    [EVENTS_COLLECTION]: new Map(
      Object.entries(events).map(([id, data]) => [id, { ...data }])
    ),
    [REGISTRATIONS_COLLECTION]: new Map(
      Object.entries(registrations).map(([id, data]) => [id, { ...data }])
    ),
    [REGISTRATION_LOCKS_COLLECTION]: new Map(),
  };

  let autoCounter = 1;
  let txMutex = Promise.resolve();

  function makeDocRef(collectionName, docId) {
    if (!collections[collectionName]) {
      collections[collectionName] = new Map();
    }
    const store = collections[collectionName];
    const id = docId || `${collectionName.toLowerCase()}-${autoCounter++}`;
    return {
      id,
      _collectionName: collectionName,
      async get() {
        const data = store.get(id);
        return {
          id,
          exists: Boolean(data),
          data: () => (data ? { ...data } : undefined),
        };
      },
      async set(data) {
        store.set(id, { ...data });
      },
      async update(fields) {
        const existing = store.get(id);
        if (!existing) throw new Error(`Missing doc ${collectionName}/${id}`);
        store.set(id, { ...existing, ...fields });
      },
      async delete() {
        store.delete(id);
      },
    };
  }

  return {
    collections,
    collection(name) {
      if (!collections[name]) {
        collections[name] = new Map();
      }
      const store = collections[name];
      return {
        doc(id) {
          return makeDocRef(name, id);
        },
        where(field, op, value) {
          return {
            async get() {
              const docs = [];
              for (const [docId, docData] of store.entries()) {
                const match =
                  op === '=='
                    ? docData[field] === value
                    : op === 'array-contains'
                      ? Array.isArray(docData[field]) &&
                        docData[field].includes(value)
                      : false;
                if (match) {
                  docs.push({
                    id: docId,
                    exists: true,
                    data: () => ({ ...docData }),
                  });
                }
              }
              return { docs };
            },
          };
        },
      };
    },
    runTransaction(fn) {
      const run = txMutex.then(async () => {
        const stagedWrites = [];
        const transaction = {
          get: (docRef) => docRef.get(),
          set: (docRef, data) => stagedWrites.push(() => docRef.set(data)),
          update: (docRef, data) => stagedWrites.push(() => docRef.update(data)),
          delete: (docRef) => stagedWrites.push(() => docRef.delete()),
        };
        const result = await fn(transaction);
        for (const applyWrite of stagedWrites) {
          await applyWrite();
        }
        return result;
      });
      txMutex = run.catch(() => {});
      return run;
    },
  };
}

function createMockAuth(tokenMap) {
  return {
    async verifyIdToken(token) {
      const decoded = tokenMap[token];
      if (!decoded) throw new Error('Invalid token');
      return decoded;
    },
  };
}

const TOKENS = {
  'tok-s1': { uid: 'stu-1', name: 'Asha', email: 'asha@gmail.com' },
  'tok-s2': { uid: 'stu-2', name: 'Bala', email: 'bala@gmail.com' },
  'tok-s3': { uid: 'stu-3', name: 'Chitra', email: 'chitra@gmail.com' },
  'tok-org-1': { uid: 'org-1', name: 'Org One', email: 'org1@gmail.com' },
  'tok-org-2': { uid: 'org-2', name: 'Org Two', email: 'org2@gmail.com' },
};

const USERS = {
  'stu-1': { uid: 'stu-1', name: 'Asha', email: 'asha@gmail.com', role: ROLES.STUDENT, isActive: true },
  'stu-2': { uid: 'stu-2', name: 'Bala', email: 'bala@gmail.com', role: ROLES.STUDENT, isActive: true },
  'stu-3': { uid: 'stu-3', name: 'Chitra', email: 'chitra@gmail.com', role: ROLES.STUDENT, isActive: true },
  'stu-inactive': { uid: 'stu-inactive', name: 'Inactive', email: 'inactive@gmail.com', role: ROLES.STUDENT, isActive: false },
  'org-1': { uid: 'org-1', name: 'Org One', email: 'org1@gmail.com', role: ROLES.ORGANIZER, isActive: true },
  'org-2': { uid: 'org-2', name: 'Org Two', email: 'org2@gmail.com', role: ROLES.ORGANIZER, isActive: true },
};

function makeEvents() {
  return {
    'evt-ind': {
      eventId: 'evt-ind',
      title: 'Tech Talk',
      description: 'Individual tech seminar.',
      category: 'Seminar',
      venue: 'Auditorium',
      startDate: '2026-12-20',
      endDate: '2026-12-20',
      startTime: '10:00',
      endTime: '12:00',
      registrationDeadline: '2026-12-19T23:59',
      totalSeats: 10,
      registeredCount: 0,
      availableSeats: 10,
      participationMode: 'individual',
      organizerId: 'org-1',
      organizerName: 'Org One',
      status: 'published',
    },
    'evt-team': {
      eventId: 'evt-team',
      title: 'AI Hackathon',
      description: 'Multi-day hackathon for teams.',
      category: 'Hackathon',
      venue: 'Innovation Center',
      startDate: '2026-12-20',
      endDate: '2026-12-22',
      startTime: '09:00',
      endTime: '18:00',
      registrationDeadline: '2026-12-19T23:59',
      totalSeats: 10,
      registeredCount: 0,
      availableSeats: 10,
      participationMode: 'team',
      minTeamSize: 2,
      maxTeamSize: 3,
      organizerId: 'org-1',
      organizerName: 'Org One',
      status: 'published',
    },
    'evt-clash': {
      eventId: 'evt-clash',
      title: 'Cloud Workshop',
      description: 'Overlaps with AI Hackathon on Dec 21.',
      category: 'Workshop',
      venue: 'Lab 2',
      startDate: '2026-12-21',
      endDate: '2026-12-21',
      startTime: '11:00',
      endTime: '13:00',
      registrationDeadline: '2026-12-20T23:59',
      totalSeats: 20,
      registeredCount: 0,
      availableSeats: 20,
      participationMode: 'both',
      minTeamSize: 2,
      maxTeamSize: 4,
      organizerId: 'org-1',
      organizerName: 'Org One',
      status: 'published',
    },
    'evt-one-seat': {
      eventId: 'evt-one-seat',
      title: 'VIP Fireside Chat',
      description: 'Only one seat left.',
      category: 'Seminar',
      venue: 'Room 101',
      startDate: '2026-12-28',
      endDate: '2026-12-28',
      startTime: '15:00',
      endTime: '16:00',
      registrationDeadline: '2026-12-27T23:59',
      totalSeats: 1,
      registeredCount: 0,
      availableSeats: 1,
      participationMode: 'individual',
      organizerId: 'org-1',
      organizerName: 'Org One',
      status: 'published',
    },
    'evt-expired': {
      eventId: 'evt-expired',
      title: 'Past Deadline Event',
      description: 'Registration closed.',
      category: 'Other',
      venue: 'Hall C',
      startDate: '2026-12-29',
      endDate: '2026-12-29',
      startTime: '10:00',
      endTime: '12:00',
      registrationDeadline: '2025-01-01T00:00',
      totalSeats: 50,
      registeredCount: 0,
      availableSeats: 50,
      participationMode: 'individual',
      organizerId: 'org-1',
      organizerName: 'Org One',
      status: 'published',
    },
    'evt-draft': {
      eventId: 'evt-draft',
      title: 'Draft Event',
      description: 'Not published yet.',
      category: 'Other',
      venue: 'Hall D',
      startDate: '2026-12-30',
      endDate: '2026-12-30',
      startTime: '10:00',
      endTime: '12:00',
      registrationDeadline: '2026-12-29T23:59',
      totalSeats: 50,
      registeredCount: 0,
      availableSeats: 50,
      participationMode: 'individual',
      organizerId: 'org-1',
      organizerName: 'Org One',
      status: 'draft',
    },
  };
}

async function startTestServer(extraEvents = {}) {
  const db = createSerializedFirestore({
    users: USERS,
    events: { ...makeEvents(), ...extraEvents },
  });
  const auth = createMockAuth(TOKENS);
  const app = createApp({ authProvider: () => auth, dbProvider: () => db });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    db,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

test('Scenarios 1, 2, 7, 14, 15: Individual registration, duplicate guard, seat update & idempotent cancellation', async () => {
  const { baseUrl, db, close } = await startTestServer();
  try {
    // 1 & 7: Individual registration succeeds and consumes 1 seat
    const res1 = await fetch(`${baseUrl}/api/registrations`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer tok-s1',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ eventId: 'evt-ind', registrationType: 'individual' }),
    });
    assert.equal(res1.status, 201);
    const data1 = await res1.json();
    assert.equal(data1.registration.participantCount, 1);
    assert.equal(data1.registration.registrationStatus, 'confirmed');
    assert.equal(db.collections[EVENTS_COLLECTION].get('evt-ind').registeredCount, 1);
    assert.equal(db.collections[EVENTS_COLLECTION].get('evt-ind').availableSeats, 9);

    // 2: Duplicate registration rejected with 409
    const dupRes = await fetch(`${baseUrl}/api/registrations`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer tok-s1',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ eventId: 'evt-ind', registrationType: 'individual' }),
    });
    assert.equal(dupRes.status, 409);

    // 14: Cancellation releases seat and preserves cancelled history
    const cancelRes = await fetch(
      `${baseUrl}/api/registrations/${data1.registration.registrationId}`,
      { method: 'DELETE', headers: { Authorization: 'Bearer tok-s1' } }
    );
    assert.equal(cancelRes.status, 200);
    const cancelData = await cancelRes.json();
    assert.equal(cancelData.registration.registrationStatus, 'cancelled');
    assert.equal(db.collections[EVENTS_COLLECTION].get('evt-ind').registeredCount, 0);
    assert.equal(db.collections[EVENTS_COLLECTION].get('evt-ind').availableSeats, 10);

    // 15: Repeated cancellation rejected and does not release seats twice
    const repeatCancel = await fetch(
      `${baseUrl}/api/registrations/${data1.registration.registrationId}`,
      { method: 'DELETE', headers: { Authorization: 'Bearer tok-s1' } }
    );
    assert.equal(repeatCancel.status, 400);
    assert.equal(db.collections[EVENTS_COLLECTION].get('evt-ind').registeredCount, 0);
  } finally {
    await close();
  }
});

test('Scenarios 3, 4, 5, 6, 8: Team registration, teammate verification, duplicate & size checks, seat consumption', async () => {
  const { baseUrl, db, close } = await startTestServer();
  try {
    // 4: Unverified / inactive / non-student teammate rejected
    const unknownMate = await fetch(`${baseUrl}/api/registrations`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-s1', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: 'evt-team',
        registrationType: 'team',
        teamName: 'Alpha',
        memberEmails: ['nobody@gmail.com'],
      }),
    });
    assert.equal(unknownMate.status, 400);

    const inactiveMate = await fetch(`${baseUrl}/api/registrations`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-s1', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: 'evt-team',
        registrationType: 'team',
        teamName: 'Alpha',
        memberEmails: ['inactive@gmail.com'],
      }),
    });
    assert.equal(inactiveMate.status, 400);

    const orgMate = await fetch(`${baseUrl}/api/registrations`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-s1', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: 'evt-team',
        registrationType: 'team',
        teamName: 'Alpha',
        memberEmails: ['org1@gmail.com'],
      }),
    });
    assert.equal(orgMate.status, 400);

    // 5: Duplicate teammate (leader or repeated email) rejected
    const dupLeader = await fetch(`${baseUrl}/api/registrations`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-s1', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: 'evt-team',
        registrationType: 'team',
        teamName: 'Alpha',
        memberEmails: ['asha@gmail.com'],
      }),
    });
    assert.equal(dupLeader.status, 400);

    const dupMate = await fetch(`${baseUrl}/api/registrations`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-s1', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: 'evt-team',
        registrationType: 'team',
        teamName: 'Alpha',
        memberEmails: ['bala@gmail.com', 'bala@gmail.com'],
      }),
    });
    assert.equal(dupMate.status, 400);

    // 6: Team size validation (min 2, max 3 -> 1 member too small, 4 too large)
    const tooSmall = await fetch(`${baseUrl}/api/registrations`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-s1', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: 'evt-team',
        registrationType: 'team',
        teamName: 'Solo',
        memberEmails: [],
      }),
    });
    assert.equal(tooSmall.status, 400);

    // 3 & 8: Valid 3-member team consumes 3 seats atomically
    const validTeam = await fetch(`${baseUrl}/api/registrations`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-s1', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: 'evt-team',
        registrationType: 'team',
        teamName: 'Pulse Builders',
        memberEmails: ['bala@gmail.com', 'chitra@gmail.com'],
      }),
    });
    assert.equal(validTeam.status, 201);
    const teamData = await validTeam.json();
    assert.equal(teamData.registration.participantCount, 3);
    assert.equal(teamData.registration.teamMembers.length, 3);
    assert.equal(db.collections[EVENTS_COLLECTION].get('evt-team').registeredCount, 3);
    assert.equal(db.collections[EVENTS_COLLECTION].get('evt-team').availableSeats, 7);

    // Teammate Bala cannot join the same event again via another registration
    const secondRegByMate = await fetch(`${baseUrl}/api/registrations`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-s2', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: 'evt-team',
        registrationType: 'team',
        teamName: 'Bala Team',
        memberEmails: ['chitra@gmail.com'],
      }),
    });
    assert.equal(secondRegByMate.status, 409);

    // Cancelling team registration releases all 3 seats
    const cancelTeam = await fetch(
      `${baseUrl}/api/registrations/${teamData.registration.registrationId}`,
      { method: 'DELETE', headers: { Authorization: 'Bearer tok-s1' } }
    );
    assert.equal(cancelTeam.status, 200);
    assert.equal(db.collections[EVENTS_COLLECTION].get('evt-team').registeredCount, 0);
    assert.equal(db.collections[EVENTS_COLLECTION].get('evt-team').availableSeats, 10);
  } finally {
    await close();
  }
});

test('Scenario 9: Concurrent registrations cannot exceed event capacity', async () => {
  const { baseUrl, db, close } = await startTestServer();
  try {
    const [r1, r2] = await Promise.all([
      fetch(`${baseUrl}/api/registrations`, {
        method: 'POST',
        headers: { Authorization: 'Bearer tok-s1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventId: 'evt-one-seat', registrationType: 'individual' }),
      }),
      fetch(`${baseUrl}/api/registrations`, {
        method: 'POST',
        headers: { Authorization: 'Bearer tok-s2', 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventId: 'evt-one-seat', registrationType: 'individual' }),
      }),
    ]);

    const statuses = [r1.status, r2.status].sort();
    assert.deepEqual(statuses, [201, 409]);
    assert.equal(db.collections[EVENTS_COLLECTION].get('evt-one-seat').registeredCount, 1);
    assert.equal(db.collections[EVENTS_COLLECTION].get('evt-one-seat').availableSeats, 0);
  } finally {
    await close();
  }
});

test('Scenarios 10, 11, 12: Multi-day schedule conflicts warn, allow explicit confirmation, and check teammates', async () => {
  const { baseUrl, close } = await startTestServer();
  try {
    // Student 2 registers for evt-clash (Dec 21, 11:00-13:00)
    const rClash = await fetch(`${baseUrl}/api/registrations`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-s2', 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId: 'evt-clash', registrationType: 'individual' }),
    });
    assert.equal(rClash.status, 201);

    // 10 & 12: Student 1 forms a team with Student 2 for evt-team (Dec 20-22) -> detects Bala's clash!
    const checkRes = await fetch(`${baseUrl}/api/registrations/check-conflicts`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-s1', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: 'evt-team',
        registrationType: 'team',
        teamName: 'Conflict Testers',
        memberEmails: ['bala@gmail.com'],
      }),
    });
    assert.equal(checkRes.status, 200);
    const checkData = await checkRes.json();
    assert.equal(checkData.hasConflicts, true);
    assert.equal(checkData.conflicts[0].eventId, 'evt-clash');
    assert.equal(checkData.conflicts[0].affectedMembers[0].uid, 'stu-2');

    // Without confirmScheduleConflict -> 409 warning
    const blockedWithoutAck = await fetch(`${baseUrl}/api/registrations`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-s1', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: 'evt-team',
        registrationType: 'team',
        teamName: 'Conflict Testers',
        memberEmails: ['bala@gmail.com'],
      }),
    });
    assert.equal(blockedWithoutAck.status, 409);

    // 11: With confirmScheduleConflict: true -> succeeds 201 & records acknowledgement
    const confirmedWithAck = await fetch(`${baseUrl}/api/registrations`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-s1', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: 'evt-team',
        registrationType: 'team',
        teamName: 'Conflict Testers',
        memberEmails: ['bala@gmail.com'],
        confirmScheduleConflict: true,
      }),
    });
    assert.equal(confirmedWithAck.status, 201);
    const ackData = await confirmedWithAck.json();
    assert.equal(ackData.registration.conflictAcknowledged, true);
  } finally {
    await close();
  }
});

test('Scenarios 13, 16, 17: Deadlines, unpublished events, auth guards, and cross-organizer isolation', async () => {
  const { baseUrl, close } = await startTestServer();
  try {
    // 13: Expired deadline and draft event rejected
    const expiredRes = await fetch(`${baseUrl}/api/registrations`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-s1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId: 'evt-expired', registrationType: 'individual' }),
    });
    assert.equal(expiredRes.status, 400);

    const draftRes = await fetch(`${baseUrl}/api/registrations`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-s1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId: 'evt-draft', registrationType: 'individual' }),
    });
    assert.equal(draftRes.status, 400);

    // Create valid registration for student 1
    const regRes = await fetch(`${baseUrl}/api/registrations`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-s1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId: 'evt-ind', registrationType: 'individual' }),
    });
    const regId = (await regRes.json()).registration.registrationId;

    // 16: Unauthenticated & wrong-role / wrong-student requests rejected
    assert.equal((await fetch(`${baseUrl}/api/registrations/my`)).status, 401);
    assert.equal(
      (
        await fetch(`${baseUrl}/api/registrations`, {
          method: 'POST',
          headers: { Authorization: 'Bearer tok-org-1', 'Content-Type': 'application/json' },
          body: JSON.stringify({ eventId: 'evt-ind', registrationType: 'individual' }),
        })
      ).status,
      403
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/registrations/${regId}`, {
          headers: { Authorization: 'Bearer tok-s2' },
        })
      ).status,
      403
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/registrations/${regId}`, {
          method: 'DELETE',
          headers: { Authorization: 'Bearer tok-s2' },
        })
      ).status,
      403
    );

    // 17: Owning organizer can view evt-ind registrations; other organizer gets 403
    const ownerList = await fetch(`${baseUrl}/api/registrations/event/evt-ind`, {
      headers: { Authorization: 'Bearer tok-org-1' },
    });
    assert.equal(ownerList.status, 200);
    assert.equal((await ownerList.json()).count, 1);

    const otherOrgList = await fetch(`${baseUrl}/api/registrations/event/evt-ind`, {
      headers: { Authorization: 'Bearer tok-org-2' },
    });
    assert.equal(otherOrgList.status, 403);

    const otherOrgCancel = await fetch(`${baseUrl}/api/registrations/${regId}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer tok-org-2' },
    });
    assert.equal(otherOrgCancel.status, 403);
  } finally {
    await close();
  }
});
