export const ROUND_DURATION_MS = 30_000;
export const MIN_BET = 100;
export const MAX_BET_PER_ROUND = 50_000;

export const TX_MAIN_MULTIPLIER = 1.9;
export const TX_JACKPOT_RATE = 0.05;
export const TX_JACKPOT_CAP = 500_000;
export const TX_JACKPOT_BURST_MIN = 0.5;
export const TX_JACKPOT_BURST_MAX = 0.85;
export const TX_JACKPOT_WIN_CAP_MULT = 15;
export const TX_JACKPOT_SCALE_POT = 250_000;
export const TX_MAX_SIDE_BETS = 2;

export const TX_SUM_MULTIPLIERS = {
  4: 50,
  5: 25,
  6: 16,
  7: 11,
  8: 8,
  9: 7,
  10: 6,
  11: 6,
  12: 7,
  13: 8,
  14: 11,
  15: 16,
  16: 25,
  17: 50
};

export const BC_MAX_CHOICES = 3;
export const BC_FACES = [
  { id: 'bau', name: 'Bầu', emoji: '🍐' },
  { id: 'cua', name: 'Cua', emoji: '🦀' },
  { id: 'tom', name: 'Tôm', emoji: '🦐' },
  { id: 'ca', name: 'Cá', emoji: '🐟' },
  { id: 'ga', name: 'Gà', emoji: '🐓' },
  { id: 'nai', name: 'Nai', emoji: '🦌' }
];
export const BC_FACE_MAP = Object.fromEntries(BC_FACES.map((f) => [f.id, f]));

const CASINO_SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS casino_rounds (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guild_id TEXT NOT NULL DEFAULT '',
  channel_id TEXT NOT NULL,
  message_id TEXT NOT NULL DEFAULT '',
  game_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  opened_by TEXT NOT NULL DEFAULT '',
  opened_at INTEGER NOT NULL,
  closes_at INTEGER NOT NULL,
  settled_at INTEGER NOT NULL DEFAULT 0,
  result_json TEXT NOT NULL DEFAULT '{}',
  total_pot INTEGER NOT NULL DEFAULT 0,
  jackpot_added INTEGER NOT NULL DEFAULT 0,
  jackpot_burst INTEGER NOT NULL DEFAULT 0
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_casino_rounds_open_unique
  ON casino_rounds(channel_id, game_type)
  WHERE status IN ('open', 'revealing');

CREATE INDEX IF NOT EXISTS idx_casino_rounds_status
  ON casino_rounds(status, closes_at);

CREATE INDEX IF NOT EXISTS idx_casino_rounds_guild_game_status
  ON casino_rounds(guild_id, game_type, status, id DESC);

CREATE INDEX IF NOT EXISTS idx_casino_rounds_guild_status
  ON casino_rounds(guild_id, status);

CREATE TABLE IF NOT EXISTS casino_bets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  round_id INTEGER NOT NULL REFERENCES casino_rounds(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  username TEXT NOT NULL DEFAULT '',
  bet_kind TEXT NOT NULL,
  choice TEXT NOT NULL,
  amount INTEGER NOT NULL,
  payout INTEGER NOT NULL DEFAULT 0,
  jackpot_payout INTEGER NOT NULL DEFAULT 0,
  placed_at INTEGER NOT NULL,
  UNIQUE(round_id, user_id, bet_kind, choice)
);

CREATE INDEX IF NOT EXISTS idx_casino_bets_round ON casino_bets(round_id);
CREATE INDEX IF NOT EXISTS idx_casino_bets_user ON casino_bets(user_id);
`;

export function stripDiacritics(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

export function normalizeBcChoice(raw) {
  const key = stripDiacritics(raw).trim().toLowerCase();
  return BC_FACE_MAP[key] ? key : null;
}

export function normalizeTxMainChoice(raw) {
  const key = stripDiacritics(raw).trim().toLowerCase();
  if (key === 'tai' || key === 't') return 'tai';
  if (key === 'xiu' || key === 'x') return 'xiu';
  return null;
}

export function parseBetAmount(raw, maxAllAmount = 0) {
  if (raw === null || raw === undefined) return { ok: false };
  if (typeof raw === 'number') {
    if (!Number.isInteger(raw) || raw <= 0) return { ok: false };
    return { ok: true, isAll: false, amount: raw };
  }

  const trimmed = stripDiacritics(String(raw)).trim().toLowerCase();
  if (!trimmed) return { ok: false };
  if (trimmed === 'all' || trimmed === 'tatca' || trimmed === 'tat ca') {
    return { ok: true, isAll: true, amount: Math.max(0, Math.floor(maxAllAmount)) };
  }

  const compact = trimmed.replace(/[\s_]/g, '');
  if (compact.endsWith('k')) {
    const numPart = compact.slice(0, -1).replace(',', '.');
    if (!/^\d+(?:\.\d{1,2})?$/.test(numPart)) return { ok: false };
    const value = Math.round(Number(numPart) * 1000);
    if (!Number.isFinite(value) || value <= 0) return { ok: false };
    return { ok: true, isAll: false, amount: value };
  }

  let intStr = compact;
  if (/^\d{1,3}(?:[.,]\d{3})+$/.test(compact)) {
    intStr = compact.replace(/[.,]/g, '');
  } else if (!/^\d+$/.test(compact)) {
    return { ok: false };
  }

  const value = Number(intStr);
  if (!Number.isSafeInteger(value) || value <= 0) {
    return { ok: false };
  }
  return { ok: true, isAll: false, amount: value };
}

export function formatBetLabel(gameType, betKind, choice) {
  if (gameType === 'bc') {
    const face = BC_FACE_MAP[choice];
    return face ? `${face.emoji} ${face.name}` : String(choice);
  }
  if (betKind === 'main') return choice === 'tai' ? '🔴 Tài' : '🔵 Xỉu';
  if (betKind === 'num') return `🎯 Số ${choice}`;
  if (betKind === 'sum') return `🔢 Tổng ${choice} (x${TX_SUM_MULTIPLIERS[Number(choice)] || 0})`;
  return String(choice);
}

function validateBetSlot(gameType, betKind, rawChoice) {
  if (gameType === 'tx') {
    if (betKind === 'main') {
      const choice = normalizeTxMainChoice(rawChoice);
      return choice ? { ok: true, betKind: 'main', choice } : { ok: false };
    }
    if (betKind === 'num') {
      const n = Number(String(rawChoice).trim());
      return Number.isInteger(n) && n >= 1 && n <= 6
        ? { ok: true, betKind: 'num', choice: String(n) }
        : { ok: false };
    }
    if (betKind === 'sum') {
      const n = Number(String(rawChoice).trim());
      return Number.isInteger(n) && n >= 4 && n <= 17
        ? { ok: true, betKind: 'sum', choice: String(n) }
        : { ok: false };
    }
    return { ok: false };
  }

  if (gameType === 'bc' && betKind === 'face') {
    const choice = normalizeBcChoice(rawChoice);
    return choice ? { ok: true, betKind: 'face', choice } : { ok: false };
  }
  return { ok: false };
}

function rollDie(rng) {
  const val = Math.floor(rng() * 6) + 1;
  return Math.min(6, Math.max(1, val));
}

export function initCasinoSchema(db) {
  const existingIdx = db.prepare(
    "SELECT sql FROM sqlite_master WHERE type = 'index' AND name = 'idx_casino_rounds_open_unique'"
  ).get();
  if (existingIdx?.sql && !existingIdx.sql.includes('revealing')) {
    db.exec('DROP INDEX idx_casino_rounds_open_unique');
  }
  db.exec(CASINO_SCHEMA_SQL);
}

export function pruneOldCasinoRounds(db, keepDays = 30, nowMs = Date.now()) {
  const cutoffMs = nowMs - Math.max(1, keepDays) * 86_400_000;
  const res = db.prepare(
    "DELETE FROM casino_rounds WHERE status IN ('settled', 'refunded') AND settled_at > 0 AND settled_at < ?"
  ).run(cutoffMs);
  return res.changes;
}

export function createCasinoManager({
  db,
  repo,
  runInTransaction,
  guildStateKey,
  now = () => Date.now(),
  rng = Math.random,
  roundDurationMs = ROUND_DURATION_MS
}) {
  initCasinoSchema(db);

  const timers = new Map();

  const getRoundStmt = db.prepare('SELECT * FROM casino_rounds WHERE id = ?');
  const getOpenRoundStmt = db.prepare("SELECT * FROM casino_rounds WHERE channel_id = ? AND game_type = ? AND status IN ('open', 'revealing')");
  const listOpenRoundsStmt = db.prepare("SELECT * FROM casino_rounds WHERE status = 'open' ORDER BY id ASC");
  const listRevealingRoundsStmt = db.prepare("SELECT * FROM casino_rounds WHERE status = 'revealing' ORDER BY id ASC");
  const insertRoundStmt = db.prepare(`
    INSERT INTO casino_rounds (guild_id, channel_id, message_id, game_type, status, opened_by, opened_at, closes_at)
    VALUES (?, ?, '', ?, 'open', ?, ?, ?)
  `);
  const setRoundMessageStmt = db.prepare('UPDATE casino_rounds SET message_id = ? WHERE id = ?');
  const addRoundPotStmt = db.prepare('UPDATE casino_rounds SET total_pot = total_pot + ? WHERE id = ?');
  const markRoundRevealingStmt = db.prepare(`
    UPDATE casino_rounds
    SET status = 'revealing', settled_at = ?, result_json = ?, jackpot_added = ?, jackpot_burst = ?
    WHERE id = ? AND status = 'open'
  `);
  const markRoundSettledFromRevealingStmt = db.prepare(`
    UPDATE casino_rounds
    SET status = 'settled', settled_at = ?, result_json = ?
    WHERE id = ? AND status = 'revealing'
  `);
  const markRoundRefundedStmt = db.prepare(`
    UPDATE casino_rounds
    SET status = 'refunded', settled_at = ?, result_json = ?
    WHERE id = ? AND status IN ('open', 'revealing')
  `);

  const listRoundBetsStmt = db.prepare('SELECT * FROM casino_bets WHERE round_id = ? ORDER BY id ASC');
  const listUserRoundBetsStmt = db.prepare('SELECT * FROM casino_bets WHERE round_id = ? AND user_id = ? ORDER BY id ASC');
  const upsertBetStmt = db.prepare(`
    INSERT INTO casino_bets (round_id, user_id, username, bet_kind, choice, amount, placed_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(round_id, user_id, bet_kind, choice) DO UPDATE SET
      amount = amount + excluded.amount,
      username = excluded.username,
      placed_at = excluded.placed_at
  `);
  const updateBetPayoutStmt = db.prepare('UPDATE casino_bets SET payout = ?, jackpot_payout = ? WHERE id = ?');

  const deductCoinsStmt = db.prepare('UPDATE users SET coins = coins - ? WHERE user_id = ? AND coins >= ?');
  const creditCoinsStmt = db.prepare('UPDATE users SET coins = coins + ? WHERE user_id = ?');
  const listRecentSettledTxStmt = db.prepare(`
    SELECT id, channel_id, settled_at, result_json, total_pot, jackpot_burst
    FROM casino_rounds
    WHERE guild_id = ? AND game_type = 'tx' AND status = 'settled'
    ORDER BY id DESC
    LIMIT ?
  `);
  const getUserOpenStakeStmt = db.prepare(`
    SELECT COALESCE(SUM(amount), 0) AS total
    FROM casino_bets
    WHERE user_id = ?
      AND round_id IN (
        SELECT id FROM casino_rounds WHERE guild_id = ? AND status IN ('open', 'revealing')
      )
  `);

  function jackpotKey(guildId) {
    return guildStateKey(guildId || '', 'tx_jackpot_pool');
  }

  function getJackpotPool(guildId = '') {
    const raw = Number(repo.getServerState(jackpotKey(guildId), '0'));
    return Number.isFinite(raw) && raw > 0 ? Math.min(TX_JACKPOT_CAP, Math.floor(raw)) : 0;
  }

  function setJackpotPool(guildId, amount) {
    const clamped = Math.max(0, Math.min(TX_JACKPOT_CAP, Math.floor(amount)));
    repo.setServerState(jackpotKey(guildId), String(clamped));
    return clamped;
  }

  function clearTimer(roundId) {
    const t = timers.get(roundId);
    if (t) {
      clearTimeout(t);
      timers.delete(roundId);
    }
  }

  function stopAllTimers() {
    for (const roundId of [...timers.keys()]) {
      clearTimer(roundId);
    }
  }

  function scheduleRoundTimer(roundId, delayMs, onExpire) {
    clearTimer(roundId);
    const safeDelay = Math.max(0, Math.floor(delayMs));
    const t = setTimeout(() => {
      timers.delete(roundId);
      Promise.resolve(onExpire(roundId)).catch((err) => {
        console.error('[Casino Timer Error]', roundId, err);
      });
    }, safeDelay);
    t.unref?.();
    timers.set(roundId, t);
  }

  function getRound(roundId) {
    return getRoundStmt.get(roundId) || null;
  }

  function getOpenRound(channelId, gameType) {
    return getOpenRoundStmt.get(channelId, gameType) || null;
  }

  function listRoundBets(roundId) {
    return listRoundBetsStmt.all(roundId);
  }

  function getUserRoundBets(roundId, userId) {
    return listUserRoundBetsStmt.all(roundId, userId);
  }

  function getUserOpenStake(userId, guildId = '') {
    const row = getUserOpenStakeStmt.get(userId, guildId || '');
    return Number(row?.total || 0);
  }

  function getRecentTxHistory(guildId = '', limit = 20) {
    const safeLimit = Math.max(1, Math.min(50, Math.floor(Number(limit) || 20)));
    const rows = listRecentSettledTxStmt.all(guildId || '', safeLimit);
    const rounds = rows.map((row) => {
      let parsed = {};
      try {
        parsed = JSON.parse(row.result_json || '{}');
      } catch {
        parsed = {};
      }
      const dice = Array.isArray(parsed.dice) && parsed.dice.length === 3 ? parsed.dice : [1, 1, 1];
      const sum = Number.isInteger(parsed.sum) ? parsed.sum : (dice[0] + dice[1] + dice[2]);
      const side = parsed.side || (sum >= 11 ? 'tai' : 'xiu');
      const isTriple = Boolean(parsed.isTriple || (dice[0] === dice[1] && dice[1] === dice[2]));
      return {
        id: row.id,
        channelId: row.channel_id,
        settledAt: row.settled_at,
        dice,
        sum,
        side,
        isTriple,
        totalPot: row.total_pot || 0,
        jackpotBurst: row.jackpot_burst || parsed.jackpotBurst || 0
      };
    });
    return {
      rounds,
      jackpotPool: getJackpotPool(guildId)
    };
  }

  function setRoundMessageId(roundId, messageId) {
    setRoundMessageStmt.run(messageId || '', roundId);
    return getRound(roundId);
  }

  function getRoundSnapshot(roundId) {
    const round = getRound(roundId);
    if (!round) return null;
    const bets = listRoundBets(roundId);
    const jackpotPool = round.game_type === 'tx' ? getJackpotPool(round.guild_id) : 0;
    let result = null;
    if (round.result_json && round.result_json !== '{}') {
      try {
        result = JSON.parse(round.result_json);
      } catch {
        result = null;
      }
    }
    return { round, bets, jackpotPool, result };
  }

  function refundRound(roundId, reason = 'refunded', nowMs = now()) {
    clearTimer(roundId);
    return runInTransaction(db, () => {
      const round = getRound(roundId);
      if (!round) return { ok: false, reason: 'not_found' };
      if (round.status !== 'open' && round.status !== 'revealing') {
        return { ok: false, reason: 'not_open', round };
      }

      const bets = listRoundBets(roundId);
      const info = markRoundRefundedStmt.run(nowMs, JSON.stringify({ reason }), roundId);
      if (info.changes !== 1) return { ok: false, reason: 'race_conflict' };

      if (round.status === 'revealing' && round.game_type === 'tx') {
        const currentPool = getJackpotPool(round.guild_id);
        setJackpotPool(round.guild_id, currentPool - (round.jackpot_added || 0) + (round.jackpot_burst || 0));
      }

      const refundByUser = new Map();
      for (const bet of bets) {
        updateBetPayoutStmt.run(bet.amount, 0, bet.id);
        refundByUser.set(bet.user_id, (refundByUser.get(bet.user_id) || 0) + bet.amount);
      }
      for (const [userId, total] of refundByUser) {
        creditCoinsStmt.run(total, userId);
      }

      return {
        ok: true,
        status: 'refunded',
        reason,
        round: getRound(roundId),
        bets: listRoundBets(roundId),
        jackpotPool: round.game_type === 'tx' ? getJackpotPool(round.guild_id) : 0,
        result: { reason }
      };
    });
  }

  function refundChannelRound(channelId, gameType, reason = 'admin_cancelled', nowMs = now()) {
    const active = getOpenRound(channelId, gameType);
    if (!active) return { ok: false, reason: 'not_found' };
    return refundRound(active.id, reason, nowMs);
  }

  function reconcileChannel(channelId, gameType, nowMs = now()) {
    const open = getOpenRound(channelId, gameType);
    if (!open || open.status !== 'open' || timers.has(open.id) || nowMs < open.closes_at) return null;
    const res = refundRound(open.id, 'expired_on_restart', nowMs);
    return res.ok ? res : null;
  }

  function reconcileOpenRounds(nowMs = now(), { onRoundResumed, onRoundRefunded, onRoundFinalized } = {}) {
    const resumed = [];
    const refunded = [];
    const finalized = [];

    for (const round of listRevealingRoundsStmt.all()) {
      const res = finalizeRevealRound(round.id, nowMs);
      if (res.ok) {
        finalized.push(res);
        onRoundFinalized?.(res);
      }
    }

    for (const round of listOpenRoundsStmt.all()) {
      if (nowMs >= round.closes_at) {
        const res = refundRound(round.id, 'expired_on_restart', nowMs);
        if (res.ok) {
          refunded.push(res);
          onRoundRefunded?.(res);
        }
      } else {
        resumed.push(round);
        onRoundResumed?.(round);
      }
    }
    return { resumed, refunded, finalized };
  }

  function openRound({ guildId = '', channelId, gameType, openedBy = '', nowMs = now() }) {
    if (gameType !== 'tx' && gameType !== 'bc') {
      return { ok: false, reason: 'invalid_game' };
    }
    const refundedStale = reconcileChannel(channelId, gameType, nowMs);

    return runInTransaction(db, () => {
      const existing = getOpenRound(channelId, gameType);
      if (existing) {
        return { ok: true, created: false, round: existing, refundedStale };
      }
      const closesAt = nowMs + roundDurationMs;
      const info = insertRoundStmt.run(guildId, channelId, gameType, openedBy, nowMs, closesAt);
      const createdRound = getRound(Number(info.lastInsertRowid));
      return { ok: true, created: true, round: createdRound, refundedStale };
    });
  }

  function placeBet({ roundId, userId, username = '', betKind, choice: rawChoice, rawAmount, nowMs = now() }) {
    return runInTransaction(db, () => {
      const round = getRound(roundId);
      if (!round) return { ok: false, reason: 'not_found' };
      if (round.status !== 'open' || nowMs >= round.closes_at) {
        return { ok: false, reason: 'round_closed', round };
      }

      const slot = validateBetSlot(round.game_type, betKind, rawChoice);
      if (!slot.ok) return { ok: false, reason: 'invalid_choice' };

      const user = repo.getOrCreateUser(userId, nowMs);
      const userBets = listUserRoundBetsStmt.all(roundId, userId);

      // Enforce per-round slot limits before amount checks
      if (round.game_type === 'tx') {
        if (slot.betKind === 'main') {
          const opp = slot.choice === 'tai' ? 'xiu' : 'tai';
          if (userBets.some((b) => b.bet_kind === 'main' && b.choice === opp)) {
            return { ok: false, reason: 'tx_opposite_main' };
          }
        } else {
          const sideBets = userBets.filter((b) => b.bet_kind === 'num' || b.bet_kind === 'sum');
          const alreadySame = sideBets.some((b) => b.bet_kind === slot.betKind && b.choice === slot.choice);
          if (!alreadySame && sideBets.length >= TX_MAX_SIDE_BETS) {
            return { ok: false, reason: 'tx_side_limit', max: TX_MAX_SIDE_BETS };
          }
        }
      } else {
        const alreadySame = userBets.some((b) => b.bet_kind === 'face' && b.choice === slot.choice);
        if (!alreadySame && userBets.length >= BC_MAX_CHOICES) {
          return { ok: false, reason: 'bc_choice_limit', max: BC_MAX_CHOICES };
        }
      }

      const existingTotal = userBets.reduce((sum, b) => sum + b.amount, 0);
      const remainingCap = Math.max(0, MAX_BET_PER_ROUND - existingTotal);
      if (remainingCap < MIN_BET) {
        return {
          ok: false,
          reason: 'max_bet_reached',
          maxBet: MAX_BET_PER_ROUND,
          existingTotal,
          remainingCap,
          balance: user.coins
        };
      }

      const maxAll = Math.min(user.coins, remainingCap);
      const parsed = parseBetAmount(rawAmount, maxAll);
      if (!parsed.ok) return { ok: false, reason: 'invalid_amount' };

      if (parsed.isAll && user.coins < MIN_BET) {
        return { ok: false, reason: 'insufficient_coins', needed: MIN_BET, balance: user.coins };
      }

      const amount = parsed.amount;
      if (amount < MIN_BET) {
        return { ok: false, reason: 'min_bet', minBet: MIN_BET };
      }
      if (amount > remainingCap) {
        return {
          ok: false,
          reason: 'max_bet_exceeded',
          maxBet: MAX_BET_PER_ROUND,
          existingTotal,
          remainingCap
        };
      }
      if (amount > user.coins) {
        return { ok: false, reason: 'insufficient_coins', needed: amount, balance: user.coins };
      }

      const deduct = deductCoinsStmt.run(amount, userId, amount);
      if (deduct.changes !== 1) {
        const latest = repo.getUser(userId);
        return { ok: false, reason: 'insufficient_coins', needed: amount, balance: latest?.coins || 0 };
      }

      upsertBetStmt.run(roundId, userId, username || userId, slot.betKind, slot.choice, amount, nowMs);
      addRoundPotStmt.run(amount, roundId);

      const updatedUser = repo.getUser(userId);
      const updatedRound = getRound(roundId);
      const updatedUserBets = listUserRoundBetsStmt.all(roundId, userId);
      const userBetOnSlot = updatedUserBets.find((b) => b.bet_kind === slot.betKind && b.choice === slot.choice);

      return {
        ok: true,
        round: updatedRound,
        betKind: slot.betKind,
        choice: slot.choice,
        addedAmount: amount,
        slotTotal: userBetOnSlot ? userBetOnSlot.amount : amount,
        userRoundTotal: existingTotal + amount,
        newBalance: updatedUser.coins
      };
    });
  }

  function summarizeWinnersFromBets(bets) {
    const winnerSummaryByUser = new Map();
    for (const b of bets) {
      const totalGain = (b.payout || 0) + (b.jackpot_payout || 0);
      if (totalGain <= 0) continue;
      const uid = b.user_id;
      const prev = winnerSummaryByUser.get(uid) || {
        userId: uid,
        username: b.username || uid,
        payout: 0,
        jackpotPayout: 0,
        totalGain: 0
      };
      prev.payout += b.payout || 0;
      prev.jackpotPayout += b.jackpot_payout || 0;
      prev.totalGain += totalGain;
      winnerSummaryByUser.set(uid, prev);
    }
    return [...winnerSummaryByUser.values()].sort((a, b) => b.totalGain - a.totalGain);
  }

  function evaluateRoundOutcome(round, bets) {
    if (round.game_type === 'tx') {
      const dice = [rollDie(rng), rollDie(rng), rollDie(rng)];
      const sum = dice[0] + dice[1] + dice[2];
      const side = sum >= 11 ? 'tai' : 'xiu';
      const isTriple = dice[0] === dice[1] && dice[1] === dice[2];

      const evaluated = bets.map((bet) => {
        let payout = 0;
        if (bet.bet_kind === 'main' && bet.choice === side) {
          payout = Math.floor(bet.amount * TX_MAIN_MULTIPLIER);
        } else if (bet.bet_kind === 'num') {
          const target = Number(bet.choice);
          const hits = dice.filter((d) => d === target).length;
          if (hits > 0) payout = bet.amount * (hits + 1);
        } else if (bet.bet_kind === 'sum' && Number(bet.choice) === sum) {
          payout = bet.amount * (TX_SUM_MULTIPLIERS[sum] || 0);
        }
        return { bet, payout, jackpotPayout: 0 };
      });

      const winStakeByUser = new Map();
      const firstWinEntryByUser = new Map();
      let totalWinStake = 0;
      for (const entry of evaluated) {
        if (entry.payout > 0) {
          const uid = entry.bet.user_id;
          winStakeByUser.set(uid, (winStakeByUser.get(uid) || 0) + entry.bet.amount);
          totalWinStake += entry.bet.amount;
          if (!firstWinEntryByUser.has(uid)) {
            firstWinEntryByUser.set(uid, entry);
          }
        }
      }

      const poolBefore = getJackpotPool(round.guild_id);
      const rawJackpotAdd = Math.floor(round.total_pot * TX_JACKPOT_RATE);
      const poolAfterAdd = Math.min(TX_JACKPOT_CAP, poolBefore + rawJackpotAdd);
      const jackpotAdded = Math.max(0, poolAfterAdd - poolBefore);
      let jackpotBurst = 0;
      let burstRatio = 0;

      if (isTriple && poolAfterAdd > 0 && totalWinStake > 0) {
        const rawRatio = TX_JACKPOT_BURST_MIN + rng() * (TX_JACKPOT_BURST_MAX - TX_JACKPOT_BURST_MIN);
        burstRatio = Math.min(TX_JACKPOT_BURST_MAX, Math.max(TX_JACKPOT_BURST_MIN, rawRatio));
        const scaleFactor = Math.min(1, round.total_pot / TX_JACKPOT_SCALE_POT);
        const targetBurst = Math.floor(poolAfterAdd * burstRatio * scaleFactor);

        for (const [uid, winStake] of winStakeByUser) {
          const proportional = Math.floor(targetBurst * (winStake / totalWinStake));
          const share = Math.min(proportional, winStake * TX_JACKPOT_WIN_CAP_MULT);
          if (share > 0) {
            const targetEntry = firstWinEntryByUser.get(uid);
            targetEntry.jackpotPayout += share;
            jackpotBurst += share;
          }
        }
      }

      const poolAfter = Math.max(0, Math.min(TX_JACKPOT_CAP, poolAfterAdd - jackpotBurst));
      const result = {
        dice,
        sum,
        side,
        isTriple,
        jackpotAdded,
        jackpotBurst,
        burstRatio: Number(burstRatio.toFixed(4)),
        poolBefore,
        poolAfter
      };
      return { evaluated, result, jackpotAdded, jackpotBurst, poolAfter };
    }

    const rolledFaces = [0, 1, 2].map(() => BC_FACES[rollDie(rng) - 1].id);
    const evaluated = bets.map((bet) => {
      const hits = rolledFaces.filter((f) => f === bet.choice).length;
      const payout = hits > 0 ? bet.amount * (hits + 1) : 0;
      return { bet, payout, jackpotPayout: 0 };
    });
    return { evaluated, result: { faces: rolledFaces }, jackpotAdded: 0, jackpotBurst: 0, poolAfter: 0 };
  }

  function beginRevealRound(roundId, nowMs = now()) {
    clearTimer(roundId);
    return runInTransaction(db, () => {
      const round = getRound(roundId);
      if (!round) return { ok: false, reason: 'not_found' };
      if (round.status !== 'open') return { ok: false, reason: 'already_closed', round };

      const bets = listRoundBets(roundId);
      if (bets.length === 0) {
        const emptyResult = { empty: true, reason: 'no_bets' };
        const info = markRoundRefundedStmt.run(nowMs, JSON.stringify(emptyResult), roundId);
        if (info.changes !== 1) return { ok: false, reason: 'race_conflict' };
        return {
          ok: true,
          empty: true,
          status: 'refunded',
          round: getRound(roundId),
          bets: [],
          jackpotPool: round.game_type === 'tx' ? getJackpotPool(round.guild_id) : 0,
          result: emptyResult,
          winners: []
        };
      }

      const { evaluated, result, jackpotAdded, jackpotBurst, poolAfter } = evaluateRoundOutcome(round, bets);
      const info = markRoundRevealingStmt.run(nowMs, JSON.stringify(result), jackpotAdded, jackpotBurst, roundId);
      if (info.changes !== 1) return { ok: false, reason: 'race_conflict' };

      let persistedPool = 0;
      if (round.game_type === 'tx') {
        persistedPool = setJackpotPool(round.guild_id, poolAfter);
      }

      for (const entry of evaluated) {
        updateBetPayoutStmt.run(entry.payout, entry.jackpotPayout, entry.bet.id);
      }

      const updatedBets = listRoundBets(roundId);
      return {
        ok: true,
        empty: false,
        status: 'revealing',
        round: getRound(roundId),
        bets: updatedBets,
        jackpotPool: persistedPool,
        result,
        winners: summarizeWinnersFromBets(updatedBets)
      };
    });
  }

  function finalizeRevealRound(roundId, nowMs = now()) {
    clearTimer(roundId);
    return runInTransaction(db, () => {
      const round = getRound(roundId);
      if (!round) return { ok: false, reason: 'not_found' };
      if (round.status !== 'revealing') return { ok: false, reason: 'not_revealing', round };

      let result = {};
      try {
        result = JSON.parse(round.result_json || '{}');
      } catch {
        result = {};
      }

      const poolAfter = round.game_type === 'tx' ? getJackpotPool(round.guild_id) : 0;

      const info = markRoundSettledFromRevealingStmt.run(nowMs, JSON.stringify(result), roundId);
      if (info.changes !== 1) return { ok: false, reason: 'race_conflict' };

      const bets = listRoundBets(roundId);
      const creditByUser = new Map();
      for (const bet of bets) {
        const totalGain = (bet.payout || 0) + (bet.jackpot_payout || 0);
        if (totalGain > 0) {
          creditByUser.set(bet.user_id, (creditByUser.get(bet.user_id) || 0) + totalGain);
        }
      }
      for (const [uid, totalGain] of creditByUser) {
        creditCoinsStmt.run(totalGain, uid);
      }

      return {
        ok: true,
        empty: false,
        status: 'settled',
        round: getRound(roundId),
        bets,
        jackpotPool: poolAfter,
        result,
        winners: summarizeWinnersFromBets(bets)
      };
    });
  }

  function settleRound(roundId, nowMs = now()) {
    return runInTransaction(db, () => {
      const rev = beginRevealRound(roundId, nowMs);
      if (!rev.ok || rev.empty) return rev;
      return finalizeRevealRound(roundId, nowMs);
    });
  }

  return {
    getJackpotPool,
    setJackpotPool,
    getRound,
    getOpenRound,
    listRoundBets,
    getUserRoundBets,
    getUserOpenStake,
    getRecentTxHistory,
    getRoundSnapshot,
    setRoundMessageId,
    openRound,
    placeBet,
    beginRevealRound,
    finalizeRevealRound,
    settleRound,
    refundRound,
    refundChannelRound,
    reconcileChannel,
    reconcileOpenRounds,
    scheduleRoundTimer,
    clearTimer,
    stopAllTimers
  };
}
