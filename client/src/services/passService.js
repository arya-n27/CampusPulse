import { apiRequest } from './api.js';
import { saveCachedPassTokens } from '../utils/passTokenCache.js';

export async function generatePasses(
  { registrationId, reissue = false } = {},
  idToken,
  uid = null
) {
  const data = await apiRequest('/api/passes/generate', {
    method: 'POST',
    token: idToken,
    body: JSON.stringify({
      ...(registrationId ? { registrationId } : {}),
      ...(reissue ? { reissue: true } : {}),
    }),
  });
  const passes = data.passes || [];
  if (uid) {
    saveCachedPassTokens(uid, passes);
  }
  return passes;
}

export async function fetchMyPasses(idToken) {
  const data = await apiRequest('/api/passes/my', {
    method: 'GET',
    token: idToken,
  });
  return data.passes || [];
}

export async function fetchPassById(passId, idToken) {
  const data = await apiRequest(`/api/passes/${passId}`, {
    method: 'GET',
    token: idToken,
  });
  return data.pass;
}
