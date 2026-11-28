import test from 'node:test';
import assert from 'node:assert/strict';
import { initDatabase } from '../src/db/database.js';
import { createRepositories } from '../src/db/repositories.js';
import { getWeatherState, rotateWeatherIfDue, activateGoldenHour } from '../src/game/weather.js';
import { computeTotalLuck, computeRarityWeights, castRod, finalizeCatch, xpToNextLevel } from '../src/game/fishing.js';
import { createMinigameManager } from '../src/game/minigame.js';

test('totalLuck and rarity weight curve match diminishing returns spec', () => {
  const luck = computeTotalLuck({
    rod: { luck: 50 }, bait: { luck: 40 }, weather: { rarityBonus: 60 },
    hasLuckCharm: true, isGoldenHour: true
  });
  assert.equal(luck, 360);
  const weights = computeRarityWeights(luck);
  assert.ok(weights.common >= 18);
  assert.ok(weights.mythic > 0.5 && weights.mythic <= 3.5);
  assert.equal(xpToNextLevel(1), 100);
});

test('persisted weather and Golden Hour survive fresh repo/restart without rerolling', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const t0 = 1_700_000_000_000;
  rotateWeatherIfDue(repo, t0, () => 0.95); // blood_moon
  activateGoldenHour(repo, 20, t0);

  const repoAfterRestart = createRepositories(db);
  const restored = getWeatherState(repoAfterRestart, t0 + 60_000);
  assert.equal(restored.weather.id, 'blood_moon');
  assert.equal(restored.isGoldenHour, true);
  db.close();
});

test('out-of-bait fallback, legendary auto-lock, and minigame fail reward', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  repo.getOrCreateUser('u1');
  repo.updateUser('u1', { equipped_bait: 'bait_shrimp' }); // qty is 0
  const cast = castRod({ db, repo, userId: 'u1', nowMs: 1_700_000_000_000, rng: () => 0.1 });
  assert.equal(cast.ok, true);
  assert.equal(repo.getUser('u1').equipped_bait, 'bait_basic');

  const outcome = finalizeCatch({
    db, repo, userId: 'u1',
    rolledCatch: { fish: { id: 'ca_rong', name: 'Cá Rồng', rarity: 'legendary', minKg: 5, maxKg: 20, basePrice: 1200, xp: 120 }, weight: 18.8, price: 2100, isGiant: true },
    wonMinigame: true, nowMs: 1_700_000_005_000, rng: () => 0.99
  });
  assert.equal(outcome.fishRow.locked, 1);

  const failOutcome = finalizeCatch({
    db, repo, userId: 'u1',
    rolledCatch: { fish: { id: 'ca_rong', name: 'Cá Rồng', rarity: 'legendary', minKg: 5, maxKg: 20, basePrice: 1200, xp: 120 }, weight: 10, price: 1200, isGiant: false },
    wonMinigame: false, nowMs: 1_700_000_010_000, rng: () => 0.99
  });
  assert.equal(failOutcome.caught, false);
  assert.equal(repo.getItemQty('u1', 'driftwood'), 1);

  const mg = createMinigameManager();
  const tBase = 1_700_000_020_000;
  const s = mg.startSession({ userId: 'u1', rarity: 'epic', bonusSec: 0, extraMistakes: 0, nowMs: tBase, rng: () => 0 });
  assert.equal(s.sequence.length, 3);
  assert.equal(s.expiresAt - tBase, 15_000);
  assert.equal(mg.startSession({ userId: 'u2', rarity: 'legendary', bonusSec: 0, extraMistakes: 0, nowMs: tBase, rng: () => 0 }).expiresAt - tBase, 16_000);
  assert.equal(mg.startSession({ userId: 'u3', rarity: 'mythic', bonusSec: 0, extraMistakes: 0, nowMs: tBase, rng: () => 0 }).expiresAt - tBase, 17_000);
  const wrongRes = mg.handleButton('u1', 'right', tBase + 1000);
  assert.equal(wrongRes.status, 'continue');
  const wrongRes2 = mg.handleButton('u1', 'right', tBase + 2000);
  assert.equal(wrongRes2.status, 'lost');
  db.close();
});
