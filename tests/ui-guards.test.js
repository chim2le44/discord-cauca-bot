import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { MessageFlags, PermissionFlagsBits } from 'discord.js';
import { initDatabase } from '../src/db/database.js';
import { createRepositories, guildStateKey } from '../src/db/repositories.js';
import {
  isChannelAllowed,
  canUsePrefixInChannel,
  migrateLegacyAllowedChannels,
  extractOwnerId,
  isAdminMember
} from '../src/interactions/guards.js';
import { formatCoins, renderProgressBar, buildFishDashboardEmbed, buildHelpEmbed } from '../src/ui/embeds.js';
import { buildDashboardComponents, buildProfileHubComponents } from '../src/ui/components.js';
import { ASSET_NAMES, PET_ASSET_NAMES, getAssetPath, getPetAssetName, getHuntResultGifName } from '../src/ui/assets.js';
import { SLASH_COMMANDS } from '../src/commands/slash/index.js';
import { handlePrefixMessage, parsePrefixCommand } from '../src/commands/prefix/index.js';
import { buildDexView, buildEquipView, buildProfileHubView, buildTitleView } from '../src/interactions/views.js';

test('channel restriction opens when empty, restricts when configured, respects UseApplicationCommands, and migrates legacy channels', async () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  assert.equal(isChannelAllowed(repo, 'any_ch'), true);
  repo.setJsonState('allowed_channels', ['fish_ch']);
  assert.equal(isChannelAllowed(repo, 'fish_ch'), true);
  assert.equal(isChannelAllowed(repo, 'general_ch'), false);

  assert.equal(
    canUsePrefixInChannel({
      member: { id: 'u1' },
      channel: { permissionsFor: () => ({ has: (flag) => flag !== PermissionFlagsBits.UseApplicationCommands }) }
    }),
    false
  );
  assert.equal(
    canUsePrefixInChannel({
      member: { id: 'u1' },
      channel: { permissionsFor: () => ({ has: () => true }) }
    }),
    true
  );
  assert.equal(canUsePrefixInChannel({}), true);

  repo.setJsonState('allowed_channels', ['ch_g1', 'ch_g2']);
  const mockClient = {
    channels: {
      cache: new Map([['ch_g1', { id: 'ch_g1', guildId: 'guild_1' }]]),
      fetch: async (id) => (id === 'ch_g2' ? { id: 'ch_g2', guildId: 'guild_2' } : null)
    }
  };
  const migrated = await migrateLegacyAllowedChannels(repo, mockClient);
  assert.equal(migrated, 2);
  assert.deepEqual(repo.getJsonState('allowed_channels', []), []);
  assert.deepEqual(repo.getJsonState(guildStateKey('guild_1', 'allowed_channels'), []), ['ch_g1']);
  assert.deepEqual(repo.getJsonState(guildStateKey('guild_2', 'allowed_channels'), []), ['ch_g2']);
  db.close();
});

test('slash commands include fish, hoso, afk, pet, dau, admin and all Kafka + 15 Pet assets exist with valid dimensions', () => {
  assert.deepEqual(
    SLASH_COMMANDS.map((c) => c.name),
    ['fish', 'hoso', 'afk', 'pet', 'dau', 'admin']
  );
  for (const fileName of Object.values(ASSET_NAMES)) {
    const p = getAssetPath(fileName);
    assert.ok(fs.existsSync(p), `missing asset ${fileName}`);
    const buf = fs.readFileSync(p);
    if (fileName.endsWith('.png')) {
      assert.equal(buf.subarray(0, 4).toString('hex'), '89504e47', `${fileName} PNG magic`);
      assert.equal(buf.readUInt32BE(16), 640, `${fileName} width`);
      assert.equal(buf.readUInt32BE(20), 360, `${fileName} height`);
    } else {
      assert.equal(buf.subarray(0, 6).toString('ascii'), 'GIF89a', `${fileName} GIF89a magic`);
      assert.equal(buf.readUInt16LE(6), 640, `${fileName} width`);
      assert.equal(buf.readUInt16LE(8), 360, `${fileName} height`);
      assert.ok(buf.length <= 350 * 1024, `${fileName} too large: ${buf.length}`);
    }
  }
  const petNames = Object.values(PET_ASSET_NAMES);
  assert.equal(petNames.length, 15);
  for (const fileName of petNames) {
    const p = getAssetPath(fileName);
    assert.ok(fs.existsSync(p), `missing pet asset ${fileName}`);
    const buf = fs.readFileSync(p);
    assert.equal(buf.subarray(0, 4).toString('hex'), '89504e47', `${fileName} PNG magic`);
    assert.equal(buf.readUInt32BE(16), 256, `${fileName} width`);
    assert.equal(buf.readUInt32BE(20), 256, `${fileName} height`);
    assert.ok(buf.length <= 150 * 1024, `${fileName} too large: ${buf.length}`);
  }
  assert.equal(getPetAssetName('pet_dragon_tide'), 'pet_dragon_tide.png');
  assert.equal(getPetAssetName('unknown_pet'), ASSET_NAMES.IDLE_PNG);
  assert.equal(getHuntResultGifName({ caught: false }), ASSET_NAMES.HUNT_ESCAPE_GIF);
  assert.equal(getHuntResultGifName({ caught: true, species: { rarity: 'rare' } }), ASSET_NAMES.HUNT_CATCH_GIF);
  assert.equal(getHuntResultGifName({ caught: true, species: { rarity: 'mythic' } }), ASSET_NAMES.HUNT_RARE_GIF);
});

test('2-hub UI builders produce minimal 4-button fishing bar and spacious profile hub', () => {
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
  assert.ok(embed.data.image.url.includes('kafka_idle.gif'));

  const dashRows = buildDashboardComponents('u1');
  assert.equal(dashRows.length, 1);
  assert.equal(dashRows[0].components.length, 4);
  assert.deepEqual(
    dashRows[0].components.map((b) => b.data.custom_id),
    ['fish:cast:u1', 'fish:bag:u1', 'fish:sellmenu:u1', 'hub:home:u1']
  );

  const hubRows = buildProfileHubComponents('u1');
  assert.equal(hubRows.length, 2);

  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const selfView = buildProfileHubView({ db, repo }, 'u1', 'Minh', { interactive: true });
  assert.equal(selfView.components.length, 2);
  assert.equal(selfView.files.length, 0);
  assert.ok(selfView.embeds[0].data.thumbnail.url.startsWith('https://'));
  assert.ok(selfView.embeds[0].data.thumbnail.url.includes('kafka_idle.png'));
  const otherView = buildProfileHubView({ db, repo }, 'u1', 'Minh', { interactive: false });
  assert.equal(otherView.components.length, 0);

  const equipView = buildEquipView({ db, repo }, 'u1');
  assert.equal(equipView.embeds[0].data.fields.length, 4);
  const titleView = buildTitleView({ db, repo }, 'u1');
  assert.ok(titleView.embeds[0].data.description.includes('Tiến độ:'));
  const dexView = buildDexView({ db, repo }, 'u1', 'Minh', 'vuc_sau');
  assert.ok(dexView.embeds[0].data.description.length <= 4096);
  db.close();
});

test('.hd alias maps to help, cleans fields, and gates /admin block by permission', async () => {
  assert.deepEqual(parsePrefixCommand('.hd'), { cmd: 'help', args: [] });
  const userEmbed = buildHelpEmbed({ isAdmin: false }).toJSON();
  assert.equal(userEmbed.fields.length, 2);
  for (const field of userEmbed.fields) {
    assert.ok(field.value.length > 0 && field.value.length <= 1024, `field ${field.name} length ${field.value.length}`);
  }
  const userCombined = userEmbed.fields.map((f) => f.value).join('\n');
  for (const token of ['/fish', '.f', '/afk', '/hoso', '.ban', '/pet', '.san', '/dau']) {
    assert.ok(userCombined.includes(token), `missing ${token} in user help embed`);
  }
  assert.equal(userCombined.includes('/admin'), false);
  assert.equal(userCombined.includes('.chetao'), false);

  const adminEmbed = buildHelpEmbed({ isAdmin: true }).toJSON();
  assert.equal(adminEmbed.fields.length, 3);
  assert.ok(adminEmbed.fields[2].value.includes('kenh-cau'));
  assert.ok(adminEmbed.fields[2].value.length <= 1024);

  // Prefix .hd hides /admin for regular user and shows /admin for bot owner or ManageGuild member
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const ctx = { db, repo, ownerIds: new Set(['owner1']) };
  let normalReply = null;
  await handlePrefixMessage(ctx, {
    author: { id: 'u_normal', username: 'A', bot: false },
    member: { displayName: 'A', permissions: { has: () => false } },
    guild: { id: 'g1' },
    guildId: 'g1',
    channelId: 'ch1',
    content: '.hd',
    reply: async (p) => { normalReply = p; }
  });
  assert.equal(normalReply.embeds[0].toJSON().fields.length, 2);

  let ownerReply = null;
  await handlePrefixMessage(ctx, {
    author: { id: 'owner1', username: 'Owner', bot: false },
    guild: { id: 'g1' },
    guildId: 'g1',
    channelId: 'ch1',
    content: '.hd',
    reply: async (p) => { ownerReply = p; }
  });
  assert.equal(ownerReply.embeds[0].toJSON().fields.length, 3);

  let noMemberReply = null;
  await handlePrefixMessage({ db, repo }, {
    author: { id: 'u_no_member', username: 'X', bot: false },
    guild: { id: 'g1' },
    guildId: 'g1',
    channelId: 'ch1',
    content: '.hd',
    reply: async (p) => { noMemberReply = p; }
  });
  assert.equal(noMemberReply.embeds[0].toJSON().fields.length, 2);

  let guildAdminReply = null;
  await handlePrefixMessage(ctx, {
    author: { id: 'u_mod', username: 'Mod', bot: false },
    member: { displayName: 'Mod', permissions: { has: (flag) => flag === PermissionFlagsBits.ManageGuild } },
    guild: { id: 'g1' },
    guildId: 'g1',
    channelId: 'ch1',
    content: '.hd',
    reply: async (p) => { guildAdminReply = p; }
  });
  assert.equal(guildAdminReply.embeds[0].toJSON().fields.length, 3);
  db.close();
});

test('Task 1: theme, V2 primitives, asset deduplication, and Unicode <= 12.0 emoji guard', async () => {
  const { THEME, WEATHER_ACCENTS, formatCoins: fmt, renderProgressBar: bar, formatRemaining, formatDurationHm } = await import('../src/ui/theme.js');
  const {
    text, subtext, sep, sectionThumb, sectionBtn, gallery, card,
    v2Payload, withEphemeral, stripEphemeralFlag, toV2UpdatePayload, inspectV2Components
  } = await import('../src/ui/v2.js');
  const { getUniqueAssetFiles } = await import('../src/ui/assets.js');
  const { ButtonBuilder, ButtonStyle } = await import('discord.js');

  assert.equal(THEME.ocean, 0x0ea5e9);
  assert.equal(WEATHER_ACCENTS.blood_moon, 0xdc2626);
  assert.equal(fmt(12500), '12,500');
  assert.equal(bar(50, 100, 10), '▰▰▰▰▰▱▱▱▱▱');
  assert.equal(bar(50, 100, 10).length, 10);
  assert.equal(formatRemaining(65_000), '1 phút 5s');
  assert.equal(formatDurationHm(3_660_000), '1g 01p');

  const btn1 = new ButtonBuilder().setCustomId('t:a:u1').setLabel('A').setStyle(ButtonStyle.Primary);
  const btnDup = new ButtonBuilder().setCustomId('t:a:u1').setLabel('B').setStyle(ButtonStyle.Secondary);
  const c = card(THEME.ocean, [
    text('## Tiêu đề'),
    subtext('Dòng phụ 1\nDòng phụ 2'),
    sep(),
    sectionThumb(['Thông tin'], 'https://example.com/a.png'),
    sectionBtn(['Hành động'], btn1),
    gallery(['https://example.com/b.gif']),
    null
  ]);

  const payload = v2Payload({ components: [c] });
  assert.equal(payload.flags, MessageFlags.IsComponentsV2);
  assert.equal('content' in payload, false);
  assert.equal('embeds' in payload, false);

  const eph = withEphemeral(payload);
  assert.equal(Boolean(eph.flags & MessageFlags.IsComponentsV2), true);
  assert.equal(Boolean(eph.flags & MessageFlags.Ephemeral), true);
  assert.equal(stripEphemeralFlag(eph.flags), MessageFlags.IsComponentsV2);
  assert.equal(stripEphemeralFlag(MessageFlags.Ephemeral), undefined);

  const upd = toV2UpdatePayload(payload);
  assert.equal('content' in upd, false);
  assert.equal('embeds' in upd, false);
  assert.deepEqual(upd.attachments, []);
  assert.equal(upd.flags, MessageFlags.IsComponentsV2);

  const stats = inspectV2Components(payload.components);
  assert.ok(stats.componentCount > 5 && stats.componentCount <= 40);
  assert.ok(stats.textContents.some((t) => t.includes('-# Dòng phụ 1')));
  assert.deepEqual(stats.duplicateCustomIds, []);
  assert.deepEqual(stats.mediaUrls, ['https://example.com/a.png', 'https://example.com/b.gif']);

  const dupCard = card(THEME.ocean, [sectionBtn(['A'], btn1), sectionBtn(['B'], btnDup)]);
  assert.deepEqual(inspectV2Components([dupCard]).duplicateCustomIds, ['t:a:u1']);

  assert.deepEqual(getUniqueAssetFiles('pet_dragon_tide.png', 'pet_dragon_tide.png', '', null), []);
  const localFiles = getUniqueAssetFiles('pet_dragon_tide.png', 'pet_dragon_tide.png', { ASSET_BASE_URL: 'local' });
  assert.equal(localFiles.length, 1);

  const srcFiles = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith('.js')) srcFiles.push(full);
    }
  }
  walk(path.resolve('src'));
  const badEmojis = [];
  for (const file of srcFiles) {
    const content = fs.readFileSync(file, 'utf8');
    for (const ch of content) {
      if (ch.codePointAt(0) >= 0x1fa70) {
        badEmojis.push(`${path.relative(process.cwd(), file)}:${ch}`);
      }
    }
  }
  assert.deepEqual(badEmojis, []);
});
