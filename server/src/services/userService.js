import { getAdminDb } from '../config/firebaseAdmin.js';

export const USERS_COLLECTION = 'Users';

export const ROLES = Object.freeze({
  STUDENT: 'student',
  ORGANIZER: 'organizer',
  VOLUNTEER: 'volunteer',
});

export const VALID_ROLES = Object.freeze(Object.values(ROLES));

const ROLE_ALIASES = Object.freeze({
  [ROLES.STUDENT]: ROLES.STUDENT,
  [ROLES.ORGANIZER]: ROLES.ORGANIZER,
  organiser: ROLES.ORGANIZER,
  [ROLES.VOLUNTEER]: ROLES.VOLUNTEER,
});

/**
 * Normalize role strings (trim, lowercase, and map spelling variants such as "organiser").
 * Returns null if the value is missing or unrecognized.
 */
export function normalizeRole(rawRole) {
  if (typeof rawRole !== 'string') return null;
  const cleaned = rawRole.trim().toLowerCase();
  return ROLE_ALIASES[cleaned] || null;
}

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
 * Normalize a Firestore Users document into a consistent API-safe shape.
 */
export function sanitizeUserProfile(data) {
  if (!data) return null;

  const normalizedRole = normalizeRole(data.role);
  if (!normalizedRole && typeof data.role === 'string' && data.role.trim() !== '') {
    console.warn(
      `[CampusPulse] Unrecognized role "${data.role}" on Users/${data.uid}; defaulting to "${ROLES.STUDENT}".`
    );
  }

  return {
    uid: data.uid,
    name: data.name || 'CampusPulse User',
    email: data.email || '',
    photoURL: data.photoURL || '',
    role: normalizedRole || ROLES.STUDENT,
    college: typeof data.college === 'string' ? data.college : '',
    department: typeof data.department === 'string' ? data.department : '',
    isActive: data.isActive === true,
    createdAt: formatTimestamp(data.createdAt),
    updatedAt: formatTimestamp(data.updatedAt),
  };
}

/**
 * Retrieve a user's canonical Firestore profile by Firebase UID.
 */
export async function getUserProfileByUid(uid, db = getAdminDb()) {
  if (!db) {
    throw new Error('Firestore Admin instance is not initialized.');
  }

  const docSnap = await db.collection(USERS_COLLECTION).doc(uid).get();
  if (!docSnap.exists) {
    return null;
  }

  return sanitizeUserProfile({ uid: docSnap.id, ...docSnap.data() });
}

/**
 * Create or synchronize a user's Firestore profile using verified Firebase token claims.
 * - New users default to role: "student" and isActive: true.
 * - Existing users strictly preserve role, isActive, college, department, and createdAt.
 */
export async function syncUserProfile(decodedToken, db = getAdminDb()) {
  if (!db) {
    throw new Error('Firestore Admin instance is not initialized.');
  }

  if (!decodedToken || !decodedToken.uid) {
    throw new Error('Verified Firebase token with uid is required.');
  }

  const userRef = db.collection(USERS_COLLECTION).doc(decodedToken.uid);
  const now = new Date();

  return db.runTransaction(async (transaction) => {
    const docSnap = await transaction.get(userRef);

    if (!docSnap.exists) {
      const newProfileData = {
        uid: decodedToken.uid,
        name: decodedToken.name || decodedToken.displayName || 'CampusPulse User',
        email: decodedToken.email || '',
        photoURL: decodedToken.picture || decodedToken.photoURL || '',
        role: ROLES.STUDENT,
        college: '',
        department: '',
        isActive: true,
        createdAt: now,
        updatedAt: now,
      };

      transaction.set(userRef, newProfileData);

      return {
        user: sanitizeUserProfile(newProfileData),
        isNewUser: true,
      };
    }

    const existing = docSnap.data() || {};
    const canonicalRole = normalizeRole(existing.role);

    const updatedFields = {
      name: decodedToken.name || existing.name || 'CampusPulse User',
      email: decodedToken.email || existing.email || '',
      photoURL: decodedToken.picture || existing.photoURL || '',
      ...(canonicalRole && canonicalRole !== existing.role
        ? { role: canonicalRole }
        : {}),
      updatedAt: now,
    };

    transaction.update(userRef, updatedFields);

    return {
      user: sanitizeUserProfile({
        uid: docSnap.id,
        ...existing,
        ...updatedFields,
      }),
      isNewUser: false,
    };
  });
}
