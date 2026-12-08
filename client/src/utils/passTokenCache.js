const KEY_PREFIX = 'cp_pass_tokens_';

function readMap(uid) {
  if (!uid || typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(`${KEY_PREFIX}${uid}`);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function writeMap(uid, map) {
  if (!uid || typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${KEY_PREFIX}${uid}`, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
}

export function getCachedPassToken(uid, passId) {
  const map = readMap(uid);
  return map[passId] || null;
}

export function saveCachedPassTokens(uid, passes = []) {
  if (!uid || !Array.isArray(passes)) return;
  const map = readMap(uid);
  let changed = false;

  for (const pass of passes) {
    if (pass?.passId && pass?.qrToken && pass?.participantId === uid) {
      map[pass.passId] = pass.qrToken;
      changed = true;
    }
  }

  if (changed) {
    writeMap(uid, map);
  }
}
