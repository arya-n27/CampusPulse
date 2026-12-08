import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { EVENTS_COLLECTION } from '../src/services/eventService.js';
import { ROLES, USERS_COLLECTION } from '../src/services/userService.js';

function createInMemoryFirestore({ users = {}, events = {} } = {}) {
  const collections = {
    [USERS_COLLECTION]: new Map(
      Object.entries(users).map(([id, data]) => [id, { ...data }])
    ),
    [EVENTS_COLLECTION]: new Map(
      Object.entries(events).map(([id, data]) => [id, { ...data }])
    ),
  };
  let autoIdCounter = 1;

  function makeDocRef(collectionName, docId) {
    const store = collections[collectionName];
    const id = docId || `evt-${autoIdCounter++}`;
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
        if (!existing) {
          throw new Error(`Document ${id} does not exist`);
        }
        store.set(id, { ...existing, ...fields });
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
          assert.equal(op, '==');
          return {
            async get() {
              const docs = [];
              for (const [docId, docData] of store.entries()) {
                if (docData[field] === value) {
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
    async runTransaction(fn) {
      const transaction = {
        get: (docRef) => docRef.get(),
        set: (docRef, data) => docRef.set(data),
        update: (docRef, data) => docRef.update(data),
      };
      return fn(transaction);
    },
  };
}

function createMockAuth(tokenMap) {
  return {
    async verifyIdToken(token) {
      const decoded = tokenMap[token];
      if (!decoded) {
        throw new Error('Invalid or expired ID token');
      }
      return decoded;
    },
  };
}

const TOKENS = {
  'tok-org-1': { uid: 'org-1', name: 'Org One', email: 'org1@gmail.com' },
  'tok-org-2': { uid: 'org-2', name: 'Org Two', email: 'org2@gmail.com' },
  'tok-student': { uid: 'stu-1', name: 'Student One', email: 'stu1@gmail.com' },
};

const USERS = {
  'org-1': { uid: 'org-1', name: 'Org One', email: 'org1@gmail.com', role: ROLES.ORGANIZER, isActive: true },
  'org-2': { uid: 'org-2', name: 'Org Two', email: 'org2@gmail.com', role: ROLES.ORGANIZER, isActive: true },
  'stu-1': { uid: 'stu-1', name: 'Student One', email: 'stu1@gmail.com', role: ROLES.STUDENT, isActive: true },
};

const SAMPLE_EVENT_PAYLOAD = {
  title: 'Campus AI Hackathon 2026',
  description: '24-hour student hackathon exploring generative AI solutions.',
  category: 'Hackathon',
  bannerImage: 'https://example.com/hackathon.jpg',
  venue: 'Main Auditorium',
  startDate: '2026-12-20',
  endDate: '2026-12-21',
  startTime: '09:00',
  endTime: '18:00',
  registrationDeadline: '2026-12-19T23:59',
  totalSeats: 120,
};

async function startTestServer(initialEvents = {}) {
  const db = createInMemoryFirestore({ users: USERS, events: initialEvents });
  const auth = createMockAuth(TOKENS);
  const app = createApp({
    authProvider: () => auth,
    dbProvider: () => db,
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    db,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

test('Scenario 1, 4 & 5: Organizers create draft/published events; drafts hidden from public/students', async () => {
  const { baseUrl, close } = await startTestServer();

  try {
    // Create draft event (also try spoofing organizerId & registeredCount; backend must ignore them)
    const createDraftRes = await fetch(`${baseUrl}/api/events`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer tok-org-1',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ...SAMPLE_EVENT_PAYLOAD,
        organizerId: 'org-2',
        registeredCount: 99,
        status: 'draft',
      }),
    });
    assert.equal(createDraftRes.status, 201);
    const draftData = await createDraftRes.json();
    assert.equal(draftData.event.status, 'draft');
    assert.equal(draftData.event.organizerId, 'org-1');
    assert.equal(draftData.event.registeredCount, 0);
    assert.equal(draftData.event.availableSeats, 120);

    // Draft must NOT appear in student listing
    const listBeforePublish = await fetch(`${baseUrl}/api/events`, {
      headers: { Authorization: 'Bearer tok-student' },
    });
    assert.equal(listBeforePublish.status, 200);
    const listBeforeData = await listBeforePublish.json();
    assert.equal(listBeforeData.count, 0);

    // Student cannot fetch draft details directly
    const draftDetailsForStudent = await fetch(
      `${baseUrl}/api/events/${draftData.event.eventId}`,
      { headers: { Authorization: 'Bearer tok-student' } }
    );
    assert.equal(draftDetailsForStudent.status, 404);

    // Organizer CAN view their own draft in my-events & details
    const myEventsRes = await fetch(`${baseUrl}/api/events/organizer/my-events`, {
      headers: { Authorization: 'Bearer tok-org-1' },
    });
    assert.equal(myEventsRes.status, 200);
    assert.equal((await myEventsRes.json()).count, 1);

    // Publish event -> now appears in student listings
    const pubRes = await fetch(
      `${baseUrl}/api/events/${draftData.event.eventId}/publish`,
      {
        method: 'PATCH',
        headers: { Authorization: 'Bearer tok-org-1' },
      }
    );
    assert.equal(pubRes.status, 200);
    assert.equal((await pubRes.json()).event.status, 'published');

    const listAfterPublish = await fetch(`${baseUrl}/api/events`, {
      headers: { Authorization: 'Bearer tok-student' },
    });
    const listAfterData = await listAfterPublish.json();
    assert.equal(listAfterData.count, 1);
    assert.equal(listAfterData.events[0].eventId, draftData.event.eventId);
    assert.equal(listAfterData.events[0].assignedVolunteers, undefined);
    assert.equal(listAfterData.events[0].assignedVolunteerIds, undefined);

    const detailsForStudent = await fetch(
      `${baseUrl}/api/events/${draftData.event.eventId}`,
      { headers: { Authorization: 'Bearer tok-student' } }
    );
    const studentEventData = await detailsForStudent.json();
    assert.equal(studentEventData.event.assignedVolunteers, undefined);
    assert.equal(studentEventData.event.assignedVolunteerIds, undefined);
  } finally {
    await close();
  }
});

test('Scenario 2, 3 & 7: Organizer edits own event cleanly; cross-organizer edits/cancel rejected with 403', async () => {
  const { baseUrl, close } = await startTestServer({
    'evt-existing': {
      ...SAMPLE_EVENT_PAYLOAD,
      eventId: 'evt-existing',
      registeredCount: 25,
      availableSeats: 95,
      organizerId: 'org-1',
      organizerName: 'Org One',
      status: 'published',
    },
  });

  try {
    // Reject reducing seats below current registeredCount (25)
    const tooFewSeats = await fetch(`${baseUrl}/api/events/evt-existing`, {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer tok-org-1',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ ...SAMPLE_EVENT_PAYLOAD, totalSeats: 10 }),
    });
    assert.equal(tooFewSeats.status, 400);

    // Owner updates totalSeats from 120 -> 150; availableSeats recomputed to 125
    const validUpdate = await fetch(`${baseUrl}/api/events/evt-existing`, {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer tok-org-1',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        ...SAMPLE_EVENT_PAYLOAD,
        title: 'Campus AI Hackathon (Updated)',
        totalSeats: 150,
      }),
    });
    assert.equal(validUpdate.status, 200);
    const updated = (await validUpdate.json()).event;
    assert.equal(updated.title, 'Campus AI Hackathon (Updated)');
    assert.equal(updated.registeredCount, 25);
    assert.equal(updated.availableSeats, 125);

    // Different organizer cannot edit, publish, or cancel evt-existing
    const otherEdit = await fetch(`${baseUrl}/api/events/evt-existing`, {
      method: 'PUT',
      headers: {
        Authorization: 'Bearer tok-org-2',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(SAMPLE_EVENT_PAYLOAD),
    });
    assert.equal(otherEdit.status, 403);

    const otherCancel = await fetch(`${baseUrl}/api/events/evt-existing/cancel`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer tok-org-2' },
    });
    assert.equal(otherCancel.status, 403);

    // Owner cancels event -> disappears from student listing & cannot be re-published
    const ownerCancel = await fetch(`${baseUrl}/api/events/evt-existing/cancel`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer tok-org-1' },
    });
    assert.equal(ownerCancel.status, 200);
    assert.equal((await ownerCancel.json()).event.status, 'cancelled');

    const republish = await fetch(`${baseUrl}/api/events/evt-existing/publish`, {
      method: 'PATCH',
      headers: { Authorization: 'Bearer tok-org-1' },
    });
    assert.equal(republish.status, 400);
  } finally {
    await close();
  }
});

test('Scenario 6: Combined search, category, date, venue filters & upcoming date sort', async () => {
  const { baseUrl, close } = await startTestServer({
    e1: {
      ...SAMPLE_EVENT_PAYLOAD,
      eventId: 'e1',
      title: 'Robotics Workshop',
      category: 'Workshop',
      venue: 'Lab 101',
      startDate: '2026-12-25',
      endDate: '2026-12-25',
      status: 'published',
      registeredCount: 0,
      organizerId: 'org-1',
    },
    e2: {
      ...SAMPLE_EVENT_PAYLOAD,
      eventId: 'e2',
      title: 'AI Robotics Summit',
      category: 'Technical',
      venue: 'Main Auditorium',
      startDate: '2026-12-18',
      endDate: '2026-12-19',
      status: 'published',
      registeredCount: 10,
      organizerId: 'org-1',
    },
    e3: {
      ...SAMPLE_EVENT_PAYLOAD,
      eventId: 'e3',
      title: 'Hidden Robotics Draft',
      category: 'Workshop',
      venue: 'Lab 101',
      startDate: '2026-12-15',
      endDate: '2026-12-15',
      status: 'draft',
      registeredCount: 0,
      organizerId: 'org-1',
    },
  });

  try {
    // Sorted by upcoming date: e2 (Dec 18) before e1 (Dec 25); e3 (draft) excluded
    const allRes = await fetch(`${baseUrl}/api/events`);
    const allData = await allRes.json();
    assert.equal(allData.count, 2);
    assert.deepEqual(
      allData.events.map((e) => e.eventId),
      ['e2', 'e1']
    );

    // Combined search + category + date + venue
    const filteredRes = await fetch(
      `${baseUrl}/api/events?search=robotics&category=Technical&date=2026-12-18&venue=auditorium`
    );
    const filteredData = await filteredRes.json();
    assert.equal(filteredData.count, 1);
    assert.equal(filteredData.events[0].eventId, 'e2');

    // Requesting status=draft on public/student endpoint returns empty list
    const draftFilter = await fetch(`${baseUrl}/api/events?status=draft`);
    const draftFilterData = await draftFilter.json();
    assert.equal(draftFilterData.count, 0);
  } finally {
    await close();
  }
});

test('Scenario 9: Unauthorized requests are rejected with 401/403', async () => {
  const { baseUrl, close } = await startTestServer({
    e1: {
      ...SAMPLE_EVENT_PAYLOAD,
      eventId: 'e1',
      status: 'published',
      organizerId: 'org-1',
    },
  });

  try {
    // Unauthenticated mutations & organizer routes -> 401
    assert.equal(
      (await fetch(`${baseUrl}/api/events`, { method: 'POST' })).status,
      401
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/events/organizer/my-events`)).status,
      401
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/events/e1`, { method: 'PUT' })).status,
      401
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/events/e1/publish`, { method: 'PATCH' })).status,
      401
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/events/e1/cancel`, { method: 'PATCH' })).status,
      401
    );

    // Student attempting organizer actions -> 403
    assert.equal(
      (
        await fetch(`${baseUrl}/api/events`, {
          method: 'POST',
          headers: {
            Authorization: 'Bearer tok-student',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(SAMPLE_EVENT_PAYLOAD),
        })
      ).status,
      403
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/events/organizer/my-events`, {
          headers: { Authorization: 'Bearer tok-student' },
        })
      ).status,
      403
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/events/e1/cancel`, {
          method: 'PATCH',
          headers: { Authorization: 'Bearer tok-student' },
        })
      ).status,
      403
    );
  } finally {
    await close();
  }
});
