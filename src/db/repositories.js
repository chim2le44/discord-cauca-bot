import { getVnDateString, runInTransaction } from './database.js';

export function guildStateKey(guildId, key) {
  return guildId ? `guild:${guildId}:${key}` : key;
}

export const BAG_FILTERS = {
  all: { code: 'all', label: 'Tất cả', sql: '' },
  unl: { code: 'unl', label: 'Chưa khóa', sql: 'AND locked = 0' },
  lck: { code: 'lck', label: 'Đang khóa 🔒', sql: 'AND locked = 1' },
  gia: { code: 'gia', label: 'Khổng Lồ 👑', sql: 'AND is_giant = 1' },
  rar: { code: 'rar', label: 'Hiếm trở lên 🔵+', sql: "AND rarity IN ('rare', 'epic', 'legendary', 'mythic')" }
};

export const BAG_SORTS = {
  new: { code: 'new', label: 'Mới nhất', sql: 'id DESC' },
  pd: { code: 'pd', label: 'Giá cao → thấp', sql: 'price DESC, id DESC' },
  pa: { code: 'pa', label: 'Giá thấp → cao', sql: 'price ASC, id ASC' },
  wd: { code: 'wd', label: 'Nặng nhất', sql: 'weight DESC, id DESC' }
};

export function resolveBagQueryParts(filter, sort) {
  const f = Object.hasOwn(BAG_FILTERS, filter) ? BAG_FILTERS[filter] : BAG_FILTERS.all;
  const s = Object.hasOwn(BAG_SORTS, sort) ? BAG_SORTS[sort] : BAG_SORTS.new;
  return { filterMeta: f, sortMeta: s };
}

const ALLOWED_USER_FIELDS = new Set([
  'coins', 'xp', 'level', 'current_zone', 'unlocked_zones',
  'equipped_rod', 'equipped_line', 'equipped_hook', 'equipped_bait',
  'bag_capacity', 'aquarium_capacity', 'aquarium_last_claim_at', 'aquarium_banked_coins',
  'daily_streak', 'last_daily_date', 'active_title',
  'total_caught', 'total_earned', 'heaviest_catch_kg', 'heaviest_catch_fish_id', 'boss_kills',
  'active_pet_id', 'pet_capacity'
]);

const ALLOWED_PET_FIELDS = new Set([
  'nickname', 'level', 'xp', 'stars',
  'iv_hp', 'iv_atk', 'iv_def', 'iv_spd',
  'stamina', 'stamina_updated_at', 'locked',
  'equip_collar', 'equip_armor', 'equip_crest'
]);

const ALLOWED_ARENA_FIELDS = new Set([
  'elo', 'pvp_wins', 'pvp_losses', 'pve_wins',
  'win_streak', 'best_streak', 'daily_date',
  'daily_pvp_rewards', 'daily_pve_rewards', 'daily_hunts'
]);

/**
 * Tạo lớp truy xuất dữ liệu chuẩn hóa trên kết nối SQLite đã khởi tạo.
 */
export function createRepositories(db) {
  const getUserStmt = db.prepare('SELECT * FROM users WHERE user_id = ?');
  const insertUserStmt = db.prepare('INSERT OR IGNORE INTO users (user_id, coins, created_at) VALUES (?, 200, ?)');
  const countAllUsersStmt = db.prepare('SELECT COUNT(*) AS cnt FROM users');
  const countAllFishStmt = db.prepare('SELECT COUNT(*) AS cnt FROM inventory_fish');
  const addItemStmt = db.prepare(`
    INSERT INTO user_items (user_id, item_id, quantity)
    VALUES (?, ?, ?)
    ON CONFLICT(user_id, item_id) DO UPDATE SET quantity = quantity + excluded.quantity
  `);
  const addFishStmt = db.prepare(`
    INSERT INTO inventory_fish (user_id, fish_id, rarity, weight, price, is_giant, locked, in_aquarium, caught_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
  `);
  const listBagFishStmt = db.prepare(`
    SELECT * FROM inventory_fish
    WHERE user_id = ? AND in_aquarium = ?
    ORDER BY id DESC
    LIMIT ? OFFSET ?
  `);
  const listAquariumCandidatesStmt = db.prepare(`
    SELECT * FROM inventory_fish
    WHERE user_id = ? AND in_aquarium = 0
    ORDER BY price DESC, id DESC
    LIMIT ?
  `);
  const countBagFishStmt = db.prepare('SELECT COUNT(*) AS cnt FROM inventory_fish WHERE user_id = ? AND in_aquarium = ?');
  const getFishByIdStmt = db.prepare('SELECT * FROM inventory_fish WHERE user_id = ? AND id = ?');
  const updateFishLockStmt = db.prepare('UPDATE inventory_fish SET locked = ? WHERE user_id = ? AND id = ?');
  const subItemStmt = db.prepare(`
    UPDATE user_items SET quantity = quantity - ?
    WHERE user_id = ? AND item_id = ? AND quantity >= ?
  `);
  const getItemQtyStmt = db.prepare('SELECT quantity FROM user_items WHERE user_id = ? AND item_id = ?');
  const listUserItemsStmt = db.prepare('SELECT item_id, quantity FROM user_items WHERE user_id = ? AND quantity > 0');
  const upsertBuffStmt = db.prepare(`
    INSERT INTO user_buffs (user_id, buff_id, expires_at)
    VALUES (?, ?, ?)
    ON CONFLICT(user_id, buff_id) DO UPDATE SET expires_at = excluded.expires_at
  `);
  const getActiveBuffsStmt = db.prepare('SELECT buff_id, expires_at FROM user_buffs WHERE user_id = ? AND expires_at > ?');
  const recordDexCatchStmt = db.prepare(`
    INSERT INTO user_dex (user_id, fish_id, count, max_weight, first_caught_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(user_id, fish_id) DO UPDATE SET
      count = count + excluded.count,
      max_weight = MAX(max_weight, excluded.max_weight)
  `);
  const listUserDexStmt = db.prepare('SELECT * FROM user_dex WHERE user_id = ?');
  const unlockTitleStmt = db.prepare('INSERT OR IGNORE INTO user_titles (user_id, title_id, unlocked_at) VALUES (?, ?, ?)');
  const listUserTitlesStmt = db.prepare('SELECT title_id, unlocked_at FROM user_titles WHERE user_id = ? ORDER BY unlocked_at ASC');
  const getServerStateStmt = db.prepare('SELECT value FROM server_state WHERE key = ?');
  const setServerStateStmt = db.prepare(`
    INSERT INTO server_state (key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `);
  const logAdminActionStmt = db.prepare(`
    INSERT INTO admin_logs (admin_id, action, target_id, detail, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);
  const listGuildEventChannelsStmt = db.prepare(`
    SELECT key, value FROM server_state
    WHERE (key LIKE 'guild:%:event_channel_id' OR key = 'event_channel_id') AND value != ''
  `);
  const getAfkSessionStmt = db.prepare('SELECT * FROM user_afk WHERE user_id = ?');
  const upsertAfkSessionStmt = db.prepare(`
    INSERT INTO user_afk (user_id, started_at, zone_id, guild_id, interval_ms, total_luck)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      started_at = excluded.started_at,
      zone_id = excluded.zone_id,
      guild_id = excluded.guild_id,
      interval_ms = excluded.interval_ms,
      total_luck = excluded.total_luck
  `);
  const deleteAfkSessionStmt = db.prepare('DELETE FROM user_afk WHERE user_id = ?');
  const listActiveAfkPanelsStmt = db.prepare("SELECT * FROM user_afk WHERE channel_id != '' AND message_id != ''");
  const setAfkMessageStmt = db.prepare(`
    UPDATE user_afk
    SET channel_id = ?, message_id = ?, display_name = ?, last_update_at = ?
    WHERE user_id = ?
  `);
  const clearAfkMessageIfMatchStmt = db.prepare(`
    UPDATE user_afk SET channel_id = '', message_id = ''
    WHERE user_id = ? AND message_id = ?
  `);
  const touchAfkMessageIfMatchStmt = db.prepare(`
    UPDATE user_afk SET last_update_at = ?
    WHERE user_id = ? AND message_id = ?
  `);
  const clearAfkMessageStmt = db.prepare("UPDATE user_afk SET channel_id = '', message_id = '' WHERE user_id = ?");
  const getPetByIdStmt = db.prepare('SELECT * FROM user_pets WHERE user_id = ? AND id = ?');
  const listUserPetsStmt = db.prepare('SELECT * FROM user_pets WHERE user_id = ? ORDER BY id DESC');
  const countUserPetsStmt = db.prepare('SELECT COUNT(*) AS cnt FROM user_pets WHERE user_id = ?');
  const countPetsEquippingStmt = db.prepare(`
    SELECT COUNT(*) AS cnt FROM user_pets
    WHERE user_id = ? AND id != ? AND (equip_collar = ? OR equip_armor = ? OR equip_crest = ?)
  `);
  const addPetStmt = db.prepare(`
    INSERT INTO user_pets (user_id, species_id, level, xp, stars, iv_hp, iv_atk, iv_def, iv_spd, stamina, stamina_updated_at, caught_at)
    VALUES (?, ?, 1, 0, 1, ?, ?, ?, ?, 100, ?, ?)
  `);
  const deletePetStmt = db.prepare('DELETE FROM user_pets WHERE user_id = ? AND id = ?');
  const getArenaStatsStmt = db.prepare('SELECT * FROM arena_stats WHERE user_id = ?');
  const insertArenaStatsStmt = db.prepare('INSERT OR IGNORE INTO arena_stats (user_id, daily_date) VALUES (?, ?)');
  const resetArenaDailyStmt = db.prepare(`
    UPDATE arena_stats
    SET daily_date = ?, daily_pvp_rewards = 0, daily_pve_rewards = 0, daily_hunts = 0
    WHERE user_id = ?
  `);
  const listUnlockedSellableFishStmt = db.prepare(`
    SELECT * FROM inventory_fish
    WHERE user_id = ? AND locked = 0 AND in_aquarium = 0
    ORDER BY price ASC, id ASC
    LIMIT ?
  `);
  const listUnlockedPriciestFishStmt = db.prepare(`
    SELECT * FROM inventory_fish
    WHERE user_id = ? AND locked = 0 AND in_aquarium = 0
    ORDER BY price DESC, id DESC
    LIMIT ?
  `);
  const deleteFishByIdStmt = db.prepare('DELETE FROM inventory_fish WHERE user_id = ? AND id = ? AND locked = 0 AND in_aquarium = 0');

  function getUser(userId) {
    return getUserStmt.get(userId) || null;
  }

  function getOrCreateUser(userId, nowMs = Date.now()) {
    const existing = getUserStmt.get(userId);
    if (existing) return existing;

    return runInTransaction(db, () => {
      const info = insertUserStmt.run(userId, nowMs);
      if (info.changes > 0) {
        addItemStmt.run(userId, 'rod_bamboo', 1);
        addItemStmt.run(userId, 'line_basic', 1);
        addItemStmt.run(userId, 'hook_iron', 1);
        addItemStmt.run(userId, 'bait_worm', 5);
      }
      return getUserStmt.get(userId);
    });
  }

  function updateUser(userId, patch) {
    const entries = Object.entries(patch).filter(([key]) => ALLOWED_USER_FIELDS.has(key));
    if (entries.length === 0) return getUser(userId);
    const sets = entries.map(([key]) => `${key} = ?`).join(', ');
    const values = entries.map(([, val]) => val);
    db.prepare(`UPDATE users SET ${sets} WHERE user_id = ?`).run(...values, userId);
    return getUser(userId);
  }

  function addFish(userId, { fishId, rarity, weight, price, isGiant = false, locked = false, caughtAt = Date.now() }) {
    const res = addFishStmt.run(userId, fishId, rarity, weight, price, isGiant ? 1 : 0, locked ? 1 : 0, caughtAt);
    return Number(res.lastInsertRowid);
  }

  function listBagFish(userId, { limit = 10, offset = 0, inAquarium = 0, filter = 'all', sort = 'new' } = {}) {
    const { filterMeta, sortMeta } = resolveBagQueryParts(filter, sort);
    if (filterMeta.code === 'all' && sortMeta.code === 'new') {
      return listBagFishStmt.all(userId, inAquarium, limit, offset);
    }
    return db.prepare(`
      SELECT * FROM inventory_fish
      WHERE user_id = ? AND in_aquarium = ? ${filterMeta.sql}
      ORDER BY ${sortMeta.sql}
      LIMIT ? OFFSET ?
    `).all(userId, inAquarium, limit, offset);
  }

  function listAquariumCandidates(userId, limit = 25) {
    return listAquariumCandidatesStmt.all(userId, limit);
  }

  function countBagFish(userId, inAquarium = 0, filter = 'all') {
    const { filterMeta } = resolveBagQueryParts(filter, 'new');
    if (filterMeta.code === 'all') {
      return countBagFishStmt.get(userId, inAquarium).cnt;
    }
    return db.prepare(`
      SELECT COUNT(*) AS cnt FROM inventory_fish
      WHERE user_id = ? AND in_aquarium = ? ${filterMeta.sql}
    `).get(userId, inAquarium).cnt;
  }

  function getFishById(userId, rowId) {
    return getFishByIdStmt.get(userId, rowId) || null;
  }

  function toggleFishLock(userId, rowId) {
    const row = getFishById(userId, rowId);
    if (!row) return null;
    const next = row.locked ? 0 : 1;
    updateFishLockStmt.run(next, userId, rowId);
    return next;
  }

  function addItem(userId, itemId, delta) {
    if (delta === 0) return getItemQty(userId, itemId);
    if (delta > 0) {
      addItemStmt.run(userId, itemId, delta);
      return getItemQty(userId, itemId);
    }
    const need = Math.abs(delta);
    const res = subItemStmt.run(need, userId, itemId, need);
    return res.changes > 0 ? getItemQty(userId, itemId) : -1;
  }

  function getItemQty(userId, itemId) {
    const row = getItemQtyStmt.get(userId, itemId);
    return row ? row.quantity : 0;
  }

  function listUserItems(userId) {
    return listUserItemsStmt.all(userId);
  }

  function upsertBuff(userId, buffId, expiresAt) {
    upsertBuffStmt.run(userId, buffId, expiresAt);
  }

  function getActiveBuffs(userId, nowMs = Date.now()) {
    return getActiveBuffsStmt.all(userId, nowMs);
  }

  function recordDexCatch(userId, fishId, weight, nowMs = Date.now(), count = 1) {
    recordDexCatchStmt.run(userId, fishId, count, weight, nowMs);
  }

  function listUserDex(userId) {
    return listUserDexStmt.all(userId);
  }

  function getServerRecordWeights(fishIds) {
    const records = new Map();
    if (!Array.isArray(fishIds) || fishIds.length === 0) return records;
    const placeholders = fishIds.map(() => '?').join(', ');
    const rows = db.prepare(`
      SELECT fish_id, MAX(max_weight) AS max_weight
      FROM user_dex
      WHERE fish_id IN (${placeholders})
      GROUP BY fish_id
    `).all(...fishIds);
    for (const row of rows) {
      records.set(row.fish_id, { max_weight: row.max_weight });
    }
    return records;
  }

  function unlockTitle(userId, titleId, nowMs = Date.now()) {
    const res = unlockTitleStmt.run(userId, titleId, nowMs);
    return res.changes > 0;
  }

  function listUserTitles(userId) {
    return listUserTitlesStmt.all(userId);
  }

  function getServerState(key, fallback = null) {
    const row = getServerStateStmt.get(key);
    return row ? row.value : fallback;
  }

  function setServerState(key, value) {
    setServerStateStmt.run(key, String(value));
  }

  function getJsonState(key, fallback = null) {
    const raw = getServerState(key, null);
    if (raw === null) return fallback;
    try {
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  }

  function setJsonState(key, value) {
    setServerState(key, JSON.stringify(value));
  }

  function logAdminAction({ adminId, action, targetId = '', detail = '', createdAt = Date.now() }) {
    logAdminActionStmt.run(adminId, action, targetId, detail, createdAt);
  }

  function listGuildEventChannels() {
    const rows = listGuildEventChannelsStmt.all();
    return rows.map((row) => {
      if (row.key === 'event_channel_id') {
        return { guildId: '', channelId: row.value };
      }
      const match = /^guild:([^:]+):event_channel_id$/.exec(row.key);
      return { guildId: match ? match[1] : '', channelId: row.value };
    });
  }

  function getBotStats() {
    return {
      userCount: countAllUsersStmt.get().cnt,
      fishCount: countAllFishStmt.get().cnt
    };
  }

  function getAfkSession(userId) {
    return getAfkSessionStmt.get(userId) || null;
  }

  function upsertAfkSession(userId, { startedAt, zoneId, guildId = '', intervalMs = 0, totalLuck = -1 }) {
    upsertAfkSessionStmt.run(userId, startedAt, zoneId, guildId, intervalMs, totalLuck);
    return getAfkSession(userId);
  }

  function deleteAfkSession(userId) {
    const res = deleteAfkSessionStmt.run(userId);
    return res.changes > 0;
  }

  function listActiveAfkPanels() {
    return listActiveAfkPanelsStmt.all();
  }

  function setAfkMessage(userId, { channelId, messageId, displayName = '', lastUpdateAt = Date.now() }) {
    const res = setAfkMessageStmt.run(channelId || '', messageId || '', displayName || '', lastUpdateAt, userId);
    return res.changes > 0;
  }

  function clearAfkMessageIfMatch(userId, messageId) {
    if (!messageId) return false;
    const res = clearAfkMessageIfMatchStmt.run(userId, messageId);
    return res.changes > 0;
  }

  function touchAfkMessageIfMatch(userId, messageId, lastUpdateAt = Date.now()) {
    if (!messageId) return false;
    const res = touchAfkMessageIfMatchStmt.run(lastUpdateAt, userId, messageId);
    return res.changes > 0;
  }

  function clearAfkMessage(userId) {
    const res = clearAfkMessageStmt.run(userId);
    return res.changes > 0;
  }

  function getPetById(userId, petId) {
    if (!petId) return null;
    return getPetByIdStmt.get(userId, petId) || null;
  }

  function listUserPets(userId) {
    return listUserPetsStmt.all(userId);
  }

  function countUserPets(userId) {
    return countUserPetsStmt.get(userId).cnt;
  }

  function countPetsEquipping(userId, itemId, excludePetId = 0) {
    if (!itemId) return 0;
    return countPetsEquippingStmt.get(userId, excludePetId || 0, itemId, itemId, itemId).cnt;
  }

  function addPet(userId, { speciesId, ivHp = 0, ivAtk = 0, ivDef = 0, ivSpd = 0, caughtAt = Date.now() }) {
    const res = addPetStmt.run(userId, speciesId, ivHp, ivAtk, ivDef, ivSpd, caughtAt, caughtAt);
    return Number(res.lastInsertRowid);
  }

  function updatePet(userId, petId, patch) {
    const entries = Object.entries(patch).filter(([key]) => ALLOWED_PET_FIELDS.has(key));
    if (entries.length === 0) return getPetById(userId, petId);
    const sets = entries.map(([key]) => `${key} = ?`).join(', ');
    const values = entries.map(([, val]) => val);
    db.prepare(`UPDATE user_pets SET ${sets} WHERE user_id = ? AND id = ?`).run(...values, userId, petId);
    return getPetById(userId, petId);
  }

  function deletePet(userId, petId) {
    const res = deletePetStmt.run(userId, petId);
    return res.changes > 0;
  }

  function getArenaStats(userId) {
    return getArenaStatsStmt.get(userId) || null;
  }

  function getOrCreateArenaStats(userId, now = new Date()) {
    const todayVn = getVnDateString(now);
    getOrCreateUser(userId, now.getTime());
    insertArenaStatsStmt.run(userId, todayVn);
    const row = getArenaStatsStmt.get(userId);
    if (row && row.daily_date !== todayVn) {
      resetArenaDailyStmt.run(todayVn, userId);
      return getArenaStatsStmt.get(userId);
    }
    return row;
  }

  function updateArenaStats(userId, patch, now = new Date()) {
    getOrCreateArenaStats(userId, now);
    const entries = Object.entries(patch).filter(([key]) => ALLOWED_ARENA_FIELDS.has(key));
    if (entries.length === 0) return getArenaStatsStmt.get(userId);
    const sets = entries.map(([key]) => `${key} = ?`).join(', ');
    const values = entries.map(([, val]) => val);
    db.prepare(`UPDATE arena_stats SET ${sets} WHERE user_id = ?`).run(...values, userId);
    return getArenaStatsStmt.get(userId);
  }

  function listUnlockedSellableFish(userId, limit = 50) {
    return listUnlockedSellableFishStmt.all(userId, limit);
  }

  function listUnlockedPriciestFish(userId, limit = 15) {
    return listUnlockedPriciestFishStmt.all(userId, limit);
  }

  function deleteFishById(userId, fishRowId) {
    const res = deleteFishByIdStmt.run(userId, fishRowId);
    return res.changes > 0;
  }

  return {
    getUser,
    getOrCreateUser,
    updateUser,
    addFish,
    listBagFish,
    listAquariumCandidates,
    countBagFish,
    getFishById,
    toggleFishLock,
    addItem,
    getItemQty,
    listUserItems,
    upsertBuff,
    getActiveBuffs,
    recordDexCatch,
    listUserDex,
    getServerRecordWeights,
    unlockTitle,
    listUserTitles,
    getServerState,
    setServerState,
    getJsonState,
    setJsonState,
    logAdminAction,
    listGuildEventChannels,
    getBotStats,
    getAfkSession,
    upsertAfkSession,
    deleteAfkSession,
    listActiveAfkPanels,
    setAfkMessage,
    clearAfkMessageIfMatch,
    touchAfkMessageIfMatch,
    clearAfkMessage,
    getPetById,
    listUserPets,
    countUserPets,
    countPetsEquipping,
    addPet,
    updatePet,
    deletePet,
    getArenaStats,
    getOrCreateArenaStats,
    updateArenaStats,
    listUnlockedSellableFish,
    listUnlockedPriciestFish,
    deleteFishById
  };
}
