import test from 'node:test';
import assert from 'node:assert/strict';
import { MessageFlags, PermissionFlagsBits } from 'discord.js';
import { initDatabase } from '../src/db/database.js';
import { createRepositories, guildStateKey } from '../src/db/repositories.js';
import { createMinigameManager } from '../src/game/minigame.js';
import { createBossManager } from '../src/game/boss.js';
import { createHuntManager } from '../src/game/hunt.js';
import { createArenaManager } from '../src/game/arena.js';
import { handleComponentInteraction } from '../src/interactions/router.js';
import { handlePrefixMessage } from '../src/commands/prefix/index.js';
import { execute as executePet } from '../src/commands/slash/pet.js';
import { execute as executeDau } from '../src/commands/slash/dau.js';
import { executeHuntStartFlow, executePveStartFlow } from '../src/interactions/petViews.js';
import { inspectV2Components } from '../src/ui/v2.js';

function createTestCtx() {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const minigameManager = createMinigameManager();
  const bossManager = createBossManager({ db, repo });
  const huntManager = createHuntManager({ db, repo });
  const arenaManager = createArenaManager({ db, repo });
  const isUserBusy = (uid) =>
    minigameManager.hasActiveSession(uid) || huntManager.hasActiveHunt(uid) || arenaManager.hasActiveParticipant(uid);
  return { db, repo, minigameManager, bossManager, huntManager, arenaManager, isUserBusy };
}

test('/pet, .pet, /dau, and .dau commands work and enforce channel + owner rules', async () => {
  const ctx = createTestCtx();
  ctx.repo.getOrCreateUser('u1');
  ctx.repo.updateUser('u1', { coins: 10000 });
  const p1 = ctx.repo.addPet('u1', { speciesId: 'pet_turtle_moss' });
  ctx.repo.updateUser('u1', { active_pet_id: p1 });

  ctx.repo.getOrCreateUser('u2');
  ctx.repo.updateUser('u2', { coins: 10000 });
  const p2 = ctx.repo.addPet('u2', { speciesId: 'pet_crab_ember' });
  ctx.repo.updateUser('u2', { active_pet_id: p2 });

  let slashReply = null;
  await executePet(ctx, {
    user: { id: 'u1', username: 'Minh' },
    member: { displayName: 'Minh' },
    guildId: 'g1',
    reply: async (p) => { slashReply = p; }
  });
  assert.equal(Boolean(slashReply.flags & MessageFlags.IsComponentsV2), true);
  assert.ok(inspectV2Components(slashReply.components).textContents.join('\n').includes('Trung Tâm Pet'));

  let prefixReply = null;
  const handledPet = await handlePrefixMessage(ctx, {
    author: { id: 'u1', username: 'Minh', bot: false },
    member: { displayName: 'Minh' },
    guild: { id: 'g1' },
    guildId: 'g1',
    channelId: 'ch1',
    content: '.pet',
    reply: async (p) => { prefixReply = p; }
  });
  assert.equal(handledPet, true);
  assert.equal(Boolean(prefixReply.flags & MessageFlags.IsComponentsV2), true);
  assert.ok(inspectV2Components(prefixReply.components).textContents.join('\n').includes('Trung Tâm Pet'));

  // Non-owner blocked on pet:* and hunt:*
  let blockReply = null;
  await handleComponentInteraction(ctx, {
    customId: 'pet:team:0:u1',
    user: { id: 'u2', username: 'Lan' },
    channelId: 'ch1',
    guildId: 'g1',
    reply: async (p) => { blockReply = p; }
  });
  assert.equal(blockReply.flags, MessageFlags.Ephemeral);

  // /dau sends invite
  let dauReply = null;
  await executeDau(ctx, {
    user: { id: 'u1', username: 'Minh' },
    member: { displayName: 'Minh' },
    guildId: 'g1',
    channelId: 'ch1',
    channel: {},
    options: {
      getUser: () => ({ id: 'u2', username: 'Lan', bot: false }),
      getInteger: () => 5000
    },
    reply: async (p) => { dauReply = p; return { id: 'inv_msg_1', edit: async () => {} }; }
  });
  assert.equal(Boolean(dauReply.flags & MessageFlags.IsComponentsV2), true);
  assert.equal('content' in dauReply && dauReply.content !== undefined, false);
  const dauText = inspectV2Components(dauReply.components).textContents.join('\n');
  assert.ok(dauText.includes('Thách Đấu 1v1'));
  assert.ok(dauText.includes('<@u2>'));
  assert.equal(ctx.arenaManager.hasActiveParticipant('u1'), true);

  // .san blocked when channel restricted or missing UseApplicationCommands
  ctx.repo.setJsonState(guildStateKey('g1', 'allowed_channels'), ['fish_ch']);
  let sanReply = null;
  await handlePrefixMessage(ctx, {
    author: { id: 'u1', username: 'Minh', bot: false },
    member: { displayName: 'Minh' },
    guild: { id: 'g1' },
    guildId: 'g1',
    channelId: 'other_ch',
    content: '.san',
    reply: async (p) => { sanReply = p; }
  });
  assert.equal(sanReply, null);

  let permReply = null;
  await handlePrefixMessage(ctx, {
    author: { id: 'u1', username: 'Minh', bot: false },
    member: { displayName: 'Minh' },
    guild: { id: 'g1' },
    guildId: 'g1',
    channelId: 'fish_ch',
    channel: { permissionsFor: () => ({ has: (flag) => flag !== PermissionFlagsBits.UseApplicationCommands }) },
    content: '.san',
    reply: async (p) => { permReply = p; }
  });
  assert.equal(permReply, null);

  ctx.db.close();
});

test('PvP router locks first action ephemerally, edits battle board once on round resolve, and updates quests/titles', async () => {
  const ctx = createTestCtx();
  const now = new Date('2026-11-28T16:00:00+07:00');
  ctx.repo.getOrCreateUser('u1', now.getTime());
  ctx.repo.getOrCreateUser('u2', now.getTime());
  const p1 = ctx.repo.addPet('u1', { speciesId: 'pet_dragon_tide', caughtAt: now.getTime() });
  const p2 = ctx.repo.addPet('u2', { speciesId: 'pet_crab_ember', caughtAt: now.getTime() });
  ctx.repo.updateUser('u1', { active_pet_id: p1, coins: 10000 });
  ctx.repo.updateUser('u2', { active_pet_id: p2, coins: 10000 });

  ctx.db.prepare("INSERT INTO user_quests (user_id, quest_date, quest_type, progress, target, reward_coins, reward_xp) VALUES ('u1', ?, 'win_arena', 0, 1, 550, 120)")
    .run(new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()));

  const inv = ctx.arenaManager.createPvpInvite({
    challengerId: 'u1', challengerName: 'Minh',
    opponentId: 'u2', opponentName: 'Lan',
    bet: 0, channelId: 'ch1', guildId: 'g1'
  }).invite;

  let acceptEdit = null;
  await handleComponentInteraction(ctx, {
    customId: `arena:accept:${inv.id}:global`,
    user: { id: 'u2', username: 'Lan' },
    channelId: 'ch1',
    guildId: 'g1',
    message: { id: 'msg_1', edit: async () => {} },
    update: async (p) => { acceptEdit = p; return { id: 'msg_1', edit: async () => {} }; }
  });
  assert.equal(Boolean(acceptEdit.flags & MessageFlags.IsComponentsV2), true);
  assert.ok(inspectV2Components(acceptEdit.components).textContents.join('\n').includes('Hiệp 1'));

  const matchId = inspectV2Components(acceptEdit.components).actionRows[0].components[0].custom_id.split(':')[2];

  // Stranger rejected ephemerally
  let strangerReply = null;
  await handleComponentInteraction(ctx, {
    customId: `arena:act:${matchId}:basic:global`,
    user: { id: 'stranger', username: 'X' },
    channelId: 'ch1',
    guildId: 'g1',
    reply: async (p) => { strangerReply = p; }
  });
  assert.equal(strangerReply.flags, MessageFlags.Ephemeral);

  // First player picks -> ephemeral lock, no update
  let firstReply = null;
  let firstUpdated = false;
  await handleComponentInteraction(ctx, {
    customId: `arena:act:${matchId}:basic:global`,
    user: { id: 'u1', username: 'Minh' },
    channelId: 'ch1',
    guildId: 'g1',
    reply: async (p) => { firstReply = p; },
    update: async () => { firstUpdated = true; }
  });
  assert.equal(firstReply.flags, MessageFlags.Ephemeral);
  assert.ok(firstReply.content.includes('Đã khóa chiêu'));
  assert.equal(firstUpdated, false);

  // Second player picks -> board updated once
  let roundUpdate = null;
  await handleComponentInteraction(ctx, {
    customId: `arena:act:${matchId}:basic:global`,
    user: { id: 'u2', username: 'Lan' },
    channelId: 'ch1',
    guildId: 'g1',
    update: async (p) => { roundUpdate = p; }
  });
  assert.equal(Boolean(roundUpdate.flags & MessageFlags.IsComponentsV2), true);
  assert.ok(inspectV2Components(roundUpdate.components).textContents.join('\n').includes('Hiệp 2'));

  // u2 forfeits -> u1 wins and win_arena quest advances
  let finishUpdate = null;
  await handleComponentInteraction(ctx, {
    customId: `arena:act:${matchId}:forfeit:global`,
    user: { id: 'u2', username: 'Lan' },
    channelId: 'ch1',
    guildId: 'g1',
    update: async (p) => { finishUpdate = p; }
  });
  assert.equal(Boolean(finishUpdate.flags & MessageFlags.IsComponentsV2), true);
  const finishStats = inspectV2Components(finishUpdate.components);
  assert.ok(finishStats.textContents.join('\n').includes('Chiến Thắng'));
  assert.equal(finishStats.actionRows[1].components[0].custom_id, 'pet:home:global');

  // Loser (u2) can click Quay lại button to return to Trung tâm Pet
  let backUpdate = null;
  await handleComponentInteraction(ctx, {
    customId: 'pet:home:global',
    user: { id: 'u2', username: 'Lan' },
    channelId: 'ch1',
    guildId: 'g1',
    update: async (p) => { backUpdate = p; }
  });
  assert.ok(inspectV2Components(backUpdate.components).textContents.join('\n').includes('Trung Tâm Pet'));
  const quests = ctx.db.prepare("SELECT * FROM user_quests WHERE user_id = 'u1' AND quest_type = 'win_arena'").all();
  assert.equal(quests[0].progress, 1);
  ctx.db.close();
});

test('send failure cancels hunt and pve arena sessions immediately', async () => {
  const ctx = createTestCtx();
  ctx.repo.getOrCreateUser('u1');
  ctx.repo.addItem('u1', 'trap_rope', 1);
  const f1 = ctx.repo.addFish('u1', { fishId: 'ca_ro', rarity: 'common', weight: 0.4, price: 30 });
  const p1 = ctx.repo.addPet('u1', { speciesId: 'pet_turtle_moss' });
  ctx.repo.updateUser('u1', { active_pet_id: p1 });

  await assert.rejects(() =>
    executeHuntStartFlow(ctx, {
      userId: 'u1',
      username: 'Minh',
      zoneId: 'ao_lang',
      fishRowId: f1,
      trapId: 'trap_rope',
      sendFn: async () => { throw new Error('Discord down'); }
    })
  );
  assert.equal(ctx.huntManager.hasActiveHunt('u1'), false);

  await assert.rejects(() =>
    executePveStartFlow(ctx, {
      userId: 'u1',
      username: 'Minh',
      tier: 'novice',
      channelId: 'ch1',
      sendFn: async () => { throw new Error('Discord down'); }
    })
  );
  assert.equal(ctx.arenaManager.hasActiveParticipant('u1'), false);
  ctx.db.close();
});

test('Review fixes: Round 1 arms turn timer, arena:accept cleans up on send error, PvE loss never inserts npc_* users, and hunt prep includes high-rarity bait', async () => {
  const ctx = createTestCtx();
  ctx.repo.getOrCreateUser('u1');
  ctx.repo.getOrCreateUser('u2');
  const p1 = ctx.repo.addPet('u1', { speciesId: 'pet_turtle_moss' });
  const p2 = ctx.repo.addPet('u2', { speciesId: 'pet_crab_ember' });
  ctx.repo.updateUser('u1', { active_pet_id: p1, coins: 5000 });
  ctx.repo.updateUser('u2', { active_pet_id: p2, coins: 5000 });

  // 1) Round 1 arms turnTimer in both PvP accept and PvE start
  const inv = ctx.arenaManager.createPvpInvite({
    challengerId: 'u1', challengerName: 'Minh',
    opponentId: 'u2', opponentName: 'Lan',
    bet: 0, channelId: 'ch1', guildId: 'g1'
  }).invite;

  let acceptEdit = null;
  await handleComponentInteraction(ctx, {
    customId: `arena:accept:${inv.id}:global`,
    user: { id: 'u2', username: 'Lan' },
    channelId: 'ch1',
    guildId: 'g1',
    update: async (p) => { acceptEdit = p; return { id: 'm1', edit: async () => {} }; }
  });
  const pvpMatchId = inspectV2Components(acceptEdit.components).actionRows[0].components[0].custom_id.split(':')[2];
  const pvpMatch = ctx.arenaManager.getMatch(pvpMatchId);
  assert.ok(pvpMatch.turnTimer !== null, 'PvP Round 1 must arm turnTimer');
  ctx.arenaManager.cancelMatch(pvpMatchId);

  // 2) arena:accept failure cancels match so neither user is stuck busy
  const invFail = ctx.arenaManager.createPvpInvite({
    challengerId: 'u1', challengerName: 'Minh',
    opponentId: 'u2', opponentName: 'Lan',
    bet: 0, channelId: 'ch1', guildId: 'g1'
  }).invite;
  await assert.rejects(() =>
    handleComponentInteraction(ctx, {
      customId: `arena:accept:${invFail.id}:global`,
      user: { id: 'u2', username: 'Lan' },
      channelId: 'ch1',
      guildId: 'g1',
      update: async () => { throw new Error('Discord update error'); }
    })
  );
  assert.equal(ctx.arenaManager.hasActiveParticipant('u1'), false);
  assert.equal(ctx.arenaManager.hasActiveParticipant('u2'), false);

  // 3) PvE start arms Round 1 turnTimer AND PvE loss/forfeit never inserts npc_* into users/arena_stats
  let capturedPve = null;
  const ctx2 = createTestCtx();
  ctx2.repo.getOrCreateUser('u1');
  const px = ctx2.repo.addPet('u1', { speciesId: 'pet_turtle_moss' });
  ctx2.repo.updateUser('u1', { active_pet_id: px });
  await executePveStartFlow(ctx2, {
    userId: 'u1',
    username: 'Minh',
    tier: 'novice',
    channelId: 'ch1',
    sendFn: async (p) => { capturedPve = p; return { id: 'pve_msg2', edit: async () => {} }; }
  });
  const pveId = inspectV2Components(capturedPve.components).actionRows[0].components[0].custom_id.split(':')[2];
  assert.ok(ctx2.arenaManager.getMatch(pveId).turnTimer !== null, 'PvE Round 1 must arm turnTimer');

  await handleComponentInteraction(ctx2, {
    customId: `arena:act:${pveId}:forfeit:global`,
    user: { id: 'u1', username: 'Minh' },
    channelId: 'ch1',
    guildId: 'g1',
    update: async (p) => p
  });
  assert.equal(ctx2.repo.getUser('npc_novice'), null, 'PvE loss must not create npc_novice in users');
  assert.equal(ctx2.db.prepare("SELECT COUNT(*) AS cnt FROM arena_stats WHERE user_id LIKE 'npc_%'").get().cnt, 0);

  // 4) Hunt prep shows high-rarity unlocked fish even when >25 cheaper fish exist
  for (let i = 0; i < 30; i += 1) {
    ctx2.repo.addFish('u1', { fishId: 'ca_ro', rarity: 'common', weight: 0.2, price: 15 });
  }
  const mythicFishId = ctx2.repo.addFish('u1', { fishId: 'hai_long_than_thoai', rarity: 'mythic', weight: 200, price: 15000 });
  const { buildHuntPrepView } = await import('../src/interactions/petViews.js');
  const prep = buildHuntPrepView(ctx2, 'u1', 'Minh', {});
  const baitRow = inspectV2Components(prep.components).actionRows.find((r) => r.components[0].custom_id.startsWith('hunt:start:'));
  const baitOpts = baitRow.components[0].options.map((o) => Number(o.value));
  assert.ok(baitOpts.includes(mythicFishId), 'Hunt bait select must include high-value unlocked fish beyond top 25 cheapest');

  // 5) pet:renamesubmit renames pet via modal flow
  let renameFollowUp = null;
  await handleComponentInteraction(ctx2, {
    customId: `pet:renamesubmit:${px}:u1`,
    user: { id: 'u1', username: 'Minh' },
    channelId: 'ch1',
    guildId: 'g1',
    fields: { getTextInputValue: () => 'Tiểu Rùa' },
    update: async (p) => p,
    followUp: async (p) => { renameFollowUp = p; }
  });
  assert.ok(renameFollowUp.content.includes('Tiểu Rùa'));
  assert.equal(ctx2.repo.getPetById('u1', px).nickname, 'Tiểu Rùa');

  // 6) ASSET_BASE_URL=local attaches PNG/GIF files and defers /pet reply
  const prevAssetEnv = process.env.ASSET_BASE_URL;
  process.env.ASSET_BASE_URL = 'local';
  try {
    let deferred = false;
    let edited = null;
    await executePet(ctx2, {
      user: { id: 'u1', username: 'Minh' },
      member: { displayName: 'Minh' },
      guildId: 'g1',
      deferReply: async () => { deferred = true; },
      editReply: async (p) => { edited = p; }
    });
    assert.equal(deferred, true);
    assert.equal(edited.files.length, 1);
    assert.equal(buildHuntPrepView(ctx2, 'u1', 'Minh', {}).files.length, 1);
  } finally {
    if (prevAssetEnv === undefined) delete process.env.ASSET_BASE_URL;
    else process.env.ASSET_BASE_URL = prevAssetEnv;
  }

  ctx.db.close();
  ctx2.db.close();
});

test('Review round 2 fixes: .dau rejects invalid bets, missing pet activate/lock returns warning, and arena precheck_failed disables invite buttons', async () => {
  const ctx = createTestCtx();
  ctx.repo.getOrCreateUser('u1');
  ctx.repo.getOrCreateUser('u2');
  const p1 = ctx.repo.addPet('u1', { speciesId: 'pet_turtle_moss' });
  const p2 = ctx.repo.addPet('u2', { speciesId: 'pet_crab_ember' });
  ctx.repo.updateUser('u1', { active_pet_id: p1, coins: 5000 });
  ctx.repo.updateUser('u2', { active_pet_id: p2, coins: 5000 });

  // 1) .dau rejects negative / decimal / alpha bets without creating invite
  for (const bad of ['.dau <@u2> -500', '.dau <@u2> 10k', '.dau <@u2> 1.5']) {
    let reply = null;
    await handlePrefixMessage(ctx, {
      author: { id: 'u1', username: 'Minh', bot: false },
      member: { displayName: 'Minh' },
      guild: { id: 'g1' },
      guildId: 'g1',
      channelId: 'ch1',
      mentions: { users: { first: () => ({ id: 'u2', username: 'Lan', bot: false }) } },
      content: bad,
      reply: async (p) => { reply = p; }
    });
    assert.ok(reply.content.includes('không hợp lệ'));
    assert.equal(ctx.arenaManager.hasActiveParticipant('u1'), false);
  }

  // 2) pet:activate and pet:lock on released/nonexistent pet warn user cleanly
  let actFollow = null;
  await handleComponentInteraction(ctx, {
    customId: 'pet:activate:9999:u1',
    user: { id: 'u1', username: 'Minh' },
    channelId: 'ch1',
    guildId: 'g1',
    update: async (p) => p,
    followUp: async (p) => { actFollow = p; }
  });
  assert.ok(actFollow.content.includes('Không tìm thấy'));

  let lockFollow = null;
  await handleComponentInteraction(ctx, {
    customId: 'pet:lock:9999:u1',
    user: { id: 'u1', username: 'Minh' },
    channelId: 'ch1',
    guildId: 'g1',
    update: async (p) => p,
    followUp: async (p) => { lockFollow = p; }
  });
  assert.ok(lockFollow.content.includes('Không tìm thấy'));

  // 3) arena:accept precheck_failed disables invite buttons & sends ephemeral explanation
  const inv = ctx.arenaManager.createPvpInvite({
    challengerId: 'u1', challengerName: 'Minh',
    opponentId: 'u2', opponentName: 'Lan',
    bet: 2000, channelId: 'ch1', guildId: 'g1'
  }).invite;
  ctx.repo.updateUser('u2', { coins: 100 }); // below bet before accepting

  let updatedInviteMsg = null;
  let acceptFollowUp = null;
  await handleComponentInteraction(ctx, {
    customId: `arena:accept:${inv.id}:global`,
    user: { id: 'u2', username: 'Lan' },
    channelId: 'ch1',
    guildId: 'g1',
    update: async (p) => { updatedInviteMsg = p; return p; },
    followUp: async (p) => { acceptFollowUp = p; }
  });
  assert.equal(Boolean(updatedInviteMsg.flags & MessageFlags.IsComponentsV2), true);
  assert.equal('content' in updatedInviteMsg && updatedInviteMsg.content !== undefined, false);
  const updatedInviteStats = inspectV2Components(updatedInviteMsg.components);
  assert.ok(updatedInviteStats.textContents.join('\n').includes('không còn đủ điều kiện'));
  assert.equal(updatedInviteStats.actionRows[0].components.every((btn) => btn.disabled === true), true);
  assert.equal(acceptFollowUp.flags, MessageFlags.Ephemeral);

  ctx.db.close();
});
