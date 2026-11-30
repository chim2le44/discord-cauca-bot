import { FISH_LIST } from '../data/fish.js';
import { ITEM_MAP } from '../data/items.js';
import { runInTransaction } from '../db/database.js';
import { applyXp, computeRarityWeights, computeTotalLuck, isCastingLocked } from './fishing.js';
import { getActivePetBonuses } from './pet.js';
import { getWeatherState } from './weather.js';

export const AFK_MAX_DURATION_MS = 8 * 3600_000;
export const AFK_RARITY_KEYS = ['common', 'uncommon', 'rare', 'epic'];

export function getAfkIntervalMs(rod, hasSpeedBuff, petAfkSpeedBonusMs = 0) {
  return Math.max(80_000, 180_000 - ((rod?.tier || 1) - 1) * 10_000 - (hasSpeedBuff ? 15_000 : 0) - (petAfkSpeedBonusMs || 0));
}

export function computeAfkRarityWeights(totalLuck) {
  const weights = computeRarityWeights(totalLuck);
  return {
    common: weights.common,
    uncommon: weights.uncommon,
    rare: weights.rare,
    epic: weights.epic
  };
}

function computeSellMultiplier(weatherState, petSellBonus = 0) {
  return Number((1 + (weatherState.weather.sellBonus || 0) + (weatherState.isGoldenHour ? 0.25 : 0) + (petSellBonus || 0)).toFixed(2));
}

function getAfkFishPool(zoneId, weatherId) {
  return FISH_LIST.filter(
    (f) => f.zoneId === zoneId && AFK_RARITY_KEYS.includes(f.rarity) && (!f.weatherOnly || f.weatherOnly === weatherId)
  );
}

function pickAfkRarity(weights, rng) {
  const total = AFK_RARITY_KEYS.reduce((sum, key) => sum + weights[key], 0);
  let roll = rng() * total;
  for (const key of AFK_RARITY_KEYS) {
    roll -= weights[key];
    if (roll <= 0) return key;
  }
  return 'common';
}

function pickAfkFish(pool, targetRarity, rng, poolByRarity = null) {
  const startIdx = AFK_RARITY_KEYS.indexOf(targetRarity);
  for (let i = startIdx; i >= 0; i -= 1) {
    const candidates = poolByRarity
      ? poolByRarity.get(AFK_RARITY_KEYS[i])
      : pool.filter((f) => f.rarity === AFK_RARITY_KEYS[i]);
    if (candidates && candidates.length > 0) {
      return candidates[Math.floor(rng() * candidates.length)];
    }
  }
  return pool[Math.floor(rng() * pool.length)];
}

function estimatePerCatch({ zoneId, weatherState, weights, weightBonus }) {
  const pool = getAfkFishPool(zoneId, weatherState.weather.id);
  const totalWeight = AFK_RARITY_KEYS.reduce((sum, key) => sum + weights[key], 0);
  const expectedR = Math.min(1, Math.max(0, 0.35 + weightBonus));
  const xpFactor = 1 + (weatherState.weather.xpBonus || 0);

  let avgPrice = 0;
  let avgXp = 0;
  for (const key of AFK_RARITY_KEYS) {
    const prob = totalWeight > 0 ? weights[key] / totalWeight : 0;
    const candidates = pool.filter((f) => f.rarity === key);
    const active = candidates.length > 0 ? candidates : pool.filter((f) => f.rarity === 'common');
    if (active.length === 0) continue;

    const meanPrice = active.reduce((s, f) => s + f.basePrice * (0.7 + 0.6 * expectedR), 0) / active.length;
    const meanXp = active.reduce((s, f) => s + f.xp * xpFactor, 0) / active.length;
    avgPrice += prob * meanPrice;
    avgXp += prob * meanXp;
  }

  return { avgPrice, avgXp };
}

/**
 * Tính toàn bộ chỉ số hiển thị cho bảng AFK (không mutate DB).
 */
export function getAfkSummary(repo, userId, guildId = '', nowMs = Date.now()) {
  const user = repo.getOrCreateUser(userId, nowMs);
  const session = repo.getAfkSession(userId);
  const isActive = Boolean(session);
  const zoneId = session?.zone_id || user.current_zone;
  const effectiveGuildId = session?.guild_id || guildId;

  const rod = ITEM_MAP[user.equipped_rod] || ITEM_MAP.rod_bamboo;
  const line = ITEM_MAP[user.equipped_line] || ITEM_MAP.line_basic;
  const hook = ITEM_MAP[user.equipped_hook] || ITEM_MAP.hook_iron;
  const bagCount = repo.countBagFish(userId, 0);
  const bagCapacity = user.bag_capacity;
  const bagFree = Math.max(0, bagCapacity - bagCount);

  const activeBuffs = repo.getActiveBuffs(userId, nowMs);
  const hasLuckCharm = activeBuffs.some((b) => b.buff_id === 'buff_luck');
  const hasSpeedBuff = activeBuffs.some((b) => b.buff_id === 'buff_speed');
  const weatherState = getWeatherState(repo, nowMs, effectiveGuildId);
  const petBonuses = getActivePetBonuses(repo, userId, weatherState.weather.id);

  const liveIntervalMs = getAfkIntervalMs(rod, hasSpeedBuff, petBonuses.afkSpeedBonusMs);
  const liveTotalLuck = computeTotalLuck({
    rod,
    bait: null,
    weather: weatherState.weather,
    hasLuckCharm,
    isGoldenHour: weatherState.isGoldenHour,
    petLuckBonus: petBonuses.luckBonus
  });
  const intervalMs = isActive && session.interval_ms > 0 ? session.interval_ms : liveIntervalMs;
  const catchesPerHour = Number((3600_000 / intervalMs).toFixed(1));
  const totalLuck = isActive && session.total_luck >= 0 ? session.total_luck : liveTotalLuck;
  const weightBonus = (line.weightBonus || 0) + (hook.weightBonus || 0) + (weatherState.weather.weightBonus || 0);
  const sellMultiplier = computeSellMultiplier(weatherState, petBonuses.sellBonus);

  const weights = computeAfkRarityWeights(totalLuck);
  const { avgPrice, avgXp } = estimatePerCatch({ zoneId, weatherState, weights, weightBonus });

  const elapsedMs = isActive ? Math.max(0, nowMs - session.started_at) : 0;
  const cappedElapsedMs = Math.min(AFK_MAX_DURATION_MS, elapsedMs);
  const isCapped = isActive && elapsedMs >= AFK_MAX_DURATION_MS;
  const remainingMs = isActive ? Math.max(0, AFK_MAX_DURATION_MS - elapsedMs) : AFK_MAX_DURATION_MS;
  const pendingCatches = isActive ? Math.floor(cappedElapsedMs / intervalMs) : 0;
  const nextCatchInMs = !isActive || isCapped ? 0 : intervalMs - (cappedElapsedMs % intervalMs);

  const estimatedCoins = Math.round(pendingCatches * avgPrice * sellMultiplier);
  const estimatedXp = Math.round(pendingCatches * avgXp);
  const hourlyCoins = Math.round(catchesPerHour * avgPrice * sellMultiplier);
  const hourlyXp = Math.round(catchesPerHour * avgXp);
  const overflowCount = Math.max(0, pendingCatches - bagFree);

  return {
    nowMs,
    isActive,
    session,
    zoneId,
    rod,
    line,
    hook,
    weatherState,
    hasSpeedBuff,
    hasLuckCharm,
    intervalMs,
    catchesPerHour,
    totalLuck,
    weightBonus,
    sellMultiplier,
    elapsedMs,
    cappedElapsedMs,
    remainingMs,
    isCapped,
    pendingCatches,
    nextCatchInMs,
    estimatedCoins,
    estimatedXp,
    hourlyCoins,
    hourlyXp,
    bagCount,
    bagCapacity,
    bagFree,
    overflowCount
  };
}

/**
 * Bắt đầu phiên AFK cho người chơi (từ chối nếu đang kéo mini-game hoặc đã AFK sẵn).
 */
export function startAfk({ db, repo, userId, guildId = '', nowMs = Date.now() }) {
  if (isCastingLocked(userId)) {
    return { ok: false, reason: 'busy_minigame' };
  }

  return runInTransaction(db, () => {
    const user = repo.getOrCreateUser(userId, nowMs);
    const existing = repo.getAfkSession(userId);
    if (existing) {
      return { ok: false, reason: 'already_active', session: existing };
    }
    const rod = ITEM_MAP[user.equipped_rod] || ITEM_MAP.rod_bamboo;
    const activeBuffs = repo.getActiveBuffs(userId, nowMs);
    const hasLuckCharm = activeBuffs.some((b) => b.buff_id === 'buff_luck');
    const hasSpeedBuff = activeBuffs.some((b) => b.buff_id === 'buff_speed');
    const weatherState = getWeatherState(repo, nowMs, guildId);
    const petBonuses = getActivePetBonuses(repo, userId, weatherState.weather.id);
    const intervalMs = getAfkIntervalMs(rod, hasSpeedBuff, petBonuses.afkSpeedBonusMs);
    const totalLuck = computeTotalLuck({
      rod,
      bait: null,
      weather: weatherState.weather,
      hasLuckCharm,
      isGoldenHour: weatherState.isGoldenHour,
      petLuckBonus: petBonuses.luckBonus
    });
    const session = repo.upsertAfkSession(userId, {
      startedAt: nowMs,
      zoneId: user.current_zone,
      guildId,
      intervalMs,
      totalLuck
    });
    return { ok: true, session };
  });
}

/**
 * Thu hoạch phiên AFK (chọn giữ phiên chạy tiếp hoặc dừng hẳn) trong 1 transaction nguyên tử.
 */
export function settleAfk({ db, repo, userId, guildId = '', keepRunning = false, nowMs = Date.now(), rng = Math.random }) {
  return runInTransaction(db, () => {
    const user = repo.getOrCreateUser(userId, nowMs);
    const session = repo.getAfkSession(userId);
    if (!session) {
      return { ok: false, reason: 'not_active' };
    }

    const effectiveGuildId = session.guild_id || guildId;
    const rod = ITEM_MAP[user.equipped_rod] || ITEM_MAP.rod_bamboo;
    const line = ITEM_MAP[user.equipped_line] || ITEM_MAP.line_basic;
    const hook = ITEM_MAP[user.equipped_hook] || ITEM_MAP.hook_iron;

    const activeBuffs = repo.getActiveBuffs(userId, nowMs);
    const hasLuckCharm = activeBuffs.some((b) => b.buff_id === 'buff_luck');
    const hasSpeedBuff = activeBuffs.some((b) => b.buff_id === 'buff_speed');
    const weatherState = getWeatherState(repo, nowMs, effectiveGuildId);
    const petBonuses = getActivePetBonuses(repo, userId, weatherState.weather.id);

    const liveIntervalMs = getAfkIntervalMs(rod, hasSpeedBuff, petBonuses.afkSpeedBonusMs);
    const liveTotalLuck = computeTotalLuck({
      rod,
      bait: null,
      weather: weatherState.weather,
      hasLuckCharm,
      isGoldenHour: weatherState.isGoldenHour,
      petLuckBonus: petBonuses.luckBonus
    });
    const intervalMs = session.interval_ms > 0 ? session.interval_ms : liveIntervalMs;
    const totalLuck = session.total_luck >= 0 ? session.total_luck : liveTotalLuck;
    const elapsedMs = Math.max(0, nowMs - session.started_at);
    const cappedElapsedMs = Math.min(AFK_MAX_DURATION_MS, elapsedMs);
    const isCapped = elapsedMs >= AFK_MAX_DURATION_MS;
    const pendingCatches = Math.floor(cappedElapsedMs / intervalMs);
    const sellMultiplier = computeSellMultiplier(weatherState, petBonuses.sellBonus);

    if (keepRunning && pendingCatches === 0) {
      return {
        ok: false,
        reason: 'nothing_to_claim',
        nextCatchInMs: intervalMs - (cappedElapsedMs % intervalMs)
      };
    }

    const rarityCounts = { common: 0, uncommon: 0, rare: 0, epic: 0 };

    if (!keepRunning && pendingCatches === 0) {
      repo.deleteAfkSession(userId);
      return {
        ok: true,
        stopped: true,
        totalCaught: 0,
        storedCount: 0,
        autoSoldCount: 0,
        autoSoldCoins: 0,
        xpGained: 0,
        leveledUp: false,
        newLevel: user.level,
        levelUpCoins: 0,
        rarityCounts,
        bestCatch: null,
        sellMultiplier
      };
    }

    const weights = computeAfkRarityWeights(totalLuck);
    const weightBonus = (line.weightBonus || 0) + (hook.weightBonus || 0) + (weatherState.weather.weightBonus || 0);
    const pool = getAfkFishPool(session.zone_id, weatherState.weather.id);
    const poolByRarity = new Map(AFK_RARITY_KEYS.map((key) => [key, pool.filter((f) => f.rarity === key)]));
    const giantThreshold = Math.max(0.84, 0.90 - (petBonuses.giantBonus || 0));
    const dexUpdates = new Map();

    let bagCount = repo.countBagFish(userId, 0);
    let storedCount = 0;
    let autoSoldCount = 0;
    let autoSoldBase = 0;
    let xpGained = 0;
    let bestCatch = null;
    let heaviestWeight = user.heaviest_catch_kg;
    let heaviestFishId = user.heaviest_catch_fish_id;

    for (let i = 0; i < pendingCatches; i += 1) {
      const rarity = pickAfkRarity(weights, rng);
      const fish = pickAfkFish(pool, rarity, rng, poolByRarity);
      const r = Math.min(1, Math.max(0, Math.pow(rng(), 1.35) + weightBonus));
      const weight = Number((fish.minKg + r * (fish.maxKg - fish.minKg)).toFixed(2));
      const isGiant = r >= giantThreshold;
      const price = Math.max(1, Math.round(fish.basePrice * (0.7 + 0.6 * r) * (isGiant ? 1.35 : 1)));

      const dexEntry = dexUpdates.get(fish.id);
      if (dexEntry) {
        dexEntry.count += 1;
        if (weight > dexEntry.maxWeight) dexEntry.maxWeight = weight;
      } else {
        dexUpdates.set(fish.id, { count: 1, maxWeight: weight });
      }

      if (bagCount < user.bag_capacity) {
        repo.addFish(userId, {
          fishId: fish.id,
          rarity: fish.rarity,
          weight,
          price,
          isGiant,
          locked: false,
          caughtAt: nowMs
        });
        bagCount += 1;
        storedCount += 1;
      } else {
        autoSoldCount += 1;
        autoSoldBase += price;
      }

      rarityCounts[fish.rarity] += 1;
      xpGained += Math.max(1, Math.round(fish.xp * (1 + (weatherState.weather.xpBonus || 0))));

      if (!bestCatch || price > bestCatch.price || (price === bestCatch.price && weight > bestCatch.weight)) {
        bestCatch = { fish, weight, price, isGiant };
      }
      if (weight > heaviestWeight) {
        heaviestWeight = weight;
        heaviestFishId = fish.id;
      }
    }

    for (const [fishId, entry] of dexUpdates) {
      repo.recordDexCatch(userId, fishId, entry.maxWeight, nowMs, entry.count);
    }

    const autoSoldCoins = Math.round(autoSoldBase * sellMultiplier);
    const { xp, level, levelUpCoins, leveledUp } = applyXp(user, xpGained);

    repo.updateUser(userId, {
      xp,
      level,
      coins: user.coins + autoSoldCoins + levelUpCoins,
      total_caught: user.total_caught + pendingCatches,
      total_earned: user.total_earned + autoSoldCoins + levelUpCoins,
      ...(heaviestWeight > user.heaviest_catch_kg ? { heaviest_catch_kg: heaviestWeight, heaviest_catch_fish_id: heaviestFishId } : {})
    });

    if (keepRunning) {
      const nextStartedAt = isCapped ? nowMs : nowMs - (cappedElapsedMs % intervalMs);
      repo.upsertAfkSession(userId, {
        startedAt: nextStartedAt,
        zoneId: user.current_zone,
        guildId: effectiveGuildId,
        intervalMs: liveIntervalMs,
        totalLuck: liveTotalLuck
      });
    } else {
      repo.deleteAfkSession(userId);
    }

    return {
      ok: true,
      stopped: !keepRunning,
      totalCaught: pendingCatches,
      storedCount,
      autoSoldCount,
      autoSoldCoins,
      xpGained,
      leveledUp,
      newLevel: level,
      levelUpCoins,
      rarityCounts,
      bestCatch,
      sellMultiplier
    };
  });
}
