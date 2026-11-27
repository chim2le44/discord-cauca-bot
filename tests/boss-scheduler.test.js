import test from 'node:test';
import assert from 'node:assert/strict';
import { initDatabase } from '../src/db/database.js';
import { createRepositories } from '../src/db/repositories.js';
import { createBossManager } from '../src/game/boss.js';
import { startSchedulers } from '../src/schedulers/loops.js';

test('boss attack enforces 4s cooldown, prevents double-kill payout, and grants top rewards', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  repo.getOrCreateUser('u1');
  repo.getOrCreateUser('u2');
  const mgr = createBossManager({ db, repo });

  const spawn = mgr.spawnBoss({ bossId: 'boss_megalodon', channelId: 'c1', nowMs: 1_000_000 });
  assert.equal(spawn.ok, true);
  assert.equal(mgr.spawnBoss({ bossId: 'boss_kraken', channelId: 'c1', nowMs: 1_000_100 }).ok, false);

  const hit1 = mgr.attackBoss({ userId: 'u1', nowMs: 1_001_000, rng: () => 0.5 });
  assert.equal(hit1.ok, true);
  assert.equal(mgr.attackBoss({ userId: 'u1', nowMs: 1_002_000 }).ok, false); // cooldown

  // Force defeat
  mgr.getActiveBoss().hp = 1;
  const kill = mgr.attackBoss({ userId: 'u2', nowMs: 1_006_000, rng: () => 0.1 });
  assert.equal(kill.ok, true);
  assert.equal(kill.defeated, true);
  assert.ok(kill.payouts.length === 2);
  assert.equal(mgr.getActiveBoss(), null);
  assert.equal(mgr.attackBoss({ userId: 'u1', nowMs: 1_007_000 }).ok, false);
  db.close();
});

test('scheduler gates auto Golden Hour and Boss on event_channel_id and 2h activity', async () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const mgr = createBossManager({ db, repo });
  let spawned = 0;
  let golden = 0;
  const sched = startSchedulers({
    client: null, db, repo, bossManager: mgr,
    onGoldenHourStart: async () => { golden += 1; },
    onBossSpawn: async () => { spawned += 1; },
    onBossTimeout: async () => {},
    autoStartTimers: false
  });
  const now = 1_700_000_000_000;
  await sched.tickOnce(now); // no event channel, no activity
  assert.equal(spawned, 0);
  assert.equal(golden, 0);

  repo.setServerState('event_channel_id', 'ch_event');
  repo.setServerState('last_activity_at', String(now - 30 * 60_000));
  repo.setServerState('last_auto_golden_at', String(now - 5 * 3600_000));
  repo.setServerState('last_auto_boss_at', String(now - 7 * 3600_000));
  await sched.tickOnce(now);
  assert.equal(golden, 1);
  assert.equal(spawned, 1);
  sched.stop();
  db.close();
});
