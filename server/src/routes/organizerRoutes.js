import { Router } from 'express';
import { createOrganizerController } from '../controllers/organizerController.js';
import requireRole from '../middleware/requireRole.js';
import { createVerifyTokenMiddleware } from '../middleware/verifyToken.js';
import { ROLES } from '../services/userService.js';

export function createOrganizerRouter({ authProvider, dbProvider } = {}) {
  const router = Router();
  const verifyToken = createVerifyTokenMiddleware({ authProvider, dbProvider });
  const {
    handleGetDashboard,
    handleGetEventsOverview,
    handleGetRegistrationAnalytics,
    handleGetAttendanceAnalytics,
    handleExportRegistrations,
    handleExportAttendance,
  } = createOrganizerController({ dbProvider });

  router.use(verifyToken, requireRole(ROLES.ORGANIZER));

  router.get('/dashboard', handleGetDashboard);
  router.get('/events', handleGetEventsOverview);
  router.get('/analytics/registrations', handleGetRegistrationAnalytics);
  router.get('/analytics/attendance', handleGetAttendanceAnalytics);
  router.get('/export/registrations', handleExportRegistrations);
  router.get('/export/attendance', handleExportAttendance);

  return router;
}

export default createOrganizerRouter();
