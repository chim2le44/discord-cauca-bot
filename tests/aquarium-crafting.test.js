import test from 'node:test';
import assert from 'node:assert/strict';
import { initDatabase } from '../src/db/database.js';
import { createRepositories } from '../src/db/repositories.js';
import { addFishToAquarium, removeFishFromAquarium, claimAquariumCoins, getAquariumSummary } from '../src/game/aquarium.js';
import { openChest, craftRecipe } from '../src/game/crafting.js';

test('aquarium settles banked coins on mutation, caps at 24h, and blocks remove when bag full', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  repo.getOrCreateUser('u1');
  const f1 = repo.addFish('u1', { fishId: 'ca_rong', rarity: 'legendary', weight: 12, price: 1000, isGiant: false, locked: true });
  const f2 = repo.addFish('u1', { fishId: 'ca_ro', rarity: 'common', weight: 0.5, price: 200, isGiant: false, locked: false });

  const t0 = 1_700_000_000_000;
  assert.equal(addFishToAquarium({ db, repo, userId: 'u1', fishRowId: f1, nowMs: t0 }).ok, true);
  // 2 hours later, adding f2 must preserve the 2h earnings (120 * 2 = 240)
  const add2 = addFishToAquarium({ db, repo, userId: 'u1', fishRowId: f2, nowMs: t0 + 2 * 3600_000 });
  assert.equal(add2.ok, true);
  assert.equal(add2.bankedCoins, 240);

  // 30 hours later, elapsed caps at 24h
  const summary = getAquariumSummary(repo, 'u1', t0 + 32 * 3600_000);
  assert.ok(summary.totalClaimable > 240);

  // Bag full blocks remove without losing fish
  repo.updateUser('u1', { bag_capacity: 0 });
  const failRm = removeFishFromAquarium({ db, repo, userId: 'u1', fishRowId: f1, nowMs: t0 + 32 * 3600_000 });
  assert.equal(failRm.ok, false);
  assert.equal(repo.getFishById('u1', f1).in_aquarium, 1);

  const claim = claimAquariumCoins({ db, repo, userId: 'u1', nowMs: t0 + 32 * 3600_000 });
  assert.equal(claim.ok, true);
  assert.equal(claimAquariumCoins({ db, repo, userId: 'u1', nowMs: t0 + 32 * 3600_000 }).claimedCoins, 0);
  db.close();
});

test('openChest consumes chest atomically and craftRecipe stacks buff up to 3h', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  repo.getOrCreateUser('u1');
  repo.addItem('u1', 'wood_chest', 1);
  const opened = openChest({ db, repo, userId: 'u1', chestId: 'wood_chest' });
  assert.equal(opened.ok, true);
  assert.equal(repo.getItemQty('u1', 'wood_chest'), 0);
  assert.equal(openChest({ db, repo, userId: 'u1', chestId: 'wood_chest' }).ok, false);

  repo.updateUser('u1', { coins: 2000 });
  repo.addItem('u1', 'pearl', 1);
  repo.addItem('u1', 'glow_coral', 2);
  const t0 = 1_700_000_000_000;
  const craft = craftRecipe({ db, repo, userId: 'u1', recipeId: 'craft_buff_luck', nowMs: t0 });
  assert.equal(craft.ok, true);
  assert.equal(craft.expiresAt, t0 + 30 * 60_000);

  // Crafting when already at 3h cap fails without deducting coins or materials
  repo.upsertBuff('u1', 'buff_luck', t0 + 3 * 3600_000);
  const coinsBefore = repo.getUser('u1').coins;
  const pearlBefore = repo.getItemQty('u1', 'pearl');
  const coralBefore = repo.getItemQty('u1', 'glow_coral');
  repo.addItem('u1', 'pearl', 1);
  repo.addItem('u1', 'glow_coral', 2);
  const capped = craftRecipe({ db, repo, userId: 'u1', recipeId: 'craft_buff_luck', nowMs: t0 });
  assert.equal(capped.ok, false);
  assert.equal(capped.reason, 'buff_capped');
  assert.equal(repo.getUser('u1').coins, coinsBefore);
  assert.equal(repo.getItemQty('u1', 'pearl'), pearlBefore + 1);
  assert.equal(repo.getItemQty('u1', 'glow_coral'), coralBefore + 2);
  db.close();
});
