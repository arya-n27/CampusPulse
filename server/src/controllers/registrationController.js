import { getAdminDb } from '../config/firebaseAdmin.js';
import {
  cancelRegistration,
  checkConflictsForRegistration,
  createRegistration,
  getRegistrationById,
  listEventRegistrations,
  listMyRegistrations,
} from '../services/registrationService.js';

export function createRegistrationController({ dbProvider = getAdminDb } = {}) {
  async function handleCreateRegistration(req, res, next) {
    try {
      const registration = await createRegistration(
        req.body,
        req.user,
        dbProvider()
      );
      return res.status(201).json({
        success: true,
        message: 'Registration confirmed successfully.',
        registration,
      });
    } catch (error) {
      return next(error);
    }
  }

  async function handleCheckConflicts(req, res, next) {
    try {
      const result = await checkConflictsForRegistration(
        req.body,
        req.user,
        dbProvider()
      );
      return res.status(200).json({
        success: true,
        ...result,
      });
    } catch (error) {
      return next(error);
    }
  }

  async function handleListMyRegistrations(req, res, next) {
    try {
      const registrations = await listMyRegistrations(
        req.user.uid,
        dbProvider()
      );
      return res.status(200).json({
        success: true,
        count: registrations.length,
        registrations,
      });
    } catch (error) {
      return next(error);
    }
  }

  async function handleListEventRegistrations(req, res, next) {
    try {
      const { event, registrations } = await listEventRegistrations(
        req.params.eventId,
        req.user,
        dbProvider()
      );
      return res.status(200).json({
        success: true,
        event,
        count: registrations.length,
        registrations,
      });
    } catch (error) {
      return next(error);
    }
  }

  async function handleGetRegistrationById(req, res, next) {
    try {
      const registration = await getRegistrationById(
        req.params.id,
        req.user,
        dbProvider()
      );
      return res.status(200).json({
        success: true,
        registration,
      });
    } catch (error) {
      return next(error);
    }
  }

  async function handleCancelRegistration(req, res, next) {
    try {
      const registration = await cancelRegistration(
        req.params.id,
        req.user,
        dbProvider()
      );
      return res.status(200).json({
        success: true,
        message: 'Registration cancelled successfully.',
        registration,
      });
    } catch (error) {
      return next(error);
    }
  }

  return {
    handleCreateRegistration,
    handleCheckConflicts,
    handleListMyRegistrations,
    handleListEventRegistrations,
    handleGetRegistrationById,
    handleCancelRegistration,
  };
}
