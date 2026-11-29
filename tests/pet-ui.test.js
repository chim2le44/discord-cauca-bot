import test from 'node:test';
import assert from 'node:assert/strict';
import { MessageFlags } from 'discord.js';
import { ELEMENT_MAP, PET_MAP } from '../src/data/pets.js';
import { PET_TRAPS } from '../src/data/petItems.js';
import { ZONE_MAP } from '../src/data/zones.js';
import { buildHelpView, buildLeaderboardViewPayload } from '../src/ui/embeds.js';
import { buildLeaderboardComponents, buildProfileHubComponents } from '../src/ui/components.js';
import { THEME } from '../src/ui/theme.js';
import { inspectV2Components } from '../src/ui/v2.js';
import {
  buildPetHubViewPayload,
  buildPetTeamViewPayload,
  buildPetFeedViewPayload,
  buildPetCraftViewPayload,
  buildHuntPrepViewPayload,
  buildHuntSessionView,
  buildHuntResultView,
  buildArenaPveSelectView,
  buildArenaInviteView,
  buildArenaBattleView
} from '../src/ui/petEmbeds.js';

function assertValidV2(payload) {
  assert.ok(Boolean(payload.flags & MessageFlags.IsComponentsV2), 'missing IsComponentsV2 flag');
  assert.equal('content' in payload && payload.content !== undefined, false, 'V2 must omit content');
  assert.equal('embeds' in payload && payload.embeds !== undefined, false, 'V2 must omit embeds');
  const stats = inspectV2Components(payload.components);
  assert.ok(stats.componentCount >= 1 && stats.componentCount <= 40, `componentCount=${stats.componentCount}`);
  assert.ok(stats.textLength <= 4000, `textLength=${stats.textLength}`);
  assert.equal(stats.duplicateCustomIds.length, 0, `duplicates: ${stats.duplicateCustomIds}`);
  assert.ok(stats.actionRows.length <= 5, `actionRows=${stats.actionRows.length}`);
  for (const row of stats.actionRows) {
    assert.ok(row.components.length >= 1 && row.components.length <= 5);
    for (const c of row.components) {
      if (c.options) {
        assert.ok(c.options.length >= 1 && c.options.length <= 25);
      }
    }
  }
  return stats;
}

test('pet, hunt, and arena UI builders stay within Discord V2 limits and use expected customIds', () => {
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
  const user = { user_id: 'u1', coins: 5000, current_zone: 'ao_lang', unlocked_zones: '["ao_lang"]', active_pet_id: 1, pet_capacity: 6 };
  const stats = { elo: 1150, pvp_wins: 4, pvp_losses: 1, pve_wins: 3, daily_hunts: 2, daily_pve_rewards: 2, daily_pvp_rewards: 1 };
  const bonuses = { luckBonus: 18, giantBonus: 0.02, cooldownReductionMs: 0, sellBonus: 0.025, aquariumBonus: 0.025, afkSpeedBonusMs: 0, chestBonus: 0.0375, weatherMatched: true };

  const hubPayload = buildPetHubViewPayload({ username: 'Minh', userId: 'u1', user, activePet: samplePet, stats, bonuses, petCount: 1 });
  const hubStats = assertValidV2(hubPayload);
  assert.equal(hubPayload.components[0].data.accent_color, ELEMENT_MAP.water.color);
  assert.ok(hubStats.mediaUrls.some((u) => u.includes('pet_dragon_tide.png')));
  const hubTxt = hubStats.textContents.join('\n');
  assert.ok(hubTxt.includes('Hợp thời tiết ×1.25'));
  assert.ok(hubTxt.includes('+2.5% giá bán'));
  assert.ok(hubTxt.includes('+2.5% xu Bể cá'));
  assert.ok(hubTxt.includes('+3.8% Rương'));

  const hubNoPet = buildPetHubViewPayload({ username: 'Minh', userId: 'u1', user: { ...user, active_pet_id: 0 }, activePet: null, stats, bonuses, petCount: 0 });
  assertValidV2(hubNoPet);

  assertValidV2(
    buildPetTeamViewPayload({ username: 'Minh', userId: 'u1', pets: [samplePet], selectedPet: samplePet, user, itemMap: new Map([['collar_fang', 1]]) })
  );
  assertValidV2(
    buildPetFeedViewPayload({
      username: 'Minh',
      userId: 'u1',
      pet: samplePet,
      fishList: [{ id: 10, fish_id: 'ca_ro', rarity: 'common', weight: 0.4, price: 30, is_giant: 0 }],
      itemMap: new Map([['pet_cake', 1]])
    })
  );
  assertValidV2(
    buildPetCraftViewPayload({ username: 'Minh', userId: 'u1', user, itemMap: new Map(), category: 'trap' })
  );

  const huntPrepPayload = buildHuntPrepViewPayload({
    username: 'Minh',
    userId: 'u1',
    user,
    zone: ZONE_MAP.ao_lang,
    unlockedZones: ['ao_lang'],
    weather: { name: 'Nắng Đẹp', emoji: '☀️' },
    stats,
    fishList: [{ id: 10, fish_id: 'ca_ro', rarity: 'common', weight: 0.4, price: 30 }],
    itemMap: new Map([['trap_rope', 2]]),
    selectedTrapId: 'trap_rope'
  });
  const huntPrepStats = assertValidV2(huntPrepPayload);
  assert.ok(huntPrepStats.mediaUrls.some((u) => u.includes('kafka_hunt_prep.gif')));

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
  const huntSessionPayload = buildHuntSessionView({ username: 'Minh', userId: 'u1', session });
  const huntSessionStats = assertValidV2(huntSessionPayload);
  assert.ok(huntSessionStats.mediaUrls.some((u) => u.includes('kafka_hunt_encounter.gif')));
  assert.ok(huntSessionStats.mediaUrls.some((u) => u.includes('pet_turtle_moss.png')));

  const huntCatchPayload = buildHuntResultView({
    username: 'Minh',
    userId: 'u1',
    result: { caught: true, convertedToShards: false, species: PET_MAP.pet_turtle_moss, pet: samplePet, fangCount: 1, shardCount: 2, bonusDrops: [] }
  });
  const huntCatchStats = assertValidV2(huntCatchPayload);
  assert.ok(huntCatchStats.mediaUrls.some((u) => u.includes('kafka_hunt_catch.gif')));
  assert.ok(huntCatchStats.mediaUrls.some((u) => u.includes('pet_turtle_moss.png')));

  const huntEscapePayload = buildHuntResultView({
    username: 'Minh',
    userId: 'u1',
    result: { caught: false, species: PET_MAP.pet_turtle_moss, catchChance: 0.4, consolationFang: 1 }
  });
  assert.ok(assertValidV2(huntEscapePayload).mediaUrls.some((u) => u.includes('kafka_hunt_escape.gif')));

  const huntMythicPayload = buildHuntResultView({
    username: 'Minh',
    userId: 'u1',
    result: { caught: true, convertedToShards: false, species: PET_MAP.pet_dragon_tide, pet: samplePet, fangCount: 2, shardCount: 3, bonusDrops: [] }
  });
  assert.ok(assertValidV2(huntMythicPayload).mediaUrls.some((u) => u.includes('kafka_hunt_rare.gif')));

  const pvePayload = buildArenaPveSelectView({ username: 'Minh', userId: 'u1', activePet: samplePet, stats });
  assert.ok(assertValidV2(pvePayload).mediaUrls.some((u) => u.includes('pet_dragon_tide.png')));

  const invite = {
    id: 'inv_1',
    challengerId: 'u1',
    challengerName: 'Minh',
    opponentId: 'u2',
    opponentName: 'Lan',
    bet: 1000,
    challengerStats: { species: PET_MAP.pet_turtle_moss, power: 500 },
    opponentStats: { species: PET_MAP.pet_crab_ember, power: 480 }
  };
  const invitePayload = buildArenaInviteView(invite);
  const inviteStats = assertValidV2(invitePayload);
  assert.ok(inviteStats.mediaUrls.some((u) => u.includes('pet_turtle_moss.png')));
  assert.ok(inviteStats.textContents.join('\n').includes('<@u2>'));

  const expiredInvite = buildArenaInviteView(invite, { disabled: true, statusNotice: '⏱️ Lời mời thách đấu đã hết hạn.' });
  const expiredStats = assertValidV2(expiredInvite);
  assert.equal(expiredInvite.components[0].data.accent_color, THEME.muted);
  assert.ok(expiredStats.textContents.join('\n').includes('đã hết hạn'));
  assert.equal(expiredStats.actionRows[0].components.every((b) => b.disabled === true), true);

  const fighter = { userId: 'u1', displayName: 'Minh', species: PET_MAP.pet_turtle_moss, nickname: 'Rùa', level: 5, stars: 1, element: 'water', maxHp: 200, hp: 150, rage: 60, weatherMatched: true };
  const match = {
    id: 'm_1',
    isPve: false,
    bet: 1000,
    round: 2,
    turnExpiresAt: Date.now() + 20_000,
    p1: fighter,
    p2: { ...fighter, species: PET_MAP.pet_crab_ember, userId: 'u2', displayName: 'Lan', weatherMatched: false },
    pendingActions: new Map([['u1', 'basic']]),
    lastLog: ['Hiệp 1'],
    finished: false
  };
  const battlePayload = buildArenaBattleView({ match });
  const battleStats = assertValidV2(battlePayload);
  assert.ok(battleStats.mediaUrls.some((u) => u.includes('pet_turtle_moss.png')));
  assert.ok(battleStats.mediaUrls.some((u) => u.includes('pet_crab_ember.png')));
  assert.ok(battleStats.textContents.join('\n').includes('🌦️'));
  assert.ok(battleStats.actionRows[0].components[0].custom_id.endsWith(':global'));

  // Local mode deduplicates files when p1 & p2 have identical species
  const prevEnv = process.env.ASSET_BASE_URL;
  process.env.ASSET_BASE_URL = 'local';
  try {
    const mirrorMatch = { ...match, p2: { ...fighter, userId: 'u2', displayName: 'Lan' } };
    const mirrorView = buildArenaBattleView({ match: mirrorMatch });
    assert.equal(mirrorView.files.length, 1);
  } finally {
    if (prevEnv === undefined) delete process.env.ASSET_BASE_URL;
    else process.env.ASSET_BASE_URL = prevEnv;
  }

  const winView = buildArenaBattleView({
    match: { ...match, finished: true },
    settlement: { isDraw: false, isPve: false, winnerId: 'u1', loserId: 'u2', eloDelta: 20, betSettled: true, netWinCoins: 1900, fee: 100, winnerBonusCoins: 0 }
  });
  const winStats = assertValidV2(winView);
  assert.equal(winView.components[0].data.accent_color, THEME.emerald);
  assert.equal(winStats.actionRows[0].components.every((b) => b.disabled === true), true);
  assert.equal(winStats.actionRows.length, 2);
  assert.equal(winStats.actionRows[1].components[0].custom_id, 'pet:home:global');
  assert.equal(Boolean(winStats.actionRows[1].components[0].disabled), false);

  const pveLoseView = buildArenaBattleView({
    match: { ...match, isPve: true, finished: true },
    settlement: { isDraw: false, isPve: true, winnerId: 'npc_novice', loserId: 'u1', coinsGained: 0, itemsGained: [] }
  });
  const pveLoseStats = assertValidV2(pveLoseView);
  assert.equal(pveLoseStats.actionRows.length, 2);
  assert.equal(pveLoseStats.actionRows[1].components[0].custom_id, 'arena:pveview:u1');
  assert.equal(Boolean(pveLoseStats.actionRows[1].components[0].disabled), false);
  assert.equal(pveLoseStats.actionRows[1].components[1].custom_id, 'pet:home:u1');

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
