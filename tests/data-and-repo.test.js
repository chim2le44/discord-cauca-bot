import test from 'node:test';
import assert from 'node:assert/strict';
import { initDatabase } from '../src/db/database.js';
import { createRepositories } from '../src/db/repositories.js';
import { ZONES } from '../src/data/zones.js';
import { FISH_LIST } from '../src/data/fish.js';
import { RODS, LINES, HOOKS, BAITS, CHESTS, MATERIALS } from '../src/data/items.js';
import { RECIPES } from '../src/data/recipes.js';
import { TITLES } from '../src/data/titles.js';
import { WEATHERS } from '../src/data/weather.js';
import { BOSSES } from '../src/data/bosses.js';

test('static catalogs meet spec counts and cross-references', () => {
  assert.equal(ZONES.length, 5);
  assert.ok(FISH_LIST.length >= 55);
  for (const z of ZONES) {
    const inZone = FISH_LIST.filter((f) => f.zoneId === z.id);
    assert.ok(inZone.length >= 11, `zone ${z.id} has < 11 fish`);
  }
  assert.ok(FISH_LIST.some((f) => f.weatherOnly === 'blood_moon'));
  assert.equal(RODS.length, 6);
  assert.equal(LINES.length, 4);
  assert.equal(HOOKS.length, 4);
  assert.ok(BAITS.length >= 7);
  assert.equal(CHESTS.length, 3);
  assert.equal(MATERIALS.length, 4);
  assert.equal(RECIPES.length, 5);
  assert.ok(TITLES.length >= 12);
  assert.equal(WEATHERS.length, 4);
  assert.equal(BOSSES.length, 3);
});

test('repositories create default user with starter gear and persist fish & items', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const user = repo.getOrCreateUser('u1');
  assert.equal(user.current_zone, 'ao_lang');
  assert.equal(user.equipped_rod, 'rod_bamboo');
  assert.equal(user.bag_capacity, 150);
  assert.equal(user.aquarium_capacity, 3);
  assert.equal(repo.getItemQty('u1', 'rod_bamboo'), 1);

  const fishId = repo.addFish('u1', {
    fishId: 'ca_ro', rarity: 'common', weight: 0.45, price: 30, isGiant: false, locked: false
  });
  assert.ok(fishId > 0);
  assert.equal(repo.countBagFish('u1'), 1);
  repo.toggleFishLock('u1', fishId);
  assert.equal(repo.getFishById('u1', fishId).locked, 1);
  db.close();
});
