import test from 'node:test';
import assert from 'node:assert/strict';
import { initDatabase } from '../src/db/database.js';
import { createRepositories } from '../src/db/repositories.js';
import { getSellEstimatesByTier } from '../src/game/economy.js';

test('Task 1: repo bag filter/sort whitelist and getSellEstimatesByTier', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  repo.getOrCreateUser('u1', 1000);

  const id1 = repo.addFish('u1', { fishId: 'ca_ro', rarity: 'common', weight: 0.4, price: 30, isGiant: false, locked: false, caughtAt: 100 });
  const id2 = repo.addFish('u1', { fishId: 'ca_chep', rarity: 'uncommon', weight: 2.5, price: 120, isGiant: true, locked: false, caughtAt: 200 });
  const id3 = repo.addFish('u1', { fishId: 'ca_ngu', rarity: 'rare', weight: 8.0, price: 400, isGiant: false, locked: true, caughtAt: 300 });
  const id4 = repo.addFish('u1', { fishId: 'ca_map', rarity: 'epic', weight: 15.0, price: 900, isGiant: false, locked: false, caughtAt: 400 });

  assert.equal(repo.countBagFish('u1', 0), 4);
  assert.equal(repo.countBagFish('u1', 0, 'unl'), 3);
  assert.equal(repo.countBagFish('u1', 0, 'lck'), 1);
  assert.equal(repo.countBagFish('u1', 0, 'gia'), 1);
  assert.equal(repo.countBagFish('u1', 0, 'rar'), 2);
  assert.equal(repo.countBagFish('u1', 0, 'invalid_filter'), 4);

  const byPriceDesc = repo.listBagFish('u1', { limit: 10, offset: 0, filter: 'unl', sort: 'pd' });
  assert.deepEqual(byPriceDesc.map((f) => f.id), [id4, id2, id1]);

  const byPriceAsc = repo.listBagFish('u1', { limit: 10, offset: 0, filter: 'all', sort: 'pa' });
  assert.deepEqual(byPriceAsc.map((f) => f.id), [id1, id2, id3, id4]);

  const byWeightDesc = repo.listBagFish('u1', { limit: 10, offset: 0, filter: 'rar', sort: 'wd' });
  assert.deepEqual(byWeightDesc.map((f) => f.id), [id4, id3]);

  const fallbackOrder = repo.listBagFish('u1', { limit: 10, offset: 0, filter: 'bad', sort: 'bad' });
  assert.deepEqual(fallbackOrder.map((f) => f.id), [id4, id3, id2, id1]);

  // Locked rare fish (id3) must be excluded from sell estimates
  const est = getSellEstimatesByTier({ db, repo, userId: 'u1', nowMs: 1000 });
  assert.equal(est.totalCount, 3);
  assert.equal(est.byRarity.common.count, 1);
  assert.equal(est.byRarity.uncommon.count, 1);
  assert.equal(est.byRarity.rare.count, 0);
  assert.equal(est.byRarity.epic.count, 1);
  assert.equal(est.totalCoins, Math.round((30 + 120 + 900) * est.multiplier));

  db.close();
});
