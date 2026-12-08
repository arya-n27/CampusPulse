import { getAdminDb } from '../config/firebaseAdmin.js';
import { syncUserProfile } from '../services/userService.js';

export function createAuthController({ dbProvider = getAdminDb } = {}) {
  async function syncProfile(req, res, next) {
    try {
      const adminDb = dbProvider();
      if (!adminDb) {
        return res.status(503).json({
          success: false,
          message: 'Firestore Admin SDK is not configured on the server.',
        });
      }

      const { user, isNewUser } = await syncUserProfile(
        req.decodedToken,
        adminDb
      );

      if (user.isActive !== true) {
        return res.status(403).json({
          success: false,
          message: 'Forbidden: User account is inactive.',
        });
      }

      return res.status(200).json({
        success: true,
        message: isNewUser
          ? 'User profile created successfully.'
          : 'User profile synchronized successfully.',
        isNewUser,
        user,
      });
    } catch (error) {
      return next(error);
    }
  }

  function getMe(req, res) {
    return res.status(200).json({
      success: true,
      user: req.user,
    });
  }

  function checkRoleAccess(req, res) {
    return res.status(200).json({
      success: true,
      message: `Access granted for ${req.user.role} role.`,
      role: req.user.role,
      uid: req.user.uid,
    });
  }

  return {
    syncProfile,
    getMe,
    checkRoleAccess,
  };
}

const defaultController = createAuthController();
export const { syncProfile, getMe, checkRoleAccess } = defaultController;
