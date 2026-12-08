import { initializeApp, getApps, getApp, cert } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

const REQUIRED_ADMIN_ENV_VARS = [
  'FIREBASE_PROJECT_ID',
  'FIREBASE_CLIENT_EMAIL',
  'FIREBASE_PRIVATE_KEY',
];

let adminApp = null;
let adminAuth = null;
let adminDb = null;
let initializationAttempted = false;

export function getMissingFirebaseAdminVars() {
  return REQUIRED_ADMIN_ENV_VARS.filter((key) => {
    const value = process.env[key];
    return !value || value.trim() === '';
  });
}

/**
 * Initialize Firebase Admin SDK at most once.
 * In development without credentials, logs a warning without blocking server startup.
 */
export function initFirebaseAdmin() {
  if (initializationAttempted) {
    return {
      initialized: Boolean(adminApp),
      adminApp,
      adminAuth,
      adminDb,
      missingVars: getMissingFirebaseAdminVars(),
    };
  }

  initializationAttempted = true;

  if (getApps().length > 0) {
    adminApp = getApp();
    adminAuth = getAuth(adminApp);
    adminDb = getFirestore(adminApp);
    return {
      initialized: true,
      adminApp,
      adminAuth,
      adminDb,
      missingVars: [],
    };
  }

  const missingVars = getMissingFirebaseAdminVars();

  if (missingVars.length > 0) {
    if ((process.env.NODE_ENV || 'development') === 'development') {
      console.warn(
        `[CampusPulse] Firebase Admin SDK is not initialized. Missing environment variables: ${missingVars.join(', ')}. ` +
          'Copy server/.env.example to server/.env and add your service account credentials when ready.'
      );
    }

    return {
      initialized: false,
      adminApp: null,
      adminAuth: null,
      adminDb: null,
      missingVars,
    };
  }

  const projectId = process.env.FIREBASE_PROJECT_ID.trim();
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL.trim();
  const privateKey = process.env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, '\n');

  try {
    adminApp = initializeApp({
      credential: cert({
        projectId,
        clientEmail,
        privateKey,
      }),
    });
    adminAuth = getAuth(adminApp);
    adminDb = getFirestore(adminApp);
  } catch (error) {
    console.warn(
      `[CampusPulse] Firebase Admin SDK initialization failed: ${error.message}`
    );
    adminApp = null;
    adminAuth = null;
    adminDb = null;
  }

  return {
    initialized: Boolean(adminApp),
    adminApp,
    adminAuth,
    adminDb,
    missingVars: [],
  };
}

export function getAdminAuth() {
  return adminAuth;
}

export function getAdminDb() {
  return adminDb;
}

export function getFirebaseAdminStatus() {
  const missingVars = getMissingFirebaseAdminVars();
  return {
    initialized: Boolean(adminApp),
    credentialsPresent: missingVars.length === 0,
    missingVars,
  };
}

export { adminApp, adminAuth, adminDb };
