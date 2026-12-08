import { Router } from 'express';
import { createRegistrationController } from '../controllers/registrationController.js';
import requireRole from '../middleware/requireRole.js';
import { createVerifyTokenMiddleware } from '../middleware/verifyToken.js';
import { ROLES } from '../services/userService.js';

export function createRegistrationRouter({ authProvider, dbProvider } = {}) {
  const router = Router();
  const verifyToken = createVerifyTokenMiddleware({ authProvider, dbProvider });
  const {
    handleCreateRegistration,
    handleCheckConflicts,
    handleListMyRegistrations,
    handleListEventRegistrations,
    handleGetRegistrationById,
    handleCancelRegistration,
  } = createRegistrationController({ dbProvider });

  router.post(
    '/',
    verifyToken,
    requireRole(ROLES.STUDENT),
    handleCreateRegistration
  );
  router.post(
    '/check-conflicts',
    verifyToken,
    requireRole(ROLES.STUDENT),
    handleCheckConflicts
  );
  router.get(
    '/my',
    verifyToken,
    requireRole(ROLES.STUDENT),
    handleListMyRegistrations
  );
  router.get(
    '/event/:eventId',
    verifyToken,
    requireRole(ROLES.ORGANIZER),
    handleListEventRegistrations
  );
  router.get(
    '/:id',
    verifyToken,
    requireRole(ROLES.STUDENT, ROLES.ORGANIZER),
    handleGetRegistrationById
  );
  router.delete(
    '/:id',
    verifyToken,
    requireRole(ROLES.STUDENT, ROLES.ORGANIZER),
    handleCancelRegistration
  );

  return router;
}

export default createRegistrationRouter();
