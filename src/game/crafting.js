import { ITEM_MAP } from '../data/items.js';
import { RECIPE_MAP } from '../data/recipes.js';
import { runInTransaction } from '../db/database.js';

const MAX_BUFF_STACK_MS = 3 * 3600_000;

const MATERIAL_WEIGHTS_BY_CHEST = {
  wood_chest: [
    ['driftwood', 45], ['glow_coral', 30], ['pearl', 20], ['sea_scale', 5]
  ],
  silver_chest: [
    ['driftwood', 30], ['glow_coral', 30], ['pearl', 28], ['sea_scale', 12]
  ],
  gold_chest: [
    ['driftwood', 18], ['glow_coral', 24], ['pearl', 32], ['sea_scale', 26]
  ]
};

function randInt(min, max, rng) {
  return min + Math.floor(rng() * (max - min + 1));
}

function pickWeighted(entries, rng) {
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  let roll = rng() * total;
  for (const [id, w] of entries) {
    roll -= w;
    if (roll <= 0) return id;
  }
  return entries[0][0];
}

export function openChest({ db, repo, userId, chestId, rng = Math.random }) {
  const chest = ITEM_MAP[chestId];
  if (!chest || chest.type !== 'chest') {
    return { ok: false, reason: 'invalid_chest' };
  }

  return runInTransaction(db, () => {
    const user = repo.getOrCreateUser(userId);
    const remaining = repo.addItem(userId, chestId, -1);
    if (remaining < 0) {
      return { ok: false, reason: 'no_chest', chest };
    }

    const coins = randInt(chest.minCoins, chest.maxCoins, rng);
    const baitId = chest.baitPool[Math.floor(rng() * chest.baitPool.length)];
    const baitQty = randInt(chest.baitMin, chest.baitMax, rng);
    const matRolls = randInt(chest.matCount[0], chest.matCount[1], rng);

    const awards = new Map([[baitId, baitQty]]);
    const matTable = MATERIAL_WEIGHTS_BY_CHEST[chestId] || MATERIAL_WEIGHTS_BY_CHEST.wood_chest;
    for (let i = 0; i < matRolls; i += 1) {
      const matId = pickWeighted(matTable, rng);
      awards.set(matId, (awards.get(matId) || 0) + 1);
    }

    const itemsAwarded = [];
    for (const [itemId, quantity] of awards.entries()) {
      repo.addItem(userId, itemId, quantity);
      itemsAwarded.push({ itemId, item: ITEM_MAP[itemId], quantity });
    }

    const updated = repo.updateUser(userId, {
      coins: user.coins + coins,
      total_earned: user.total_earned + coins
    });

    return {
      ok: true,
      chest,
      coins,
      itemsAwarded,
      newBalance: updated.coins,
      remainingChests: remaining
    };
  });
}

export function craftRecipe({ db, repo, userId, recipeId, nowMs = Date.now() }) {
  const recipe = RECIPE_MAP[recipeId];
  if (!recipe) {
    return { ok: false, reason: 'invalid_recipe' };
  }

  return runInTransaction(db, () => {
    const user = repo.getOrCreateUser(userId, nowMs);
    if (recipe.output.kind === 'buff') {
      const active = repo.getActiveBuffs(userId, nowMs).find((b) => b.buff_id === recipe.output.buffId);
      if (active && active.expires_at >= nowMs + MAX_BUFF_STACK_MS) {
        return { ok: false, reason: 'buff_capped', recipe, expiresAt: active.expires_at };
      }
    }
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
      const rem = repo.addItem(userId, ing.itemId, -ing.quantity);
      if (rem < 0) {
        throw new Error('Nguyên liệu thay đổi đồng thời.');
      }
    }

    if (recipe.output.kind === 'item') {
      repo.addItem(userId, recipe.output.itemId, recipe.output.quantity);
      return {
        ok: true,
        recipe,
        newBalance: repo.getUser(userId).coins
      };
    }

    const active = repo.getActiveBuffs(userId, nowMs).find((b) => b.buff_id === recipe.output.buffId);
    const currentExpires = active ? active.expires_at : nowMs;
    const rawNext = Math.max(nowMs, currentExpires) + recipe.output.durationMs;
    const expiresAt = Math.min(nowMs + MAX_BUFF_STACK_MS, rawNext);
    repo.upsertBuff(userId, recipe.output.buffId, expiresAt);

    return {
      ok: true,
      recipe,
      expiresAt,
      newBalance: repo.getUser(userId).coins
    };
  });
}
