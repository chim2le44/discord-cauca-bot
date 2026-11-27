import test from 'node:test';
import assert from 'node:assert/strict';
import { initDatabase } from '../src/db/database.js';
import { createRepositories } from '../src/db/repositories.js';
import { parsePrefixCommand, handlePrefixMessage } from '../src/commands/prefix/index.js';
import { handleComponentInteraction } from '../src/interactions/router.js';
import { handleAdminReward } from '../src/commands/slash/admin.js';

test('parsePrefixCommand ignores normal chat starting with dots and recognizes aliases', () => {
  assert.equal(parsePrefixCommand('...'), null);
  assert.equal(parsePrefixCommand('.'), null);
  assert.equal(parsePrefixCommand('.haha'), null);
  assert.equal(parsePrefixCommand('hello .f'), null);
  assert.deepEqual(parsePrefixCommand('.F'), { cmd: 'f', args: [] });
  assert.deepEqual(parsePrefixCommand('.Ban all'), { cmd: 'ban', args: ['all'] });
  assert.deepEqual(parsePrefixCommand('.cuahang'), { cmd: 'shop', args: [] });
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
  assert.equal(replied.ephemeral, true);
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
    assert.ok(updated && updated.embeds.length === 1);
    assert.deepEqual(updated.attachments, []);
    assert.ok(updated.components.length >= 1);
  }
  db.close();
});
