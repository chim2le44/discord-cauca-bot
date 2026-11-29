import { runInTransaction } from '../db/database.js';
import { getActivePetBonuses } from './pet.js';
import { getWeatherState } from './weather.js';

const RATE_BY_RARITY = {
  common: 0.04,
  uncommon: 0.05,
  rare: 0.07,
  epic: 0.10,
  legendary: 0.12,
  mythic: 0.15
};

const MAX_ACCRUAL_HOURS = 24;

export function getCoinsPerHour(fishRow) {
  const rate = RATE_BY_RARITY[fishRow.rarity] || 0.04;
  return Math.max(5, Math.round(fishRow.price * rate));
}

function computeAccrued(user, fishList, nowMs, aquariumBonus = 0) {
  const baseRate = fishList.reduce((sum, f) => sum + getCoinsPerHour(f), 0);
  const ratePerHour = Math.round(baseRate * (1 + (aquariumBonus || 0)));
  if (fishList.length === 0 || !user.aquarium_last_claim_at || nowMs <= user.aquarium_last_claim_at) {
    return { ratePerHour, accruedCoins: 0 };
  }
  const elapsedHours = Math.min(MAX_ACCRUAL_HOURS, (nowMs - user.aquarium_last_claim_at) / 3600_000);
  return {
    ratePerHour,
    accruedCoins: Math.floor(ratePerHour * elapsedHours)
  };
}

export function getAquariumSummary(repo, userId, nowMs = Date.now(), guildId = '') {
  const user = repo.getOrCreateUser(userId, nowMs);
  const fishList = repo.listBagFish(userId, { limit: 50, offset: 0, inAquarium: 1 });
  const weatherId = getWeatherState(repo, nowMs, guildId).weather.id;
  const petBonuses = getActivePetBonuses(repo, userId, weatherId);
  const { ratePerHour, accruedCoins } = computeAccrued(user, fishList, nowMs, petBonuses.aquariumBonus);
  const bankedCoins = user.aquarium_banked_coins || 0;
  return {
    capacity: user.aquarium_capacity,
    fishList,
    ratePerHour,
    accruedCoins,
    bankedCoins,
    totalClaimable: bankedCoins + accruedCoins
  };
}

export function addFishToAquarium({ db, repo, userId, fishRowId, guildId = '', nowMs = Date.now() }) {
  return runInTransaction(db, () => {
    const user = repo.getOrCreateUser(userId, nowMs);
    const aqFish = repo.listBagFish(userId, { limit: 50, offset: 0, inAquarium: 1 });
    if (aqFish.length >= user.aquarium_capacity) {
      return { ok: false, reason: 'aquarium_full', capacity: user.aquarium_capacity };
    }

    const fish = repo.getFishById(userId, fishRowId);
    if (!fish || fish.in_aquarium === 1) {
      return { ok: false, reason: 'fish_not_in_bag' };
    }

    const weatherId = getWeatherState(repo, nowMs, guildId).weather.id;
    const petBonuses = getActivePetBonuses(repo, userId, weatherId);
    const { accruedCoins } = computeAccrued(user, aqFish, nowMs, petBonuses.aquariumBonus);
    const bankedCoins = (user.aquarium_banked_coins || 0) + accruedCoins;

    db.prepare('UPDATE inventory_fish SET in_aquarium = 1 WHERE user_id = ? AND id = ? AND in_aquarium = 0')
      .run(userId, fishRowId);
    repo.updateUser(userId, {
      aquarium_banked_coins: bankedCoins,
      aquarium_last_claim_at: nowMs
    });

    return { ok: true, fish, bankedCoins };
  });
}

export function removeFishFromAquarium({ db, repo, userId, fishRowId, guildId = '', nowMs = Date.now() }) {
  return runInTransaction(db, () => {
    const user = repo.getOrCreateUser(userId, nowMs);
    const fish = repo.getFishById(userId, fishRowId);
    if (!fish || fish.in_aquarium !== 1) {
      return { ok: false, reason: 'fish_not_in_aquarium' };
    }

    const bagCount = repo.countBagFish(userId, 0);
    if (bagCount >= user.bag_capacity) {
      return { ok: false, reason: 'bag_full', bagCount, bagCapacity: user.bag_capacity };
    }

    const aqFish = repo.listBagFish(userId, { limit: 50, offset: 0, inAquarium: 1 });
    const weatherId = getWeatherState(repo, nowMs, guildId).weather.id;
    const petBonuses = getActivePetBonuses(repo, userId, weatherId);
    const { accruedCoins } = computeAccrued(user, aqFish, nowMs, petBonuses.aquariumBonus);
    const bankedCoins = (user.aquarium_banked_coins || 0) + accruedCoins;
    const remainingCount = aqFish.length - 1;

    db.prepare('UPDATE inventory_fish SET in_aquarium = 0 WHERE user_id = ? AND id = ? AND in_aquarium = 1')
      .run(userId, fishRowId);
    repo.updateUser(userId, {
      aquarium_banked_coins: bankedCoins,
      aquarium_last_claim_at: remainingCount > 0 ? nowMs : 0
    });

    return { ok: true, fish, bankedCoins };
  });
}

export function claimAquariumCoins({ db, repo, userId, guildId = '', nowMs = Date.now() }) {
  return runInTransaction(db, () => {
    const user = repo.getOrCreateUser(userId, nowMs);
    const aqFish = repo.listBagFish(userId, { limit: 50, offset: 0, inAquarium: 1 });
    const weatherId = getWeatherState(repo, nowMs, guildId).weather.id;
    const petBonuses = getActivePetBonuses(repo, userId, weatherId);
    const { accruedCoins } = computeAccrued(user, aqFish, nowMs, petBonuses.aquariumBonus);
    const totalClaimable = (user.aquarium_banked_coins || 0) + accruedCoins;

    if (totalClaimable <= 0) {
      return { ok: true, claimedCoins: 0, newBalance: user.coins };
    }

    const updated = repo.updateUser(userId, {
      coins: user.coins + totalClaimable,
      total_earned: user.total_earned + totalClaimable,
      aquarium_banked_coins: 0,
      aquarium_last_claim_at: aqFish.length > 0 ? nowMs : 0
    });

    return { ok: true, claimedCoins: totalClaimable, newBalance: updated.coins };
  });
}

/**
 * Tự động lấp các ô trống trong Bể cá bằng những con cá sinh xu/giờ cao nhất trong giỏ.
 */
export function autoFillAquarium({ db, repo, userId, guildId = '', nowMs = Date.now() }) {
  return runInTransaction(db, () => {
    const user = repo.getOrCreateUser(userId, nowMs);
    const aqFish = repo.listBagFish(userId, { limit: 50, offset: 0, inAquarium: 1 });
    const emptySlots = Math.max(0, user.aquarium_capacity - aqFish.length);
    if (emptySlots === 0) {
      return { ok: false, reason: 'aquarium_full', capacity: user.aquarium_capacity };
    }

    const candidates = db.prepare('SELECT * FROM inventory_fish WHERE user_id = ? AND in_aquarium = 0').all(userId);
    if (candidates.length === 0) {
      return { ok: false, reason: 'no_candidates' };
    }

    candidates.sort((a, b) => (
      getCoinsPerHour(b) - getCoinsPerHour(a)
      || b.price - a.price
      || b.id - a.id
    ));
    const selected = candidates.slice(0, emptySlots);

    const weatherId = getWeatherState(repo, nowMs, guildId).weather.id;
    const petBonuses = getActivePetBonuses(repo, userId, weatherId);
    const { accruedCoins } = computeAccrued(user, aqFish, nowMs, petBonuses.aquariumBonus);
    const bankedCoins = (user.aquarium_banked_coins || 0) + accruedCoins;

    const updateStmt = db.prepare('UPDATE inventory_fish SET in_aquarium = 1 WHERE user_id = ? AND id = ? AND in_aquarium = 0');
    for (const fish of selected) {
      updateStmt.run(userId, fish.id);
    }

    repo.updateUser(userId, {
      aquarium_banked_coins: bankedCoins,
      aquarium_last_claim_at: nowMs
    });

    const newAqFish = [...aqFish, ...selected];
    const { ratePerHour } = computeAccrued(user, newAqFish, nowMs, petBonuses.aquariumBonus);

    return {
      ok: true,
      addedCount: selected.length,
      addedFish: selected,
      totalRatePerHour: ratePerHour,
      bankedCoins
    };
  });
}
