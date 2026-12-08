import { AI_CONFIG } from '../config/aiConfig.js';
import { EVENT_CATEGORIES, HttpError } from './eventValidation.js';

/**
 * Sanitize untrusted text (user prompts or AI output) so it cannot execute as HTML/JS.
 */
export function sanitizePlainText(value, maxLength = 4000) {
  if (typeof value !== 'string') return '';

  return value
    .replace(/\u0000/g, '')
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<[^>]+>/g, '')
    .replace(/javascript:/gi, '')
    .trim()
    .slice(0, maxLength);
}

export function validateConciergeInput(payload) {
  const input = payload && typeof payload === 'object' ? payload : {};
  const message = sanitizePlainText(
    input.message,
    AI_CONFIG.conciergeMaxMessageChars + 50
  );

  if (!message) {
    throw new HttpError(400, 'Please enter a message for Fest Concierge.');
  }

  if (message.length > AI_CONFIG.conciergeMaxMessageChars) {
    throw new HttpError(
      400,
      `Message must be ${AI_CONFIG.conciergeMaxMessageChars} characters or fewer.`
    );
  }

  const rawHistory = Array.isArray(input.history) ? input.history : [];
  const sanitizedHistory = rawHistory
    .slice(-AI_CONFIG.conciergeMaxHistoryTurns)
    .filter(
      (turn) =>
        turn &&
        (turn.role === 'user' || turn.role === 'assistant') &&
        typeof turn.content === 'string' &&
        turn.content.trim().length > 0
    )
    .map((turn) => ({
      role: turn.role,
      content: sanitizePlainText(
        turn.content,
        AI_CONFIG.conciergeMaxMessageChars
      ),
    }));

  return {
    message,
    history: sanitizedHistory,
  };
}

export function validateConciergeAiOutput(parsed, allowedEventIds) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new HttpError(502, 'AI returned a malformed concierge response.');
  }

  const answer = sanitizePlainText(parsed.answer, 4000);
  if (!answer) {
    throw new HttpError(502, 'AI returned an empty concierge answer.');
  }

  const validIdSet = new Set(allowedEventIds);
  const matchedEventIds = Array.isArray(parsed.matchedEventIds)
    ? Array.from(
        new Set(
          parsed.matchedEventIds
            .filter((id) => typeof id === 'string' && validIdSet.has(id.trim()))
            .map((id) => id.trim())
        )
      ).slice(0, 6)
    : [];

  const followUpSuggestions = Array.isArray(parsed.followUpSuggestions)
    ? parsed.followUpSuggestions
        .filter((item) => typeof item === 'string' && item.trim().length > 0)
        .map((item) => sanitizePlainText(item, 120))
        .filter(Boolean)
        .slice(0, 3)
    : [];

  return {
    answer,
    matchedEventIds,
    followUpSuggestions,
  };
}

export function validateDraftGeneratorInput(payload) {
  const input = payload && typeof payload === 'object' ? payload : {};
  const idea = sanitizePlainText(input.idea, 700);

  if (idea.length < 5) {
    throw new HttpError(
      400,
      'Please provide an event idea or topic of at least 5 characters.'
    );
  }
  if (idea.length > 600) {
    throw new HttpError(400, 'Event idea must be 600 characters or fewer.');
  }

  const rawCategory = sanitizePlainText(input.category, 60);
  const matchedCategory = EVENT_CATEGORIES.find(
    (c) => c.toLowerCase() === rawCategory.toLowerCase()
  );
  const category = matchedCategory || EVENT_CATEGORIES[0];

  return {
    idea,
    category,
    targetAudience: sanitizePlainText(input.targetAudience, 200),
    venue: sanitizePlainText(input.venue, 200),
    eventDate: sanitizePlainText(input.eventDate, 60),
    duration: sanitizePlainText(input.duration, 80),
    additionalInstructions: sanitizePlainText(input.additionalInstructions, 500),
  };
}

function normalizeStringList(value, maxItems = 10) {
  if (Array.isArray(value)) {
    return value
      .filter((item) => typeof item === 'string' && item.trim().length > 0)
      .map((item) => sanitizePlainText(item, 240))
      .filter(Boolean)
      .slice(0, maxItems);
  }
  if (typeof value === 'string' && value.trim().length > 0) {
    return value
      .split(/\r?\n/)
      .map((line) => sanitizePlainText(line.replace(/^[-*•\d.)\s]+/, ''), 240))
      .filter(Boolean)
      .slice(0, maxItems);
  }
  return [];
}

export function validateDraftAiOutput(parsed) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new HttpError(502, 'AI returned a malformed event draft response.');
  }

  const suggestedTitle = sanitizePlainText(parsed.suggestedTitle, 140);
  const shortSummary = sanitizePlainText(parsed.shortSummary, 400);
  const detailedDescription = sanitizePlainText(parsed.detailedDescription, 3500);
  const targetAudienceDescription = sanitizePlainText(
    parsed.targetAudienceDescription,
    500
  );
  const suggestedAgenda = normalizeStringList(parsed.suggestedAgenda, 12);
  const participantRequirements = normalizeStringList(
    parsed.participantRequirements,
    10
  );

  if (
    !suggestedTitle ||
    !shortSummary ||
    !detailedDescription ||
    !targetAudienceDescription
  ) {
    throw new HttpError(
      502,
      'AI returned an incomplete event draft. Please try generating again.'
    );
  }

  return {
    suggestedTitle,
    shortSummary,
    detailedDescription,
    suggestedAgenda,
    targetAudienceDescription,
    participantRequirements,
  };
}
