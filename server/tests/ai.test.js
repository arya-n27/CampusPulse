import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { DEFAULT_GEMINI_MODEL, getGeminiModel } from '../src/config/aiConfig.js';
import { createGeminiService } from '../src/services/geminiService.js';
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

  return {
    collections,
    collection(name) {
      if (!collections[name]) collections[name] = new Map();
      const store = collections[name];
      return {
        doc(id) {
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
          };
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
  'tok-student': { uid: 'stu-1', name: 'Asha', email: 'asha@gmail.com' },
  'tok-org': { uid: 'org-1', name: 'Org One', email: 'org1@gmail.com' },
  'tok-vol': { uid: 'vol-1', name: 'Vol One', email: 'vol1@gmail.com' },
};

const USERS = {
  'stu-1': { uid: 'stu-1', name: 'Asha', email: 'asha@gmail.com', role: ROLES.STUDENT, isActive: true },
  'org-1': { uid: 'org-1', name: 'Org One', email: 'org1@gmail.com', role: ROLES.ORGANIZER, isActive: true },
  'vol-1': { uid: 'vol-1', name: 'Vol One', email: 'vol1@gmail.com', role: ROLES.VOLUNTEER, isActive: true },
};

const EVENTS = {
  'evt-tech-1': {
    eventId: 'evt-tech-1',
    title: 'Cloud & AI Symposium',
    description: 'Deep dive into distributed systems and Gemini AI.',
    category: 'Technical',
    venue: 'Auditorium A',
    startDate: '2026-12-12',
    endDate: '2026-12-12',
    startTime: '10:00',
    endTime: '14:00',
    registrationDeadline: '2026-12-11T23:59',
    totalSeats: 100,
    registeredCount: 25,
    availableSeats: 75,
    status: 'published',
    organizerId: 'org-1',
  },
  'evt-draft-secret': {
    eventId: 'evt-draft-secret',
    title: 'Secret Unpublished Hackathon',
    description: 'Confidential draft event.',
    category: 'Technical',
    venue: 'Secret Lab',
    startDate: '2026-12-14',
    endDate: '2026-12-14',
    startTime: '09:00',
    endTime: '17:00',
    registrationDeadline: '2026-12-13T23:59',
    totalSeats: 50,
    registeredCount: 0,
    availableSeats: 50,
    status: 'draft',
    organizerId: 'org-1',
  },
};

async function startTestServer(geminiService) {
  const db = createInMemoryFirestore({ users: USERS, events: EVENTS });
  const auth = createMockAuth(TOKENS);
  const app = createApp({
    authProvider: () => auth,
    dbProvider: () => db,
    geminiService,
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

test('Scenario 2: Missing GEMINI_API_KEY returns clear 503 error without crashing', async () => {
  const unconfiguredGemini = createGeminiService({ apiKeyProvider: () => '' });
  const { baseUrl, close } = await startTestServer(unconfiguredGemini);

  try {
    const res1 = await fetch(`${baseUrl}/api/ai/concierge`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-student', 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Which technical events are available?' }),
    });
    assert.equal(res1.status, 503);
    const data1 = await res1.json();
    assert.match(data1.message, /GEMINI_API_KEY/i);

    const res2 = await fetch(`${baseUrl}/api/ai/generate-event-draft`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-org', 'Content-Type': 'application/json' },
      body: JSON.stringify({ idea: 'React workshop for beginners', category: 'Workshop' }),
    });
    assert.equal(res2.status, 503);
  } finally {
    await close();
  }
});

test('Scenarios 1, 3, 4, 5, 6: Fest Concierge grounds in published events, hides drafts, sanitizes HTML & strips fake IDs', async () => {
  let capturedPrompt = '';
  const mockGemini = createGeminiService({
    apiKeyProvider: () => 'fake-secret-key-should-never-leak',
    sdkFactory: () => ({
      models: {
        async generateContent({ contents }) {
          capturedPrompt = contents;
          return {
            text: JSON.stringify({
              answer:
                '<b>Cloud & AI Symposium</b> is on Dec 12 at Auditorium A with 75 seats open.<script>alert(1)</script>',
              matchedEventIds: ['evt-tech-1', 'evt-draft-secret', 'hallucinated-id'],
              followUpSuggestions: ['What is the deadline?'],
            }),
          };
        },
      },
    }),
  });

  const { baseUrl, close } = await startTestServer(mockGemini);

  try {
    const res = await fetch(`${baseUrl}/api/ai/concierge`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-student', 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Which technical events are available?' }),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    const rawBody = JSON.stringify(body);

    // Scenario 13: API key never appears in responses
    assert.equal(rawBody.includes('fake-secret-key-should-never-leak'), false);

    // Scenario 5: Draft event was NOT included in Gemini prompt or matchedEvents
    assert.equal(capturedPrompt.includes('Secret Unpublished Hackathon'), false);
    assert.ok(capturedPrompt.includes('Cloud & AI Symposium'));

    // Scenario 4 & 9: Hallucinated/draft IDs stripped, <script> and HTML tags stripped
    assert.equal(body.matchedEvents.length, 1);
    assert.equal(body.matchedEvents[0].eventId, 'evt-tech-1');
    assert.equal(body.answer.includes('<script>'), false);
    assert.equal(body.answer.includes('<b>'), false);
    assert.ok(body.answer.includes('Cloud & AI Symposium'));

    // Unmatched query does not invent events
    const noMatchRes = await fetch(`${baseUrl}/api/ai/concierge`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-student', 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Are there any astronomy stargazing events?' }),
    });
    assert.equal(noMatchRes.status, 200);
    const noMatchData = await noMatchRes.json();
    assert.equal(noMatchData.matchedEvents.length, 0);
    assert.match(noMatchData.answer, /could not find/i);
  } finally {
    await close();
  }
});

test('Scenarios 7, 8, 9, 10, 14: Draft Generator role guards, structured output, and never auto-publishes', async () => {
  const mockGemini = createGeminiService({
    apiKeyProvider: () => 'fake-key',
    sdkFactory: () => ({
      models: {
        async generateContent() {
          return {
            text: JSON.stringify({
              suggestedTitle: 'Hands-On Node.js Bootcamp',
              shortSummary: 'Build practical backend APIs with Express.',
              detailedDescription: 'A comprehensive session covering REST APIs.',
              suggestedAgenda: ['09:00 Setup', '10:00 Express Routes'],
              targetAudienceDescription: 'First and second year CS students.',
              participantRequirements: ['Laptop with Node.js installed'],
            }),
          };
        },
      },
    }),
  });

  const { baseUrl, db, close } = await startTestServer(mockGemini);

  try {
    // 8 & 9: Student & Volunteer forbidden from Draft Generator; Volunteer & Organizer forbidden from Concierge
    assert.equal(
      (
        await fetch(`${baseUrl}/api/ai/generate-event-draft`, {
          method: 'POST',
          headers: { Authorization: 'Bearer tok-student', 'Content-Type': 'application/json' },
          body: JSON.stringify({ idea: 'Node workshop', category: 'Workshop' }),
        })
      ).status,
      403
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/ai/generate-event-draft`, {
          method: 'POST',
          headers: { Authorization: 'Bearer tok-vol', 'Content-Type': 'application/json' },
          body: JSON.stringify({ idea: 'Node workshop', category: 'Workshop' }),
        })
      ).status,
      403
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/ai/concierge`, {
          method: 'POST',
          headers: { Authorization: 'Bearer tok-vol', 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: 'List events' }),
        })
      ).status,
      403
    );
    assert.equal((await fetch(`${baseUrl}/api/ai/concierge`, { method: 'POST' })).status, 401);

    // 7, 10, 14: Organizer generates structured draft; Events collection remains unchanged (not auto-published)
    const initialCount = db.collections[EVENTS_COLLECTION].size;
    const orgRes = await fetch(`${baseUrl}/api/ai/generate-event-draft`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-org', 'Content-Type': 'application/json' },
      body: JSON.stringify({
        idea: 'Hands-on Node.js and Express workshop',
        category: 'Workshop',
        venue: 'Lab 3',
        eventDate: '2026-12-30',
        duration: '3 hours',
      }),
    });
    assert.equal(orgRes.status, 200);
    const data = await orgRes.json();
    assert.equal(data.isDraftOnly, true);
    assert.equal(data.draft.suggestedTitle, 'Hands-On Node.js Bootcamp');
    assert.ok(Array.isArray(data.draft.suggestedAgenda));
    assert.ok(Array.isArray(data.draft.participantRequirements));
    assert.equal(db.collections[EVENTS_COLLECTION].size, initialCount);
  } finally {
    await close();
  }
});

test('Scenarios 11 & 12: Malformed Gemini output, quota exhaustion, network errors, and timeouts handled cleanly', async () => {
  // 11: Malformed JSON -> 502
  const malformedGemini = createGeminiService({
    apiKeyProvider: () => 'fake-key',
    sdkFactory: () => ({
      models: {
        async generateContent() {
          return { text: 'Not valid JSON {{{' };
        },
      },
    }),
  });
  let srv = await startTestServer(malformedGemini);
  try {
    const res = await fetch(`${srv.baseUrl}/api/ai/generate-event-draft`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-org', 'Content-Type': 'application/json' },
      body: JSON.stringify({ idea: 'Valid event idea', category: 'Workshop' }),
    });
    assert.equal(res.status, 502);
  } finally {
    await srv.close();
  }

  // 12a: Quota exceeded -> 429
  const quotaGemini = createGeminiService({
    apiKeyProvider: () => 'fake-key',
    sdkFactory: () => ({
      models: {
        async generateContent() {
          const err = new Error('RESOURCE_EXHAUSTED: Quota exceeded');
          err.status = 429;
          throw err;
        },
      },
    }),
  });
  srv = await startTestServer(quotaGemini);
  try {
    const res = await fetch(`${srv.baseUrl}/api/ai/concierge`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-student', 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Which technical events are available?' }),
    });
    assert.equal(res.status, 429);
  } finally {
    await srv.close();
  }

  // 12b: Network error -> 503
  const netErrGemini = createGeminiService({
    apiKeyProvider: () => 'fake-key',
    sdkFactory: () => ({
      models: {
        async generateContent() {
          throw new Error('fetch failed: ENOTFOUND generativelanguage.googleapis.com');
        },
      },
    }),
  });
  srv = await startTestServer(netErrGemini);
  try {
    const res = await fetch(`${srv.baseUrl}/api/ai/concierge`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-student', 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: 'Which technical events are available?' }),
    });
    assert.equal(res.status, 503);
  } finally {
    await srv.close();
  }

  // 12c: Timeout -> 504
  const slowGemini = createGeminiService({
    apiKeyProvider: () => 'fake-key',
    timeoutMs: 30,
    sdkFactory: () => ({
      models: {
        async generateContent() {
          await new Promise((r) => setTimeout(r, 200));
          return { text: '{}' };
        },
      },
    }),
  });
  srv = await startTestServer(slowGemini);
  try {
    const res = await fetch(`${srv.baseUrl}/api/ai/generate-event-draft`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-org', 'Content-Type': 'application/json' },
      body: JSON.stringify({ idea: 'Slow event idea', category: 'Seminar' }),
    });
    assert.equal(res.status, 504);
  } finally {
    await srv.close();
  }
});

test('Model config uses gemini-3.8-flash by default, supports GEMINI_MODEL override, and falls back on 503', async () => {
  assert.equal(DEFAULT_GEMINI_MODEL, 'gemini-3.8-flash');
  const prevModel = process.env.GEMINI_MODEL;
  process.env.GEMINI_MODEL = 'gemini-custom-test';
  assert.equal(getGeminiModel(), 'gemini-custom-test');
  if (prevModel === undefined) {
    delete process.env.GEMINI_MODEL;
  } else {
    process.env.GEMINI_MODEL = prevModel;
  }
  assert.equal(getGeminiModel(), 'gemini-3.8-flash');

  const calledModels = [];
  const fallbackGemini = createGeminiService({
    apiKeyProvider: () => 'fake-key',
    model: 'gemini-3.8-flash',
    fallbackModels: ['gemini-3.5-flash'],
    sdkFactory: () => ({
      models: {
        async generateContent({ model }) {
          calledModels.push(model);
          if (model === 'gemini-3.8-flash') {
            const err = new Error('UNAVAILABLE: experiencing high demand');
            err.status = 503;
            throw err;
          }
          return {
            text: JSON.stringify({
              suggestedTitle: 'Fallback Event Title',
              shortSummary: 'Short summary here.',
              detailedDescription: 'Detailed description here.',
              suggestedAgenda: ['10:00 Welcome'],
              targetAudienceDescription: 'All students',
              participantRequirements: ['Laptop'],
            }),
          };
        },
      },
    }),
  });

  const srv = await startTestServer(fallbackGemini);
  try {
    const res = await fetch(`${srv.baseUrl}/api/ai/generate-event-draft`, {
      method: 'POST',
      headers: { Authorization: 'Bearer tok-org', 'Content-Type': 'application/json' },
      body: JSON.stringify({ idea: 'Cloud workshop for students', category: 'Workshop' }),
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.draft.suggestedTitle, 'Fallback Event Title');
    assert.deepEqual(calledModels, ['gemini-3.8-flash', 'gemini-3.5-flash']);
  } finally {
    await srv.close();
  }
});
