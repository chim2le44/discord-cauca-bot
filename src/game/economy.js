import { RARITY_KEYS } from '../data/fish.js';
import { ITEM_MAP } from '../data/items.js';
import { ZONE_MAP } from '../data/zones.js';
import { runInTransaction } from '../db/database.js';
import { getActivePetBonuses } from './pet.js';
import { getWeatherState } from './weather.js';

export const BAG_STEP = 50;
export const MAX_BAG_CAPACITY = 1000;
export const MAX_AQUARIUM_CAPACITY = 20;

export function getBagUpgradeCost(currentCapacity) {
  const stepIndex = Math.max(0, Math.floor((currentCapacity - 150) / BAG_STEP));
  return 1500 + stepIndex * 1500;
}

export function getAquariumUpgradeCost(currentCapacity) {
  const stepIndex = Math.max(0, currentCapacity - 3);
  return 2500 + stepIndex * 2000;
}

function computeSellMultiplier(repo, userId, guildId = '', nowMs = Date.now()) {
  const weatherState = getWeatherState(repo, nowMs, guildId);
  const petBonuses = getActivePetBonuses(repo, userId, weatherState.weather.id);
  return Number((1 + (weatherState.weather.sellBonus || 0) + (weatherState.isGoldenHour ? 0.25 : 0) + petBonuses.sellBonus).toFixed(2));
}

/**
 * Ước tính nhanh số cá hợp lệ và tổng xu thu về nếu bán ngay (không thay đổi DB).
 */
export function getSellEstimate({ db, repo, userId, scope = 'all', guildId = '', nowMs = Date.now() }) {
  if (scope !== 'all' && !RARITY_KEYS.includes(scope)) {
    return { count: 0, baseTotal: 0, estimatedCoins: 0, multiplier: 1 };
  }
  const stats = scope === 'all'
    ? db.prepare('SELECT COUNT(*) AS cnt, COALESCE(SUM(price), 0) AS total FROM inventory_fish WHERE user_id = ? AND locked = 0 AND in_aquarium = 0').get(userId)
    : db.prepare('SELECT COUNT(*) AS cnt, COALESCE(SUM(price), 0) AS total FROM inventory_fish WHERE user_id = ? AND locked = 0 AND in_aquarium = 0 AND rarity = ?').get(userId, scope);

  const multiplier = computeSellMultiplier(repo, userId, guildId, nowMs);
  const baseTotal = stats?.total || 0;
  return {
    count: stats?.cnt || 0,
    baseTotal,
    estimatedCoins: Math.round(baseTotal * multiplier),
    multiplier
  };
}

/**
 * Ước tính số lượng và xu thu về theo từng bậc hiếm (không thay đổi DB).
 */
export function getSellEstimatesByTier({ db, repo, userId, guildId = '', nowMs = Date.now() }) {
  const rows = db.prepare(`
    SELECT rarity, COUNT(*) AS cnt, COALESCE(SUM(price), 0) AS total
    FROM inventory_fish
    WHERE user_id = ? AND locked = 0 AND in_aquarium = 0
    GROUP BY rarity
  `).all(userId);

  const multiplier = computeSellMultiplier(repo, userId, guildId, nowMs);
  const byRarity = Object.fromEntries(RARITY_KEYS.map((r) => [r, { count: 0, baseTotal: 0, estimatedCoins: 0 }]));
  let totalCount = 0;
  let totalBase = 0;

  for (const row of rows) {
    if (!byRarity[row.rarity]) continue;
    const count = row.cnt || 0;
    const baseTotal = row.total || 0;
    byRarity[row.rarity] = {
      count,
      baseTotal,
      estimatedCoins: Math.round(baseTotal * multiplier)
    };
    totalCount += count;
    totalBase += baseTotal;
  }

  return {
    multiplier,
    totalCount,
    totalCoins: Math.round(totalBase * multiplier),
    byRarity
  };
}

/**
 * Bán cá chưa khóa và không nằm trong bể cá bên trong 1 transaction nguyên tử.
 */
export function sellFish({ db, repo, userId, scope = 'all', guildId = '', nowMs = Date.now() }) {
  if (scope !== 'all' && !RARITY_KEYS.includes(scope)) {
    return { ok: false, reason: 'invalid_scope', soldCount: 0, totalCoins: 0 };
  }

  return runInTransaction(db, () => {
    const user = repo.getOrCreateUser(userId, nowMs);
    const stats = scope === 'all'
      ? db.prepare('SELECT COUNT(*) AS cnt, COALESCE(SUM(price), 0) AS total FROM inventory_fish WHERE user_id = ? AND locked = 0 AND in_aquarium = 0').get(userId)
      : db.prepare('SELECT COUNT(*) AS cnt, COALESCE(SUM(price), 0) AS total FROM inventory_fish WHERE user_id = ? AND locked = 0 AND in_aquarium = 0 AND rarity = ?').get(userId, scope);

    if (!stats || stats.cnt === 0) {
      return { ok: true, soldCount: 0, totalCoins: 0, multiplier: 1, newBalance: user.coins };
    }

    const multiplier = computeSellMultiplier(repo, userId, guildId, nowMs);

    const delRes = scope === 'all'
      ? db.prepare('DELETE FROM inventory_fish WHERE user_id = ? AND locked = 0 AND in_aquarium = 0').run(userId)
      : db.prepare('DELETE FROM inventory_fish WHERE user_id = ? AND locked = 0 AND in_aquarium = 0 AND rarity = ?').run(userId, scope);

    if (delRes.changes !== stats.cnt) {
      throw new Error('Dữ liệu túi cá thay đổi đồng thời, vui lòng thử lại.');
    }

    const totalCoins = Math.round(stats.total * multiplier);

    const updated = repo.updateUser(userId, {
      coins: user.coins + totalCoins,
      total_earned: user.total_earned + totalCoins
    });

    return {
      ok: true,
      soldCount: stats.cnt,
      totalCoins,
      multiplier,
      newBalance: updated.coins
    };
  });
}

/**
 * Mua trang bị (Cần/Dây/Lưỡi) hoặc Mồi từ cửa hàng.
 */
export function buyShopItem({ db, repo, userId, itemId, quantity = 1 }) {
  const item = ITEM_MAP[itemId];
  if (!item || !item.price || item.price <= 0) {
    return { ok: false, reason: 'not_for_sale' };
  }

  const isGear = item.slot === 'rod' || item.slot === 'line' || item.slot === 'hook';
  const qty = isGear ? 1 : Math.max(1, Math.min(99, Math.floor(quantity)));
  const totalCost = item.price * qty;

  return runInTransaction(db, () => {
    const user = repo.getOrCreateUser(userId);
    if (isGear && repo.getItemQty(userId, itemId) > 0) {
      return { ok: false, reason: 'already_owned', item };
    }

    const res = db.prepare('UPDATE users SET coins = coins - ? WHERE user_id = ? AND coins >= ?').run(totalCost, userId, totalCost);
    if (res.changes === 0) {
      return { ok: false, reason: 'insufficient_coins', needed: totalCost, balance: user.coins };
    }

    repo.addItem(userId, itemId, qty);
    if (isGear || item.slot === 'bait') {
      const col = `equipped_${item.slot}`;
      repo.updateUser(userId, { [col]: itemId });
    }

    const updated = repo.getUser(userId);
    return { ok: true, item, quantity: qty, totalCost, newBalance: updated.coins };
  });
}

export function upgradeBag({ db, repo, userId }) {
  return runInTransaction(db, () => {
    const user = repo.getOrCreateUser(userId);
    if (user.bag_capacity >= MAX_BAG_CAPACITY) {
      return { ok: false, reason: 'max_reached', capacity: user.bag_capacity };
    }

    const cost = getBagUpgradeCost(user.bag_capacity);
    const res = db.prepare('UPDATE users SET coins = coins - ?, bag_capacity = bag_capacity + ? WHERE user_id = ? AND coins >= ?')
      .run(cost, BAG_STEP, userId, cost);

    if (res.changes === 0) {
      return { ok: false, reason: 'insufficient_coins', needed: cost, balance: user.coins };
    }

    const updated = repo.getUser(userId);
    return { ok: true, newCapacity: updated.bag_capacity, cost, newBalance: updated.coins };
  });
}

export function upgradeAquarium({ db, repo, userId }) {
  return runInTransaction(db, () => {
    const user = repo.getOrCreateUser(userId);
    if (user.aquarium_capacity >= MAX_AQUARIUM_CAPACITY) {
      return { ok: false, reason: 'max_reached', capacity: user.aquarium_capacity };
    }

    const cost = getAquariumUpgradeCost(user.aquarium_capacity);
    const res = db.prepare('UPDATE users SET coins = coins - ?, aquarium_capacity = aquarium_capacity + 1 WHERE user_id = ? AND coins >= ?')
      .run(cost, userId, cost);

    if (res.changes === 0) {
      return { ok: false, reason: 'insufficient_coins', needed: cost, balance: user.coins };
    }

    const updated = repo.getUser(userId);
    return { ok: true, newCapacity: updated.aquarium_capacity, cost, newBalance: updated.coins };
  });
}

export function equipItem({ db, repo, userId, itemId }) {
  const item = ITEM_MAP[itemId];
  if (!item || !['rod', 'line', 'hook', 'bait'].includes(item.slot)) {
    return { ok: false, reason: 'invalid_item' };
  }

  const user = repo.getOrCreateUser(userId);
  if (!item.isInfinite && repo.getItemQty(userId, itemId) <= 0) {
    return { ok: false, reason: 'not_owned' };
  }

  const col = `equipped_${item.slot}`;
  repo.updateUser(userId, { [col]: itemId });
  return { ok: true, slot: item.slot, item, user: repo.getUser(userId) };
}

export function switchOrUnlockZone({ db, repo, userId, zoneId }) {
  const zone = ZONE_MAP[zoneId];
  if (!zone) return { ok: false, reason: 'invalid_zone' };

  return runInTransaction(db, () => {
    const user = repo.getOrCreateUser(userId);
    const unlocked = JSON.parse(user.unlocked_zones || '["ao_lang"]');

    if (unlocked.includes(zoneId)) {
      repo.updateUser(userId, { current_zone: zoneId });
      return { ok: true, unlockedNow: false, zone, newBalance: user.coins };
    }

    if (user.level < zone.minLevel) {
      return { ok: false, reason: 'level_too_low', requiredLevel: zone.minLevel, currentLevel: user.level, zone };
    }
    if (user.coins < zone.unlockCost) {
      return { ok: false, reason: 'insufficient_coins', needed: zone.unlockCost, balance: user.coins, zone };
    }

    const nextUnlocked = [...unlocked, zoneId];
    const updated = repo.updateUser(userId, {
      coins: user.coins - zone.unlockCost,
      unlocked_zones: JSON.stringify(nextUnlocked),
      current_zone: zoneId
    });
    return { ok: true, unlockedNow: true, zone, newBalance: updated.coins };
  });
}

export function toggleLockFish({ db, repo, userId, fishRowId }) {
  repo.getOrCreateUser(userId);
  const next = repo.toggleFishLock(userId, fishRowId);
  if (next === null) return { ok: false, reason: 'not_found' };
  return { ok: true, locked: next === 1 };
}
