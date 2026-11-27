import test from 'node:test';
import assert from 'node:assert/strict';
import { initDatabase } from '../src/db/database.js';
import { createRepositories } from '../src/db/repositories.js';
import { isChannelAllowed, shouldSendChannelNotice, extractOwnerId, isAdminMember } from '../src/interactions/guards.js';
import { formatCoins, renderProgressBar, buildFishDashboardEmbed } from '../src/ui/embeds.js';
import { buildDashboardComponents } from '../src/ui/components.js';

test('channel restriction opens when empty, restricts when configured, and throttles notices 10s', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  assert.equal(isChannelAllowed(repo, 'any_ch'), true);
  repo.setJsonState('allowed_channels', ['fish_ch']);
  assert.equal(isChannelAllowed(repo, 'fish_ch'), true);
  assert.equal(isChannelAllowed(repo, 'general_ch'), false);

  assert.equal(shouldSendChannelNotice('general_ch', 10_000), true);
  assert.equal(shouldSendChannelNotice('general_ch', 15_000), false);
  assert.equal(shouldSendChannelNotice('general_ch', 21_000), true);
  db.close();
});

test('ownerId extraction, admin permission check, and UI builders produce valid Discord structures', () => {
  assert.equal(extractOwnerId('fish:cast:123456'), '123456');
  assert.equal(extractOwnerId('boss:attack:global'), null);
  assert.equal(isAdminMember({ permissions: { has: (p) => Boolean(p) } }), true);

  assert.equal(formatCoins(12500), '12,500');
  assert.equal(renderProgressBar(50, 100, 10).length, 10);
  const embed = buildFishDashboardEmbed({
    username: 'Minh',
    user: { coins: 4250, level: 7, xp: 340, bag_capacity: 150, current_zone: 'song_lon', equipped_rod: 'rod_carbon', equipped_line: 'line_braid', equipped_hook: 'hook_steel', equipped_bait: 'bait_shrimp' },
    bagCount: 42, baitQty: 12,
    weatherState: { weather: { name: 'Mưa Rào', emoji: '🌧️', description: '+20 May Mắn' }, isGoldenHour: false },
    xpNeeded: 500
  });
  assert.ok(embed.data.title.includes('Minh'));
  const rows = buildDashboardComponents('u1', 2);
  assert.equal(rows.length, 2);
  assert.equal(extractOwnerId(rows[0].components[0].data.custom_id), 'u1');
});
