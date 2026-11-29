import test from 'node:test';
import assert from 'node:assert/strict';
import { MessageFlags, PermissionFlagsBits } from 'discord.js';
import { initDatabase } from '../src/db/database.js';
import { createRepositories, guildStateKey } from '../src/db/repositories.js';
import { parsePrefixCommand, handlePrefixMessage } from '../src/commands/prefix/index.js';
import { handleComponentInteraction } from '../src/interactions/router.js';
import { broadcastRareCatchIfNeeded, executeCastFlow } from '../src/interactions/views.js';
import { inspectV2Components } from '../src/ui/v2.js';
import { createMinigameManager } from '../src/game/minigame.js';
import { castRod } from '../src/game/fishing.js';
import { advanceQuests, getOrGenerateDailyQuests } from '../src/game/quests.js';
import { handleAdminReward } from '../src/commands/slash/admin.js';
import { execute as executeFish } from '../src/commands/slash/fish.js';
import { execute as executeAfk } from '../src/commands/slash/afk.js';
import { execute as executeHoso } from '../src/commands/slash/hoso.js';
import { createBossManager } from '../src/game/boss.js';

test('parsePrefixCommand ignores normal chat starting with dots and recognizes aliases', () => {
  assert.equal(parsePrefixCommand('...'), null);
  assert.equal(parsePrefixCommand('.'), null);
  assert.equal(parsePrefixCommand('.haha'), null);
  assert.equal(parsePrefixCommand('hello .f'), null);
  assert.deepEqual(parsePrefixCommand('.F'), { cmd: 'f', args: [] });
  assert.deepEqual(parsePrefixCommand('.Ban all'), { cmd: 'ban', args: ['all'] });
  assert.deepEqual(parsePrefixCommand('.profile'), { cmd: 'hoso', args: [] });
  assert.deepEqual(parsePrefixCommand('.pet'), { cmd: 'pet', args: [] });
  assert.deepEqual(parsePrefixCommand('.san'), { cmd: 'san', args: [] });
  assert.deepEqual(parsePrefixCommand('.dau 500'), { cmd: 'dau', args: ['500'] });
  assert.equal(parsePrefixCommand('.cuahang'), null);
  assert.equal(parsePrefixCommand('.tui'), null);
  assert.equal(parsePrefixCommand('.beca'), null);
});

test('handleComponentInteraction blocks non-owner ephemerally without mutating owner state', async () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  repo.getOrCreateUser('owner_1');
  let replied = null;
  await handleComponentInteraction(
    { db, repo },
    {
      customId: 'fish:cast:owner_1',
      user: { id: 'stranger_2' },
      channelId: 'ch1',
      reply: async (payload) => { replied = payload; }
    }
  );
  assert.equal(replied.flags, MessageFlags.Ephemeral);
  assert.equal(repo.getUser('owner_1').total_caught, 0);
  db.close();
});

test('handleAdminReward clamps negative delta to 0 and writes admin_logs', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  repo.getOrCreateUser('u1');
  repo.updateUser('u1', { coins: 100 });
  const res = handleAdminReward({ db, repo, adminId: 'admin_1', targetUserId: 'u1', amount: -500, reason: 'phạt' });
  assert.equal(res.newBalance, 0);
  const logs = db.prepare('SELECT * FROM admin_logs WHERE target_id = ?').all('u1');
  assert.equal(logs.length, 1);
  assert.equal(logs[0].action, 'reward_coins');
  db.close();
});

test('handlePrefixMessage silently ignores unknown dot-messages without replying', async () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  let called = false;
  const handled = await handlePrefixMessage(
    { db, repo },
    { author: { bot: false }, guild: { id: 'g1' }, content: '...', reply: async () => { called = true; } }
  );
  assert.equal(handled, false);
  assert.equal(called, false);
  db.close();
});

test('hub:more select menu routes to zone, dex, and top in-place with attachment cleanup', async () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  repo.getOrCreateUser('u1');

  for (const choice of ['zone', 'dex', 'top']) {
    let updated = null;
    await handleComponentInteraction(
      { db, repo },
      {
        customId: 'hub:more:u1',
        user: { id: 'u1', username: 'Minh' },
        channelId: 'ch1',
        values: [choice],
        update: async (payload) => { updated = payload; }
      }
    );
    assert.ok(updated && Boolean(updated.flags & MessageFlags.IsComponentsV2));
    assert.deepEqual(updated.attachments, []);
    assert.ok(updated.components.length >= 1);
  }

  let questUpdated = null;
  await handleComponentInteraction(
    { db, repo },
    {
      customId: 'hub:quest:u1',
      user: { id: 'u1', username: 'Minh' },
      channelId: 'ch1',
      update: async (payload) => { questUpdated = payload; }
    }
  );
  assert.ok(questUpdated && Boolean(questUpdated.flags & MessageFlags.IsComponentsV2));
  assert.ok(inspectV2Components(questUpdated.components).textContents.join('\n').includes('Nhiệm Vụ'));
  db.close();
});

test('executeCastFlow releases castingLocks and cancels minigame when send fails', async () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const minigameManager = createMinigameManager();
  repo.getOrCreateUser('u_lock');

  const origRandom = Math.random;
  Math.random = () => 0.95; // triggers epic minigame
  try {
    await assert.rejects(() =>
      executeCastFlow(
        { db, repo, minigameManager },
        {
          userId: 'u_lock',
          username: 'Minh',
          sendFn: async () => {},
          updateFn: async () => { throw new Error('Unknown interaction'); }
        }
      )
    );
  } finally {
    Math.random = origRandom;
  }

  assert.equal(minigameManager.hasActiveSession('u_lock'), false);
  const nextCast = castRod({ db, repo, userId: 'u_lock', nowMs: Date.now() + 10_000, rng: () => 0.1 });
  assert.equal(nextCast.ok, true);
  db.close();
});

test('E2E minigame win via router uses single-hop update in CDN mode and updates fish and quests', async () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const minigameManager = createMinigameManager();
  repo.getOrCreateUser('u_e2e');

  const origRandom = Math.random;
  Math.random = () => 0.95; // epic -> 3 steps; Math.floor(0.95*3) = 2 -> 'right'
  try {
    await executeCastFlow(
      { db, repo, minigameManager },
      {
        userId: 'u_e2e',
        username: 'Minh',
        sendFn: async () => {},
        updateFn: async () => ({ id: 'msg_1' })
      }
    );
  } finally {
    Math.random = origRandom;
  }

  assert.equal(minigameManager.hasActiveSession('u_e2e'), true);
  let updates = 0;
  let deferred = 0;
  let lastUpdated = null;

  for (let i = 0; i < 3; i += 1) {
    await handleComponentInteraction(
      { db, repo, minigameManager },
      {
        customId: 'mg:right:u_e2e',
        user: { id: 'u_e2e', username: 'Minh' },
        channelId: 'ch1',
        update: async (payload) => { updates += 1; lastUpdated = payload; },
        deferUpdate: async () => { deferred += 1; },
        editReply: async () => {}
      }
    );
  }

  assert.equal(updates, 3);
  assert.equal(deferred, 0);
  assert.equal(lastUpdated.files.length, 0);
  assert.equal(Boolean(lastUpdated.flags & MessageFlags.IsComponentsV2), true);
  assert.equal('embeds' in lastUpdated && lastUpdated.embeds !== undefined, false);
  const mgUrls = inspectV2Components(lastUpdated.components).mediaUrls;
  assert.ok(mgUrls.some((u) => u.startsWith('https://')));
  assert.equal(repo.countBagFish('u_e2e', 0), 1);
  assert.equal(minigameManager.hasActiveSession('u_e2e'), false);
  db.close();
});

test('shop:buy and quest:claim unlock titles immediately', async () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  repo.getOrCreateUser('u_title');
  repo.updateUser('u_title', { coins: 100_000 });

  await handleComponentInteraction(
    { db, repo },
    {
      customId: 'shop:buy:rod:u_title',
      user: { id: 'u_title', username: 'Minh' },
      channelId: 'ch1',
      values: ['item:rod_poseidon:1'],
      update: async () => {},
      followUp: async () => {}
    }
  );
  assert.ok(repo.listUserTitles('u_title').some((t) => t.title_id === 'title_poseidon'));

  const now = new Date();
  getOrGenerateDailyQuests(db, repo, 'u_title', now);
  advanceQuests(db, 'u_title', { type: 'sell', amount: 100_000 }, now);
  advanceQuests(db, 'u_title', { type: 'catch', rarity: 'rare', amount: 100 }, now);
  advanceQuests(db, 'u_title', { type: 'chest', amount: 10 }, now);
  advanceQuests(db, 'u_title', { type: 'aquarium', amount: 10 }, now);
  repo.updateUser('u_title', { total_earned: 9900 });

  let followMsg = '';
  await handleComponentInteraction(
    { db, repo },
    {
      customId: 'quest:claim:u_title',
      user: { id: 'u_title', username: 'Minh' },
      channelId: 'ch1',
      update: async () => {},
      followUp: async (p) => { followMsg = p.content; }
    }
  );
  assert.ok(followMsg.includes('Lên cấp'));
  assert.ok(repo.listUserTitles('u_title').some((t) => t.title_id === 'title_rich_10k'));
  db.close();
});

test('slash commands reply directly without defer in CDN mode, defer in local mode, and reject stale boss clicks', async () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const bossManager = createBossManager({ db, repo });
  const ctx = { db, repo, bossManager };

  for (const [name, fn] of [['fish', executeFish], ['afk', executeAfk], ['hoso', executeHoso]]) {
    let deferred = 0;
    let replied = null;
    await fn(ctx, {
      user: { id: `u_${name}`, username: 'Minh' },
      member: { displayName: 'Minh' },
      guildId: 'g1',
      options: { getUser: () => null },
      deferReply: async () => { deferred += 1; },
      reply: async (p) => { replied = p; }
    });
    assert.equal(deferred, 0, `${name} should reply directly in CDN mode`);
    assert.equal(replied.files.length, 0);
    const imgUrl = replied.embeds
      ? (replied.embeds[0].data.image?.url || replied.embeds[0].data.thumbnail?.url)
      : inspectV2Components(replied.components).mediaUrls[0];
    assert.ok(imgUrl?.startsWith('https://'), `${name} should use CDN image URL`);
  }

  const prevAssetEnv = process.env.ASSET_BASE_URL;
  process.env.ASSET_BASE_URL = 'local';
  try {
    let localDeferred = 0;
    let localEdited = null;
    await executeFish(ctx, {
      user: { id: 'u_local', username: 'Minh' },
      member: { displayName: 'Minh' },
      guildId: 'g1',
      deferReply: async () => { localDeferred += 1; },
      editReply: async (p) => { localEdited = p; }
    });
    assert.equal(localDeferred, 1);
    assert.equal(localEdited.files.length, 1);
    assert.equal(Boolean(localEdited.flags & MessageFlags.IsComponentsV2), true);
    assert.ok(inspectV2Components(localEdited.components).mediaUrls.some((u) => u.startsWith('attachment://')));
  } finally {
    if (prevAssetEnv === undefined) delete process.env.ASSET_BASE_URL;
    else process.env.ASSET_BASE_URL = prevAssetEnv;
  }

  let botDeferred = 0;
  let botReply = null;
  await executeHoso(ctx, {
    user: { id: 'u_self', username: 'Minh' },
    options: { getUser: () => ({ id: 'bot_1', bot: true }) },
    deferReply: async () => { botDeferred += 1; },
    reply: async (p) => { botReply = p; }
  });
  assert.equal(botDeferred, 0);
  assert.equal(botReply.flags, MessageFlags.Ephemeral);

  const spawn = bossManager.spawnBoss({ bossId: 'boss_megalodon', channelId: 'ch1', guildId: 'g1' });
  spawn.bossState.messageId = 'new_msg';
  let staleReply = null;
  await handleComponentInteraction(ctx, {
    customId: 'boss:attack:global',
    user: { id: 'u_attacker', username: 'Minh' },
    channelId: 'ch1',
    guildId: 'g1',
    message: { id: 'old_msg' },
    reply: async (p) => { staleReply = p; }
  });
  assert.equal(staleReply.flags, MessageFlags.Ephemeral);
  assert.ok(staleReply.content.includes('kết thúc'));
  assert.equal(bossManager.getActiveBoss('g1').hp, spawn.bossState.maxHp);

  db.close();
});

test('handlePrefixMessage stays completely silent in disallowed channels, threads, and when UseApplicationCommands is denied', async () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  repo.setJsonState(guildStateKey('g1', 'allowed_channels'), ['fish_ch']);

  let replied = 0;
  // 1. Wrong channel (or thread whose channelId != fish_ch)
  const blockedByList = await handlePrefixMessage(
    { db, repo },
    {
      author: { id: 'u_silent', bot: false },
      guild: { id: 'g1' },
      guildId: 'g1',
      channelId: 'thread_or_general',
      content: '.f',
      reply: async () => { replied += 1; }
    }
  );
  assert.equal(blockedByList, true);
  assert.equal(replied, 0);
  assert.equal(repo.getUser('u_silent'), null);

  // 2. Open DB list in g2, but Discord channel denies UseApplicationCommands
  const blockedByPerm = await handlePrefixMessage(
    { db, repo },
    {
      author: { id: 'u_silent', bot: false },
      member: { id: 'u_silent' },
      guild: { id: 'g2' },
      guildId: 'g2',
      channelId: 'general_g2',
      channel: {
        permissionsFor: () => ({ has: (flag) => flag !== PermissionFlagsBits.UseApplicationCommands })
      },
      content: '.hoso',
      reply: async () => { replied += 1; }
    }
  );
  assert.equal(blockedByPerm, true);
  assert.equal(replied, 0);
  assert.equal(repo.getUser('u_silent'), null);

  db.close();
});

test('boss:attack router reports petAssist in both throttled reply and killing-blow followUp', async () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const bossManager = createBossManager({ db, repo });
  repo.getOrCreateUser('u_boss');
  const petId = repo.addPet('u_boss', { speciesId: 'pet_crab_ember' });
  repo.updatePet('u_boss', petId, { nickname: 'Cua Chiến' });
  repo.updateUser('u_boss', { active_pet_id: petId });

  const spawn = bossManager.spawnBoss({ bossId: 'boss_megalodon', channelId: 'ch1', guildId: 'g1' });
  spawn.bossState.messageId = 'boss_msg_1';
  spawn.bossState.lastEditAt = Date.now(); // force throttled ephemeral reply branch

  let hitReply = null;
  await handleComponentInteraction(
    { db, repo, bossManager },
    {
      customId: 'boss:attack:global',
      user: { id: 'u_boss', username: 'Minh' },
      channelId: 'ch1',
      guildId: 'g1',
      message: { id: 'boss_msg_1' },
      reply: async (p) => { hitReply = p; }
    }
  );
  assert.equal(hitReply.flags, MessageFlags.Ephemeral);
  assert.ok(hitReply.content.includes('Cua Chiến'));
  assert.ok(hitReply.content.includes('phụ công'));

  // Force cooldown clear & non-throttled update branch
  spawn.bossState.cooldowns.delete('u_boss');
  spawn.bossState.lastEditAt = 0;
  let editUpdate = null;
  await handleComponentInteraction(
    { db, repo, bossManager },
    {
      customId: 'boss:attack:global',
      user: { id: 'u_boss', username: 'Minh' },
      channelId: 'ch1',
      guildId: 'g1',
      message: { id: 'boss_msg_1', edit: async () => {} },
      update: async (p) => { editUpdate = p; }
    }
  );
  assert.equal(Boolean(editUpdate.flags & MessageFlags.IsComponentsV2), true);
  assert.equal('content' in editUpdate && editUpdate.content !== undefined, false);
  assert.equal('embeds' in editUpdate && editUpdate.embeds !== undefined, false);
  assert.equal(inspectV2Components(editUpdate.components).actionRows[0].components[0].disabled, false);

  // Force cooldown clear & 1 HP for killing blow followUp branch
  spawn.bossState.cooldowns.delete('u_boss');
  spawn.bossState.hp = 1;
  let killUpdate = null;
  let killFollowUp = null;
  await handleComponentInteraction(
    { db, repo, bossManager },
    {
      customId: 'boss:attack:global',
      user: { id: 'u_boss', username: 'Minh' },
      channelId: 'ch1',
      guildId: 'g1',
      message: { id: 'boss_msg_1' },
      update: async (p) => { killUpdate = p; return p; },
      followUp: async (p) => { killFollowUp = p; }
    }
  );
  assert.equal(Boolean(killUpdate.flags & MessageFlags.IsComponentsV2), true);
  assert.equal('content' in killUpdate && killUpdate.content !== undefined, false);
  assert.equal('embeds' in killUpdate && killUpdate.embeds !== undefined, false);
  assert.equal(inspectV2Components(killUpdate.components).actionRows[0].components[0].disabled, true);
  assert.equal(killFollowUp.flags, MessageFlags.Ephemeral);
  assert.ok(killFollowUp.content.includes('Cua Chiến'));
  assert.ok(killFollowUp.content.includes('phụ công'));
  db.close();
});

test('sell:all, block alerts, and rare catch spotlight emit valid Components V2 payloads', async () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  repo.getOrCreateUser('u_sell');
  repo.addFish('u_sell', { fishId: 'ca_ro', rarity: 'common', weight: 0.4, price: 30, isGiant: false, locked: false });

  let soldPayload = null;
  await handleComponentInteraction(
    { db, repo },
    {
      customId: 'sell:all:u_sell',
      user: { id: 'u_sell', username: 'Minh' },
      channelId: 'ch1',
      update: async (p) => { soldPayload = p; }
    }
  );
  assert.equal(Boolean(soldPayload.flags & MessageFlags.IsComponentsV2), true);
  assert.equal('content' in soldPayload && soldPayload.content !== undefined, false);
  assert.equal('embeds' in soldPayload && soldPayload.embeds !== undefined, false);
  assert.ok(inspectV2Components(soldPayload.components).textContents.join('\n').includes('33 xu'));

  // bag_full block card
  repo.updateUser('u_sell', { bag_capacity: 1 });
  repo.addFish('u_sell', { fishId: 'ca_ro', rarity: 'common', weight: 0.4, price: 30, isGiant: false, locked: false });
  let bagFullPayload = null;
  await executeCastFlow(
    { db, repo },
    {
      userId: 'u_sell',
      username: 'Minh',
      sendFn: async (p) => { bagFullPayload = p; }
    }
  );
  assert.equal(bagFullPayload.flags, MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral);
  assert.equal('content' in bagFullPayload && bagFullPayload.content !== undefined, false);

  // rare catch spotlight only sends for legendary/mythic
  const { FISH_MAP } = await import('../src/data/fish.js');
  const sentSpots = [];
  const ch = { send: async (p) => { sentSpots.push(p); } };
  await broadcastRareCatchIfNeeded(ch, 'Minh', { caught: true, fish: FISH_MAP.ca_ro, fishRow: { weight: 0.4, price: 20, is_giant: 0 } }, 'Ao Làng');
  assert.equal(sentSpots.length, 0);
  await broadcastRareCatchIfNeeded(ch, 'Minh', { caught: true, fish: FISH_MAP.ca_koi_hoang_kim, fishRow: { weight: 7.5, price: 620, is_giant: 1 } }, 'Ao Làng');
  assert.equal(sentSpots.length, 1);
  assert.equal(sentSpots[0].flags, MessageFlags.IsComponentsV2);
  assert.ok(inspectV2Components(sentSpots[0].components).textContents.join('\n').includes('Cá Koi Hoàng Kim'));

  db.close();
});
