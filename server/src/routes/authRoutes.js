import { Router } from 'express';
import { createAuthController } from '../controllers/authController.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import requireRole from '../middleware/requireRole.js';
import {
  createVerifyTokenMiddleware,
  createVerifyTokenOnlyMiddleware,
} from '../middleware/verifyToken.js';
import { ROLES } from '../services/userService.js';

export function createAuthRouter({ authProvider, dbProvider } = {}) {
  const router = Router();
  const authRateLimiter = createRateLimiter({ maxRequests: 60 });
  const verifyTokenOnly = createVerifyTokenOnlyMiddleware({ authProvider });
  const verifyToken = createVerifyTokenMiddleware({ authProvider, dbProvider });
  const { syncProfile, getMe, checkRoleAccess } = createAuthController({
    dbProvider,
  });

  router.use(authRateLimiter);
  router.post('/sync', verifyTokenOnly, syncProfile);
  router.get('/me', verifyToken, getMe);
  router.get(
    '/role-check/student',
    verifyToken,
    requireRole(ROLES.STUDENT),
    checkRoleAccess
  );
  router.get(
    '/role-check/organizer',
    verifyToken,
    requireRole(ROLES.ORGANIZER),
    checkRoleAccess
  );
  router.get(
    '/role-check/volunteer',
    verifyToken,
    requireRole(ROLES.VOLUNTEER),
    checkRoleAccess
  );

  return router;
}

export default createAuthRouter();
