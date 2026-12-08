import { apiRequest } from './api.js';

export async function askFestConcierge({ message, history = [] }, idToken) {
  return apiRequest('/api/ai/concierge', {
    method: 'POST',
    token: idToken,
    body: JSON.stringify({ message, history }),
  });
}

export async function generateEventDraft(payload, idToken) {
  return apiRequest('/api/ai/generate-event-draft', {
    method: 'POST',
    token: idToken,
    body: JSON.stringify(payload),
  });
}
