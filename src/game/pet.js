import { PET_MAP } from '../data/pets.js';
import { PET_FOODS, PET_ITEM_MAP, PET_RECIPE_MAP, PET_SHOP_ITEMS } from '../data/petItems.js';
import { runInTransaction } from '../db/database.js';

export const MAX_PET_LEVEL = 30;
export const MAX_PET_CAPACITY = 12;
export const PET_CAPACITY_STEP = 2;
export const STAMINA_REGEN_INTERVAL_MS = 30 * 60_000;
export const STAMINA_REGEN_AMOUNT = 10;

export const SHARD_BY_RARITY = {
  rare: 1,
  epic: 2,
  legendary: 4,
  mythic: 8
};

const FISH_STAMINA_BY_RARITY = {
  common: 15,
  uncommon: 20,
  rare: 25,
  epic: 30,
  legendary: 35,
  mythic: 40
};

const ZERO_BONUSES = Object.freeze({
  luckBonus: 0,
  giantBonus: 0,
  cooldownReductionMs: 0,
  sellBonus: 0,
  aquariumBonus: 0,
  afkSpeedBonusMs: 0,
  chestBonus: 0,
  weatherMatched: false
});

export function petXpToNextLevel(level) {
  return Math.round(120 * Math.pow(Math.max(1, level), 1.4));
}

export function getPetCapacityUpgradeCost(currentCapacity) {
  const stepIndex = Math.max(0, Math.floor((currentCapacity - 6) / PET_CAPACITY_STEP));
  return 3000 + stepIndex * 3000;
}

export function applyPetXp(pet, gainedXp) {
  let level = Math.min(MAX_PET_LEVEL, Math.max(1, pet.level || 1));
  if (level >= MAX_PET_LEVEL) {
    return { level: MAX_PET_LEVEL, xp: 0, leveledUp: false };
  }
  let xp = (pet.xp || 0) + Math.max(0, gainedXp || 0);
  let leveledUp = false;
  while (level < MAX_PET_LEVEL && xp >= petXpToNextLevel(level)) {
    xp -= petXpToNextLevel(level);
    level += 1;
    leveledUp = true;
  }
  if (level >= MAX_PET_LEVEL) {
    xp = 0;
  }
  return { level, xp, leveledUp };
}

export function getEffectiveStamina(pet, nowMs = Date.now()) {
  const base = Math.max(0, Math.min(100, pet?.stamina ?? 100));
  const updatedAt = pet?.stamina_updated_at || nowMs;
  if (base >= 100) {
    return { stamina: 100, staminaUpdatedAt: nowMs, regenerated: false };
  }
  const regenTicks = Math.floor(Math.max(0, nowMs - updatedAt) / STAMINA_REGEN_INTERVAL_MS);
  if (regenTicks <= 0) {
    return { stamina: base, staminaUpdatedAt: updatedAt, regenerated: false };
  }
  const stamina = Math.min(100, base + regenTicks * STAMINA_REGEN_AMOUNT);
  const staminaUpdatedAt = stamina >= 100 ? nowMs : updatedAt + regenTicks * STAMINA_REGEN_INTERVAL_MS;
  return { stamina, staminaUpdatedAt, regenerated: stamina > base };
}

export function getIvSummary(pet) {
  const sum = (pet?.iv_hp || 0) + (pet?.iv_atk || 0) + (pet?.iv_def || 0) + (pet?.iv_spd || 0);
  const grade = sum >= 56 ? 'SS' : sum >= 48 ? 'S' : sum >= 36 ? 'A' : sum >= 24 ? 'B' : 'C';
  return { sum, grade };
}

export function computePetStats(pet) {
  const species = PET_MAP[pet.species_id];
  if (!species) return null;

  const level = Math.max(1, pet.level || 1);
  const stars = Math.max(1, pet.stars || 1);
  const starMult = 1 + (stars - 1) * 0.18;

  const gearIds = [pet.equip_collar, pet.equip_armor, pet.equip_crest].filter(Boolean);
  let gearHp = 0;
  let gearAtk = 0;
  let gearDef = 0;
  let gearSpd = 0;
  const gearFishingBonuses = {
    luck: 0,
    giantBonus: 0,
    cooldownReductionMs: 0,
    sellBonus: 0,
    aquariumBonus: 0,
    afkSpeedBonusMs: 0,
    chestBonus: 0
  };

  for (const id of gearIds) {
    const item = PET_ITEM_MAP[id];
    if (!item) continue;
    gearHp += item.combat?.hp || 0;
    gearAtk += item.combat?.atk || 0;
    gearDef += item.combat?.def || 0;
    gearSpd += item.combat?.spd || 0;
    gearFishingBonuses.luck += item.fishing?.luck || 0;
    gearFishingBonuses.giantBonus += item.fishing?.giantBonus || 0;
    gearFishingBonuses.cooldownReductionMs += item.fishing?.cooldownReductionMs || 0;
    gearFishingBonuses.sellBonus += item.fishing?.sellBonus || 0;
    gearFishingBonuses.aquariumBonus += item.fishing?.aquariumBonus || 0;
    gearFishingBonuses.afkSpeedBonusMs += item.fishing?.afkSpeedBonusMs || 0;
    gearFishingBonuses.chestBonus += item.fishing?.chestBonus || 0;
  }

  const lvSteps = level - 1;
  const maxHp = Math.round((species.base.hp + (pet.iv_hp || 0) * 4 + lvSteps * species.growth.hp) * starMult) + gearHp;
  const atk = Math.round((species.base.atk + (pet.iv_atk || 0) * 2 + lvSteps * species.growth.atk) * starMult) + gearAtk;
  const def = Math.round((species.base.def + (pet.iv_def || 0) * 2 + lvSteps * species.growth.def) * starMult) + gearDef;
  const spd = Math.round((species.base.spd + (pet.iv_spd || 0) * 1.5 + lvSteps * species.growth.spd) * starMult) + gearSpd;
  const power = Math.round(maxHp * 0.45 + atk * 4.2 + def * 3.5 + spd * 3.0);
  const { sum: ivSum, grade: ivGrade } = getIvSummary(pet);

  return { species, maxHp, atk, def, spd, power, ivSum, ivGrade, gearFishingBonuses };
}

export function getActivePetBonuses(repo, userId, weatherId = null) {
  if (!repo?.getUser || !repo?.getPetById) return ZERO_BONUSES;
  const user = repo.getUser(userId);
  if (!user?.active_pet_id) return ZERO_BONUSES;
  const pet = repo.getPetById(userId, user.active_pet_id);
  if (!pet) return ZERO_BONUSES;

  const computed = computePetStats(pet);
  if (!computed) return ZERO_BONUSES;

  const { species, gearFishingBonuses } = computed;
  const petScale = (1 + ((pet.level || 1) - 1) * 0.025) * (1 + ((pet.stars || 1) - 1) * 0.20);
  const weatherMatched = Boolean(weatherId && species.preferredWeather === weatherId);
  const weatherMult = weatherMatched ? 1.25 : 1;
  const p = species.fishingPassive || {};

  return {
    luckBonus: Math.min(45, Math.round(((p.luck || 0) * petScale + gearFishingBonuses.luck) * weatherMult)),
    giantBonus: Math.min(0.06, Number((((p.giantBonus || 0) * petScale + gearFishingBonuses.giantBonus) * weatherMult).toFixed(4))),
    cooldownReductionMs: Math.min(400, Math.round(((p.cooldownReductionMs || 0) * petScale + gearFishingBonuses.cooldownReductionMs) * weatherMult)),
    sellBonus: Math.min(0.10, Number((((p.sellBonus || 0) * petScale + gearFishingBonuses.sellBonus) * weatherMult).toFixed(4))),
    aquariumBonus: Math.min(0.18, Number((((p.aquariumBonus || 0) * petScale + gearFishingBonuses.aquariumBonus) * weatherMult).toFixed(4))),
    afkSpeedBonusMs: Math.min(10_000, Math.round(((p.afkSpeedBonusMs || 0) * petScale + gearFishingBonuses.afkSpeedBonusMs) * weatherMult)),
    chestBonus: Math.min(0.25, Number((((p.chestBonus || 0) * petScale + gearFishingBonuses.chestBonus) * weatherMult).toFixed(4))),
    weatherMatched
  };
}

export function setActivePet({ db, repo, userId, petId }) {
  return runInTransaction(db, () => {
    repo.getOrCreateUser(userId);
    const pet = repo.getPetById(userId, petId);
    if (!pet) return { ok: false, reason: 'not_found' };
    repo.updateUser(userId, { active_pet_id: petId });
    return { ok: true, pet };
  });
}

export function togglePetLock({ db, repo, userId, petId }) {
  return runInTransaction(db, () => {
    const pet = repo.getPetById(userId, petId);
    if (!pet) return { ok: false, reason: 'not_found' };
    const next = pet.locked ? 0 : 1;
    repo.updatePet(userId, petId, { locked: next });
    return { ok: true, locked: next === 1 };
  });
}

export function renamePet({ db, repo, userId, petId, nickname }) {
  const clean = String(nickname || '').replace(/[@<>`*_~|\r\n]+/g, '').trim().slice(0, 24);
  if (!clean) return { ok: false, reason: 'empty_name' };
  return runInTransaction(db, () => {
    const pet = repo.getPetById(userId, petId);
    if (!pet) return { ok: false, reason: 'not_found' };
    repo.updatePet(userId, petId, { nickname: clean });
    return { ok: true, nickname: clean };
  });
}

export function feedPetWithFish({ db, repo, userId, petId, fishRowIds, nowMs = Date.now() }) {
  if (!Array.isArray(fishRowIds) || fishRowIds.length === 0) {
    return { ok: false, reason: 'no_fish' };
  }
  const uniqueIds = [...new Set(fishRowIds)];
  if (uniqueIds.length !== fishRowIds.length) {
    return { ok: false, reason: 'duplicate_fish' };
  }

  return runInTransaction(db, () => {
    const pet = repo.getPetById(userId, petId);
    if (!pet) return { ok: false, reason: 'pet_not_found' };

    const validatedFish = [];
    for (const rowId of uniqueIds) {
      const fish = repo.getFishById(userId, rowId);
      if (!fish || fish.locked === 1 || fish.in_aquarium === 1) {
        return { ok: false, reason: 'fish_protected' };
      }
      validatedFish.push(fish);
    }

    const eff = getEffectiveStamina(pet, nowMs);
    let totalExp = 0;
    let totalStamina = 0;
    let fedCount = 0;

    for (const fish of validatedFish) {
      if (!repo.deleteFishById(userId, fish.id)) {
        throw new Error('Dữ liệu cá thay đổi đồng thời.');
      }
      const fishExp = Math.max(15, Math.round(fish.price * 0.45 * (fish.is_giant ? 1.3 : 1)));
      const fishStamina = FISH_STAMINA_BY_RARITY[fish.rarity] || 15;
      totalExp += fishExp;
      totalStamina += fishStamina;
      fedCount += 1;
    }

    const { level, xp, leveledUp } = applyPetXp(pet, totalExp);
    const nextStamina = Math.min(100, eff.stamina + totalStamina);
    repo.updatePet(userId, petId, {
      level,
      xp,
      stamina: nextStamina,
      stamina_updated_at: nextStamina >= 100 ? nowMs : eff.staminaUpdatedAt
    });

    return {
      ok: true,
      fedCount,
      expGained: totalExp,
      staminaGained: nextStamina - eff.stamina,
      leveledUp,
      newLevel: level,
      stamina: nextStamina
    };
  });
}

function rollTonicIvs(rng = Math.random) {
  const ivs = [
    Math.floor(rng() * 16),
    Math.floor(rng() * 16),
    Math.floor(rng() * 16),
    Math.floor(rng() * 16)
  ];
  let sum = ivs[0] + ivs[1] + ivs[2] + ivs[3];
  while (sum < 30) {
    const idx = Math.floor(rng() * 4);
    if (ivs[idx] < 15) {
      ivs[idx] += 1;
      sum += 1;
    }
  }
  return ivs;
}

export function usePetFoodItem({ db, repo, userId, petId, itemId, nowMs = Date.now(), rng = Math.random }) {
  const food = PET_FOODS.find((f) => f.id === itemId);
  if (!food) return { ok: false, reason: 'invalid_item' };

  return runInTransaction(db, () => {
    const pet = repo.getPetById(userId, petId);
    if (!pet) return { ok: false, reason: 'pet_not_found' };
    if (repo.addItem(userId, itemId, -1) < 0) {
      return { ok: false, reason: 'no_item', item: food };
    }

    if (itemId === 'iv_tonic') {
      const [ivHp, ivAtk, ivDef, ivSpd] = rollTonicIvs(rng);
      const updated = repo.updatePet(userId, petId, {
        iv_hp: ivHp,
        iv_atk: ivAtk,
        iv_def: ivDef,
        iv_spd: ivSpd
      });
      const { sum, grade } = getIvSummary(updated);
      return { ok: true, item: food, ivSum: sum, ivGrade: grade };
    }

    const eff = getEffectiveStamina(pet, nowMs);
    const { level, xp, leveledUp } = applyPetXp(pet, food.expGain || 0);
    const nextStamina = Math.min(100, eff.stamina + (food.staminaGain || 0));
    repo.updatePet(userId, petId, {
      level,
      xp,
      stamina: nextStamina,
      stamina_updated_at: nextStamina >= 100 ? nowMs : eff.staminaUpdatedAt
    });

    return {
      ok: true,
      item: food,
      expGained: food.expGain || 0,
      staminaGained: nextStamina - eff.stamina,
      leveledUp,
      newLevel: level,
      stamina: nextStamina
    };
  });
}

export function equipPetGear({ db, repo, userId, petId, itemId }) {
  if (typeof itemId === 'string' && itemId.startsWith('none:')) {
    const slot = itemId.slice(5);
    if (!['collar', 'armor', 'crest'].includes(slot)) return { ok: false, reason: 'invalid_slot' };
    return runInTransaction(db, () => {
      const pet = repo.getPetById(userId, petId);
      if (!pet) return { ok: false, reason: 'pet_not_found' };
      repo.updatePet(userId, petId, { [`equip_${slot}`]: '' });
      return { ok: true, slot, item: null };
    });
  }

  const item = PET_ITEM_MAP[itemId];
  if (!item || item.type !== 'pet_gear') {
    return { ok: false, reason: 'invalid_item' };
  }

  return runInTransaction(db, () => {
    const pet = repo.getPetById(userId, petId);
    if (!pet) return { ok: false, reason: 'pet_not_found' };

    const ownedQty = repo.getItemQty(userId, itemId);
    if (ownedQty <= 0) {
      return { ok: false, reason: 'not_owned', item };
    }
    const equippedCount = repo.countPetsEquipping(userId, itemId, petId);
    if (ownedQty <= equippedCount) {
      return { ok: false, reason: 'all_equipped', item };
    }

    repo.updatePet(userId, petId, { [`equip_${item.slot}`]: itemId });
    return { ok: true, slot: item.slot, item };
  });
}

export function evolvePet({ db, repo, userId, petId }) {
  return runInTransaction(db, () => {
    const user = repo.getOrCreateUser(userId);
    const pet = repo.getPetById(userId, petId);
    if (!pet) return { ok: false, reason: 'pet_not_found' };
    if (pet.stars >= 3) return { ok: false, reason: 'max_stars' };

    const req = pet.stars === 1
      ? { minLevel: 10, stones: 1, coins: 3000, nextStars: 2 }
      : { minLevel: 20, stones: 2, coins: 10000, nextStars: 3 };

    if (pet.level < req.minLevel) {
      return { ok: false, reason: 'level_too_low', requiredLevel: req.minLevel, currentLevel: pet.level };
    }
    if (repo.getItemQty(userId, 'evo_stone') < req.stones) {
      return { ok: false, reason: 'missing_stones', requiredStones: req.stones };
    }
    if (user.coins < req.coins) {
      return { ok: false, reason: 'insufficient_coins', needed: req.coins, balance: user.coins };
    }

    const coinRes = db.prepare('UPDATE users SET coins = coins - ? WHERE user_id = ? AND coins >= ?')
      .run(req.coins, userId, req.coins);
    if (coinRes.changes === 0) {
      return { ok: false, reason: 'insufficient_coins', needed: req.coins, balance: user.coins };
    }
    if (repo.addItem(userId, 'evo_stone', -req.stones) < 0) {
      throw new Error('Số lượng Đá Tiến Hóa thay đổi đồng thời.');
    }

    repo.updatePet(userId, petId, { stars: req.nextStars });
    return { ok: true, newStars: req.nextStars, cost: req.coins, stonesUsed: req.stones };
  });
}

export function releasePet({ db, repo, userId, petId }) {
  return runInTransaction(db, () => {
    const user = repo.getOrCreateUser(userId);
    const pet = repo.getPetById(userId, petId);
    if (!pet) return { ok: false, reason: 'pet_not_found' };
    if (user.active_pet_id === petId) return { ok: false, reason: 'active_pet' };
    if (pet.locked) return { ok: false, reason: 'locked' };

    const species = PET_MAP[pet.species_id];
    const shardsGained = SHARD_BY_RARITY[species?.rarity] || 1;
    repo.deletePet(userId, petId);
    repo.addItem(userId, 'spirit_shard', shardsGained);

    return { ok: true, shardsGained, species };
  });
}

export function upgradePetCapacity({ db, repo, userId }) {
  return runInTransaction(db, () => {
    const user = repo.getOrCreateUser(userId);
    const current = user.pet_capacity ?? 6;
    if (current >= MAX_PET_CAPACITY) {
      return { ok: false, reason: 'max_reached', capacity: current };
    }

    const cost = getPetCapacityUpgradeCost(current);
    const res = db.prepare('UPDATE users SET coins = coins - ?, pet_capacity = pet_capacity + ? WHERE user_id = ? AND coins >= ?')
      .run(cost, PET_CAPACITY_STEP, userId, cost);
    if (res.changes === 0) {
      return { ok: false, reason: 'insufficient_coins', needed: cost, balance: user.coins };
    }

    const updated = repo.getUser(userId);
    return { ok: true, newCapacity: updated.pet_capacity, cost, newBalance: updated.coins };
  });
}

export function craftPetRecipe({ db, repo, userId, recipeId }) {
  const recipe = PET_RECIPE_MAP[recipeId];
  if (!recipe) return { ok: false, reason: 'invalid_recipe' };

  return runInTransaction(db, () => {
    const user = repo.getOrCreateUser(userId);
    if (user.coins < recipe.coinCost) {
      return { ok: false, reason: 'insufficient_coins', needed: recipe.coinCost, balance: user.coins };
    }
    for (const ing of recipe.ingredients) {
      if (repo.getItemQty(userId, ing.itemId) < ing.quantity) {
        return { ok: false, reason: 'missing_materials', missingItemId: ing.itemId, recipe };
      }
    }

    if (recipe.coinCost > 0) {
      const res = db.prepare('UPDATE users SET coins = coins - ? WHERE user_id = ? AND coins >= ?')
        .run(recipe.coinCost, userId, recipe.coinCost);
      if (res.changes === 0) {
        return { ok: false, reason: 'insufficient_coins', needed: recipe.coinCost, balance: user.coins };
      }
    }
    for (const ing of recipe.ingredients) {
      if (repo.addItem(userId, ing.itemId, -ing.quantity) < 0) {
        throw new Error('Nguyên liệu thay đổi đồng thời.');
      }
    }

    repo.addItem(userId, recipe.output.itemId, recipe.output.quantity);
    return { ok: true, recipe, newBalance: repo.getUser(userId).coins };
  });
}

export function buyPetShopItem({ db, repo, userId, itemId, quantity = 1 }) {
  const item = PET_SHOP_ITEMS.find((it) => it.id === itemId);
  if (!item) return { ok: false, reason: 'not_for_sale' };

  const qty = Math.max(1, Math.min(50, Math.floor(quantity)));
  const totalCost = item.price * qty;

  return runInTransaction(db, () => {
    const user = repo.getOrCreateUser(userId);
    const res = db.prepare('UPDATE users SET coins = coins - ? WHERE user_id = ? AND coins >= ?')
      .run(totalCost, userId, totalCost);
    if (res.changes === 0) {
      return { ok: false, reason: 'insufficient_coins', needed: totalCost, balance: user.coins };
    }
    repo.addItem(userId, itemId, qty);
    return { ok: true, item, quantity: qty, totalCost, newBalance: repo.getUser(userId).coins };
  });
}
