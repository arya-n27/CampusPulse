import { Router } from 'express';
import { createCheckInController } from '../controllers/checkInController.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import requireRole from '../middleware/requireRole.js';
import { createVerifyTokenMiddleware } from '../middleware/verifyToken.js';
import { ROLES } from '../services/userService.js';

export function createCheckInRouter({ authProvider, dbProvider } = {}) {
  const router = Router();
  const checkInRateLimiter = createRateLimiter({ maxRequests: 90 });
  const verifyToken = createVerifyTokenMiddleware({ authProvider, dbProvider });
  const { handleListEvents, handleVerifyCheckIn, handleGetEventStats } =
    createCheckInController({ dbProvider });

  router.get(
    '/events',
    verifyToken,
    requireRole(ROLES.VOLUNTEER, ROLES.ORGANIZER),
    handleListEvents
  );
  router.post(
    '/verify',
    checkInRateLimiter,
    verifyToken,
    requireRole(ROLES.VOLUNTEER),
    handleVerifyCheckIn
  );
  router.get(
    '/events/:eventId/stats',
    verifyToken,
    requireRole(ROLES.VOLUNTEER, ROLES.ORGANIZER),
    handleGetEventStats
  );

  return router;
}

export default createCheckInRouter();
