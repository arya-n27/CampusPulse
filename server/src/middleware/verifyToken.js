import { getAdminAuth, getAdminDb } from '../config/firebaseAdmin.js';
import { getUserProfileByUid } from '../services/userService.js';

/**
 * Extract the Bearer token from the Authorization header.
 */
export function extractBearerToken(req) {
  const authHeader = req.headers?.authorization;
  if (typeof authHeader !== 'string') {
    return null;
  }

  const parts = authHeader.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer' || !parts[1]) {
    return null;
  }

  return parts[1];
}

/**
 * Verify only the Firebase ID token (used when initializing/syncing a user profile).
 */
export function createVerifyTokenOnlyMiddleware({
  authProvider = getAdminAuth,
} = {}) {
  return async function verifyTokenOnly(req, res, next) {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized: Missing or malformed Bearer token.',
      });
    }

    const adminAuth = authProvider();
    if (!adminAuth) {
      return res.status(503).json({
        success: false,
        message: 'Firebase Admin SDK is not configured on the server.',
      });
    }

    try {
      const decodedToken = await adminAuth.verifyIdToken(token);
      req.decodedToken = decodedToken;
      return next();
    } catch {
      return res.status(401).json({
        success: false,
        message: 'Unauthorized: Token is invalid or expired.',
      });
    }
  };
}

/**
 * Verify Firebase ID token, load canonical Firestore profile, and attach req.user.
 * Rejects missing/invalid/expired tokens (401), missing profiles (401), and inactive accounts (403).
 */
export function createVerifyTokenMiddleware({
  authProvider = getAdminAuth,
  dbProvider = getAdminDb,
} = {}) {
  const verifyJwt = createVerifyTokenOnlyMiddleware({ authProvider });

  return async function verifyToken(req, res, next) {
    return verifyJwt(req, res, async () => {
      const adminDb = dbProvider();
      if (!adminDb) {
        return res.status(503).json({
          success: false,
          message: 'Firestore Admin SDK is not configured on the server.',
        });
      }

      try {
        const userProfile = await getUserProfileByUid(
          req.decodedToken.uid,
          adminDb
        );

        if (!userProfile) {
          return res.status(401).json({
            success: false,
            message: 'Unauthorized: User profile not found. Please sign in again.',
          });
        }

        if (userProfile.isActive !== true) {
          return res.status(403).json({
            success: false,
            message: 'Forbidden: User account is inactive.',
          });
        }

        req.user = userProfile;
        return next();
      } catch (error) {
        return next(error);
      }
    });
  };
}

/**
 * Attach req.user when a valid Authorization Bearer token is present,
 * or proceed with req.user = null when no Authorization header is sent.
 * Rejects malformed or invalid tokens with HTTP 401.
 */
export function createOptionalVerifyTokenMiddleware({
  authProvider = getAdminAuth,
  dbProvider = getAdminDb,
} = {}) {
  const strictVerify = createVerifyTokenMiddleware({ authProvider, dbProvider });

  return function optionalVerifyToken(req, res, next) {
    if (!req.headers?.authorization) {
      req.user = null;
      return next();
    }
    return strictVerify(req, res, next);
  };
}

const verifyToken = createVerifyTokenMiddleware();
export default verifyToken;
