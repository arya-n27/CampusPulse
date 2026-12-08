import { getAdminDb } from '../config/firebaseAdmin.js';
import {
  generatePasses,
  getPassById,
  listMyPasses,
} from '../services/passService.js';

export function createPassController({ dbProvider = getAdminDb } = {}) {
  async function handleGeneratePasses(req, res, next) {
    try {
      const passes = await generatePasses(
        {
          registrationId: req.body?.registrationId,
          reissue: req.body?.reissue === true,
        },
        req.user,
        dbProvider()
      );
      return res.status(200).json({
        success: true,
        count: passes.length,
        passes,
      });
    } catch (error) {
      return next(error);
    }
  }

  async function handleListMyPasses(req, res, next) {
    try {
      const passes = await listMyPasses(req.user.uid, dbProvider());
      return res.status(200).json({
        success: true,
        count: passes.length,
        passes,
      });
    } catch (error) {
      return next(error);
    }
  }

  async function handleGetPassById(req, res, next) {
    try {
      const pass = await getPassById(req.params.passId, req.user, dbProvider());
      return res.status(200).json({
        success: true,
        pass,
      });
    } catch (error) {
      return next(error);
    }
  }

  return {
    handleGeneratePasses,
    handleListMyPasses,
    handleGetPassById,
  };
}
