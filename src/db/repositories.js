import { runInTransaction } from './database.js';

const ALLOWED_USER_FIELDS = new Set([
  'coins', 'xp', 'level', 'current_zone', 'unlocked_zones',
  'equipped_rod', 'equipped_line', 'equipped_hook', 'equipped_bait',
  'bag_capacity', 'aquarium_capacity', 'aquarium_last_claim_at', 'aquarium_banked_coins',
  'daily_streak', 'last_daily_date', 'active_title',
  'total_caught', 'total_earned', 'heaviest_catch_kg', 'heaviest_catch_fish_id', 'boss_kills'
]);

/**
 * Tạo lớp truy xuất dữ liệu chuẩn hóa trên kết nối SQLite đã khởi tạo.
 */
export function createRepositories(db) {
  const getUserStmt = db.prepare('SELECT * FROM users WHERE user_id = ?');
  const insertUserStmt = db.prepare('INSERT OR IGNORE INTO users (user_id, created_at) VALUES (?, ?)');
  const addItemStmt = db.prepare(`
    INSERT INTO user_items (user_id, item_id, quantity)
    VALUES (?, ?, ?)
    ON CONFLICT(user_id, item_id) DO UPDATE SET quantity = quantity + excluded.quantity
  `);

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
    const res = db.prepare(`
      INSERT INTO inventory_fish (user_id, fish_id, rarity, weight, price, is_giant, locked, in_aquarium, caught_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)
    `).run(userId, fishId, rarity, weight, price, isGiant ? 1 : 0, locked ? 1 : 0, caughtAt);
    return Number(res.lastInsertRowid);
  }

  function listBagFish(userId, { limit = 10, offset = 0, inAquarium = 0 } = {}) {
    return db.prepare(`
      SELECT * FROM inventory_fish
      WHERE user_id = ? AND in_aquarium = ?
      ORDER BY id DESC
      LIMIT ? OFFSET ?
    `).all(userId, inAquarium, limit, offset);
  }

  function listAquariumCandidates(userId, limit = 25) {
    return db.prepare(`
      SELECT * FROM inventory_fish
      WHERE user_id = ? AND in_aquarium = 0
      ORDER BY price DESC, id DESC
      LIMIT ?
    `).all(userId, limit);
  }

  function countBagFish(userId, inAquarium = 0) {
    return db.prepare('SELECT COUNT(*) AS cnt FROM inventory_fish WHERE user_id = ? AND in_aquarium = ?').get(userId, inAquarium).cnt;
  }

  function getFishById(userId, rowId) {
    return db.prepare('SELECT * FROM inventory_fish WHERE user_id = ? AND id = ?').get(userId, rowId) || null;
  }

  function toggleFishLock(userId, rowId) {
    const row = getFishById(userId, rowId);
    if (!row) return null;
    const next = row.locked ? 0 : 1;
    db.prepare('UPDATE inventory_fish SET locked = ? WHERE user_id = ? AND id = ?').run(next, userId, rowId);
    return next;
  }

  function addItem(userId, itemId, delta) {
    if (delta === 0) return getItemQty(userId, itemId);
    if (delta > 0) {
      addItemStmt.run(userId, itemId, delta);
      return getItemQty(userId, itemId);
    }
    const need = Math.abs(delta);
    const res = db.prepare(`
      UPDATE user_items SET quantity = quantity - ?
      WHERE user_id = ? AND item_id = ? AND quantity >= ?
    `).run(need, userId, itemId, need);
    return res.changes > 0 ? getItemQty(userId, itemId) : -1;
  }

  function getItemQty(userId, itemId) {
    const row = db.prepare('SELECT quantity FROM user_items WHERE user_id = ? AND item_id = ?').get(userId, itemId);
    return row ? row.quantity : 0;
  }

  function listUserItems(userId) {
    return db.prepare('SELECT item_id, quantity FROM user_items WHERE user_id = ? AND quantity > 0').all(userId);
  }

  function upsertBuff(userId, buffId, expiresAt) {
    db.prepare(`
      INSERT INTO user_buffs (user_id, buff_id, expires_at)
      VALUES (?, ?, ?)
      ON CONFLICT(user_id, buff_id) DO UPDATE SET expires_at = excluded.expires_at
    `).run(userId, buffId, expiresAt);
  }

  function getActiveBuffs(userId, nowMs = Date.now()) {
    return db.prepare('SELECT buff_id, expires_at FROM user_buffs WHERE user_id = ? AND expires_at > ?').all(userId, nowMs);
  }

  function recordDexCatch(userId, fishId, weight, nowMs = Date.now()) {
    db.prepare(`
      INSERT INTO user_dex (user_id, fish_id, count, max_weight, first_caught_at)
      VALUES (?, ?, 1, ?, ?)
      ON CONFLICT(user_id, fish_id) DO UPDATE SET
        count = count + 1,
        max_weight = MAX(max_weight, excluded.max_weight)
    `).run(userId, fishId, weight, nowMs);
  }

  function listUserDex(userId) {
    return db.prepare('SELECT * FROM user_dex WHERE user_id = ?').all(userId);
  }

  function getServerRecordWeight(fishId) {
    return db.prepare(`
      SELECT user_id, max_weight FROM user_dex
      WHERE fish_id = ?
      ORDER BY max_weight DESC
      LIMIT 1
    `).get(fishId) || null;
  }

  function unlockTitle(userId, titleId, nowMs = Date.now()) {
    const res = db.prepare('INSERT OR IGNORE INTO user_titles (user_id, title_id, unlocked_at) VALUES (?, ?, ?)').run(userId, titleId, nowMs);
    return res.changes > 0;
  }

  function listUserTitles(userId) {
    return db.prepare('SELECT title_id, unlocked_at FROM user_titles WHERE user_id = ? ORDER BY unlocked_at ASC').all(userId);
  }

  function getServerState(key, fallback = null) {
    const row = db.prepare('SELECT value FROM server_state WHERE key = ?').get(key);
    return row ? row.value : fallback;
  }

  function setServerState(key, value) {
    db.prepare(`
      INSERT INTO server_state (key, value) VALUES (?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `).run(key, String(value));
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
    db.prepare(`
      INSERT INTO admin_logs (admin_id, action, target_id, detail, created_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(adminId, action, targetId, detail, createdAt);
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
    getServerRecordWeight,
    unlockTitle,
    listUserTitles,
    getServerState,
    setServerState,
    getJsonState,
    setJsonState,
    logAdminAction
  };
}
