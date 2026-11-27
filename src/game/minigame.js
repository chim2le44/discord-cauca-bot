export const DIRECTIONS = [
  { id: 'left', emoji: '⬅️', label: 'Kéo Trái' },
  { id: 'up', emoji: '⬆️', label: 'Giữ Cần' },
  { id: 'right', emoji: '➡️', label: 'Kéo Phải' }
];

const RARITY_CONFIG = {
  epic: { steps: 3, baseSec: 10 },
  legendary: { steps: 4, baseSec: 11 },
  mythic: { steps: 5, baseSec: 12 }
};

/**
 * Quản lý các phiên mini-game kéo cá quý đang hoạt động trong RAM.
 */
export function createMinigameManager() {
  const sessions = new Map();

  function startSession({ userId, rarity, bonusSec = 0, extraMistakes = 0, rolledCatch = null, nowMs = Date.now(), rng = Math.random, onTimeout = null }) {
    cancelUserSession(userId);
    const cfg = RARITY_CONFIG[rarity] || RARITY_CONFIG.epic;
    const sequence = Array.from({ length: cfg.steps }, () => DIRECTIONS[Math.floor(rng() * DIRECTIONS.length)].id);
    const durationMs = (cfg.baseSec + bonusSec) * 1000;
    const expiresAt = nowMs + durationMs;

    const session = {
      userId,
      rarity,
      sequence,
      stepIndex: 0,
      mistakes: 0,
      maxMistakes: 1 + extraMistakes,
      expiresAt,
      rolledCatch,
      timer: null
    };

    if (typeof onTimeout === 'function') {
      session.timer = setTimeout(() => {
        if (sessions.get(userId) === session) {
          sessions.delete(userId);
          onTimeout(session);
        }
      }, durationMs);
      session.timer.unref?.();
    }

    sessions.set(userId, session);
    return session;
  }

  function handleButton(userId, direction, nowMs = Date.now()) {
    const session = sessions.get(userId);
    if (!session) return { status: 'missing' };

    if (nowMs > session.expiresAt) {
      cancelUserSession(userId);
      return { status: 'lost', reason: 'timeout', session };
    }

    const expected = session.sequence[session.stepIndex];
    if (direction === expected) {
      session.stepIndex += 1;
      if (session.stepIndex >= session.sequence.length) {
        cancelUserSession(userId);
        return { status: 'won', session };
      }
      return { status: 'continue', hit: true, session };
    }

    session.mistakes += 1;
    if (session.mistakes > session.maxMistakes) {
      cancelUserSession(userId);
      return { status: 'lost', reason: 'mistakes', session };
    }
    return { status: 'continue', hit: false, session };
  }

  function hasActiveSession(userId) {
    return sessions.has(userId);
  }

  function getSession(userId) {
    return sessions.get(userId) || null;
  }

  function cancelUserSession(userId) {
    const existing = sessions.get(userId);
    if (existing?.timer) {
      clearTimeout(existing.timer);
    }
    sessions.delete(userId);
  }

  function cleanupExpired(nowMs = Date.now()) {
    let cleaned = 0;
    for (const [uid, s] of sessions.entries()) {
      if (nowMs > s.expiresAt) {
        cancelUserSession(uid);
        cleaned += 1;
      }
    }
    return cleaned;
  }

  return {
    startSession,
    handleButton,
    hasActiveSession,
    getSession,
    cancelUserSession,
    cleanupExpired
  };
}
