import test from 'node:test';
import assert from 'node:assert/strict';
import { initDatabase } from '../src/db/database.js';
import { createRepositories } from '../src/db/repositories.js';
import { claimDaily, getOrGenerateDailyQuests, advanceQuests, claimCompletedQuests } from '../src/game/quests.js';
import { evaluateAndUnlockTitles, equipTitle } from '../src/game/titles.js';
import { getLeaderboard } from '../src/game/leaderboard.js';

test('daily streak follows Asia/Ho_Chi_Minh dates and prevents double claim', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  repo.getOrCreateUser('u1');
  const day1 = new Date('2026-11-27T16:30:00Z'); // 23:30 VN on 2026-11-27
  const r1 = claimDaily({ db, repo, userId: 'u1', now: day1 });
  assert.equal(r1.ok, true);
  assert.equal(r1.streak, 1);

  const sameDay = new Date('2026-11-27T16:45:00Z'); // 23:45 VN same day
  assert.equal(claimDaily({ db, repo, userId: 'u1', now: sameDay }).ok, false);

  const day2 = new Date('2026-11-27T17:05:00Z'); // 00:05 VN on 2026-11-28
  const r2 = claimDaily({ db, repo, userId: 'u1', now: day2 });
  assert.equal(r2.ok, true);
  assert.equal(r2.streak, 2);
  db.close();
});

test('daily quests generate 3 unique types, track progress, and claim once atomically', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  repo.getOrCreateUser('u1');
  const now = new Date('2026-11-27T10:00:00+07:00');
  const quests = getOrGenerateDailyQuests(db, repo, 'u1', now);
  assert.equal(quests.length, 3);
  assert.equal(new Set(quests.map((q) => q.quest_type)).size, 3);

  advanceQuests(db, 'u1', { type: 'catch', rarity: 'rare', zoneId: 'ao_lang', amount: 100 }, now);
  advanceQuests(db, 'u1', { type: 'sell', amount: 100_000 }, now);
  advanceQuests(db, 'u1', { type: 'chest', amount: 10 }, now);
  advanceQuests(db, 'u1', { type: 'aquarium', amount: 10 }, now);

  const firstClaim = claimCompletedQuests(db, 'u1', now);
  assert.equal(firstClaim.claimedCount, 3);
  const secondClaim = claimCompletedQuests(db, 'u1', now);
  assert.equal(secondClaim.claimedCount, 0);
  db.close();
});

test('titles unlock and leaderboard ranks across 4 tabs', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  repo.getOrCreateUser('u1');
  repo.updateUser('u1', { total_caught: 1, coins: 500, heaviest_catch_kg: 12.5, heaviest_catch_fish_id: 'ca_loc' });
  const unlocked = evaluateAndUnlockTitles(db, repo, 'u1');
  assert.ok(unlocked.length >= 1);
  assert.equal(equipTitle(repo, 'u1', unlocked[0].id).ok, true);

  for (const m of ['coins', 'level', 'total_caught', 'heaviest_catch']) {
    const rows = getLeaderboard(db, m, 10);
    assert.equal(rows[0].user_id, 'u1');
  }

  // Fishing-only user must not pollute arena_stats or arena_elo leaderboard
  assert.equal(repo.getArenaStats('u1'), null);
  repo.getOrCreateUser('u_pve_only');
  repo.updateArenaStats('u_pve_only', { daily_hunts: 2 }); // 0 PvP matches
  repo.getOrCreateUser('u_fighter');
  repo.updateArenaStats('u_fighter', { elo: 984, pvp_losses: 1 });
  const eloBoard = getLeaderboard(db, 'arena_elo', 10);
  assert.deepEqual(eloBoard.map((r) => r.user_id), ['u_fighter']);
  db.close();
});
