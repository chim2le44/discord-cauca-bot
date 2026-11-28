import test from 'node:test';
import assert from 'node:assert/strict';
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
