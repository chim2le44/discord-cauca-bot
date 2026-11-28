import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { initDatabase } from '../src/db/database.js';
import { createRepositories, guildStateKey } from '../src/db/repositories.js';
import { createBossManager } from '../src/game/boss.js';
import { AFK_MAX_DURATION_MS, startAfk } from '../src/game/afk.js';
import { AFK_REFRESH_INTERVAL_MS, startSchedulers } from '../src/schedulers/loops.js';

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

test('scheduler skips Discord events when client is not ready, preserves backup, and isolates guild errors', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cauca-sched-'));
  const db = initDatabase(path.join(tmpDir, 'cauca.db'));
  const repo = createRepositories(db);
  const mgr = createBossManager({ db, repo });
  const backupDir = path.join(tmpDir, 'backups');

  const now = Date.parse('2026-11-28T04:05:00+07:00');
  repo.setServerState(guildStateKey('g_fail', 'event_channel_id'), 'ch_fail');
  repo.setServerState(guildStateKey('g_fail', 'last_activity_at'), String(now - 60_000));
  repo.setServerState(guildStateKey('g_ok', 'event_channel_id'), 'ch_ok');
  repo.setServerState(guildStateKey('g_ok', 'last_activity_at'), String(now - 60_000));

  let ready = false;
  let goldenCalls = 0;
  const sched = startSchedulers({
    client: { isReady: () => ready },
    db,
    repo,
    bossManager: mgr,
    backupDir,
    onGoldenHourStart: async ({ guildId }) => {
      goldenCalls += 1;
      if (guildId === 'g_fail') throw new Error('Discord down');
    },
    onBossSpawn: async () => false,
    onBossTimeout: async () => {},
    autoStartTimers: false
  });

  // Offline: skips Golden Hour / Boss, still rotates weather & runs 04:00 backup
  await sched.tickOnce(now);
  assert.equal(goldenCalls, 0);
  assert.ok(repo.getServerState('weather', ''));
  assert.equal(repo.getServerState('last_backup_date', ''), '2026-11-28');

  // Online: guild error in g_fail does not block g_ok; failed onBossSpawn (false) does not burn 5h cooldown
  ready = true;
  await sched.tickOnce(now + 60_000);
  assert.equal(goldenCalls, 2);
  assert.equal(repo.getServerState(guildStateKey('g_ok', 'last_auto_boss_at'), ''), '');

  sched.stop();
  db.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('scheduler refreshes tracked AFK panels every 10m, once at 8h cap, and clears missing messages', async () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const mgr = createBossManager({ db, repo });
  const t0 = 1_700_000_000_000;

  startAfk({ db, repo, userId: 'u_afk1', guildId: 'g1', nowMs: t0 });
  repo.setAfkMessage('u_afk1', { channelId: 'ch1', messageId: 'm1', displayName: 'Minh', lastUpdateAt: t0 });

  startAfk({ db, repo, userId: 'u_gone', guildId: 'g1', nowMs: t0 });
  repo.setAfkMessage('u_gone', { channelId: 'ch1', messageId: 'm_deleted', displayName: 'Lan', lastUpdateAt: t0 });

  const refreshes = [];
  const sched = startSchedulers({
    client: { isReady: () => true },
    db,
    repo,
    bossManager: mgr,
    onAfkPanelRefresh: async ({ session, isCapped }) => {
      refreshes.push({ userId: session.user_id, isCapped });
      if (session.user_id === 'u_gone') return false;
      return true;
    },
    autoStartTimers: false
  });

  // +5m: nothing due
  await sched.tickOnce(t0 + 5 * 60_000);
  assert.equal(refreshes.length, 0);

  // +10m: both fire; u_gone returns false and gets cleared
  await sched.tickOnce(t0 + AFK_REFRESH_INTERVAL_MS);
  assert.deepEqual(refreshes, [
    { userId: 'u_afk1', isCapped: false },
    { userId: 'u_gone', isCapped: false }
  ]);
  assert.equal(repo.getAfkSession('u_gone').message_id, '');
  assert.equal(repo.getAfkSession('u_afk1').last_update_at, t0 + AFK_REFRESH_INTERVAL_MS);

  // At 8h cap: fires final update once, then stops at 8h+10m
  await sched.tickOnce(t0 + AFK_MAX_DURATION_MS + 1000);
  assert.equal(refreshes.length, 3);
  assert.deepEqual(refreshes[2], { userId: 'u_afk1', isCapped: true });

  await sched.tickOnce(t0 + AFK_MAX_DURATION_MS + 15 * 60_000);
  assert.equal(refreshes.length, 3);

  sched.stop();
  db.close();
});

test('scheduler does not overwrite or clear newer AFK message if user navigates mid-refresh', async () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const mgr = createBossManager({ db, repo });
  const t0 = 1_700_000_000_000;

  startAfk({ db, repo, userId: 'u_nav', guildId: 'g1', nowMs: t0 });
  repo.setAfkMessage('u_nav', { channelId: 'ch1', messageId: 'm_old', displayName: 'Minh', lastUpdateAt: t0 });

  startAfk({ db, repo, userId: 'u_reopen', guildId: 'g1', nowMs: t0 });
  repo.setAfkMessage('u_reopen', { channelId: 'ch1', messageId: 'm_old2', displayName: 'Lan', lastUpdateAt: t0 });

  const sched = startSchedulers({
    client: { isReady: () => true },
    db,
    repo,
    bossManager: mgr,
    onAfkPanelRefresh: async ({ session }) => {
      if (session.user_id === 'u_nav') {
        repo.clearAfkMessageIfMatch('u_nav', 'm_old');
        return true;
      }
      if (session.user_id === 'u_reopen') {
        repo.setAfkMessage('u_reopen', { channelId: 'ch2', messageId: 'm_new', displayName: 'Lan', lastUpdateAt: t0 + 1000 });
        return false;
      }
      return true;
    },
    autoStartTimers: false
  });

  await sched.tickOnce(t0 + AFK_REFRESH_INTERVAL_MS);

  assert.equal(repo.getAfkSession('u_nav').message_id, '');
  assert.equal(repo.getAfkSession('u_reopen').message_id, 'm_new');
  assert.equal(repo.getAfkSession('u_reopen').channel_id, 'ch2');

  sched.stop();
  db.close();
});
