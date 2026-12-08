import { getAdminDb } from '../config/firebaseAdmin.js';
import {
  askFestConcierge,
  generateEventDraft,
} from '../services/aiService.js';
import { defaultGeminiService } from '../services/geminiService.js';

export function createAiController({
  dbProvider = getAdminDb,
  geminiService = defaultGeminiService,
} = {}) {
  async function handleConciergeChat(req, res, next) {
    try {
      const result = await askFestConcierge(
        req.body,
        dbProvider(),
        geminiService
      );
      return res.status(200).json({
        success: true,
        aiAssistant: 'Fest Concierge',
        ...result,
      });
    } catch (error) {
      return next(error);
    }
  }

  async function handleGenerateEventDraft(req, res, next) {
    try {
      const result = await generateEventDraft(req.body, geminiService);
      return res.status(200).json({
        success: true,
        ...result,
      });
    } catch (error) {
      return next(error);
    }
  }

  return {
    handleConciergeChat,
    handleGenerateEventDraft,
  };
}
