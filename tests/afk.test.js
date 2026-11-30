import test from 'node:test';
import assert from 'node:assert/strict';
import { MessageFlags } from 'discord.js';
import { initDatabase } from '../src/db/database.js';
import { createRepositories } from '../src/db/repositories.js';
import { parsePrefixCommand, handlePrefixMessage } from '../src/commands/prefix/index.js';
import { handleComponentInteraction } from '../src/interactions/router.js';
import { buildAfkView, executeCastFlow } from '../src/interactions/views.js';
import { castRod, releaseCastingLock } from '../src/game/fishing.js';
import { AFK_MAX_DURATION_MS, computeAfkRarityWeights, getAfkIntervalMs, getAfkSummary, settleAfk, startAfk } from '../src/game/afk.js';
import { activateGoldenHour } from '../src/game/weather.js';
import { ASSET_NAMES } from '../src/ui/assets.js';
import { inspectV2Components } from '../src/ui/v2.js';

test('getAfkIntervalMs scales with rod tier and speed buff and caps rarity weights at epic', () => {
  assert.equal(getAfkIntervalMs({ tier: 1 }, false), 180_000);
  assert.equal(getAfkIntervalMs({ tier: 9 }, false), 100_000);
  assert.equal(getAfkIntervalMs({ tier: 9 }, true), 85_000);

  const weights = computeAfkRarityWeights(250);
  assert.deepEqual(Object.keys(weights), ['common', 'uncommon', 'rare', 'epic']);
  assert.equal(weights.legendary, undefined);
  assert.equal(weights.mythic, undefined);
});

test('startAfk, getAfkSummary 8h cap, manual cast lock, and minigame lock mutual exclusion', async () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const t0 = 1_700_000_000_000;

  const idleView = buildAfkView({ db, repo }, 'u1', 'Minh', 'g1');
  assert.equal(Boolean(idleView.flags & MessageFlags.IsComponentsV2), true);
  const idleStats = inspectV2Components(idleView.components);
  assert.ok(idleStats.mediaUrls.some((u) => u.includes(ASSET_NAMES.IDLE_GIF)));
  assert.ok(idleStats.customIds.includes('afk:start:u1'));
  assert.ok(idleStats.componentCount <= 40);

  const s1 = startAfk({ db, repo, userId: 'u1', guildId: 'g1', nowMs: t0 });
  assert.equal(s1.ok, true);

  const dup = startAfk({ db, repo, userId: 'u1', guildId: 'g1', nowMs: t0 + 1000 });
  assert.equal(dup.ok, false);
  assert.equal(dup.reason, 'already_active');

  // Manual cast is blocked while AFK is active
  const castBlocked = castRod({ db, repo, userId: 'u1', guildId: 'g1', nowMs: t0 + 5000 });
  assert.equal(castBlocked.ok, false);
  assert.equal(castBlocked.reason, 'afk_active');

  let blockedReply = null;
  await executeCastFlow(
    { db, repo },
    {
      userId: 'u1',
      username: 'Minh',
      guildId: 'g1',
      sendFn: async (p) => { blockedReply = p; }
    }
  );
  assert.equal(blockedReply.flags, MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral);
  assert.ok(inspectV2Components(blockedReply.components).customIds.includes('afk:home:u1'));

  // Summary caps elapsed time at 8h
  const sum = getAfkSummary(repo, 'u1', 'g1', t0 + AFK_MAX_DURATION_MS + 3600_000);
  assert.equal(sum.isActive, true);
  assert.equal(sum.isCapped, true);
  assert.equal(sum.cappedElapsedMs, AFK_MAX_DURATION_MS);
  assert.equal(sum.remainingMs, 0);
  assert.equal(sum.pendingCatches, Math.floor(AFK_MAX_DURATION_MS / 180_000));

  // Reverse mutual exclusion: active minigame lock blocks startAfk
  const cooldowns = new Map();
  let triggeredLock = false;
  try {
    repo.updateUser('u2', { equipped_rod: 'rod_celestial' });
    for (let k = 0; k < 20; k += 1) {
      const c = castRod({ db, repo, userId: 'u2', nowMs: t0 + k * 10_000, rng: () => 0.99999, cooldowns });
      if (c.ok && c.type === 'minigame') {
        triggeredLock = true;
        break;
      }
    }
    assert.equal(triggeredLock, true);
    const blockedStart = startAfk({ db, repo, userId: 'u2', nowMs: t0 + 300_000 });
    assert.equal(blockedStart.ok, false);
    assert.equal(blockedStart.reason, 'busy_minigame');
  } finally {
    releaseCastingLock('u2');
  }

  db.close();
});

test('settleAfk keeps remainder on keepRunning=true, auto-sells overflow, caps at epic, and stops cleanly', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const t0 = 1_700_000_000_000;

  repo.getOrCreateUser('u1', t0);
  repo.updateUser('u1', { bag_capacity: 4 });
  startAfk({ db, repo, userId: 'u1', nowMs: t0 });

  // Under 1 cycle -> keepRunning=true refuses, keepRunning=false stops with 0 fish
  const tooEarly = settleAfk({ db, repo, userId: 'u1', keepRunning: true, nowMs: t0 + 60_000 });
  assert.equal(tooEarly.ok, false);
  assert.equal(tooEarly.reason, 'nothing_to_claim');

  // 2 cycles + 50s remainder -> keepRunning=true preserves the 50s remainder
  let step = 0;
  const detRng = () => {
    step = (step + 1) % 10;
    return step === 0 ? 0.999 : step * 0.095;
  };
  const claimKeep = settleAfk({
    db,
    repo,
    userId: 'u1',
    keepRunning: true,
    nowMs: t0 + 2 * 180_000 + 50_000,
    rng: detRng
  });
  assert.equal(claimKeep.ok, true);
  assert.equal(claimKeep.stopped, false);
  assert.equal(claimKeep.totalCaught, 2);
  assert.equal(claimKeep.storedCount, 2);
  assert.equal(claimKeep.autoSoldCount, 0);
  const keptSession = repo.getAfkSession('u1');
  assert.ok(keptSession);
  assert.equal(keptSession.started_at, t0 + 2 * 180_000);

  // Next 5 cycles: bag has 2/4 occupied -> 2 stored + 3 auto-sold, then stopped
  const claimStop = settleAfk({
    db,
    repo,
    userId: 'u1',
    keepRunning: false,
    nowMs: keptSession.started_at + 5 * 180_000,
    rng: () => 0.999
  });
  assert.equal(claimStop.ok, true);
  assert.equal(claimStop.stopped, true);
  assert.equal(claimStop.totalCaught, 5);
  assert.equal(claimStop.storedCount, 2);
  assert.equal(claimStop.autoSoldCount, 3);
  assert.ok(claimStop.autoSoldCoins > 0);
  assert.ok(claimStop.xpGained > 0);
  assert.equal(repo.getAfkSession('u1'), null);

  // Bag never has legendary or mythic from AFK
  const bag = repo.listBagFish('u1', { limit: 50, offset: 0, inAquarium: 0 });
  assert.equal(bag.length, 4);
  assert.ok(bag.every((f) => ['common', 'uncommon', 'rare', 'epic'].includes(f.rarity)));
  assert.equal(repo.getUser('u1').total_caught, 7);
  assert.ok(repo.listUserDex('u1').length > 0);

  // Stopping before 1st cycle completes cleanly with 0 catches
  startAfk({ db, repo, userId: 'u1', nowMs: t0 + 2_000_000 });
  const earlyStop = settleAfk({ db, repo, userId: 'u1', keepRunning: false, nowMs: t0 + 2_030_000 });
  assert.equal(earlyStop.ok, true);
  assert.equal(earlyStop.stopped, true);
  assert.equal(earlyStop.totalCaught, 0);
  assert.equal(repo.getAfkSession('u1'), null);

  db.close();
});

test('router handles hub:more -> afk, afk:* buttons, and .afk prefix command', async () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  repo.getOrCreateUser('u1');

  assert.deepEqual(parsePrefixCommand('.afk'), { cmd: 'afk', args: [] });

  let prefixReply = null;
  const handled = await handlePrefixMessage(
    { db, repo },
    {
      author: { id: 'u1', username: 'Minh', bot: false },
      member: { displayName: 'Minh' },
      guild: { id: 'g1' },
      guildId: 'g1',
      channelId: 'ch1',
      content: '.afk',
      reply: async (p) => { prefixReply = p; }
    }
  );
  assert.equal(handled, true);
  assert.equal(prefixReply.flags, MessageFlags.IsComponentsV2);
  const prefixStats = inspectV2Components(prefixReply.components);
  assert.ok(prefixStats.textContents.join('\n').includes('Treo Câu AFK'));
  assert.ok(prefixStats.mediaUrls.some((u) => u.includes(ASSET_NAMES.IDLE_GIF)));

  // hub:more -> afk
  let hubEdited = null;
  await handleComponentInteraction(
    { db, repo },
    {
      customId: 'hub:more:u1',
      values: ['afk'],
      user: { id: 'u1', username: 'Minh' },
      channelId: 'ch1',
      update: async (p) => { hubEdited = p; }
    }
  );
  assert.ok(inspectV2Components(hubEdited.components).textContents.join('\n').includes('Treo Câu AFK'));

  // afk:start:u1 -> starts session
  let startEdited = null;
  await handleComponentInteraction(
    { db, repo },
    {
      customId: 'afk:start:u1',
      user: { id: 'u1', username: 'Minh' },
      channelId: 'ch1',
      guildId: 'g1',
      update: async (p) => { startEdited = p; }
    }
  );
  assert.ok(repo.getAfkSession('u1'));
  assert.ok(inspectV2Components(startEdited.components).textContents.join('\n').includes('Đang treo máy'));

  // Rewind started_at by 10 minutes so afk:stop settles real catches via router
  repo.upsertAfkSession('u1', {
    startedAt: Date.now() - 600_000,
    zoneId: 'ao_lang',
    guildId: 'g1'
  });

  let stopEdited = null;
  await handleComponentInteraction(
    { db, repo },
    {
      customId: 'afk:stop:u1',
      user: { id: 'u1', username: 'Minh' },
      channelId: 'ch1',
      guildId: 'g1',
      update: async (p) => { stopEdited = p; }
    }
  );
  assert.equal(repo.getAfkSession('u1'), null);
  assert.ok(inspectV2Components(stopEdited.components).textContents.join('\n').includes('Đã dừng & thu hoạch AFK'));
  assert.ok(repo.getUser('u1').total_caught >= 3);

  db.close();
});

test('getAfkSummary and settleAfk consistently use session guildId for Golden Hour', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const t0 = 1_700_000_000_000;

  repo.getOrCreateUser('u_cross', t0);
  repo.updateUser('u_cross', { bag_capacity: 0 });
  activateGoldenHour(repo, 30, t0, 'guild_B');

  startAfk({ db, repo, userId: 'u_cross', guildId: 'guild_A', nowMs: t0 });
  const summary = getAfkSummary(repo, 'u_cross', 'guild_B', t0 + 180_000);
  assert.equal(summary.weatherState.isGoldenHour, false);
  assert.equal(summary.sellMultiplier, 1.1);

  const settled = settleAfk({
    db,
    repo,
    userId: 'u_cross',
    guildId: 'guild_B',
    keepRunning: false,
    nowMs: t0 + 180_000,
    rng: () => 0.1
  });
  assert.equal(settled.ok, true);
  assert.equal(settled.sellMultiplier, 1.1);

  db.close();
});

test('AFK snapshots intervalMs and totalLuck at start and refreshes only on keepRunning settle', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const t0 = 1_700_000_000_000;

  repo.getOrCreateUser('u_snap', t0);
  startAfk({ db, repo, userId: 'u_snap', guildId: 'g_snap', nowMs: t0 });

  // Upgrade rod, add speed/luck buffs, and start Golden Hour AFTER startAfk
  repo.updateUser('u_snap', { equipped_rod: 'rod_celestial' });
  repo.upsertBuff('u_snap', 'buff_speed', t0 + 3600_000);
  repo.upsertBuff('u_snap', 'buff_luck', t0 + 3600_000);
  activateGoldenHour(repo, 30, t0, 'g_snap');

  const summary = getAfkSummary(repo, 'u_snap', 'g_snap', t0 + 180_000);
  assert.equal(summary.intervalMs, 180_000);
  assert.equal(summary.totalLuck, 0);
  assert.equal(summary.pendingCatches, 1);

  const settled = settleAfk({
    db,
    repo,
    userId: 'u_snap',
    guildId: 'g_snap',
    keepRunning: true,
    nowMs: t0 + 180_000,
    rng: () => 0.1
  });
  assert.equal(settled.totalCaught, 1);

  // Next cycle picks up the upgraded rod + active buffs + Golden Hour
  const nextSummary = getAfkSummary(repo, 'u_snap', 'g_snap', t0 + 270_000);
  assert.equal(nextSummary.intervalMs, 85_000);
  assert.ok(nextSummary.totalLuck > 0);
  assert.equal(nextSummary.pendingCatches, 1);

  db.close();
});

test('AFK panel renders live Discord timestamps, tracks messageId, and detaches on hub navigation', async () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  repo.getOrCreateUser('u_track');

  // Start AFK via router with message.id
  let startPayload = null;
  await handleComponentInteraction(
    { db, repo },
    {
      customId: 'afk:start:u_track',
      user: { id: 'u_track', username: 'Minh' },
      channelId: 'ch_afk',
      guildId: 'g1',
      message: { id: 'msg_afk_1' },
      update: async (p) => { startPayload = p; }
    }
  );
  const desc = inspectV2Components(startPayload.components).textContents.join('\n');
  assert.ok(desc.includes('<t:') && desc.includes(':R>'), 'active AFK card should include Discord live timestamps');
  assert.ok(desc.includes('Tự cập nhật 10p/lần'));

  const tracked = repo.getAfkSession('u_track');
  assert.equal(tracked.channel_id, 'ch_afk');
  assert.equal(tracked.message_id, 'msg_afk_1');
  assert.equal(repo.listActiveAfkPanels().length, 1);

  // settleAfk with keepRunning=true preserves message tracking
  repo.upsertAfkSession('u_track', {
    startedAt: Date.now() - 360_000,
    zoneId: 'ao_lang',
    guildId: 'g1'
  });
  settleAfk({ db, repo, userId: 'u_track', guildId: 'g1', keepRunning: true, rng: () => 0.1 });
  assert.equal(repo.getAfkSession('u_track').message_id, 'msg_afk_1');

  // Navigating away on the same message detaches auto-updates
  await handleComponentInteraction(
    { db, repo },
    {
      customId: 'hub:home:u_track',
      user: { id: 'u_track', username: 'Minh' },
      channelId: 'ch_afk',
      guildId: 'g1',
      message: { id: 'msg_afk_1' },
      update: async () => {}
    }
  );
  assert.equal(repo.getAfkSession('u_track').message_id, '');
  assert.equal(repo.listActiveAfkPanels().length, 0);

  // Slash /afk in CDN mode returns InteractionResponse whose .id === interaction.id; must fetch real message ID
  const { execute: executeAfk } = await import('../src/commands/slash/afk.js');
  await executeAfk(
    { db, repo },
    {
      id: 'inter_afk_999',
      user: { id: 'u_track', username: 'Minh' },
      member: { displayName: 'Minh' },
      channelId: 'ch_afk_slash',
      guildId: 'g1',
      reply: async () => ({ id: 'inter_afk_999' }),
      fetchReply: async () => ({ id: 'real_msg_888' })
    }
  );
  assert.equal(repo.getAfkSession('u_track').message_id, 'real_msg_888');

  db.close();
});

test('getAfkSummary and settleAfk apply active pet sellBonus and giantBonus and accumulate dex count', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const t0 = 1_700_000_000_000;

  repo.getOrCreateUser('u_pet_afk', t0);
  repo.updateUser('u_pet_afk', { bag_capacity: 0 });
  const dragonId = repo.addPet('u_pet_afk', { speciesId: 'pet_dragon_tide', ivHp: 10, ivAtk: 10, ivDef: 10, ivSpd: 10, caughtAt: t0 });
  repo.updateUser('u_pet_afk', { active_pet_id: dragonId });
  repo.setServerState('weather', 'sunny');
  repo.setServerState('weather_next_change_at', String(t0 + 3_600_000));

  startAfk({ db, repo, userId: 'u_pet_afk', guildId: 'g_pet', nowMs: t0 });
  const summary = getAfkSummary(repo, 'u_pet_afk', 'g_pet', t0 + 540_000);
  // sunny sellBonus=0.10 + dragon sellBonus=0.05 => 1.15
  assert.equal(summary.sellMultiplier, 1.15);

  const settled = settleAfk({
    db,
    repo,
    userId: 'u_pet_afk',
    guildId: 'g_pet',
    keepRunning: false,
    nowMs: t0 + 540_000,
    rng: () => 0.1
  });
  assert.equal(settled.ok, true);
  assert.equal(settled.totalCaught, 3);
  assert.equal(settled.sellMultiplier, 1.15);
  const totalDexCount = repo.listUserDex('u_pet_afk').reduce((s, d) => s + d.count, 0);
  assert.equal(totalDexCount, 3);

  // giantBonus lowers threshold from 0.90: rng=0.91 -> r = 0.91^1.35 (~0.8803) triggers giant with pet_kraken_abyss (0.035)
  repo.getOrCreateUser('u_giant_afk', t0);
  const krakenId = repo.addPet('u_giant_afk', { speciesId: 'pet_kraken_abyss', ivHp: 10, ivAtk: 10, ivDef: 10, ivSpd: 10, caughtAt: t0 });
  repo.updateUser('u_giant_afk', { active_pet_id: krakenId });
  startAfk({ db, repo, userId: 'u_giant_afk', guildId: 'g_pet', nowMs: t0 });
  const giantSettled = settleAfk({
    db,
    repo,
    userId: 'u_giant_afk',
    guildId: 'g_pet',
    keepRunning: false,
    nowMs: t0 + 180_000,
    rng: () => 0.91
  });
  assert.equal(giantSettled.bestCatch.isGiant, true);

  db.close();
});
