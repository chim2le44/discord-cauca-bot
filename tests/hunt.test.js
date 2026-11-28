import test from 'node:test';
import assert from 'node:assert/strict';
import { initDatabase } from '../src/db/database.js';
import { createRepositories } from '../src/db/repositories.js';
import { createHuntManager, HUNT_DAILY_CAP } from '../src/game/hunt.js';

test('startHunt checks prereqs, rejects locked/aquarium fish, and consumes bait + trap atomically', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const hunt = createHuntManager({ db, repo });
  const now = new Date('2026-11-28T10:00:00+07:00').getTime();

  repo.getOrCreateUser('u1', now);
  repo.addItem('u1', 'trap_rope', 2);
  const fLocked = repo.addFish('u1', { fishId: 'ca_ro', rarity: 'common', weight: 0.4, price: 30, locked: true });
  const fAq = repo.addFish('u1', { fishId: 'ca_ro', rarity: 'common', weight: 0.4, price: 30 });
  db.prepare('UPDATE inventory_fish SET in_aquarium = 1 WHERE id = ?').run(fAq);

  assert.equal(hunt.startHunt({ userId: 'u1', zoneId: 'vuc_sau', fishRowId: fLocked, trapId: 'trap_rope', nowMs: now }).reason, 'zone_locked');
  assert.equal(hunt.startHunt({ userId: 'u1', zoneId: 'ao_lang', fishRowId: fLocked, trapId: 'trap_rope', nowMs: now }).reason, 'invalid_bait_fish');
  assert.equal(hunt.startHunt({ userId: 'u1', zoneId: 'ao_lang', fishRowId: fAq, trapId: 'trap_rope', nowMs: now }).reason, 'invalid_bait_fish');
  assert.equal(hunt.startHunt({ userId: 'u1', zoneId: 'ao_lang', fishRowId: fLocked, trapId: 'trap_rope', isBusyFn: () => true, nowMs: now }).reason, 'busy');

  const fOk = repo.addFish('u1', { fishId: 'ca_ro', rarity: 'common', weight: 0.4, price: 30 });
  const res = hunt.startHunt({ userId: 'u1', zoneId: 'ao_lang', fishRowId: fOk, trapId: 'trap_rope', nowMs: now, rng: () => 0.1 });
  assert.equal(res.ok, true);
  assert.equal(res.session.sequence.length, 3);
  assert.equal(repo.getFishById('u1', fOk), null);
  assert.equal(repo.getItemQty('u1', 'trap_rope'), 1);
  assert.equal(repo.getOrCreateArenaStats('u1', new Date(now)).daily_hunts, 1);

  hunt.cancelHuntSession('u1');
  db.close();
});

test('3-step capture settles caught pet or consolation loot, and full box converts to shards', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const hunt = createHuntManager({ db, repo });
  const now = new Date('2026-11-28T11:00:00+07:00').getTime();

  repo.getOrCreateUser('u1', now);
  repo.addItem('u1', 'trap_coral', 5);
  const f1 = repo.addFish('u1', { fishId: 'ca_chep_vang', rarity: 'rare', weight: 2.0, price: 150 });
  const start = hunt.startHunt({ userId: 'u1', zoneId: 'ao_lang', fishRowId: f1, trapId: 'trap_coral', nowMs: now, rng: () => 0.1 });
  assert.equal(start.ok, true);

  let stepRes = null;
  for (const moveId of start.session.sequence) {
    stepRes = hunt.handleHuntStep({ userId: 'u1', moveId, nowMs: now + 1000, rng: () => 0.05 });
  }
  assert.equal(stepRes.status, 'caught');
  assert.ok(stepRes.result.petId > 0);
  assert.equal(repo.countUserPets('u1'), 1);
  assert.ok(repo.getItemQty('u1', 'beast_fang') >= 1);

  // Full pet box conversion
  repo.updateUser('u1', { pet_capacity: 1 });
  const f2 = repo.addFish('u1', { fishId: 'ca_ro', rarity: 'common', weight: 0.4, price: 30 });
  const s2 = hunt.startHunt({ userId: 'u1', zoneId: 'ao_lang', fishRowId: f2, trapId: 'trap_coral', nowMs: now + 30_000, rng: () => 0.1 });
  const shardsBefore = repo.getItemQty('u1', 'spirit_shard');
  let step2 = null;
  for (const moveId of s2.session.sequence) {
    step2 = hunt.handleHuntStep({ userId: 'u1', moveId, nowMs: now + 31_000, rng: () => 0.05 });
  }
  assert.equal(step2.status, 'caught');
  assert.equal(step2.result.convertedToShards, true);
  assert.equal(repo.countUserPets('u1'), 1);
  assert.ok(repo.getItemQty('u1', 'spirit_shard') >= shardsBefore + 2);

  // Escape grants consolation loot
  const f3 = repo.addFish('u1', { fishId: 'ca_ro', rarity: 'common', weight: 0.4, price: 30 });
  const s3 = hunt.startHunt({ userId: 'u1', zoneId: 'ao_lang', fishRowId: f3, trapId: 'trap_coral', nowMs: now + 60_000, rng: () => 0.1 });
  let step3 = null;
  for (const moveId of s3.session.sequence) {
    step3 = hunt.handleHuntStep({ userId: 'u1', moveId, nowMs: now + 61_000, rng: () => 0.99 });
  }
  assert.equal(step3.status, 'escaped');
  assert.ok(step3.result.consolationFang >= 1);
  db.close();
});

test('hunt enforces daily cap, 20s cooldown, and timeout settlement', async () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const hunt = createHuntManager({ db, repo });
  const now = new Date('2026-11-28T12:00:00+07:00').getTime();

  repo.getOrCreateUser('u1', now);
  repo.addItem('u1', 'trap_rope', 5);
  const f1 = repo.addFish('u1', { fishId: 'ca_ro', rarity: 'common', weight: 0.4, price: 30 });
  const f2 = repo.addFish('u1', { fishId: 'ca_ro', rarity: 'common', weight: 0.4, price: 30 });

  let timedOutResult = null;
  const s1 = hunt.startHunt({
    userId: 'u1', zoneId: 'ao_lang', fishRowId: f1, trapId: 'trap_rope',
    nowMs: now, rng: () => 0.99,
    onTimeout: (res) => { timedOutResult = res; }
  });
  assert.equal(s1.ok, true);
  // Trigger step past expiry
  const expired = hunt.handleHuntStep({ userId: 'u1', moveId: 'net', nowMs: now + 25_000, rng: () => 0.99 });
  assert.equal(expired.status, 'escaped');
  assert.equal(hunt.hasActiveHunt('u1'), false);

  // Cooldown check immediately after
  const cdRes = hunt.startHunt({ userId: 'u1', zoneId: 'ao_lang', fishRowId: f2, trapId: 'trap_rope', nowMs: now + 26_000 });
  assert.equal(cdRes.reason, 'cooldown');

  // Daily cap check
  repo.updateArenaStats('u1', { daily_hunts: HUNT_DAILY_CAP }, new Date(now));
  const capRes = hunt.startHunt({ userId: 'u1', zoneId: 'ao_lang', fishRowId: f2, trapId: 'trap_rope', nowMs: now + 60_000 });
  assert.equal(capRes.reason, 'daily_cap');
  assert.equal(timedOutResult, null);
  db.close();
});
