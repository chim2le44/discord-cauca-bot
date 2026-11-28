import test from 'node:test';
import assert from 'node:assert/strict';
import { initDatabase } from '../src/db/database.js';
import { createRepositories } from '../src/db/repositories.js';
import { ZONES } from '../src/data/zones.js';
import { ALL_ITEMS, ITEM_MAP, MATERIALS } from '../src/data/items.js';
import { RECIPES } from '../src/data/recipes.js';
import { TITLES } from '../src/data/titles.js';
import { ELEMENTS, getElementMultiplier, PET_SPECIES, PET_MAP } from '../src/data/pets.js';
import { PET_TRAPS, PET_FOODS, PET_GEAR, PET_RECIPES, PET_ITEM_MAP } from '../src/data/petItems.js';

test('pet and item catalogs cover 5 zones, 4 elements, and 4 item groups cleanly', () => {
  assert.equal(MATERIALS.length, 4);
  assert.equal(RECIPES.length, 5);
  assert.equal(ELEMENTS.length, 4);
  assert.equal(getElementMultiplier('water', 'fire'), 1.2);
  assert.equal(getElementMultiplier('fire', 'water'), 0.85);
  assert.equal(getElementMultiplier('water', 'thunder'), 1.0);

  assert.equal(PET_SPECIES.length, 15);
  assert.equal(new Set(PET_SPECIES.map((p) => p.id)).size, 15);
  for (const z of ZONES) {
    assert.equal(PET_SPECIES.filter((p) => p.zoneId === z.id).length, 3);
  }
  assert.ok(PET_MAP.pet_dragon_tide.skill.rageCost === 60);

  assert.equal(PET_TRAPS.length, 4);
  assert.equal(PET_FOODS.length, 3);
  assert.equal(PET_GEAR.length, 9);
  assert.ok(ITEM_MAP.bait_beast && ITEM_MAP.bait_spirit);

  const overlap = Object.keys(PET_ITEM_MAP).filter((id) => Boolean(ITEM_MAP[id]));
  assert.deepEqual(overlap, []);
  assert.ok(PET_RECIPES.every((r) =>
    r.ingredients.every((ing) => Boolean(ITEM_MAP[ing.itemId] || PET_ITEM_MAP[ing.itemId]))
  ));
  assert.ok(TITLES.length >= 17);
});

test('initDatabase creates user_pets & arena_stats, migrates users, and repo CRUD guards work', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const user = repo.getOrCreateUser('u_pet');
  assert.equal(user.active_pet_id, 0);
  assert.equal(user.pet_capacity, 6);

  const petId = repo.addPet('u_pet', {
    speciesId: 'pet_turtle_moss', ivHp: 10, ivAtk: 8, ivDef: 12, ivSpd: 7, caughtAt: 1000
  });
  assert.ok(petId > 0);
  assert.equal(repo.countUserPets('u_pet'), 1);

  repo.updatePet('u_pet', petId, { equip_collar: 'collar_fang', level: 5 });
  assert.equal(repo.countPetsEquipping('u_pet', 'collar_fang'), 1);
  assert.equal(repo.countPetsEquipping('u_pet', 'collar_fang', petId), 0);

  const fishLocked = repo.addFish('u_pet', { fishId: 'ca_ro', rarity: 'common', weight: 0.3, price: 20, locked: true });
  assert.equal(repo.deleteFishById('u_pet', fishLocked), false);

  const tDay1 = new Date('2026-11-28T10:00:00+07:00');
  const stats = repo.getOrCreateArenaStats('u_pet', tDay1);
  assert.equal(stats.elo, 1000);
  assert.equal(stats.daily_hunts, 0);

  repo.updateArenaStats('u_pet', { daily_hunts: 4, daily_pvp_rewards: 2 }, tDay1);
  const nextDayStats = repo.getOrCreateArenaStats('u_pet', new Date('2026-11-29T00:05:00+07:00'));
  assert.equal(nextDayStats.daily_hunts, 0);
  assert.equal(nextDayStats.daily_pvp_rewards, 0);
  db.close();
});
