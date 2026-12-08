import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { EVENTS_COLLECTION } from '../src/services/eventService.js';
import { EVENT_PASSES_COLLECTION } from '../src/services/passService.js';
import { REGISTRATIONS_COLLECTION } from '../src/services/registrationService.js';
import { ROLES, USERS_COLLECTION } from '../src/services/userService.js';
import { escapeCsvCell, neutralizeCsvFormula } from '../src/utils/csvExport.js';

function createInMemoryFirestore({
  users = {},
  events = {},
  registrations = {},
  passes = {},
} = {}) {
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
    [EVENT_PASSES_COLLECTION]: new Map(
      Object.entries(passes).map(([id, data]) => [id, { ...data }])
    ),
  };

  return {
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
  'tok-org-1': { uid: 'org-1', name: 'Org One', email: 'org1@gmail.com' },
  'tok-org-2': { uid: 'org-2', name: 'Org Two', email: 'org2@gmail.com' },
  'tok-student': { uid: 'stu-1', name: 'Student One', email: 'stu1@gmail.com' },
  'tok-vol': { uid: 'vol-1', name: 'Vol One', email: 'vol1@gmail.com' },
};

const USERS = {
  'org-1': { uid: 'org-1', name: 'Org One', email: 'org1@gmail.com', role: ROLES.ORGANIZER, isActive: true },
  'org-2': { uid: 'org-2', name: 'Org Two', email: 'org2@gmail.com', role: ROLES.ORGANIZER, isActive: true },
  'stu-1': { uid: 'stu-1', name: 'Student One', email: 'stu1@gmail.com', role: ROLES.STUDENT, isActive: true },
  'vol-1': { uid: 'vol-1', name: 'Vol One', email: 'vol1@gmail.com', role: ROLES.VOLUNTEER, isActive: true },
};

const SAMPLE_EVENTS = {
  'evt-1': {
    eventId: 'evt-1',
    title: 'AI Hackathon, "Edition 1"',
    category: 'Hackathon',
    venue: 'Hall A',
    startDate: '2026-12-15',
    endDate: '2026-12-16',
    startTime: '09:00',
    endTime: '18:00',
    totalSeats: 100,
    registeredCount: 4,
    availableSeats: 96,
    status: 'published',
    organizerId: 'org-1',
    createdAt: '2026-12-01T10:00:00.000Z',
  },
  'evt-2': {
    eventId: 'evt-2',
    title: 'Design Draft',
    category: 'Workshop',
    venue: 'Lab 2',
    startDate: '2026-12-22',
    endDate: '2026-12-22',
    startTime: '10:00',
    endTime: '12:00',
    totalSeats: 40,
    registeredCount: 0,
    availableSeats: 40,
    status: 'draft',
    organizerId: 'org-1',
    createdAt: '2026-12-02T10:00:00.000Z',
  },
  'evt-3': {
    eventId: 'evt-3',
    title: 'Cancelled Expo',
    category: 'Cultural',
    venue: 'Ground',
    startDate: '2026-12-28',
    endDate: '2026-12-28',
    startTime: '14:00',
    endTime: '17:00',
    totalSeats: 80,
    registeredCount: 0,
    availableSeats: 80,
    status: 'cancelled',
    organizerId: 'org-1',
    createdAt: '2026-12-03T10:00:00.000Z',
  },
  'evt-other-org': {
    eventId: 'evt-other-org',
    title: 'Secret Org Two Event',
    category: 'Technical',
    venue: 'Room 9',
    startDate: '2026-12-20',
    endDate: '2026-12-20',
    startTime: '11:00',
    endTime: '13:00',
    totalSeats: 50,
    registeredCount: 1,
    availableSeats: 49,
    status: 'published',
    organizerId: 'org-2',
    createdAt: '2026-12-01T10:00:00.000Z',
  },
};

const SAMPLE_REGISTRATIONS = {
  'reg-1': {
    registrationId: 'reg-1',
    eventId: 'evt-1',
    eventTitle: 'AI Hackathon, "Edition 1"',
    userId: 'stu-1',
    studentName: '=CMD|"/C calc"!A0',
    studentEmail: 'asha@gmail.com',
    registrationType: 'individual',
    teamName: '',
    teamMembers: [],
    memberUids: ['stu-1'],
    participantCount: 1,
    registrationStatus: 'confirmed',
    registeredAt: '2026-12-05T09:00:00.000Z',
  },
  'reg-2': {
    registrationId: 'reg-2',
    eventId: 'evt-1',
    eventTitle: 'AI Hackathon, "Edition 1"',
    userId: 'stu-2',
    studentName: 'Aarav शर्मा\nLine2',
    studentEmail: 'aarav@gmail.com',
    registrationType: 'team',
    teamName: '+SUM(1,2)',
    teamMembers: [
      { uid: 'stu-2', name: 'Aarav शर्मा', email: 'aarav@gmail.com', isLeader: true },
      { uid: 'stu-3', name: 'Priya', email: 'priya@gmail.com', isLeader: false },
      { uid: 'stu-4', name: 'Zayd', email: 'zayd@gmail.com', isLeader: false },
    ],
    memberUids: ['stu-2', 'stu-3', 'stu-4'],
    participantCount: 3,
    registrationStatus: 'confirmed',
    registeredAt: '2026-12-06T11:30:00.000Z',
  },
  'reg-3': {
    registrationId: 'reg-3',
    eventId: 'evt-1',
    eventTitle: 'AI Hackathon, "Edition 1"',
    userId: 'stu-5',
    studentName: 'Cancelled User',
    studentEmail: 'cancelled@gmail.com',
    registrationType: 'individual',
    teamName: '',
    teamMembers: [],
    memberUids: ['stu-5'],
    participantCount: 1,
    registrationStatus: 'cancelled',
    registeredAt: '2026-12-06T12:00:00.000Z',
  },
  'reg-other-org': {
    registrationId: 'reg-other-org',
    eventId: 'evt-other-org',
    eventTitle: 'Secret Org Two Event',
    userId: 'stu-9',
    studentName: 'Other Org Student',
    studentEmail: 'other@gmail.com',
    registrationType: 'individual',
    participantCount: 1,
    registrationStatus: 'confirmed',
    registeredAt: '2026-12-06T15:00:00.000Z',
  },
};

const SAMPLE_PASSES = {
  'pass-1': {
    passId: 'pass-1',
    eventId: 'evt-1',
    registrationId: 'reg-1',
    participantId: 'stu-1',
    participantName: '@malicious',
    participantEmail: 'asha@gmail.com',
    qrTokenHash: 'secret-hash-1',
    status: 'checked_in',
    issuedAt: '2026-12-05T09:05:00.000Z',
    checkedInAt: '2026-12-15T09:10:00.000Z',
    checkedInBy: 'vol-1',
    checkedInByName: 'Vol One',
  },
  'pass-2': {
    passId: 'pass-2',
    eventId: 'evt-1',
    registrationId: 'reg-2',
    participantId: 'stu-2',
    participantName: 'Aarav शर्मा',
    participantEmail: 'aarav@gmail.com',
    qrTokenHash: 'secret-hash-2',
    status: 'valid',
    issuedAt: '2026-12-06T11:35:00.000Z',
  },
  'pass-3': {
    passId: 'pass-3',
    eventId: 'evt-1',
    registrationId: 'reg-3',
    participantId: 'stu-5',
    participantName: 'Cancelled User',
    participantEmail: 'cancelled@gmail.com',
    qrTokenHash: 'secret-hash-3',
    status: 'cancelled',
    issuedAt: '2026-12-06T12:05:00.000Z',
  },
  'pass-other': {
    passId: 'pass-other',
    eventId: 'evt-other-org',
    registrationId: 'reg-other-org',
    participantId: 'stu-9',
    participantName: 'Other Org Student',
    participantEmail: 'other@gmail.com',
    qrTokenHash: 'secret-hash-4',
    status: 'checked_in',
  },
};

async function startTestServer() {
  const db = createInMemoryFirestore({
    users: USERS,
    events: SAMPLE_EVENTS,
    registrations: SAMPLE_REGISTRATIONS,
    passes: SAMPLE_PASSES,
  });
  const auth = createMockAuth(TOKENS);
  const app = createApp({ authProvider: () => auth, dbProvider: () => db });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    baseUrl: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

test('Scenarios 1, 2, 3, 4, 5, 6, 7: Dashboard summary, team participant counts & cancelled pass exclusion', async () => {
  const { baseUrl, close } = await startTestServer();
  try {
    const dashRes = await fetch(`${baseUrl}/api/organizer/dashboard`, {
      headers: { Authorization: 'Bearer tok-org-1' },
    });
    assert.equal(dashRes.status, 200);
    const dash = await dashRes.json();

    // Only org-1's 3 events returned (not evt-other-org)
    assert.equal(dash.summary.totalEvents, 3);
    assert.equal(dash.summary.publishedEvents, 1);
    assert.equal(dash.summary.draftEvents, 1);
    assert.equal(dash.summary.cancelledEvents, 1);
    assert.equal(dash.summary.totalRegistrations, 3);
    // 1 individual + 3 team members = 4 confirmed participants (cancelled reg excluded)
    assert.equal(dash.summary.totalConfirmedParticipants, 4);
    assert.equal(dash.summary.totalCheckedInParticipants, 1);
    assert.equal(
      dash.events.some((e) => e.eventId === 'evt-other-org'),
      false
    );

    // Registration analytics
    const regRes = await fetch(
      `${baseUrl}/api/organizer/analytics/registrations`,
      { headers: { Authorization: 'Bearer tok-org-1' } }
    );
    assert.equal(regRes.status, 200);
    const regData = await regRes.json();
    assert.equal(regData.totals.totalRegistrations, 3);
    assert.equal(regData.totals.individualRegistrations, 2);
    assert.equal(regData.totals.teamRegistrations, 1);
    assert.equal(regData.totals.totalParticipants, 4);
    assert.equal(regData.totals.confirmedRegistrations, 2);
    assert.equal(regData.totals.cancelledRegistrations, 1);
    assert.equal(regData.registrationTrends.length, 2);

    // Attendance analytics: cancelled pass excluded from valid issued passes (2 valid, 1 checked in = 50%)
    const attRes = await fetch(
      `${baseUrl}/api/organizer/analytics/attendance`,
      { headers: { Authorization: 'Bearer tok-org-1' } }
    );
    assert.equal(attRes.status, 200);
    const attData = await attRes.json();
    assert.equal(attData.totals.totalValidPassesIssued, 2);
    assert.equal(attData.totals.checkedInParticipants, 1);
    assert.equal(attData.totals.pendingCheckIns, 1);
    assert.equal(attData.totals.cancelledPassesExcluded, 1);
    assert.equal(attData.totals.checkInPercentage, 50);
  } finally {
    await close();
  }
});

test('Scenario 8: Event, category, status, and date filters apply across endpoints', async () => {
  const { baseUrl, close } = await startTestServer();
  try {
    const res = await fetch(
      `${baseUrl}/api/organizer/dashboard?category=Workshop&status=draft&startDate=2026-12-20&endDate=2026-12-25`,
      { headers: { Authorization: 'Bearer tok-org-1' } }
    );
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.summary.totalEvents, 1);
    assert.equal(data.events[0].eventId, 'evt-2');
    assert.equal(data.summary.totalRegistrations, 0);
  } finally {
    await close();
  }
});

test('Scenarios 9, 10, 11, 12: CSV exports, UTF-8 BOM, special character escaping & formula injection protection', async () => {
  // Unit checks for CSV sanitizer
  assert.equal(neutralizeCsvFormula('=SUM(A1:A2)'), "'=SUM(A1:A2)");
  assert.equal(neutralizeCsvFormula('+1+1'), "'+1+1");
  assert.equal(neutralizeCsvFormula('-cmd'), "'-cmd");
  assert.equal(neutralizeCsvFormula('@evil'), "'@evil");
  assert.equal(neutralizeCsvFormula('\t=1'), "'\t=1");
  assert.equal(escapeCsvCell('Hello, "World"'), '"Hello, ""World"""');

  const { baseUrl, close } = await startTestServer();
  try {
    const regCsvRes = await fetch(
      `${baseUrl}/api/organizer/export/registrations?eventId=evt-1`,
      { headers: { Authorization: 'Bearer tok-org-1' } }
    );
    assert.equal(regCsvRes.status, 200);
    assert.match(regCsvRes.headers.get('content-type') || '', /text\/csv/i);
    assert.match(
      regCsvRes.headers.get('content-disposition') || '',
      /campuspulse-registrations-/i
    );
    const regBuf = new Uint8Array(await regCsvRes.arrayBuffer());
    assert.deepEqual(
      [regBuf[0], regBuf[1], regBuf[2]],
      [0xef, 0xbb, 0xbf],
      'UTF-8 BOM bytes present on wire'
    );
    const regCsv = new TextDecoder('utf-8').decode(regBuf);
    assert.ok(regCsv.includes('Registration ID,Event Title,Student Name'));
    // Escaped title with comma & quotes
    assert.ok(regCsv.includes('"AI Hackathon, ""Edition 1"""'));
    // Formula injection neutralized
    assert.ok(regCsv.includes("'=CMD|"));
    assert.ok(regCsv.includes("'+SUM(1,2)"));
    // Unicode & newline escaped
    assert.ok(regCsv.includes('"Aarav शर्मा\nLine2"'));
    // Must not contain other organizer's registration
    assert.equal(regCsv.includes('Other Org Student'), false);

    const attCsvRes = await fetch(
      `${baseUrl}/api/organizer/export/attendance?eventId=evt-1`,
      { headers: { Authorization: 'Bearer tok-org-1' } }
    );
    assert.equal(attCsvRes.status, 200);
    const attBuf = new Uint8Array(await attCsvRes.arrayBuffer());
    assert.deepEqual([attBuf[0], attBuf[1], attBuf[2]], [0xef, 0xbb, 0xbf]);
    const attCsv = new TextDecoder('utf-8').decode(attBuf);
    assert.ok(attCsv.includes('Event Title,Participant Name,Participant Email'));
    assert.ok(attCsv.includes("'@malicious"));
    assert.equal(attCsv.includes('secret-hash'), false);
  } finally {
    await close();
  }
});

test('Scenarios 13 & 14: Cross-organizer isolation and unauthorized role guards', async () => {
  const { baseUrl, close } = await startTestServer();
  try {
    // Unauthenticated -> 401
    assert.equal((await fetch(`${baseUrl}/api/organizer/dashboard`)).status, 401);
    assert.equal((await fetch(`${baseUrl}/api/organizer/export/registrations`)).status, 401);

    // Student & Volunteer -> 403
    assert.equal(
      (
        await fetch(`${baseUrl}/api/organizer/dashboard`, {
          headers: { Authorization: 'Bearer tok-student' },
        })
      ).status,
      403
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/organizer/analytics/attendance`, {
          headers: { Authorization: 'Bearer tok-vol' },
        })
      ).status,
      403
    );

    // Cross-organizer export/dashboard access -> 403
    assert.equal(
      (
        await fetch(`${baseUrl}/api/organizer/export/registrations?eventId=evt-other-org`, {
          headers: { Authorization: 'Bearer tok-org-1' },
        })
      ).status,
      403
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/organizer/export/attendance?eventId=evt-other-org`, {
          headers: { Authorization: 'Bearer tok-org-1' },
        })
      ).status,
      403
    );
    assert.equal(
      (
        await fetch(`${baseUrl}/api/organizer/dashboard?eventId=evt-other-org`, {
          headers: { Authorization: 'Bearer tok-org-1' },
        })
      ).status,
      403
    );
  } finally {
    await close();
  }
});
