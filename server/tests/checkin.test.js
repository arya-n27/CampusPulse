import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { EVENTS_COLLECTION } from '../src/services/eventService.js';
import { EVENT_PASSES_COLLECTION } from '../src/services/passService.js';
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
    [EVENT_PASSES_COLLECTION]: new Map(),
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
  'tok-org-1': { uid: 'org-1', name: 'Org One', email: 'org1@gmail.com' },
  'tok-org-2': { uid: 'org-2', name: 'Org Two', email: 'org2@gmail.com' },
  'tok-vol-1': { uid: 'vol-1', name: 'Vol Assigned', email: 'vol1@gmail.com' },
  'tok-vol-2': { uid: 'vol-2', name: 'Vol Unrelated', email: 'vol2@gmail.com' },
};

const USERS = {
  'stu-1': { uid: 'stu-1', name: 'Asha', email: 'asha@gmail.com', role: ROLES.STUDENT, isActive: true },
  'stu-2': { uid: 'stu-2', name: 'Bala', email: 'bala@gmail.com', role: ROLES.STUDENT, isActive: true },
  'org-1': { uid: 'org-1', name: 'Org One', email: 'org1@gmail.com', role: ROLES.ORGANIZER, isActive: true },
  'org-2': { uid: 'org-2', name: 'Org Two', email: 'org2@gmail.com', role: ROLES.ORGANIZER, isActive: true },
  'vol-1': { uid: 'vol-1', name: 'Vol Assigned', email: 'vol1@gmail.com', role: ROLES.VOLUNTEER, isActive: true },
  'vol-2': { uid: 'vol-2', name: 'Vol Unrelated', email: 'vol2@gmail.com', role: ROLES.VOLUNTEER, isActive: true },
};

function makeInitialEvents() {
  return {
    'evt-main': {
      eventId: 'evt-main',
      title: 'Campus Pulse Fest',
      description: 'Annual campus fest.',
      category: 'Cultural',
      venue: 'Main Ground',
      startDate: '2026-12-25',
      endDate: '2026-12-25',
      startTime: '10:00',
      endTime: '18:00',
      registrationDeadline: '2026-12-24T23:59',
      totalSeats: 100,
      registeredCount: 0,
      availableSeats: 100,
      participationMode: 'both',
      minTeamSize: 2,
      maxTeamSize: 4,
      organizerId: 'org-1',
      organizerName: 'Org One',
      assignedVolunteerIds: ['vol-1'],
      assignedVolunteers: [{ uid: 'vol-1', name: 'Vol Assigned', email: 'vol1@gmail.com' }],
      status: 'published',
    },
    'evt-other': {
      eventId: 'evt-other',
      title: 'Other Organizer Event',
      description: 'Belongs to org-2.',
      category: 'Seminar',
      venue: 'Room 202',
      startDate: '2026-12-26',
      endDate: '2026-12-26',
      startTime: '11:00',
      endTime: '13:00',
      registrationDeadline: '2026-12-25T23:59',
      totalSeats: 50,
      registeredCount: 0,
      availableSeats: 50,
      participationMode: 'individual',
      organizerId: 'org-2',
      organizerName: 'Org Two',
      assignedVolunteerIds: [],
      assignedVolunteers: [],
      status: 'published',
    },
  };
}

async function startTestServer() {
  const db = createSerializedFirestore({
    users: USERS,
    events: makeInitialEvents(),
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

test('Scenarios 1, 2, 3, 10: Individual & team pass generation, no hash leakage, cancelled pass guard, cross-student isolation', async () => {
  const { baseUrl, db, close } = await startTestServer();
  try {
    // 1: Confirmed individual registration receives 1 QR pass
    const regIndRes = await fetch(`${baseUrl}/api/registrations`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-s1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId: 'evt-main', registrationType: 'individual' }),
    });
    const regIndId = (await regIndRes.json()).registration.registrationId;

    const genIndRes = await fetch(`${baseUrl}/api/passes/generate`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-s1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ registrationId: regIndId }),
    });
    assert.equal(genIndRes.status, 200);
    const genIndData = await genIndRes.json();
    assert.equal(genIndData.count, 1);
    const passInd = genIndData.passes[0];
    assert.ok(passInd.qrToken && passInd.qrToken.length >= 32);
    assert.equal(passInd.qrTokenHash, undefined);
    assert.equal(passInd.status, 'valid');
    // Stored DB doc MUST store qrTokenHash, NOT plaintext qrToken
    const storedPass = db.collections[EVENT_PASSES_COLLECTION].get(passInd.passId);
    assert.ok(storedPass.qrTokenHash);
    assert.equal(storedPass.qrToken, undefined);

    // 10: Student 2 cannot access Student 1's pass or generate passes for Student 1's reg
    const crossRead = await fetch(`${baseUrl}/api/passes/${passInd.passId}`, {
      headers: { Authorization: 'Bearer tok-s2' },
    });
    assert.equal(crossRead.status, 403);

    const crossGen = await fetch(`${baseUrl}/api/passes/generate`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-s2', 'Content-Type': 'application/json' },
      body: JSON.stringify({ registrationId: regIndId }),
    });
    assert.equal(crossGen.status, 403);

    // 3: Cancel registration -> pass becomes cancelled; cannot generate new pass or check in cancelled pass
    const cancelRes = await fetch(`${baseUrl}/api/registrations/${regIndId}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer tok-s1' },
    });
    assert.equal(cancelRes.status, 200);
    assert.equal(
      db.collections[EVENT_PASSES_COLLECTION].get(passInd.passId).status,
      'cancelled'
    );

    const genCancelled = await fetch(`${baseUrl}/api/passes/generate`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-s1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ registrationId: regIndId }),
    });
    assert.equal(genCancelled.status, 400);

    const checkInCancelled = await fetch(`${baseUrl}/api/check-in/verify`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-vol-1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId: 'evt-main', token: passInd.qrToken }),
    });
    assert.equal(checkInCancelled.status, 400);

    // 2: Confirmed team registration receives a separate pass for each verified participant
    const regTeamRes = await fetch(`${baseUrl}/api/registrations`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-s1', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: 'evt-main',
        registrationType: 'team',
        teamName: 'Pulse Duo',
        memberEmails: ['bala@gmail.com'],
      }),
    });
    assert.equal(regTeamRes.status, 201);
    const regTeamId = (await regTeamRes.json()).registration.registrationId;

    const genTeamRes = await fetch(`${baseUrl}/api/passes/generate`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-s1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ registrationId: regTeamId }),
    });
    assert.equal(genTeamRes.status, 200);
    const genTeamData = await genTeamRes.json();
    assert.equal(genTeamData.count, 2);
    assert.notEqual(genTeamData.passes[0].passId, genTeamData.passes[1].passId);
    assert.notEqual(genTeamData.passes[0].qrToken, genTeamData.passes[1].qrToken);

    // Student 2 sees their own team pass in GET /api/passes/my (without qrTokenHash)
    const s2MyPasses = await fetch(`${baseUrl}/api/passes/my`, {
      headers: { Authorization: 'Bearer tok-s2' },
    });
    assert.equal(s2MyPasses.status, 200);
    const s2Data = await s2MyPasses.json();
    assert.equal(s2Data.count, 1);
    assert.equal(s2Data.passes[0].participantId, 'stu-2');
    assert.equal(s2Data.passes[0].qrTokenHash, undefined);
  } finally {
    await close();
  }
});

test('Scenarios 4, 5, 6, 7, 8: Token verification, tampered/invalid rejection, duplicate scan & concurrent race protection', async () => {
  const { baseUrl, close } = await startTestServer();
  try {
    const regRes = await fetch(`${baseUrl}/api/registrations`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-s1', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: 'evt-main',
        registrationType: 'team',
        teamName: 'Check-In Testers',
        memberEmails: ['bala@gmail.com'],
      }),
    });
    const regId = (await regRes.json()).registration.registrationId;

    const genRes = await fetch(`${baseUrl}/api/passes/generate`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-s1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ registrationId: regId }),
    });
    const passes = (await genRes.json()).passes;
    const passAsha = passes.find((p) => p.participantId === 'stu-1');
    const passBala = passes.find((p) => p.participantId === 'stu-2');

    // 5 & 6: Invalid and modified tokens rejected
    const invalidRes = await fetch(`${baseUrl}/api/check-in/verify`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-vol-1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId: 'evt-main', token: 'completely-fake-token' }),
    });
    assert.equal(invalidRes.status, 404);

    const modifiedToken = `${passAsha.qrToken.slice(0, -1)}X`;
    const tamperedRes = await fetch(`${baseUrl}/api/check-in/verify`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-vol-1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId: 'evt-main', token: modifiedToken }),
    });
    assert.equal(tamperedRes.status, 404);

    // 4: Valid token accepted
    const validRes = await fetch(`${baseUrl}/api/check-in/verify`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-vol-1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId: 'evt-main', token: passAsha.qrToken }),
    });
    assert.equal(validRes.status, 200);
    const validData = await validRes.json();
    assert.equal(validData.pass.status, 'checked_in');
    assert.equal(validData.pass.checkedInBy, 'vol-1');
    assert.equal(validData.pass.qrTokenHash, undefined);
    const originalTimestamp = validData.pass.checkedInAt;

    // 7: Duplicate scan rejected with 409 without mutating original check-in timestamp
    const dupRes = await fetch(`${baseUrl}/api/check-in/verify`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-vol-1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId: 'evt-main', token: passAsha.qrToken }),
    });
    assert.equal(dupRes.status, 409);
    const dupData = await dupRes.json();
    assert.equal(dupData.code, 'ALREADY_CHECKED_IN');
    assert.equal(dupData.pass.checkedInAt, originalTimestamp);

    // 8: Simultaneous scans of Bala's pass cannot create duplicate check-ins
    const [scan1, scan2] = await Promise.all([
      fetch(`${baseUrl}/api/check-in/verify`, {
        method: 'POST',
        headers: { Authorization: 'Bearer tok-vol-1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventId: 'evt-main', token: passBala.qrToken }),
      }),
      fetch(`${baseUrl}/api/check-in/verify`, {
        method: 'POST',
        headers: { Authorization: 'Bearer tok-vol-1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventId: 'evt-main', token: passBala.qrToken }),
      }),
    ]);
    assert.deepEqual([scan1.status, scan2.status].sort(), [200, 409]);
  } finally {
    await close();
  }
});

test('Scenarios 9, 11, 15: Volunteer authorization, organizer check-in stats, volunteer assignment & live stat updates', async () => {
  const { baseUrl, close } = await startTestServer();
  try {
    // Register & generate pass for Asha on evt-main
    const regRes = await fetch(`${baseUrl}/api/registrations`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-s1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId: 'evt-main', registrationType: 'individual' }),
    });
    const regId = (await regRes.json()).registration.registrationId;
    const genRes = await fetch(`${baseUrl}/api/passes/generate`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-s1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ registrationId: regId }),
    });
    const passAsha = (await genRes.json()).passes[0];

    // 9: Unassigned volunteer (vol-2) sees 0 events and cannot check in or read stats for evt-main
    const vol2Events = await fetch(`${baseUrl}/api/check-in/events`, {
      headers: { Authorization: 'Bearer tok-vol-2' },
    });
    assert.equal(vol2Events.status, 200);
    assert.equal((await vol2Events.json()).count, 0);

    const vol2Verify = await fetch(`${baseUrl}/api/check-in/verify`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-vol-2', 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId: 'evt-main', token: passAsha.qrToken }),
    });
    assert.equal(vol2Verify.status, 403);

    const vol2Stats = await fetch(`${baseUrl}/api/check-in/events/evt-main/stats`, {
      headers: { Authorization: 'Bearer tok-vol-2' },
    });
    assert.equal(vol2Stats.status, 403);

    // Assigned volunteer checks in Asha -> stats update from 0/1 to 1/1 (100%)
    const beforeStats = await (
      await fetch(`${baseUrl}/api/check-in/events/evt-main/stats`, {
        headers: { Authorization: 'Bearer tok-org-1' },
      })
    ).json();
    assert.equal(beforeStats.stats.totalExpected, 1);
    assert.equal(beforeStats.stats.checkedInCount, 0);
    assert.equal(beforeStats.stats.remainingCount, 1);

    const checkInRes = await fetch(`${baseUrl}/api/check-in/verify`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-vol-1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ eventId: 'evt-main', token: passAsha.qrToken }),
    });
    assert.equal(checkInRes.status, 200);

    // 11 & 15: Owning organizer (org-1) sees updated check-in stats; other organizer (org-2) gets 403
    const afterStatsRes = await fetch(
      `${baseUrl}/api/check-in/events/evt-main/stats`,
      { headers: { Authorization: 'Bearer tok-org-1' } }
    );
    assert.equal(afterStatsRes.status, 200);
    const afterStats = await afterStatsRes.json();
    assert.equal(afterStats.stats.checkedInCount, 1);
    assert.equal(afterStats.stats.remainingCount, 0);
    assert.equal(afterStats.stats.progressPercent, 100);
    assert.equal(afterStats.recentCheckIns.length, 1);

    const otherOrgStats = await fetch(
      `${baseUrl}/api/check-in/events/evt-main/stats`,
      { headers: { Authorization: 'Bearer tok-org-2' } }
    );
    assert.equal(otherOrgStats.status, 403);

    // Organizer can assign vol-2 -> vol-2 now sees evt-main in /api/check-in/events
    const assignRes = await fetch(`${baseUrl}/api/events/evt-main/volunteers`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-org-1', 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'vol2@gmail.com' }),
    });
    assert.equal(assignRes.status, 200);

    const vol2EventsAfter = await (
      await fetch(`${baseUrl}/api/check-in/events`, {
        headers: { Authorization: 'Bearer tok-vol-2' },
      })
    ).json();
    assert.equal(vol2EventsAfter.count, 1);
  } finally {
    await close();
  }
});
