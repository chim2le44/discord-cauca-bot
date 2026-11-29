import test from 'node:test';
import assert from 'node:assert/strict';
import { initDatabase } from '../src/db/database.js';
import { createRepositories } from '../src/db/repositories.js';
import {
  sellFish,
  buyShopItem,
  upgradeBag,
  upgradeAquarium,
  switchOrUnlockZone,
  MAX_BAG_CAPACITY,
  MAX_AQUARIUM_CAPACITY
} from '../src/game/economy.js';
import { buildShopComponents, buildEquipComponents } from '../src/ui/components.js';
import { buildShopViewPayload } from '../src/ui/embeds.js';
import { inspectV2Components } from '../src/ui/v2.js';
import { ALL_ITEMS } from '../src/data/items.js';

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
  assert.equal(repo.getItemQty('u1', 'bait_worm'), 10); // 5 starter + 5 bought

  const zoneOk = switchOrUnlockZone({ db, repo, userId: 'u1', zoneId: 'song_lon' });
  assert.equal(zoneOk.ok, true);
  assert.equal(zoneOk.unlockedNow, true);

  const bagOk = upgradeBag({ db, repo, userId: 'u1' });
  assert.equal(bagOk.ok, true);
  assert.equal(bagOk.newCapacity, 200);
  db.close();
});

test('expanded upgrades work beyond old caps and stay within Discord embed/select limits', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  repo.getOrCreateUser('u_cap');
  repo.updateUser('u_cap', { coins: 5_000_000, bag_capacity: 500, aquarium_capacity: 10 });

  assert.equal(MAX_BAG_CAPACITY, 1000);
  assert.equal(MAX_AQUARIUM_CAPACITY, 20);

  const upBag = upgradeBag({ db, repo, userId: 'u_cap' });
  assert.equal(upBag.ok, true);
  assert.equal(upBag.newCapacity, 550);

  const upAq = upgradeAquarium({ db, repo, userId: 'u_cap' });
  assert.equal(upAq.ok, true);
  assert.equal(upAq.newCapacity, 11);

  const buyCelestial = buyShopItem({ db, repo, userId: 'u_cap', itemId: 'rod_celestial', quantity: 1 });
  assert.equal(buyCelestial.ok, true);

  const user = repo.getUser('u_cap');
  for (const cat of ['rod', 'line', 'hook', 'bait', 'upgrade']) {
    const view = buildShopViewPayload({ username: 'Minh', userId: 'u_cap', user, category: cat });
    const stats = inspectV2Components(view.components);
    assert.ok(stats.componentCount <= 40, `shop ${cat} components > 40`);
    assert.ok(stats.textLength <= 4000, `shop ${cat} text > 4000`);
    const rows = buildShopComponents('u_cap', cat);
    for (const row of rows) {
      const comp = row.components[0];
      if (comp.options) assert.ok(comp.options.length <= 25, `shop ${cat} select > 25`);
    }
  }

  const ownedMap = new Map(ALL_ITEMS.map((i) => [i.id, 1]));
  const equipRows = buildEquipComponents('u_cap', ownedMap, user);
  for (const row of equipRows) {
    const comp = row.components[0];
    if (comp.options) assert.ok(comp.options.length <= 25);
  }
  db.close();
});
