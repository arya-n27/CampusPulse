import {
  browserLocalPersistence,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  signOut,
} from 'firebase/auth';
import { apiRequest } from './api.js';
import { auth, googleProvider, isFirebaseConfigured } from './firebase.js';

const AUTH_ERROR_MESSAGES = {
  'auth/popup-closed-by-user':
    'Sign-in was cancelled because the Google popup was closed.',
  'auth/cancelled-popup-request':
    'Another sign-in request interrupted this one. Please try again.',
  'auth/popup-blocked':
    'The sign-in popup was blocked by your browser. Please allow popups for this site and retry.',
  'auth/network-request-failed':
    'A network error occurred while connecting to Google authentication. Check your connection and retry.',
  'auth/user-disabled': 'This Google account has been disabled.',
  'auth/unauthorized-domain':
    'This domain is not authorized in your Firebase Authentication settings.',
  'auth/operation-not-allowed':
    'Google Sign-In is not enabled in the Firebase Authentication console.',
};

export function mapFirebaseAuthError(error) {
  if (!error) {
    return 'Authentication failed. Please try again.';
  }

  if (error.code && AUTH_ERROR_MESSAGES[error.code]) {
    return AUTH_ERROR_MESSAGES[error.code];
  }

  return error.message || 'Authentication failed. Please try again.';
}

/**
 * Sign in with Google using Firebase popup flow and persistent local auth state.
 */
export async function signInWithGoogle() {
  if (!isFirebaseConfigured || !auth || !googleProvider) {
    throw new Error(
      'Firebase client configuration is missing. Configure client/.env before signing in.'
    );
  }

  try {
    await setPersistence(auth, browserLocalPersistence);
    const credential = await signInWithPopup(auth, googleProvider);
    return credential.user;
  } catch (error) {
    const mapped = new Error(mapFirebaseAuthError(error));
    mapped.code = error?.code;
    throw mapped;
  }
}

/**
 * Sign out the current Firebase user.
 */
export async function signOutUser() {
  if (!auth) return;
  await signOut(auth);
}

/**
 * Subscribe to Firebase Authentication state changes.
 */
export function subscribeToAuthState(callback) {
  if (!auth) {
    callback(null);
    return () => {};
  }

  return onAuthStateChanged(auth, callback);
}

/**
 * Retrieve the current Firebase ID token for backend API requests.
 */
export async function getIdToken(firebaseUser, forceRefresh = false) {
  if (!firebaseUser) {
    return null;
  }
  return firebaseUser.getIdToken(forceRefresh);
}

/**
 * Synchronize the signed-in user's profile with Firestore via the Express backend.
 */
export function syncUserProfile(idToken) {
  return apiRequest('/api/auth/sync', {
    method: 'POST',
    token: idToken,
  });
}

/**
 * Fetch the canonical authenticated user profile and role from the Express backend.
 */
export async function fetchCurrentUserProfile(idToken) {
  const data = await apiRequest('/api/auth/me', {
    method: 'GET',
    token: idToken,
  });
  return data.user;
}

/**
 * Verify backend role access endpoint for the specified role.
 */
export function verifyRoleEndpoint(role, idToken) {
  return apiRequest(`/api/auth/role-check/${role}`, {
    method: 'GET',
    token: idToken,
  });
}
