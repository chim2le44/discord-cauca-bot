import { FISH_LIST, RARITIES, RARITY_KEYS } from '../data/fish.js';
import { ITEM_MAP } from '../data/items.js';
import { runInTransaction } from '../db/database.js';
import { guildStateKey } from '../db/repositories.js';
import { getActivePetBonuses } from './pet.js';
import { getWeatherState } from './weather.js';

const defaultCooldowns = new Map();
const castingLocks = new Set();

export function xpToNextLevel(level) {
  return Math.round(100 * Math.pow(level, 1.45));
}

export function computeTotalLuck({ rod, bait, weather, hasLuckCharm, isGoldenHour, petLuckBonus = 0 }) {
  const baseLuck = (rod?.luck || 0) + (bait?.luck || 0) + (weather?.rarityBonus || 0) + (hasLuckCharm ? 30 : 0);
  return (isGoldenHour ? Math.max(baseLuck * 2, baseLuck + 50) : baseLuck) + (petLuckBonus || 0);
}

export function computeRarityWeights(totalLuck) {
  const eff = Math.min(Math.max(0, totalLuck) / 100, 4.0);
  return {
    common: Math.max(18, 55 / (1 + eff * 0.45)),
    uncommon: 25,
    rare: 12 * (1 + eff * 0.45),
    epic: 5.5 * (1 + eff * 0.75),
    legendary: 2.0 * (1 + eff * 1.15),
    mythic: 0.5 * (1 + eff * 1.50)
  };
}

function pickWeightedRarity(weights, rng) {
  const total = RARITY_KEYS.reduce((sum, key) => sum + weights[key], 0);
  let roll = rng() * total;
  for (const key of RARITY_KEYS) {
    roll -= weights[key];
    if (roll <= 0) return key;
  }
  return 'common';
}

function pickFishForZoneAndRarity(zoneId, weatherId, targetRarity, rng) {
  const pool = FISH_LIST.filter(
    (f) => f.zoneId === zoneId && (!f.weatherOnly || f.weatherOnly === weatherId)
  );
  const startIdx = RARITY_KEYS.indexOf(targetRarity);
  for (let i = startIdx; i >= 0; i -= 1) {
    const candidates = pool.filter((f) => f.rarity === RARITY_KEYS[i]);
    if (candidates.length > 0) {
      return candidates[Math.floor(rng() * candidates.length)];
    }
  }
  return pool[Math.floor(rng() * pool.length)];
}

export function applyXp(user, gainedXp) {
  let xp = user.xp + gainedXp;
  let level = user.level;
  let levelUpCoins = 0;
  let leveledUp = false;

  while (xp >= xpToNextLevel(level)) {
    xp -= xpToNextLevel(level);
    level += 1;
    levelUpCoins += level * 100;
    leveledUp = true;
  }
  return { xp, level, levelUpCoins, leveledUp };
}

function rollBonusChest(chestMultiplier, rng, petChestBonus = 0) {
  const chance = 0.05 * (chestMultiplier || 1) * (1 + (petChestBonus || 0));
  if (rng() >= chance) return null;
  const r = rng();
  if (r < 0.65) return 'wood_chest';
  if (r < 0.93) return 'silver_chest';
  return 'gold_chest';
}

export function getCastCooldownMs(rod, hasSpeedBuff, petCooldownReductionMs = 0) {
  return Math.max(1500, 4000 - (rod?.cooldownReductionMs || 0) - (hasSpeedBuff ? 1000 : 0) - (petCooldownReductionMs || 0));
}

export function isCastingLocked(userId) {
  return castingLocks.has(userId);
}

export function releaseCastingLock(userId) {
  castingLocks.delete(userId);
}

/**
 * Quăng cần câu: kiểm tra túi đầy, cooldown, tiêu hao mồi (tự về mồi cơ bản nếu hết),
 * và quyết định ra cá ngay hay kích hoạt mini-game.
 */
export function castRod({ db, repo, userId, guildId = '', nowMs = Date.now(), rng = Math.random, cooldowns = defaultCooldowns }) {
  if (castingLocks.has(userId)) {
    return { ok: false, reason: 'busy' };
  }

  const until = cooldowns.get(userId) || 0;
  if (nowMs < until) {
    return { ok: false, reason: 'cooldown', remainingMs: until - nowMs };
  }

  return runInTransaction(db, () => {
    const user = repo.getOrCreateUser(userId, nowMs);
    const afkSession = repo.getAfkSession?.(userId);
    if (afkSession) {
      return { ok: false, reason: 'afk_active', afkSession };
    }
    const bagCount = repo.countBagFish(userId, 0);
    if (bagCount >= user.bag_capacity) {
      return { ok: false, reason: 'bag_full', bagCount, bagCapacity: user.bag_capacity };
    }

    const rod = ITEM_MAP[user.equipped_rod] || ITEM_MAP.rod_bamboo;
    const line = ITEM_MAP[user.equipped_line] || ITEM_MAP.line_basic;
    const hook = ITEM_MAP[user.equipped_hook] || ITEM_MAP.hook_iron;
    let bait = ITEM_MAP[user.equipped_bait] || ITEM_MAP.bait_basic;

    if (!bait.isInfinite) {
      const remaining = repo.addItem(userId, bait.id, -1);
      if (remaining < 0) {
        bait = ITEM_MAP.bait_basic;
        repo.updateUser(userId, { equipped_bait: 'bait_basic' });
      } else if (remaining === 0) {
        repo.updateUser(userId, { equipped_bait: 'bait_basic' });
      }
    }

    repo.setServerState(guildStateKey(guildId, 'last_activity_at'), String(nowMs));

    const weatherState = getWeatherState(repo, nowMs, guildId);
    const buffs = repo.getActiveBuffs(userId, nowMs);
    const hasLuckCharm = buffs.some((b) => b.buff_id === 'buff_luck');
    const hasSpeedBuff = buffs.some((b) => b.buff_id === 'buff_speed');
    const petBonuses = getActivePetBonuses(repo, userId, weatherState.weather.id);

    const totalLuck = computeTotalLuck({
      rod,
      bait,
      weather: weatherState.weather,
      hasLuckCharm,
      isGoldenHour: weatherState.isGoldenHour,
      petLuckBonus: petBonuses.luckBonus
    });

    const weights = computeRarityWeights(totalLuck);
    const rarity = pickWeightedRarity(weights, rng);
    const fish = pickFishForZoneAndRarity(user.current_zone, weatherState.weather.id, rarity, rng);

    const weightBonus = (line.weightBonus || 0) + (hook.weightBonus || 0) + (bait.weightBonus || 0) + (weatherState.weather.weightBonus || 0);
    const r = Math.min(1, Math.max(0, Math.pow(rng(), 1.35) + weightBonus));
    const weight = Number((fish.minKg + r * (fish.maxKg - fish.minKg)).toFixed(2));
    const isGiant = r >= Math.max(0.84, 0.90 - petBonuses.giantBonus);
    const price = Math.max(1, Math.round(fish.basePrice * (0.7 + 0.6 * r) * (isGiant ? 1.35 : 1)));

    const cooldownMs = getCastCooldownMs(rod, hasSpeedBuff, petBonuses.cooldownReductionMs);
    const rolledCatch = {
      fish,
      weight,
      price,
      isGiant,
      weatherId: weatherState.weather.id,
      xpBonus: weatherState.weather.xpBonus || 0,
      chestMultiplier: weatherState.weather.chestMultiplier || 1,
      petChestBonus: petBonuses.chestBonus,
      bonusSec: line.bonusSec || 0,
      extraMistakes: hook.extraMistakes || 0,
      cooldownMs
    };

    if (RARITIES[fish.rarity].minigame) {
      castingLocks.add(userId);
      return { ok: true, type: 'minigame', rolledCatch, totalLuck, baitUsed: bait };
    }

    const result = finalizeCatch({ db, repo, userId, rolledCatch, wonMinigame: true, nowMs, rng, cooldowns });
    return { ok: true, type: 'instant', rolledCatch, totalLuck, baitUsed: bait, result };
  });
}

/**
 * Hoàn tất lượt câu (sau khi ăn ngay hoặc sau khi thắng/thua mini-game).
 */
export function finalizeCatch({ db, repo, userId, rolledCatch, wonMinigame, nowMs = Date.now(), rng = Math.random, cooldowns = defaultCooldowns }) {
  castingLocks.delete(userId);
  if (rolledCatch.cooldownMs) {
    cooldowns.set(userId, nowMs + rolledCatch.cooldownMs);
    if (cooldowns.size > 500) {
      for (const [k, exp] of cooldowns) {
        if (exp <= nowMs) cooldowns.delete(k);
      }
    }
  }

  return runInTransaction(db, () => {
    const user = repo.getOrCreateUser(userId, nowMs);
    const { fish, weight, price, isGiant } = rolledCatch;

    if (!wonMinigame) {
      const xpGained = Math.max(1, Math.round(fish.xp * 0.25));
      const { xp, level, levelUpCoins, leveledUp } = applyXp(user, xpGained);
      repo.updateUser(userId, {
        xp,
        level,
        coins: user.coins + levelUpCoins,
        total_earned: user.total_earned + levelUpCoins
      });
      repo.addItem(userId, 'driftwood', 1);
      return {
        caught: false,
        fish,
        xpGained,
        leveledUp,
        newLevel: level,
        levelUpCoins,
        consolationItemId: 'driftwood'
      };
    }

    const locked = fish.rarity === 'legendary' || fish.rarity === 'mythic';
    const fishRowId = repo.addFish(userId, {
      fishId: fish.id,
      rarity: fish.rarity,
      weight,
      price,
      isGiant,
      locked,
      caughtAt: nowMs
    });
    const fishRow = repo.getFishById(userId, fishRowId);

    repo.recordDexCatch(userId, fish.id, weight, nowMs);

    const minigameMult = RARITIES[fish.rarity].minigame ? 1.2 : 1;
    const xpGained = Math.max(1, Math.round(fish.xp * (1 + (rolledCatch.xpBonus || 0)) * minigameMult));
    const { xp, level, levelUpCoins, leveledUp } = applyXp(user, xpGained);

    const isPersonalRecord = weight > user.heaviest_catch_kg;
    repo.updateUser(userId, {
      xp,
      level,
      coins: user.coins + levelUpCoins,
      total_caught: user.total_caught + 1,
      total_earned: user.total_earned + levelUpCoins,
      ...(isPersonalRecord ? { heaviest_catch_kg: weight, heaviest_catch_fish_id: fish.id } : {})
    });

    const chestDropped = rollBonusChest(rolledCatch.chestMultiplier, rng, rolledCatch.petChestBonus || 0);
    if (chestDropped) {
      repo.addItem(userId, chestDropped, 1);
    }

    return {
      caught: true,
      fish,
      fishRow,
      xpGained,
      leveledUp,
      newLevel: level,
      levelUpCoins,
      chestDropped,
      isPersonalRecord
    };
  });
}
