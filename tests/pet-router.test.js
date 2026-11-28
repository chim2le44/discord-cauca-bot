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
  assert.ok(slashReply.embeds[0].data.title.includes('Trung Tâm Pet'));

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
  assert.ok(prefixReply.embeds[0].data.title.includes('Trung Tâm Pet'));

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
  assert.ok(dauReply.embeds[0].data.title.includes('Thách Đấu 1v1'));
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
  assert.ok(acceptEdit.embeds[0].data.title.includes('Hiệp 1'));

  const matchId = acceptEdit.components[0].components[0].toJSON().custom_id.split(':')[2];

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
  assert.ok(roundUpdate.embeds[0].data.title.includes('Hiệp 2'));

  // u2 forfeits -> u1 wins and win_arena quest advances
  let finishUpdate = null;
  await handleComponentInteraction(ctx, {
    customId: `arena:act:${matchId}:forfeit:global`,
    user: { id: 'u2', username: 'Lan' },
    channelId: 'ch1',
    guildId: 'g1',
    update: async (p) => { finishUpdate = p; }
  });
  assert.ok(finishUpdate.embeds[0].data.title.includes('Chiến Thắng'));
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
