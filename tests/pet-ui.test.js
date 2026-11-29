import test from 'node:test';
import assert from 'node:assert/strict';
import { PET_MAP } from '../src/data/pets.js';
import { PET_TRAPS } from '../src/data/petItems.js';
import { ZONE_MAP } from '../src/data/zones.js';
import { buildHelpView, buildLeaderboardViewPayload } from '../src/ui/embeds.js';
import { buildLeaderboardComponents, buildProfileHubComponents } from '../src/ui/components.js';
import { inspectV2Components } from '../src/ui/v2.js';
import {
  buildPetHubEmbed,
  buildPetTeamEmbed,
  buildPetFeedEmbed,
  buildPetCraftEmbed,
  buildHuntPrepEmbed,
  buildHuntSessionEmbed,
  buildHuntResultEmbed,
  buildArenaPveSelectEmbed,
  buildArenaInviteEmbed,
  buildArenaBattleEmbed
} from '../src/ui/petEmbeds.js';
import {
  buildPetHubComponents,
  buildPetTeamComponents,
  buildPetFeedComponents,
  buildPetCraftComponents,
  buildHuntPrepComponents,
  buildHuntSessionComponents,
  buildHuntResultComponents,
  buildArenaPveSelectComponents,
  buildArenaInviteComponents,
  buildArenaBattleComponents
} from '../src/ui/petComponents.js';

function assertValidDiscordMessage(embed, rows) {
  const data = embed.data;
  if (data.description) assert.ok(data.description.length <= 4096);
  for (const f of data.fields || []) {
    assert.ok(f.value.length > 0 && f.value.length <= 1024, `field ${f.name} too long: ${f.value.length}`);
  }
  assert.ok(rows.length >= 1 && rows.length <= 5);
  for (const r of rows) {
    assert.ok(r.components.length >= 1 && r.components.length <= 5);
    for (const c of r.components) {
      const json = c.toJSON();
      if (json.options) {
        assert.ok(json.options.length >= 1 && json.options.length <= 25);
      }
    }
  }
}

test('pet, hunt, and arena UI builders stay within Discord limits and use expected customIds', () => {
  const samplePet = {
    id: 1,
    species_id: 'pet_dragon_tide',
    nickname: '',
    level: 10,
    xp: 45,
    stars: 2,
    iv_hp: 10,
    iv_atk: 12,
    iv_def: 8,
    iv_spd: 11,
    stamina: 80,
    stamina_updated_at: 1_000_000,
    locked: 0,
    equip_collar: 'collar_fang',
    equip_armor: '',
    equip_crest: ''
  };
  const user = { coins: 5000, current_zone: 'ao_lang', unlocked_zones: '["ao_lang"]', active_pet_id: 1, pet_capacity: 6 };
  const stats = { elo: 1150, pvp_wins: 4, pvp_losses: 1, pve_wins: 3, daily_hunts: 2, daily_pve_rewards: 2, daily_pvp_rewards: 1 };
  const bonuses = { luckBonus: 18, giantBonus: 0.02, cooldownReductionMs: 0, sellBonus: 0.05, aquariumBonus: 0.06, afkSpeedBonusMs: 0, chestBonus: 0, weatherMatched: true };

  const hubEmbed = buildPetHubEmbed({ username: 'Minh', user, activePet: samplePet, stats, bonuses, petCount: 1 });
  assert.ok(hubEmbed.data.thumbnail.url.includes('pet_dragon_tide.png'));
  assert.ok(hubEmbed.data.description.includes('Hợp thời tiết ×1.25'));
  assertValidDiscordMessage(
    hubEmbed,
    buildPetHubComponents('u1', true)
  );
  assertValidDiscordMessage(
    buildPetTeamEmbed({ username: 'Minh', pets: [samplePet], selectedPet: samplePet, user }),
    buildPetTeamComponents('u1', [samplePet], samplePet, user, new Map([['collar_fang', 1]]))
  );
  assertValidDiscordMessage(
    buildPetFeedEmbed({ username: 'Minh', pet: samplePet, fishList: [{ id: 10, fish_id: 'ca_ro', rarity: 'common', weight: 0.4, price: 30, is_giant: 0 }], itemMap: new Map([['pet_cake', 1]]) }),
    buildPetFeedComponents('u1', samplePet, [{ id: 10, fish_id: 'ca_ro', rarity: 'common', weight: 0.4, price: 30 }], new Map([['pet_cake', 1]]))
  );
  assertValidDiscordMessage(
    buildPetCraftEmbed({ username: 'Minh', user, itemMap: new Map(), category: 'trap' }),
    buildPetCraftComponents('u1', 'trap')
  );
  const huntPrepEmbed = buildHuntPrepEmbed({ username: 'Minh', user, zone: ZONE_MAP.ao_lang, weather: { name: 'Nắng Đẹp', emoji: '☀️' }, stats, fishList: [{ id: 10, fish_id: 'ca_ro', rarity: 'common', weight: 0.4, price: 30 }], itemMap: new Map([['trap_rope', 2]]) });
  assert.ok(huntPrepEmbed.data.image.url.includes('kafka_hunt_prep.gif'));
  assertValidDiscordMessage(
    huntPrepEmbed,
    buildHuntPrepComponents('u1', ['ao_lang'], 'ao_lang', [{ id: 10, fish_id: 'ca_ro', rarity: 'common', weight: 0.4, price: 30 }], new Map([['trap_rope', 2]]), 'trap_rope')
  );

  const session = {
    zoneId: 'ao_lang',
    species: PET_MAP.pet_turtle_moss,
    trap: PET_TRAPS[0],
    sequence: ['net', 'bait', 'lock'],
    stepIndex: 0,
    hits: 0,
    catchChance: 0.55,
    stepPrompts: ['Bước 1']
  };
  const huntSessionEmbed = buildHuntSessionEmbed({ username: 'Minh', session });
  assert.ok(huntSessionEmbed.data.image.url.includes('kafka_hunt_encounter.gif'));
  assert.ok(huntSessionEmbed.data.thumbnail.url.includes('pet_turtle_moss.png'));
  assertValidDiscordMessage(huntSessionEmbed, buildHuntSessionComponents('u1'));

  const huntCatchEmbed = buildHuntResultEmbed({ username: 'Minh', result: { caught: true, convertedToShards: false, species: PET_MAP.pet_turtle_moss, pet: samplePet, fangCount: 1, shardCount: 2, bonusDrops: [] } });
  assert.ok(huntCatchEmbed.data.image.url.includes('kafka_hunt_catch.gif'));
  assert.ok(huntCatchEmbed.data.thumbnail.url.includes('pet_turtle_moss.png'));
  assertValidDiscordMessage(huntCatchEmbed, buildHuntResultComponents('u1'));

  const huntEscapeEmbed = buildHuntResultEmbed({ username: 'Minh', result: { caught: false, species: PET_MAP.pet_turtle_moss, catchChance: 0.4, consolationFang: 1 } });
  assert.ok(huntEscapeEmbed.data.image.url.includes('kafka_hunt_escape.gif'));
  const huntMythicEmbed = buildHuntResultEmbed({ username: 'Minh', result: { caught: true, convertedToShards: false, species: PET_MAP.pet_dragon_tide, pet: samplePet, fangCount: 2, shardCount: 3, bonusDrops: [] } });
  assert.ok(huntMythicEmbed.data.image.url.includes('kafka_hunt_rare.gif'));
  const pveEmbed = buildArenaPveSelectEmbed({ username: 'Minh', activePet: samplePet, stats });
  assert.ok(pveEmbed.data.thumbnail.url.includes('pet_dragon_tide.png'));
  assertValidDiscordMessage(pveEmbed, buildArenaPveSelectComponents('u1'));

  const invite = { id: 'inv_1', challengerId: 'u1', challengerName: 'Minh', opponentId: 'u2', opponentName: 'Lan', bet: 1000, challengerStats: { species: PET_MAP.pet_turtle_moss, power: 500 }, opponentStats: { species: PET_MAP.pet_crab_ember, power: 480 } };
  const inviteEmbed = buildArenaInviteEmbed(invite);
  assert.ok(inviteEmbed.data.thumbnail.url.includes('pet_turtle_moss.png'));
  assertValidDiscordMessage(inviteEmbed, buildArenaInviteComponents('inv_1'));

  const fighter = { userId: 'u1', displayName: 'Minh', species: PET_MAP.pet_turtle_moss, nickname: 'Rùa', level: 5, stars: 1, element: 'water', maxHp: 200, hp: 150, rage: 60, weatherMatched: true };
  const match = { id: 'm_1', isPve: false, bet: 1000, round: 2, turnExpiresAt: Date.now() + 20_000, p1: fighter, p2: { ...fighter, species: PET_MAP.pet_crab_ember, userId: 'u2', displayName: 'Lan', weatherMatched: false }, pendingActions: new Map([['u1', 'basic']]), lastLog: ['Hiệp 1'], finished: false };
  const battleRows = buildArenaBattleComponents(match);
  const battleEmbed = buildArenaBattleEmbed({ match });
  assert.ok(battleEmbed.data.thumbnail.url.includes('pet_crab_ember.png'));
  assert.ok(battleEmbed.data.description.includes('🌦️'));
  assertValidDiscordMessage(battleEmbed, battleRows);
  assert.ok(battleRows[0].components[0].data.custom_id.endsWith(':global'));

  // Leaderboard & Profile Hub & Help integration
  const lbRows = buildLeaderboardComponents('u1', 'arena_elo');
  assert.equal(lbRows[0].components.length, 5);
  const lbView = buildLeaderboardViewPayload({ ownerId: 'u1', metric: 'arena_elo', rows: [{ user_id: 'u1', elo: 1250, pvp_wins: 5, pvp_losses: 1 }] });
  assert.ok(inspectV2Components(lbView.components).textContents.join('\n').includes('1,250 ELO'));
  const hubRows = buildProfileHubComponents('u1');
  assert.ok(hubRows[1].components[0].toJSON().options.some((o) => o.value === 'pet'));
  const helpCombined = inspectV2Components(buildHelpView().components).textContents.join('\n');
  for (const tok of ['/pet', '/dau', '.pet', '.san', '.dau']) {
    assert.ok(helpCombined.includes(tok), `missing ${tok}`);
  }
});
