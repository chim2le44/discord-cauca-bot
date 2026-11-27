import test from 'node:test';
import assert from 'node:assert/strict';
import { initDatabase } from '../src/db/database.js';
import { createRepositories } from '../src/db/repositories.js';
import { sellFish, buyShopItem, upgradeBag, switchOrUnlockZone } from '../src/game/economy.js';

test('sellFish never sells locked or aquarium fish and cannot double-sell', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  repo.getOrCreateUser('u1');
  repo.addFish('u1', { fishId: 'ca_ro', rarity: 'common', weight: 0.5, price: 100, isGiant: false, locked: false });
  repo.addFish('u1', { fishId: 'ca_rong', rarity: 'legendary', weight: 10, price: 2000, isGiant: false, locked: true });
  const aqId = repo.addFish('u1', { fishId: 'ca_chep', rarity: 'rare', weight: 3, price: 400, isGiant: false, locked: false });
  db.prepare('UPDATE inventory_fish SET in_aquarium = 1 WHERE id = ?').run(aqId);

  const first = sellFish({ db, repo, userId: 'u1', scope: 'all', nowMs: 1_700_000_000_000 });
  assert.equal(first.soldCount, 1);
  assert.ok(first.totalCoins >= 100);
  const second = sellFish({ db, repo, userId: 'u1', scope: 'all', nowMs: 1_700_000_000_000 });
  assert.equal(second.soldCount, 0);
  assert.equal(repo.countBagFish('u1'), 1); // locked fish stays in bag
  db.close();
});

test('buyShopItem, upgradeBag, and switchOrUnlockZone enforce balance and level requirements', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  repo.getOrCreateUser('u1');
  repo.updateUser('u1', { coins: 5000, level: 4 });

  const buy = buyShopItem({ db, repo, userId: 'u1', itemId: 'bait_worm', quantity: 5 });
  assert.equal(buy.ok, true);
  assert.equal(repo.getItemQty('u1', 'bait_worm'), 5);

  const zoneOk = switchOrUnlockZone({ db, repo, userId: 'u1', zoneId: 'song_lon' });
  assert.equal(zoneOk.ok, true);
  assert.equal(zoneOk.unlockedNow, true);

  const bagOk = upgradeBag({ db, repo, userId: 'u1' });
  assert.equal(bagOk.ok, true);
  assert.equal(bagOk.newCapacity, 200);
  db.close();
});
