import test from 'node:test';
import assert from 'node:assert/strict';
import { MessageFlags, PermissionFlagsBits } from 'discord.js';
import { initDatabase, runInTransaction } from '../src/db/database.js';
import { createRepositories, guildStateKey } from '../src/db/repositories.js';
import { createCasinoManager } from '../src/game/casino.js';
import { createCasinoController } from '../src/interactions/casinoRouter.js';
import { canUsePrefixInChannel } from '../src/interactions/guards.js';
import { handlePrefixMessage } from '../src/commands/prefix/index.js';
import { handleComponentInteraction } from '../src/interactions/router.js';
import { execute as executeAdmin } from '../src/commands/slash/admin.js';
import { buildCasinoTableView } from '../src/ui/casinoViews.js';
import { assertValidV2Payload } from './ui-guards.test.js';

function makeMockChannel(id = 'ch_game') {
  const sent = [];
  const edits = [];
  return {
    id,
    sent,
    edits,
    send: async (p) => {
      sent.push(p);
      return { id: `sent_${sent.length}` };
    },
    messages: {
      edit: async (msgId, p) => {
        edits.push({ msgId, p });
        return { id: msgId };
      }
    }
  };
}

test('cauca prefix, router, channel fallback, and /admin kenh-game/huy-ban/hu-tx integrate end-to-end', async () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const casinoManager = createCasinoManager({ db, repo, runInTransaction, guildStateKey });
  const chFish = makeMockChannel('ch_fish');
  const chTx = makeMockChannel('ch_tx');

  const client = {
    channels: {
      cache: new Map([['ch_fish', chFish], ['ch_tx', chTx]]),
      fetch: async (id) => (id === 'ch_tx' ? chTx : id === 'ch_fish' ? chFish : null)
    }
  };
  const casinoController = createCasinoController({
    casinoManager,
    repo,
    client,
    mediaRenderer: null,
    canUsePrefixInChannel,
    throttleMs: 0
  });
  const ownerIds = new Set(['owner_1']);
  const ctx = { db, repo, casinoManager, casinoController, ownerIds };

  // Seed players
  repo.getOrCreateUser('u1');
  repo.updateUser('u1', { coins: 10_000 });
  repo.getOrCreateUser('u2');
  repo.updateUser('u2', { coins: 10_000 });

  // Restrict fishing to ch_fish, and configure dedicated channel ch_tx for TX via /admin kenh-game
  repo.setJsonState(guildStateKey('g1', 'allowed_channels'), ['ch_fish']);
  await executeAdmin(ctx, {
    guildId: 'g1',
    channelId: 'ch_tx',
    channel: chTx,
    client,
    user: { id: 'mod_1' },
    member: { permissions: { has: (f) => f === PermissionFlagsBits.ManageGuild } },
    options: {
      getSubcommand: () => 'kenh-game',
      getString: (k) => (k === 'tro_choi' ? 'tx' : 'them'),
      getChannel: () => chTx
    },
    reply: async () => {}
  });

  // .tx in ch_fish is silently ignored because tx has dedicated ch_tx, while .bc falls back to ch_fish
  const txWrongReplies = [];
  await handlePrefixMessage(ctx, {
    author: { id: 'u1', username: 'A', bot: false },
    member: { displayName: 'A' },
    guild: { id: 'g1' },
    guildId: 'g1',
    channelId: 'ch_fish',
    channel: chFish,
    content: '.tx tai 1000',
    reply: async (p) => { txWrongReplies.push(p); return { id: 'r1' }; }
  });
  assert.equal(txWrongReplies.length, 0);
  assert.equal(casinoManager.getOpenRound('ch_fish', 'tx'), null);

  // .tx tai 1000 in ch_tx opens table cleanly via cauca handlePrefixMessage
  const txReplies = [];
  await handlePrefixMessage(ctx, {
    author: { id: 'u1', username: 'Minh', bot: false },
    member: { displayName: 'Minh' },
    guild: { id: 'g1' },
    guildId: 'g1',
    channelId: 'ch_tx',
    channel: chTx,
    content: '.tx tai 1000',
    reply: async (p) => { txReplies.push(p); return { id: 'msg_tx_1' }; }
  });
  assert.equal(txReplies.length, 1);
  assertValidV2Payload(txReplies[0]);

  const round = casinoManager.getOpenRound('ch_tx', 'tx');
  assert.ok(round);

  // Different user u2 clicks table button (:global) through cauca handleComponentInteraction -> opens modal (:u2)
  let shownModal = null;
  await handleComponentInteraction(ctx, {
    customId: `casino:open:tx:main:xiu:${round.id}:global`,
    guildId: 'g1',
    channelId: 'ch_tx',
    channel: chTx,
    user: { id: 'u2', username: 'Lan' },
    member: { displayName: 'Lan' },
    showModal: async (m) => { shownModal = m; }
  });
  assert.ok(shownModal);
  const modalId = shownModal.data.custom_id;

  // u2 submits modal through cauca handleComponentInteraction
  let modalReply = null;
  await handleComponentInteraction(ctx, {
    customId: modalId,
    guildId: 'g1',
    channelId: 'ch_tx',
    channel: chTx,
    user: { id: 'u2', username: 'Lan' },
    member: { displayName: 'Lan' },
    fields: { getTextInputValue: () => '2000' },
    reply: async (p) => { modalReply = p; }
  });
  assert.equal(modalReply.content.includes('2,000 xu'), true);
  assert.equal(repo.getUser('u2').coins, 8_000);

  // /admin huy-ban (with interaction.channel = null to simulate ThreadManager: 0) refunds 100% and uses admin message
  let cancelEditReply = null;
  await executeAdmin(ctx, {
    guildId: 'g1',
    channelId: 'ch_tx',
    channel: null,
    client,
    user: { id: 'mod_1' },
    member: { permissions: { has: (f) => f === PermissionFlagsBits.ManageGuild } },
    options: {
      getSubcommand: () => 'huy-ban',
      getString: () => 'tx',
      getChannel: () => null
    },
    deferReply: async () => {},
    editReply: async (p) => { cancelEditReply = p; }
  });
  assert.equal(cancelEditReply.content.includes('hoàn **100%**'), true);
  assert.equal(repo.getUser('u1').coins, 10_000);
  assert.equal(repo.getUser('u2').coins, 10_000);
  assert.equal(chTx.edits.length >= 1, true);
  const cancelledText = JSON.stringify(chTx.edits[chTx.edits.length - 1].p.components[0].toJSON());
  assert.equal(cancelledText.includes('quản trị viên hủy'), true);

  // /admin hu-tx blocks mod on bom, allows owner
  let modHuReply = null;
  await executeAdmin(ctx, {
    guildId: 'g1',
    channelId: 'ch_tx',
    user: { id: 'mod_1' },
    member: { permissions: { has: (f) => f === PermissionFlagsBits.ManageGuild } },
    options: {
      getSubcommand: () => 'hu-tx',
      getString: () => 'bom',
      getInteger: () => 50_000
    },
    reply: async (p) => { modHuReply = p; }
  });
  assert.equal(modHuReply.content.includes('Chủ bot'), true);
  assert.equal(casinoManager.getJackpotPool('g1'), 0);

  let ownerHuReply = null;
  await executeAdmin(ctx, {
    guildId: 'g1',
    channelId: 'ch_tx',
    user: { id: 'owner_1' },
    member: { permissions: { has: (f) => f === PermissionFlagsBits.ManageGuild } },
    options: {
      getSubcommand: () => 'hu-tx',
      getString: () => 'bom',
      getInteger: () => 50_000
    },
    reply: async (p) => { ownerHuReply = p; }
  });
  assert.equal(ownerHuReply.content.includes('50,000'), true);
  assert.equal(casinoManager.getJackpotPool('g1'), 50_000);

  // Check M1 view directly
  assertValidV2Payload(buildCasinoTableView({
    round: { ...round, status: 'refunded', total_pot: 3000 },
    bets: [],
    result: { reason: 'admin_cancelled' }
  }));

  casinoController.stop();
  db.close();
});

test('casinoRouter preserves round with second bettor on reply failure, handles .sc/.mc/modal with null channel, and skips reveal render when refunded', async () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const casinoManager = createCasinoManager({ db, repo, runInTransaction, guildStateKey });
  const chGame = makeMockChannel('ch_race');

  let renderCalls = 0;
  const mockMediaRenderer = {
    renderRevealAsync: async () => {
      renderCalls += 1;
      return { name: 'reveal.gif', buffer: Buffer.from('GIF89a') };
    },
    renderSettledAsync: async () => ({ name: 'result.png', buffer: Buffer.from('PNG') })
  };

  const client = {
    channels: {
      cache: new Map([['ch_race', chGame]]),
      fetch: async (id) => (id === 'ch_race' ? chGame : null)
    }
  };
  const casinoController = createCasinoController({
    casinoManager,
    repo,
    client,
    mediaRenderer: mockMediaRenderer,
    canUsePrefixInChannel,
    throttleMs: 0
  });
  const ctx = { db, repo, casinoManager, casinoController };

  repo.getOrCreateUser('u_a');
  repo.updateUser('u_a', { coins: 10_000 });
  repo.getOrCreateUser('u_b');
  repo.updateUser('u_b', { coins: 10_000 });

  // 1. Simulate u_a deleting their command mid-reply while u_b places a bet concurrently
  const triggerConcurrentBet = async () => {
    await handlePrefixMessage(ctx, {
      author: { id: 'u_b', username: 'B', bot: false },
      member: { displayName: 'B' },
      guild: { id: 'g1' },
      guildId: 'g1',
      channelId: 'ch_race',
      channel: chGame,
      content: '.tx xiu 500',
      react: async () => {}
    });
  };
  await handlePrefixMessage(ctx, {
    author: { id: 'u_a', username: 'A', bot: false },
    member: { displayName: 'A' },
    guild: { id: 'g1' },
    guildId: 'g1',
    channelId: 'ch_race',
    channel: {
      ...chGame,
      send: async () => { throw new Error('Channel send failed too'); }
    },
    content: '.tx tai 1000',
    reply: async () => {
      await triggerConcurrentBet();
      throw new Error('Unknown Message');
    }
  });

  const activeRound = casinoManager.getOpenRound('ch_race', 'tx');
  assert.ok(activeRound, 'round must NOT be cancelled when u_b already bet on it');
  assert.equal(activeRound.total_pot, 1500);

  // 2. Modal submit (num/sum) with interaction.channel === null still resolves channel & refreshes table
  let modalReply = null;
  await handleComponentInteraction(ctx, {
    customId: `casino:modal:tx:num:pick:${activeRound.id}:u_b`,
    guildId: 'g1',
    channelId: 'ch_race',
    channel: null,
    user: { id: 'u_b', username: 'B' },
    member: { displayName: 'B' },
    isModalSubmit: () => true,
    fields: { getTextInputValue: (k) => (k === 'choice' ? '6' : '300') },
    reply: async (p) => { modalReply = p; }
  });
  assert.ok(modalReply.content.includes('300 xu'));
  assert.equal(casinoManager.getOpenRound('ch_race', 'tx').total_pot, 1800);

  // 3. .mc and .sc commands work cleanly
  const mcReplies = [];
  await handlePrefixMessage(ctx, {
    author: { id: 'u_b', username: 'B', bot: false },
    member: { displayName: 'B' },
    guild: { id: 'g1' },
    guildId: 'g1',
    channelId: 'ch_race',
    channel: chGame,
    content: '.mc',
    reply: async (p) => { mcReplies.push(p); return { id: 'mc_1' }; }
  });
  assert.equal(mcReplies.length, 1);
  assertValidV2Payload(mcReplies[0]);

  const scReplies = [];
  await handlePrefixMessage(ctx, {
    author: { id: 'u_b', username: 'B', bot: false },
    member: { displayName: 'B' },
    guild: { id: 'g1' },
    guildId: 'g1',
    channelId: 'ch_race',
    channel: chGame,
    content: '.sc',
    reply: async (p) => { scReplies.push(p); return { id: 'sc_1' }; }
  });
  assert.equal(scReplies.length, 1);
  assertValidV2Payload(scReplies[0]);

  // 4. presentRevealThenSettle skips renderRevealAsync if round is refunded during resolveChannel
  const mgr2 = createCasinoManager({ db, repo, runInTransaction, guildStateKey, roundDurationMs: 15 });
  const chEmpty = makeMockChannel('ch_skip_render');
  let skipRoundId = null;
  const client2 = {
    channels: {
      cache: new Map(),
      fetch: async (id) => {
        if (skipRoundId) mgr2.refundRound(skipRoundId, 'admin_cancelled');
        return id === 'ch_skip_render' ? chEmpty : null;
      }
    }
  };
  const ctrl2 = createCasinoController({
    casinoManager: mgr2,
    repo,
    client: client2,
    mediaRenderer: mockMediaRenderer,
    canUsePrefixInChannel,
    throttleMs: 0,
    revealDelayMs: 10
  });
  await ctrl2.handleComponentInteraction({
    customId: 'casino:new:tx',
    guildId: 'g1',
    channelId: 'ch_skip_render',
    channel: null,
    user: { id: 'u_b', username: 'B' },
    reply: async () => ({ resource: { message: { id: 'msg_skip_1' } } })
  });
  const r2 = mgr2.getOpenRound('ch_skip_render', 'tx');
  skipRoundId = r2.id;
  mgr2.placeBet({ roundId: r2.id, userId: 'u_b', username: 'B', betKind: 'main', choice: 'tai', rawAmount: '100' });
  await new Promise((r) => setTimeout(r, 60));
  assert.equal(renderCalls, 0);
  assert.equal(mgr2.getRound(r2.id).status, 'refunded');

  ctrl2.stop();
  casinoController.stop();
  db.close();
});
