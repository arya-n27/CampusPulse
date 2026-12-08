import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';
import { ROLES, USERS_COLLECTION } from '../src/services/userService.js';

function createInMemoryFirestore(initialUsers = {}) {
  const store = new Map(
    Object.entries(initialUsers).map(([id, data]) => [id, { ...data }])
  );

  function makeDocRef(uid) {
    return {
      id: uid,
      async get() {
        const data = store.get(uid);
        return {
          id: uid,
          exists: Boolean(data),
          data: () => (data ? { ...data } : undefined),
        };
      },
      async set(data) {
        store.set(uid, { ...data });
      },
      async update(fields) {
        const existing = store.get(uid);
        if (!existing) {
          throw new Error(`Document ${uid} does not exist`);
        }
        store.set(uid, { ...existing, ...fields });
      },
    };
  }

  return {
    store,
    collection(name) {
      assert.equal(name, USERS_COLLECTION);
      return {
        doc(uid) {
          return makeDocRef(uid);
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

async function startTestServer({ tokenMap = {}, initialUsers = {} } = {}) {
  const db = createInMemoryFirestore(initialUsers);
  const auth = createMockAuth(tokenMap);
  const app = createApp({
    authProvider: () => auth,
    dbProvider: () => db,
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  return {
    baseUrl,
    db,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

test('Scenario 1 & 2: New Google user signs in and receives default student role', async () => {
  const { baseUrl, db, close } = await startTestServer({
    tokenMap: {
      'token-new-student': {
        uid: 'uid-new-1',
        name: 'Asha Patel',
        email: 'asha@gmail.com',
        picture: 'https://example.com/asha.png',
      },
    },
  });

  try {
    const syncRes = await fetch(`${baseUrl}/api/auth/sync`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-new-student' },
    });
    assert.equal(syncRes.status, 200);
    const syncData = await syncRes.json();

    assert.equal(syncData.success, true);
    assert.equal(syncData.isNewUser, true);
    assert.equal(syncData.user.uid, 'uid-new-1');
    assert.equal(syncData.user.role, ROLES.STUDENT);
    assert.equal(syncData.user.isActive, true);
    assert.equal(syncData.user.email, 'asha@gmail.com');
    assert.equal(db.store.get('uid-new-1').role, ROLES.STUDENT);

    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: 'Bearer token-new-student' },
    });
    assert.equal(meRes.status, 200);
    const meData = await meRes.json();
    assert.equal(meData.user.role, ROLES.STUDENT);
  } finally {
    await close();
  }
});

test('Scenario 3: Existing organizer retains organizer privileges across sync', async () => {
  const { baseUrl, close } = await startTestServer({
    tokenMap: {
      'token-org': {
        uid: 'uid-org-1',
        name: 'Rahul Verma (Updated)',
        email: 'rahul@gmail.com',
        picture: 'https://example.com/rahul.png',
      },
    },
    initialUsers: {
      'uid-org-1': {
        uid: 'uid-org-1',
        name: 'Rahul Verma',
        email: 'rahul@gmail.com',
        photoURL: '',
        role: ROLES.ORGANIZER,
        college: 'MIT',
        department: 'CSE',
        isActive: true,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    },
  });

  try {
    const syncRes = await fetch(`${baseUrl}/api/auth/sync`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-org' },
    });
    assert.equal(syncRes.status, 200);
    const syncData = await syncRes.json();
    assert.equal(syncData.isNewUser, false);
    assert.equal(syncData.user.role, ROLES.ORGANIZER);
    assert.equal(syncData.user.name, 'Rahul Verma (Updated)');
    assert.equal(syncData.user.college, 'MIT');

    const orgCheck = await fetch(`${baseUrl}/api/auth/role-check/organizer`, {
      headers: { Authorization: 'Bearer token-org' },
    });
    assert.equal(orgCheck.status, 200);
  } finally {
    await close();
  }
});

test('Scenario 3b: Role normalization handles "organiser" spelling & casing without downgrading to student', async () => {
  const { baseUrl, db, close } = await startTestServer({
    tokenMap: {
      'token-organiser': {
        uid: 'uid-organiser-uk',
        name: 'Aryan',
        email: 'aryan@gmail.com',
      },
    },
    initialUsers: {
      'uid-organiser-uk': {
        uid: 'uid-organiser-uk',
        name: 'Aryan',
        email: 'aryan@gmail.com',
        role: 'organiser',
        isActive: true,
      },
    },
  });

  try {
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: 'Bearer token-organiser' },
    });
    assert.equal(meRes.status, 200);
    const meData = await meRes.json();
    assert.equal(meData.user.role, ROLES.ORGANIZER);

    const syncRes = await fetch(`${baseUrl}/api/auth/sync`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-organiser' },
    });
    assert.equal(syncRes.status, 200);
    const syncData = await syncRes.json();
    assert.equal(syncData.user.role, ROLES.ORGANIZER);
    assert.equal(db.store.get('uid-organiser-uk').role, ROLES.ORGANIZER);
  } finally {
    await close();
  }
});

test('Scenario 4: Existing volunteer retains volunteer privileges across sync', async () => {
  const { baseUrl, close } = await startTestServer({
    tokenMap: {
      'token-vol': {
        uid: 'uid-vol-1',
        name: 'Maya Rao',
        email: 'maya@gmail.com',
      },
    },
    initialUsers: {
      'uid-vol-1': {
        uid: 'uid-vol-1',
        name: 'Maya Rao',
        email: 'maya@gmail.com',
        photoURL: '',
        role: ROLES.VOLUNTEER,
        college: '',
        department: '',
        isActive: true,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    },
  });

  try {
    const syncRes = await fetch(`${baseUrl}/api/auth/sync`, {
      method: 'POST',
      headers: { Authorization: 'Bearer token-vol' },
    });
    assert.equal(syncRes.status, 200);
    const syncData = await syncRes.json();
    assert.equal(syncData.user.role, ROLES.VOLUNTEER);

    const volCheck = await fetch(`${baseUrl}/api/auth/role-check/volunteer`, {
      headers: { Authorization: 'Bearer token-vol' },
    });
    assert.equal(volCheck.status, 200);
  } finally {
    await close();
  }
});

test('Scenario 5 & 6: Students cannot escalate roles or alter isActive status', async () => {
  const { baseUrl, db, close } = await startTestServer({
    tokenMap: {
      'token-student': {
        uid: 'uid-stu-1',
        name: 'Dev Singh',
        email: 'dev@gmail.com',
      },
      'token-inactive': {
        uid: 'uid-inact-1',
        name: 'Blocked User',
        email: 'blocked@gmail.com',
      },
    },
    initialUsers: {
      'uid-stu-1': {
        uid: 'uid-stu-1',
        name: 'Dev Singh',
        email: 'dev@gmail.com',
        photoURL: '',
        role: ROLES.STUDENT,
        college: '',
        department: '',
        isActive: true,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      'uid-inact-1': {
        uid: 'uid-inact-1',
        name: 'Blocked User',
        email: 'blocked@gmail.com',
        photoURL: '',
        role: ROLES.STUDENT,
        college: '',
        department: '',
        isActive: false,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    },
  });

  try {
    // Attempt privilege escalation and isActive tampering in sync payload
    const tamperRes = await fetch(`${baseUrl}/api/auth/sync`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-student',
        'Content-Type': 'application/json',
        'x-user-role': 'organizer',
      },
      body: JSON.stringify({ role: 'organizer', isActive: false }),
    });
    assert.equal(tamperRes.status, 200);
    const tamperData = await tamperRes.json();
    assert.equal(tamperData.user.role, ROLES.STUDENT);
    assert.equal(tamperData.user.isActive, true);
    assert.equal(db.store.get('uid-stu-1').role, ROLES.STUDENT);

    // Inactive user cannot re-activate themselves via sync or access /me
    const inactiveSync = await fetch(`${baseUrl}/api/auth/sync`, {
      method: 'POST',
      headers: {
        Authorization: 'Bearer token-inactive',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ isActive: true, role: 'organizer' }),
    });
    assert.equal(inactiveSync.status, 403);
    assert.equal(db.store.get('uid-inact-1').isActive, false);

    const inactiveMe = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: 'Bearer token-inactive' },
    });
    assert.equal(inactiveMe.status, 403);
  } finally {
    await close();
  }
});

test('Scenario 7: Missing or invalid tokens return HTTP 401', async () => {
  const { baseUrl, close } = await startTestServer({
    tokenMap: {},
  });

  try {
    const endpoints = [
      '/api/auth/me',
      '/api/auth/role-check/student',
      '/api/auth/role-check/organizer',
      '/api/auth/role-check/volunteer',
    ];

    for (const path of endpoints) {
      const noHeader = await fetch(`${baseUrl}${path}`);
      assert.equal(noHeader.status, 401, `Missing token on ${path}`);

      const badFormat = await fetch(`${baseUrl}${path}`, {
        headers: { Authorization: 'Basic abc123' },
      });
      assert.equal(badFormat.status, 401, `Malformed header on ${path}`);

      const invalidToken = await fetch(`${baseUrl}${path}`, {
        headers: { Authorization: 'Bearer expired-or-invalid-token' },
      });
      assert.equal(invalidToken.status, 401, `Invalid token on ${path}`);
    }

    const syncInvalid = await fetch(`${baseUrl}/api/auth/sync`, {
      method: 'POST',
      headers: { Authorization: 'Bearer bad-token' },
    });
    assert.equal(syncInvalid.status, 401);
  } finally {
    await close();
  }
});

test('Scenario 8: Incorrect roles return HTTP 403', async () => {
  const { baseUrl, close } = await startTestServer({
    tokenMap: {
      'token-student': { uid: 'uid-s', name: 'S', email: 's@gmail.com' },
      'token-org': { uid: 'uid-o', name: 'O', email: 'o@gmail.com' },
      'token-vol': { uid: 'uid-v', name: 'V', email: 'v@gmail.com' },
    },
    initialUsers: {
      'uid-s': { uid: 'uid-s', name: 'S', email: 's@gmail.com', role: ROLES.STUDENT, isActive: true },
      'uid-o': { uid: 'uid-o', name: 'O', email: 'o@gmail.com', role: ROLES.ORGANIZER, isActive: true },
      'uid-v': { uid: 'uid-v', name: 'V', email: 'v@gmail.com', role: ROLES.VOLUNTEER, isActive: true },
    },
  });

  try {
    // Student allowed on student, forbidden on organizer & volunteer
    assert.equal(
      (await fetch(`${baseUrl}/api/auth/role-check/student`, { headers: { Authorization: 'Bearer token-student' } })).status,
      200
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/auth/role-check/organizer`, { headers: { Authorization: 'Bearer token-student' } })).status,
      403
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/auth/role-check/volunteer`, { headers: { Authorization: 'Bearer token-student' } })).status,
      403
    );

    // Organizer forbidden on student & volunteer
    assert.equal(
      (await fetch(`${baseUrl}/api/auth/role-check/student`, { headers: { Authorization: 'Bearer token-org' } })).status,
      403
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/auth/role-check/volunteer`, { headers: { Authorization: 'Bearer token-org' } })).status,
      403
    );

    // Volunteer forbidden on student & organizer
    assert.equal(
      (await fetch(`${baseUrl}/api/auth/role-check/student`, { headers: { Authorization: 'Bearer token-vol' } })).status,
      403
    );
    assert.equal(
      (await fetch(`${baseUrl}/api/auth/role-check/organizer`, { headers: { Authorization: 'Bearer token-vol' } })).status,
      403
    );
  } finally {
    await close();
  }
});
