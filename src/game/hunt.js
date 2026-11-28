import { PET_SPECIES } from '../data/pets.js';
import { PET_TRAPS } from '../data/petItems.js';
import { ZONE_MAP } from '../data/zones.js';
import { runInTransaction } from '../db/database.js';
import { SHARD_BY_RARITY } from './pet.js';
import { getWeatherState } from './weather.js';

export const HUNT_DAILY_CAP = 12;
export const HUNT_COOLDOWN_MS = 20_000;
export const HUNT_MINIGAME_TTL_MS = 20_000;

export const HUNT_MOVES = [
  { id: 'net', emoji: '🥅', label: 'Tung Lưới' },
  { id: 'bait', emoji: '🍖', label: 'Nhử Mồi' },
  { id: 'lock', emoji: '🎯', label: 'Khóa Góc' }
];

const FISH_BAIT_BONUS = {
  common: { rarityBonus: 0, catchBonus: 0 },
  uncommon: { rarityBonus: 10, catchBonus: 0.04 },
  rare: { rarityBonus: 25, catchBonus: 0.08 },
  epic: { rarityBonus: 45, catchBonus: 0.14 },
  legendary: { rarityBonus: 75, catchBonus: 0.22 },
  mythic: { rarityBonus: 75, catchBonus: 0.22 }
};

const BASE_CATCH_RATE = {
  rare: 0.55,
  epic: 0.40,
  legendary: 0.25,
  mythic: 0.14
};

const STEP_PROMPTS = [
  'Thủy Thú đang lao tới gần!',
  'Nó đang tìm đường lặn xuống đáy!',
  'Thời cơ quyết định đã tới!'
];

function pickSpeciesForZone(zoneId, weatherId, totalRarityBonus, rng) {
  const candidates = PET_SPECIES.filter((p) => p.zoneId === zoneId);
  const f = Math.max(0, totalRarityBonus) / 100;
  const rarityWeights = {
    rare: Math.max(25, 60 / (1 + 0.5 * f)),
    epic: 28 * (1 + 0.55 * f),
    legendary: 9 * (1 + 0.9 * f),
    mythic: 3 * (1 + 1.2 * f)
  };
  const weighted = candidates.map((s) => ({
    species: s,
    w: (rarityWeights[s.rarity] || 20) * (s.preferredWeather === weatherId ? 1.35 : 1)
  }));
  const total = weighted.reduce((sum, x) => sum + x.w, 0);
  let roll = rng() * total;
  for (const item of weighted) {
    roll -= item.w;
    if (roll <= 0) return item.species;
  }
  return weighted[0].species;
}

function randInt(min, max, rng) {
  return min + Math.floor(rng() * (max - min + 1));
}

export function createHuntManager({ db, repo }) {
  const sessions = new Map();
  const cooldowns = new Map();

  function hasActiveHunt(userId) {
    return sessions.has(userId);
  }

  function getHuntSession(userId) {
    return sessions.get(userId) || null;
  }

  function cancelHuntSession(userId) {
    const existing = sessions.get(userId);
    if (existing?.timer) {
      clearTimeout(existing.timer);
    }
    sessions.delete(userId);
  }

  function computeCatchChance(session) {
    const base = BASE_CATCH_RATE[session.species.rarity] || 0.40;
    const raw = base + session.trap.catchBonus + session.fishBaitBonus.catchBonus + session.hits * 0.12;
    return Math.min(0.95, Number(raw.toFixed(4)));
  }

  function finalizeHunt(session, nowMs = Date.now(), rng = Math.random) {
    const userId = session.userId;
    if (sessions.get(userId) === session) {
      cancelHuntSession(userId);
    }
    cooldowns.set(userId, nowMs + HUNT_COOLDOWN_MS);
    if (cooldowns.size > 500) {
      for (const [k, exp] of cooldowns) {
        if (exp <= nowMs) cooldowns.delete(k);
      }
    }

    const catchChance = computeCatchChance(session);
    const caught = rng() < catchChance;

    return runInTransaction(db, () => {
      const user = repo.getOrCreateUser(userId, nowMs);

      if (!caught) {
        const consolationFang = 1;
        repo.addItem(userId, 'beast_fang', consolationFang);
        const bonusShard = rng() < 0.50 ? 1 : 0;
        if (bonusShard > 0) repo.addItem(userId, 'spirit_shard', bonusShard);
        const deepSoul = (session.zoneId === 'ran_san_ho' || session.zoneId === 'vuc_sau') && rng() < 0.20 ? 1 : 0;
        if (deepSoul > 0) repo.addItem(userId, 'abyss_soul', deepSoul);

        return {
          caught: false,
          species: session.species,
          zoneId: session.zoneId,
          catchChance,
          hits: session.hits,
          consolationFang,
          bonusShard,
          deepSoul
        };
      }

      const fangCount = randInt(1, 2, rng);
      const shardCount = randInt(1, 2, rng);
      repo.addItem(userId, 'beast_fang', fangCount);
      repo.addItem(userId, 'spirit_shard', shardCount);

      const bonusDrops = [];
      if (rng() < 0.20) {
        repo.addItem(userId, 'bait_beast', 1);
        bonusDrops.push({ itemId: 'bait_beast', quantity: 1 });
      }
      if (rng() < 0.15) {
        repo.addItem(userId, 'wood_chest', 1);
        bonusDrops.push({ itemId: 'wood_chest', quantity: 1 });
      }
      if ((session.zoneId === 'bo_bien' || session.zoneId === 'ran_san_ho' || session.zoneId === 'vuc_sau') && rng() < 0.30) {
        repo.addItem(userId, 'abyss_soul', 1);
        bonusDrops.push({ itemId: 'abyss_soul', quantity: 1 });
      }

      const petCount = repo.countUserPets(userId);
      const capacity = user.pet_capacity ?? 6;
      if (petCount >= capacity) {
        const convertShards = (SHARD_BY_RARITY[session.species.rarity] || 1) * 2;
        const convertFang = 2;
        repo.addItem(userId, 'spirit_shard', convertShards);
        repo.addItem(userId, 'beast_fang', convertFang);
        return {
          caught: true,
          convertedToShards: true,
          convertShards,
          convertFang,
          species: session.species,
          zoneId: session.zoneId,
          catchChance,
          hits: session.hits,
          fangCount,
          shardCount,
          bonusDrops
        };
      }

      const ivHp = randInt(0, 15, rng);
      const ivAtk = randInt(0, 15, rng);
      const ivDef = randInt(0, 15, rng);
      const ivSpd = randInt(0, 15, rng);
      const petId = repo.addPet(userId, {
        speciesId: session.species.id,
        ivHp,
        ivAtk,
        ivDef,
        ivSpd,
        caughtAt: nowMs
      });

      return {
        caught: true,
        convertedToShards: false,
        petId,
        pet: repo.getPetById(userId, petId),
        species: session.species,
        zoneId: session.zoneId,
        catchChance,
        hits: session.hits,
        fangCount,
        shardCount,
        bonusDrops
      };
    });
  }

  function startHunt({
    userId,
    zoneId = null,
    fishRowId,
    trapId = 'trap_rope',
    guildId = '',
    isBusyFn = null,
    nowMs = Date.now(),
    rng = Math.random,
    onTimeout = null
  }) {
    if (sessions.has(userId) || (typeof isBusyFn === 'function' && isBusyFn(userId))) {
      return { ok: false, reason: 'busy' };
    }

    const until = cooldowns.get(userId) || 0;
    if (nowMs < until) {
      return { ok: false, reason: 'cooldown', remainingMs: until - nowMs };
    }

    const trap = PET_TRAPS.find((t) => t.id === trapId);
    if (!trap) return { ok: false, reason: 'invalid_trap' };

    const tx = runInTransaction(db, () => {
      const user = repo.getOrCreateUser(userId, nowMs);
      const targetZoneId = zoneId || user.current_zone;
      if (!ZONE_MAP[targetZoneId]) return { ok: false, reason: 'invalid_zone' };

      const unlocked = JSON.parse(user.unlocked_zones || '["ao_lang"]');
      if (!unlocked.includes(targetZoneId)) {
        return { ok: false, reason: 'zone_locked', zoneId: targetZoneId };
      }

      const stats = repo.getOrCreateArenaStats(userId, new Date(nowMs));
      if (stats.daily_hunts >= HUNT_DAILY_CAP) {
        return { ok: false, reason: 'daily_cap', dailyHunts: stats.daily_hunts };
      }

      const fish = repo.getFishById(userId, fishRowId);
      if (!fish || fish.locked === 1 || fish.in_aquarium === 1) {
        return { ok: false, reason: 'invalid_bait_fish' };
      }
      if (repo.getItemQty(userId, trap.id) <= 0) {
        return { ok: false, reason: 'no_trap', trap };
      }

      if (!repo.deleteFishById(userId, fishRowId)) {
        return { ok: false, reason: 'invalid_bait_fish' };
      }
      if (repo.addItem(userId, trap.id, -1) < 0) {
        throw new Error('Số lượng lưới săn thay đổi đồng thời.');
      }

      repo.updateArenaStats(userId, { daily_hunts: stats.daily_hunts + 1 }, new Date(nowMs));

      const weatherState = getWeatherState(repo, nowMs, guildId);
      const fishBaitBonus = FISH_BAIT_BONUS[fish.rarity] || FISH_BAIT_BONUS.common;
      const species = pickSpeciesForZone(targetZoneId, weatherState.weather.id, trap.rarityBonus + fishBaitBonus.rarityBonus, rng);

      return {
        ok: true,
        targetZoneId,
        weatherState,
        fishBaitBonus,
        species
      };
    });

    if (!tx.ok) return tx;

    const sequence = Array.from({ length: 3 }, () => HUNT_MOVES[Math.floor(rng() * HUNT_MOVES.length)].id);
    const session = {
      userId,
      zoneId: tx.targetZoneId,
      weather: tx.weatherState.weather,
      species: tx.species,
      trap,
      fishBaitBonus: tx.fishBaitBonus,
      sequence,
      stepIndex: 0,
      hits: 0,
      stepPrompts: STEP_PROMPTS,
      expiresAt: nowMs + HUNT_MINIGAME_TTL_MS,
      timer: null,
      editRef: null
    };

    session.catchChance = computeCatchChance(session);

    if (typeof onTimeout === 'function') {
      session.timer = setTimeout(() => {
        if (sessions.get(userId) === session) {
          const result = finalizeHunt(session, Date.now(), rng);
          Promise.resolve(onTimeout(result, session)).catch((err) => console.error('[Hunt Timeout Error]', err));
        }
      }, HUNT_MINIGAME_TTL_MS);
      session.timer.unref?.();
    }

    sessions.set(userId, session);
    return { ok: true, session };
  }

  function handleHuntStep({ userId, moveId, nowMs = Date.now(), rng = Math.random }) {
    const session = sessions.get(userId);
    if (!session) return { status: 'missing' };

    if (nowMs > session.expiresAt) {
      const result = finalizeHunt(session, nowMs, rng);
      return { status: result.caught ? 'caught' : 'escaped', result, session, expired: true };
    }

    const expected = session.sequence[session.stepIndex];
    const hit = moveId === expected;
    if (hit) session.hits += 1;
    session.stepIndex += 1;
    session.catchChance = computeCatchChance(session);

    if (session.stepIndex >= session.sequence.length) {
      const result = finalizeHunt(session, nowMs, rng);
      return { status: result.caught ? 'caught' : 'escaped', hit, result, session };
    }

    return { status: 'continue', hit, session };
  }

  return {
    hasActiveHunt,
    getHuntSession,
    cancelHuntSession,
    startHunt,
    handleHuntStep
  };
}
