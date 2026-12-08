import { Router } from 'express';
import { createPassController } from '../controllers/passController.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import requireRole from '../middleware/requireRole.js';
import { createVerifyTokenMiddleware } from '../middleware/verifyToken.js';
import { ROLES } from '../services/userService.js';

export function createPassRouter({ authProvider, dbProvider } = {}) {
  const router = Router();
  const passRateLimiter = createRateLimiter({ maxRequests: 40 });
  const verifyToken = createVerifyTokenMiddleware({ authProvider, dbProvider });
  const { handleGeneratePasses, handleListMyPasses, handleGetPassById } =
    createPassController({ dbProvider });

  router.post(
    '/generate',
    passRateLimiter,
    verifyToken,
    requireRole(ROLES.STUDENT),
    handleGeneratePasses
  );
  router.get(
    '/my',
    verifyToken,
    requireRole(ROLES.STUDENT),
    handleListMyPasses
  );
  router.get(
    '/:passId',
    verifyToken,
    requireRole(ROLES.STUDENT, ROLES.ORGANIZER, ROLES.VOLUNTEER),
    handleGetPassById
  );

  return router;
}

export default createPassRouter();
