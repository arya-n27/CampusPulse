import { getAdminDb } from '../config/firebaseAdmin.js';
import {
  getEventCheckInStats,
  listAuthorizedCheckInEvents,
  verifyAndCheckInPass,
} from '../services/checkInService.js';

export function createCheckInController({ dbProvider = getAdminDb } = {}) {
  async function handleListEvents(req, res, next) {
    try {
      const events = await listAuthorizedCheckInEvents(req.user, dbProvider());
      return res.status(200).json({
        success: true,
        count: events.length,
        events,
      });
    } catch (error) {
      return next(error);
    }
  }

  async function handleVerifyCheckIn(req, res, next) {
    try {
      const result = await verifyAndCheckInPass(
        {
          eventId: req.body?.eventId,
          token: req.body?.token,
        },
        req.user,
        dbProvider()
      );
      return res.status(200).json({
        success: true,
        message: `${result.pass.participantName} checked in successfully.`,
        ...result,
      });
    } catch (error) {
      return next(error);
    }
  }

  async function handleGetEventStats(req, res, next) {
    try {
      const statsData = await getEventCheckInStats(
        req.params.eventId,
        req.user,
        dbProvider()
      );
      return res.status(200).json({
        success: true,
        ...statsData,
      });
    } catch (error) {
      return next(error);
    }
  }

  return {
    handleListEvents,
    handleVerifyCheckIn,
    handleGetEventStats,
  };
}
