import { getAdminDb } from '../config/firebaseAdmin.js';
import {
  exportOrganizerAttendanceCsv,
  exportOrganizerRegistrationsCsv,
  getOrganizerAttendanceAnalytics,
  getOrganizerDashboard,
  getOrganizerEventsOverview,
  getOrganizerRegistrationAnalytics,
} from '../services/organizerDashboardService.js';

export function createOrganizerController({ dbProvider = getAdminDb } = {}) {
  async function handleGetDashboard(req, res, next) {
    try {
      const data = await getOrganizerDashboard(
        req.user.uid,
        req.query,
        dbProvider()
      );
      return res.status(200).json({
        success: true,
        ...data,
      });
    } catch (error) {
      return next(error);
    }
  }

  async function handleGetEventsOverview(req, res, next) {
    try {
      const events = await getOrganizerEventsOverview(
        req.user.uid,
        req.query,
        dbProvider()
      );
      return res.status(200).json({
        success: true,
        count: events.length,
        events,
      });
    } catch (error) {
      return next(error);
    }
  }

  async function handleGetRegistrationAnalytics(req, res, next) {
    try {
      const analytics = await getOrganizerRegistrationAnalytics(
        req.user.uid,
        req.query,
        dbProvider()
      );
      return res.status(200).json({
        success: true,
        ...analytics,
      });
    } catch (error) {
      return next(error);
    }
  }

  async function handleGetAttendanceAnalytics(req, res, next) {
    try {
      const analytics = await getOrganizerAttendanceAnalytics(
        req.user.uid,
        req.query,
        dbProvider()
      );
      return res.status(200).json({
        success: true,
        ...analytics,
      });
    } catch (error) {
      return next(error);
    }
  }

  async function handleExportRegistrations(req, res, next) {
    try {
      const { filename, csv } = await exportOrganizerRegistrationsCsv(
        req.user.uid,
        req.query,
        dbProvider()
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${filename}"`
      );
      return res.status(200).send(csv);
    } catch (error) {
      return next(error);
    }
  }

  async function handleExportAttendance(req, res, next) {
    try {
      const { filename, csv } = await exportOrganizerAttendanceCsv(
        req.user.uid,
        req.query,
        dbProvider()
      );
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${filename}"`
      );
      return res.status(200).send(csv);
    } catch (error) {
      return next(error);
    }
  }

  return {
    handleGetDashboard,
    handleGetEventsOverview,
    handleGetRegistrationAnalytics,
    handleGetAttendanceAnalytics,
    handleExportRegistrations,
    handleExportAttendance,
  };
}
