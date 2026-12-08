import { Router } from 'express';
import { createEventController } from '../controllers/eventController.js';
import requireRole from '../middleware/requireRole.js';
import {
  createOptionalVerifyTokenMiddleware,
  createVerifyTokenMiddleware,
} from '../middleware/verifyToken.js';
import { ROLES } from '../services/userService.js';

export function createEventRouter({ authProvider, dbProvider } = {}) {
  const router = Router();
  const verifyToken = createVerifyTokenMiddleware({ authProvider, dbProvider });
  const optionalVerifyToken = createOptionalVerifyTokenMiddleware({
    authProvider,
    dbProvider,
  });
  const {
    handleCreateEvent,
    handleListPublishedEvents,
    handleListOrganizerEvents,
    handleGetEventById,
    handleUpdateEvent,
    handlePublishEvent,
    handleCancelEvent,
    handleAssignVolunteer,
    handleRemoveVolunteer,
  } = createEventController({ dbProvider });

  router.post('/', verifyToken, requireRole(ROLES.ORGANIZER), handleCreateEvent);
  router.get('/', optionalVerifyToken, handleListPublishedEvents);
  router.get(
    '/organizer/my-events',
    verifyToken,
    requireRole(ROLES.ORGANIZER),
    handleListOrganizerEvents
  );
  router.get('/:id', optionalVerifyToken, handleGetEventById);
  router.put('/:id', verifyToken, requireRole(ROLES.ORGANIZER), handleUpdateEvent);
  router.patch(
    '/:id/publish',
    verifyToken,
    requireRole(ROLES.ORGANIZER),
    handlePublishEvent
  );
  router.patch(
    '/:id/cancel',
    verifyToken,
    requireRole(ROLES.ORGANIZER),
    handleCancelEvent
  );
  router.post(
    '/:id/volunteers',
    verifyToken,
    requireRole(ROLES.ORGANIZER),
    handleAssignVolunteer
  );
  router.delete(
    '/:id/volunteers/:volunteerUid',
    verifyToken,
    requireRole(ROLES.ORGANIZER),
    handleRemoveVolunteer
  );

  return router;
}

export default createEventRouter();
