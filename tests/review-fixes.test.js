import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { MessageFlags } from 'discord.js';
import { initDatabase, backupDatabase, acquireProcessLock, pruneOldQuests } from '../src/db/database.js';
import { createRepositories, guildStateKey } from '../src/db/repositories.js';
import { createBossManager } from '../src/game/boss.js';
import { spawnBossAndSend, execute as executeAdmin } from '../src/commands/slash/admin.js';
import { buildAquariumView, buildBagView, buildDexView, buildProfileHubView, buildShopView, buildSellPromptView } from '../src/interactions/views.js';
import { castRod } from '../src/game/fishing.js';
import { sellFish, getSellEstimate } from '../src/game/economy.js';
import { isChannelAllowed, isBotOwner } from '../src/interactions/guards.js';
import { startSchedulers } from '../src/schedulers/loops.js';
import { rotateWeatherIfDue, getWeatherState, activateGoldenHour } from '../src/game/weather.js';
import { inspectV2Components } from '../src/ui/v2.js';

test('listAquariumCandidates and buildAquariumView prioritize highest-price fish over newer low-price fish', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  repo.getOrCreateUser('u1');
  const mythicId = repo.addFish('u1', { fishId: 'hai_long_than_thoai', rarity: 'mythic', weight: 200, price: 12000, isGiant: false, locked: true });
  for (let i = 0; i < 30; i += 1) {
    repo.addFish('u1', { fishId: 'ca_ro', rarity: 'common', weight: 0.3, price: 20, isGiant: false, locked: false });
  }

  const candidates = repo.listAquariumCandidates('u1', 25);
  assert.equal(candidates[0].id, mythicId);
  const view = buildAquariumView({ db, repo }, 'u1', 'Minh');
  const addMenu = inspectV2Components(view.components).actionRows.find((row) => row.components[0].custom_id.startsWith('aq:add:'));
  assert.equal(addMenu.components[0].options[0].value, String(mythicId));
  db.close();
});

test('spawnBossAndSend clears activeBoss if channel send fails', async () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const bossManager = createBossManager({ db, repo });

  const res = await spawnBossAndSend({
    bossManager,
    bossId: 'boss_megalodon',
    channel: { id: 'ch_broken', send: async () => { throw new Error('Missing Permissions'); } }
  });
  assert.equal(res.ok, false);
  assert.equal(res.reason, 'send_failed');
  assert.equal(bossManager.getActiveBoss(), null);
  db.close();
});

test('backupDatabase falls back to VACUUM INTO when backupFn is unavailable and startup weather rotates when expired', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cauca-vac-'));
  const db = initDatabase(path.join(tmpDir, 'cauca.db'));
  const repo = createRepositories(db);

  // Fresh DB rotates immediately on startup call
  const rFresh = rotateWeatherIfDue(repo, 1_700_000_000_000, () => 0.1);
  assert.equal(rFresh.changed, true);
  assert.ok(getWeatherState(repo, 1_700_000_000_000).nextChangeAt > 1_700_000_000_000);

  const dest = await backupDatabase(db, path.join(tmpDir, 'backups'), new Date('2026-11-27T04:00:00+07:00'), null);
  assert.ok(fs.existsSync(dest));
  db.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('backupDatabase preserves existing backup on failure and leaves no tmp files', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cauca-bk-fail-'));
  const db = initDatabase(path.join(tmpDir, 'cauca.db'));
  const backupDir = path.join(tmpDir, 'backups');
  fs.mkdirSync(backupDir, { recursive: true });
  const existingPath = path.join(backupDir, 'cauca-2026-11-27.db');
  fs.writeFileSync(existingPath, 'good-backup');

  await assert.rejects(
    () => backupDatabase(db, backupDir, new Date('2026-11-27T04:00:00+07:00'), async () => {
      throw new Error('disk full');
    })
  );

  assert.equal(fs.readFileSync(existingPath, 'utf8'), 'good-backup');
  assert.deepEqual(fs.readdirSync(backupDir), ['cauca-2026-11-27.db']);
  db.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('read-only profile lookup does not create user row and bag page floors decimals', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);

  const missingView = buildProfileHubView({ db, repo }, 'ghost_1', 'Ghost', { interactive: false });
  assert.equal(repo.getUser('ghost_1'), null);
  const missingStats = inspectV2Components(missingView.components);
  assert.ok(missingStats.textContents.join('\n').includes('chưa bắt đầu'));
  assert.equal(missingStats.actionRows.length, 0);

  repo.getOrCreateUser('u1');
  const bagView = buildBagView({ db, repo }, 'u1', 'Minh', 1.5);
  assert.ok(inspectV2Components(bagView.components).textContents.join('\n').includes('Trang 1/1'));
  db.close();
});

test('buildDexView uses idx_user_dex_fish_weight to batch server records', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const idx = db.prepare("SELECT name FROM sqlite_master WHERE type='index' AND name='idx_user_dex_fish_weight'").get();
  assert.ok(idx);

  repo.getOrCreateUser('u1');
  repo.getOrCreateUser('u2');
  repo.recordDexCatch('u1', 'ca_ro', 0.45);
  repo.recordDexCatch('u2', 'ca_ro', 0.62);

  const view = buildDexView({ db, repo }, 'u1', 'Minh', 'ao_lang');
  assert.ok(inspectV2Components(view.components).textContents.join('\n').includes('Kỷ lục server: 0.62kg'));
  db.close();
});

test('castRod with custom cooldowns Map does not pollute defaultCooldowns', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  repo.getOrCreateUser('u_cd');
  const customCooldowns = new Map();
  const t0 = 1_700_000_000_000;

  const first = castRod({ db, repo, userId: 'u_cd', nowMs: t0, rng: () => 0.1, cooldowns: customCooldowns });
  assert.equal(first.ok, true);
  assert.ok(customCooldowns.get('u_cd') > t0);

  const withDefault = castRod({ db, repo, userId: 'u_cd', nowMs: t0 + 100, rng: () => 0.1 });
  assert.equal(withDefault.ok, true);
  db.close();
});

test('per-guild admin isolation: channels, Golden Hour, sell multiplier, bosses, and scheduler', async () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const t0 = 1_700_000_000_000;

  // 1. Channel restrictions isolated per guild
  repo.setJsonState(guildStateKey('guild_A', 'allowed_channels'), ['ch_A']);
  assert.equal(isChannelAllowed(repo, 'ch_A', 'guild_A'), true);
  assert.equal(isChannelAllowed(repo, 'ch_other', 'guild_A'), false);
  assert.equal(isChannelAllowed(repo, 'ch_other', 'guild_B'), true);

  // 2. Golden Hour & sellFish isolated per guild
  activateGoldenHour(repo, 20, t0, 'guild_A');
  assert.equal(getWeatherState(repo, t0 + 1000, 'guild_A').isGoldenHour, true);
  assert.equal(getWeatherState(repo, t0 + 1000, 'guild_B').isGoldenHour, false);

  repo.getOrCreateUser('u_g');
  repo.addFish('u_g', { fishId: 'ca_ro', rarity: 'common', weight: 0.5, price: 100, isGiant: false, locked: false });
  const sellB = sellFish({ db, repo, userId: 'u_g', scope: 'all', guildId: 'guild_B', nowMs: t0 + 1000 });
  assert.equal(sellB.totalCoins, 110); // sunny (+10%) only

  repo.addFish('u_g', { fishId: 'ca_ro', rarity: 'common', weight: 0.5, price: 100, isGiant: false, locked: false });
  const sellA = sellFish({ db, repo, userId: 'u_g', scope: 'all', guildId: 'guild_A', nowMs: t0 + 1000 });
  assert.equal(sellA.totalCoins, 135); // sunny (+10%) + golden (+25%)

  // 3. Simultaneous independent Bosses per guild
  const bossMgr = createBossManager({ db, repo });
  const spawnA = bossMgr.spawnBoss({ bossId: 'boss_megalodon', channelId: 'ch_A', guildId: 'guild_A', nowMs: t0 });
  const spawnB = bossMgr.spawnBoss({ bossId: 'boss_kraken', channelId: 'ch_B', guildId: 'guild_B', nowMs: t0 });
  assert.equal(spawnA.ok, true);
  assert.equal(spawnB.ok, true);
  assert.equal(bossMgr.listActiveBosses().length, 2);

  const hitA = bossMgr.attackBoss({ userId: 'u_g', guildId: 'guild_A', nowMs: t0 + 1000, rng: () => 0.5 });
  assert.equal(hitA.ok, true);
  assert.equal(bossMgr.getActiveBoss('guild_B').hp, bossMgr.getActiveBoss('guild_B').maxHp);

  bossMgr.clearBoss('guild_A');
  bossMgr.clearBoss('guild_B');

  // 4. Scheduler fires auto events only for active guild_A, not inactive guild_B
  repo.setServerState(guildStateKey('guild_A', 'event_channel_id'), 'ev_A');
  repo.setServerState(guildStateKey('guild_B', 'event_channel_id'), 'ev_B');
  repo.setServerState(guildStateKey('guild_A', 'last_activity_at'), String(t0 - 10 * 60_000));
  repo.setServerState(guildStateKey('guild_B', 'last_activity_at'), String(t0 - 5 * 3600_000));
  repo.setServerState(guildStateKey('guild_A', 'golden_hour_until'), '0');

  const goldenGuilds = [];
  const bossGuilds = [];
  const sched = startSchedulers({
    client: null,
    db,
    repo,
    bossManager: bossMgr,
    onGoldenHourStart: async ({ guildId }) => { goldenGuilds.push(guildId); },
    onBossSpawn: async ({ guildId }) => { bossGuilds.push(guildId); },
    onBossTimeout: async () => {},
    autoStartTimers: false
  });
  await sched.tickOnce(t0);
  assert.deepEqual(goldenGuilds, ['guild_A']);
  assert.deepEqual(bossGuilds, ['guild_A']);
  sched.stop();
  db.close();
});

test('v1.1 polish: PID lock, 30-day quest pruning, starter gift, sell estimate, smart shop, and owner guard', async () => {
  // 1. PID lock blocks another running process and cleans up on release
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cauca-lock-'));
  const dbPath = path.join(tmpDir, 'cauca.db');
  const lock = acquireProcessLock(dbPath);
  assert.ok(lock.lockPath && fs.existsSync(lock.lockPath));
  lock.release();
  assert.equal(fs.existsSync(lock.lockPath), false);

  // Parent PID (e.g. npm start in container) does NOT block acquireProcessLock
  fs.writeFileSync(path.join(tmpDir, '.cauca.lock'), String(process.ppid), 'utf8');
  const lockAfterParent = acquireProcessLock(dbPath);
  assert.equal(fs.readFileSync(lockAfterParent.lockPath, 'utf8'), String(process.pid));
  lockAfterParent.release();

  // Live bot child process running index.js blocks acquireProcessLock
  const botChild = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 10000)', 'src/index.js'], { stdio: 'ignore' });
  try {
    fs.writeFileSync(path.join(tmpDir, '.cauca.lock'), String(botChild.pid), 'utf8');
    assert.throws(() => acquireProcessLock(dbPath), /PID/);
  } finally {
    botChild.kill();
  }

  if (process.platform === 'linux') {
    const otherNode = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 10000)'], { stdio: 'ignore' });
    try {
      fs.writeFileSync(path.join(tmpDir, '.cauca.lock'), String(otherNode.pid), 'utf8');
      const lockNonBot = acquireProcessLock(dbPath);
      lockNonBot.release();
    } finally {
      otherNode.kill();
    }
  }

  // Stale PID can be overwritten cleanly
  fs.writeFileSync(path.join(tmpDir, '.cauca.lock'), '99999999', 'utf8');
  const lockAfterStale = acquireProcessLock(dbPath);
  assert.equal(fs.readFileSync(lockAfterStale.lockPath, 'utf8'), String(process.pid));
  lockAfterStale.release();
  fs.rmSync(tmpDir, { recursive: true, force: true });

  // 2. Starter gift (200 xu + 5 bait_worm)
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const starter = repo.getOrCreateUser('newbie_1');
  assert.equal(starter.coins, 200);
  assert.equal(repo.getItemQty('newbie_1', 'bait_worm'), 5);

  // 3. pruneOldQuests deletes >30d and keeps recent
  db.prepare(`
    INSERT INTO user_quests (user_id, quest_date, quest_type, progress, target, reward_coins, reward_xp)
    VALUES ('newbie_1', '2026-10-01', 'catch_any', 0, 15, 350, 80),
           ('newbie_1', '2026-11-25', 'catch_any', 0, 15, 350, 80)
  `).run();
  const pruned = pruneOldQuests(db, 30, new Date('2026-11-28T04:00:00+07:00'));
  assert.equal(pruned, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS cnt FROM user_quests WHERE user_id = ?').get('newbie_1').cnt, 1);

  // 4. getSellEstimate + buildSellPromptView preview
  repo.addFish('newbie_1', { fishId: 'ca_ro', rarity: 'common', weight: 0.5, price: 100, isGiant: false, locked: false });
  repo.addFish('newbie_1', { fishId: 'ca_rong', rarity: 'legendary', weight: 10, price: 2000, isGiant: false, locked: true });
  activateGoldenHour(repo, 20, Date.now(), 'g_est');
  const est = getSellEstimate({ db, repo, userId: 'newbie_1', guildId: 'g_est' });
  assert.equal(est.count, 1);
  assert.equal(est.estimatedCoins, 135); // +10% sunny + 25% golden
  const sellPrompt = buildSellPromptView({ db, repo }, 'newbie_1', 'g_est');
  assert.ok(inspectV2Components(sellPrompt.components).textContents.join('\n').includes('135 xu'));

  // 5. Smart shop marks owned & equipped gear
  repo.addItem('newbie_1', 'rod_fiberglass', 1);
  repo.addItem('newbie_1', 'rod_carbon', 1);
  repo.updateUser('newbie_1', { equipped_rod: 'rod_carbon' });
  const shopView = buildShopView({ db, repo }, 'newbie_1', 'TanThu', 'rod');
  const shopText = inspectV2Components(shopView.components).textContents.join('\n');
  assert.ok(shopText.includes('Đang dùng'));
  assert.ok(shopText.includes('Đã sở hữu'));

  // 6. Bot owner guard + /admin trang-thai & thuong gating
  const owners = new Set(['owner_1']);
  assert.equal(isBotOwner('owner_1', owners), true);
  assert.equal(isBotOwner('stranger_2', owners), false);

  const bossMgr = createBossManager({ db, repo });
  let statusReply = null;
  await executeAdmin(
    { db, repo, bossManager: bossMgr, ownerIds: owners, startedAt: Date.now() - 5000 },
    {
      guildId: 'g1',
      user: { id: 'admin_non_owner' },
      member: { permissions: { has: () => true } },
      client: { guilds: { cache: { size: 2 } } },
      options: { getSubcommand: () => 'trang-thai' },
      reply: async (p) => { statusReply = p; }
    }
  );
  assert.equal(Boolean(statusReply.flags & MessageFlags.IsComponentsV2), true);
  assert.equal(Boolean(statusReply.flags & MessageFlags.Ephemeral), true);
  assert.ok(inspectV2Components(statusReply.components).textContents.join('\n').includes('Trạng Thái'));

  let deniedReply = null;
  await executeAdmin(
    { db, repo, bossManager: bossMgr, ownerIds: owners, startedAt: Date.now() },
    {
      guildId: 'g1',
      user: { id: 'admin_non_owner' },
      member: { permissions: { has: () => true } },
      options: { getSubcommand: () => 'thuong' },
      reply: async (p) => { deniedReply = p; }
    }
  );
  assert.ok(deniedReply.content.includes('Chủ bot'));
  db.close();
});

test('lazy resolveOwners retries empty ownerIds and /admin backup returns valid gzipped SQLite', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cauca-gz-'));
  const db = initDatabase(path.join(tmpDir, 'cauca.db'));
  const repo = createRepositories(db);
  const bossMgr = createBossManager({ db, repo });
  const owners = new Set();
  let resolveCalls = 0;

  const ctx = {
    db,
    repo,
    bossManager: bossMgr,
    ownerIds: owners,
    backupDir: path.join(tmpDir, 'backups'),
    resolveOwners: async () => {
      resolveCalls += 1;
      owners.add('owner_lazy');
    }
  };

  let rewardReply = null;
  await executeAdmin(ctx, {
    guildId: 'g1',
    user: { id: 'owner_lazy' },
    member: { permissions: { has: () => true } },
    options: {
      getSubcommand: () => 'thuong',
      getUser: () => ({ id: 'u_target' }),
      getInteger: () => 500,
      getString: () => 'Test'
    },
    reply: async (p) => { rewardReply = p; }
  });
  assert.equal(resolveCalls, 1);
  assert.ok(rewardReply.content.includes('500 xu'));

  let backupEdited = null;
  await executeAdmin(ctx, {
    guildId: 'g1',
    user: { id: 'owner_lazy' },
    member: { permissions: { has: () => true } },
    options: { getSubcommand: () => 'backup' },
    deferReply: async () => {},
    editReply: async (p) => { backupEdited = p; }
  });
  assert.equal(backupEdited.files.length, 1);
  assert.ok(backupEdited.files[0].name.endsWith('.db.gz'));
  const rawDb = zlib.gunzipSync(backupEdited.files[0].attachment);
  assert.equal(rawDb.subarray(0, 16).toString('utf8'), 'SQLite format 3\0');

  db.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('/admin handles null interaction.channel, renamePet strips mentions, and boss:attack updates before title eval', async () => {
  const { renamePet } = await import('../src/game/pet.js');
  const { handleComponentInteraction } = await import('../src/interactions/router.js');
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const bossMgr = createBossManager({ db, repo });

  // 1. /admin kenh-cau, goi-boss, gio-vang when interaction.channel is null
  let kenhReply = null;
  await executeAdmin(
    { db, repo, bossManager: bossMgr, ownerIds: new Set() },
    {
      guildId: 'g_null',
      channelId: 'ch_null_1',
      channel: null,
      client: { channels: { fetch: async () => null } },
      user: { id: 'mod_1' },
      member: { permissions: { has: () => true } },
      options: {
        getSubcommand: () => 'kenh-cau',
        getString: () => 'them',
        getChannel: () => null
      },
      reply: async (p) => { kenhReply = p; }
    }
  );
  assert.ok(kenhReply.content.includes('<#ch_null_1>'));

  let bossNullReply = null;
  await executeAdmin(
    { db, repo, bossManager: bossMgr, ownerIds: new Set() },
    {
      guildId: 'g_null',
      channelId: 'ch_null_1',
      channel: null,
      client: { channels: { fetch: async () => null } },
      user: { id: 'mod_1' },
      member: { permissions: { has: () => true } },
      options: {
        getSubcommand: () => 'goi-boss',
        getString: () => null
      },
      reply: async (p) => { bossNullReply = p; }
    }
  );
  assert.ok(bossNullReply.content.includes('<#ch_null_1>'));
  assert.equal(bossMgr.getActiveBoss('g_null'), null);

  let goldenNullReply = null;
  await executeAdmin(
    { db, repo, bossManager: bossMgr, ownerIds: new Set() },
    {
      guildId: 'g_null',
      channelId: 'ch_null_1',
      channel: null,
      client: { channels: { fetch: async () => null } },
      user: { id: 'mod_1' },
      member: { permissions: { has: () => true } },
      options: {
        getSubcommand: () => 'gio-vang',
        getInteger: () => 15
      },
      reply: async (p) => { goldenNullReply = p; }
    }
  );
  assert.ok(goldenNullReply.content.includes('15 phút'));

  // 2. renamePet strips @everyone / mention syntax
  repo.getOrCreateUser('u_pet');
  const pId = repo.addPet('u_pet', { speciesId: 'pet_crab_ember' });
  const badRename = renamePet({ db, repo, userId: 'u_pet', petId: pId, nickname: '@<>' });
  assert.equal(badRename.ok, false);
  const safeRename = renamePet({ db, repo, userId: 'u_pet', petId: pId, nickname: '@everyone *Cua*' });
  assert.equal(safeRename.ok, true);
  assert.equal(safeRename.nickname, 'everyone Cua');

  // 3. boss:attack calls interaction.update BEFORE evaluateAndUnlockTitles queries
  repo.getOrCreateUser('u_boss');
  const spawn = bossMgr.spawnBoss({ channelId: 'ch_boss', guildId: 'g_boss' });
  spawn.bossState.hp = 1;
  let updateCalledBeforeTitles = false;
  const origListTitles = repo.listUserTitles;
  let updated = false;
  repo.listUserTitles = (...args) => {
    if (updated) updateCalledBeforeTitles = true;
    return origListTitles(...args);
  };

  await handleComponentInteraction(
    { db, repo, bossManager: bossMgr },
    {
      customId: 'boss:attack:global',
      guildId: 'g_boss',
      channelId: 'ch_boss',
      user: { id: 'u_boss', username: 'Hunter' },
      member: { displayName: 'Hunter' },
      update: async () => { updated = true; },
      followUp: async () => {}
    }
  );
  assert.equal(updated, true);
  assert.equal(updateCalledBeforeTitles, true);

  db.close();
});
