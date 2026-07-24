// Хранилище сессий в памяти. Для продакшна заменить на Redis/БД.
const sessions = new Map();
const SESSION_TTL_MS = 60 * 60 * 1000; // 1 час

function cleanup() {
  const now = Date.now();
  for (const [id, s] of sessions) {
    if (now - s.updatedAt > SESSION_TTL_MS) sessions.delete(id);
  }
}

setInterval(cleanup, 5 * 60 * 1000);

export function getSession(sessionId) {
  if (!sessions.has(sessionId)) {
    sessions.set(sessionId, {
      id: sessionId,
      history: [],
      partial: {},
      files: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  }
  const s = sessions.get(sessionId);
  s.updatedAt = Date.now();
  return s;
}

export function updateSession(sessionId, patch) {
  const s = getSession(sessionId);
  Object.assign(s, patch, { updatedAt: Date.now() });
  return s;
}

export function deleteSession(sessionId) {
  sessions.delete(sessionId);
}