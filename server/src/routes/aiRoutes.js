import { Router } from 'express';
import { createAiController } from '../controllers/aiController.js';
import { createRateLimiter } from '../middleware/rateLimit.js';
import requireRole from '../middleware/requireRole.js';
import { createVerifyTokenMiddleware } from '../middleware/verifyToken.js';
import { ROLES } from '../services/userService.js';

export function createAiRouter({
  authProvider,
  dbProvider,
  geminiService,
} = {}) {
  const router = Router();
  const verifyToken = createVerifyTokenMiddleware({ authProvider, dbProvider });
  const aiRateLimiter = createRateLimiter();
  const { handleConciergeChat, handleGenerateEventDraft } = createAiController({
    dbProvider,
    geminiService,
  });

  router.post(
    '/concierge',
    verifyToken,
    requireRole(ROLES.STUDENT),
    aiRateLimiter,
    handleConciergeChat
  );

  router.post(
    '/generate-event-draft',
    verifyToken,
    requireRole(ROLES.ORGANIZER),
    aiRateLimiter,
    handleGenerateEventDraft
  );

  return router;
}

export default createAiRouter();
