import test from 'node:test';
import assert from 'node:assert/strict';
import { initDatabase } from '../src/db/database.js';
import { createRepositories } from '../src/db/repositories.js';
import { castRod } from '../src/game/fishing.js';
import { sellFish } from '../src/game/economy.js';
import { getAquariumSummary } from '../src/game/aquarium.js';
import { getAfkSummary } from '../src/game/afk.js';
import { advanceQuests } from '../src/game/quests.js';
import { evaluateAndUnlockTitles } from '../src/game/titles.js';
import { getLeaderboard } from '../src/game/leaderboard.js';
import {
  MAX_PET_LEVEL,
  petXpToNextLevel,
  applyPetXp,
  getEffectiveStamina,
  getIvSummary,
  computePetStats,
  getActivePetBonuses,
  setActivePet,
  togglePetLock,
  renamePet,
  feedPetWithFish,
  usePetFoodItem,
  equipPetGear,
  evolvePet,
  releasePet,
  upgradePetCapacity,
  craftPetRecipe,
  buyPetShopItem
} from '../src/game/pet.js';

test('pet stats, IV grade, XP curve, and lazy stamina regen follow spec', () => {
  assert.equal(petXpToNextLevel(1), 120);
  assert.equal(getIvSummary({ iv_hp: 15, iv_atk: 15, iv_def: 14, iv_spd: 14 }).grade, 'SS');
  assert.equal(getIvSummary({ iv_hp: 0, iv_atk: 0, iv_def: 0, iv_spd: 0 }).grade, 'C');

  const pet = {
    species_id: 'pet_turtle_moss',
    level: 10,
    xp: 0,
    stars: 2,
    iv_hp: 10,
    iv_atk: 10,
    iv_def: 10,
    iv_spd: 10,
    stamina: 40,
    stamina_updated_at: 1_000_000,
    equip_collar: 'collar_fang',
    equip_armor: '',
    equip_crest: ''
  };
  const stats = computePetStats(pet);
  // maxHp = Math.round((135 + 40 + 9*10) * 1.18) + 0 = Math.round(265 * 1.18) = 313
  assert.equal(stats.maxHp, 313);
  // atk = Math.round((22 + 20 + 9*2.2) * 1.18) + 8 = Math.round(61.8 * 1.18) + 8 = 73 + 8 = 81
  assert.equal(stats.atk, 81);

  const regen = getEffectiveStamina(pet, 1_000_000 + 65 * 60_000);
  assert.equal(regen.stamina, 60);
  assert.equal(regen.regenerated, true);

  const capped = applyPetXp({ level: MAX_PET_LEVEL, xp: 10 }, 5000);
  assert.equal(capped.level, MAX_PET_LEVEL);
  assert.equal(capped.xp, 0);
});

test('feedPetWithFish blocks locked/aquarium fish and feeds unlocked fish atomically', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  repo.getOrCreateUser('u1');
  const petId = repo.addPet('u1', { speciesId: 'pet_crab_ember', ivHp: 5, ivAtk: 5, ivDef: 5, ivSpd: 5 });
  repo.updatePet('u1', petId, { stamina: 20 });

  const fLocked = repo.addFish('u1', { fishId: 'ca_ro', rarity: 'common', weight: 0.5, price: 100, locked: true });
  const fAq = repo.addFish('u1', { fishId: 'ca_ro', rarity: 'common', weight: 0.5, price: 100 });
  db.prepare('UPDATE inventory_fish SET in_aquarium = 1 WHERE id = ?').run(fAq);

  const bad1 = feedPetWithFish({ db, repo, userId: 'u1', petId, fishRowIds: [fLocked] });
  assert.equal(bad1.ok, false);
  const bad2 = feedPetWithFish({ db, repo, userId: 'u1', petId, fishRowIds: [fAq] });
  assert.equal(bad2.ok, false);

  const fValid = repo.addFish('u1', { fishId: 'ca_ro', rarity: 'common', weight: 0.4, price: 30 });
  const partialBad = feedPetWithFish({ db, repo, userId: 'u1', petId, fishRowIds: [fValid, fLocked] });
  assert.equal(partialBad.ok, false);
  assert.ok(repo.getFishById('u1', fValid), 'valid fish must not be deleted when batch contains locked fish');
  const dupBad = feedPetWithFish({ db, repo, userId: 'u1', petId, fishRowIds: [fValid, fValid] });
  assert.equal(dupBad.ok, false);
  assert.ok(repo.getFishById('u1', fValid), 'valid fish must not be deleted on duplicate IDs');

  const fOk = repo.addFish('u1', { fishId: 'ca_chep_vang', rarity: 'rare', weight: 2.0, price: 300, isGiant: true });
  const ok = feedPetWithFish({ db, repo, userId: 'u1', petId, fishRowIds: [fOk] });
  assert.equal(ok.ok, true);
  assert.equal(ok.fedCount, 1);
  assert.ok(ok.expGained >= 170);
  assert.equal(repo.getFishById('u1', fOk), null);
  db.close();
});

test('equipPetGear enforces shared inventory counts and releasePet blocks locked/active pet', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  repo.getOrCreateUser('u1');
  const p1 = repo.addPet('u1', { speciesId: 'pet_turtle_moss' });
  const p2 = repo.addPet('u1', { speciesId: 'pet_crab_ember' });
  repo.addItem('u1', 'collar_fang', 1);

  assert.equal(equipPetGear({ db, repo, userId: 'u1', petId: p1, itemId: 'collar_fang' }).ok, true);
  const conflict = equipPetGear({ db, repo, userId: 'u1', petId: p2, itemId: 'collar_fang' });
  assert.equal(conflict.ok, false);
  assert.equal(conflict.reason, 'all_equipped');

  repo.addItem('u1', 'collar_fang', 1);
  assert.equal(equipPetGear({ db, repo, userId: 'u1', petId: p2, itemId: 'collar_fang' }).ok, true);

  setActivePet({ db, repo, userId: 'u1', petId: p1 });
  assert.equal(releasePet({ db, repo, userId: 'u1', petId: p1 }).reason, 'active_pet');

  togglePetLock({ db, repo, userId: 'u1', petId: p2 });
  assert.equal(releasePet({ db, repo, userId: 'u1', petId: p2 }).reason, 'locked');

  togglePetLock({ db, repo, userId: 'u1', petId: p2 });
  const rel = releasePet({ db, repo, userId: 'u1', petId: p2 });
  assert.equal(rel.ok, true);
  assert.equal(rel.shardsGained, 1);
  assert.equal(repo.getPetById('u1', p2), null);
  db.close();
});

test('evolution, iv_tonic, crafting, shop, capacity upgrade, and 2-way fishing bonuses enforce caps', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const now = 1_700_000_000_000;
  repo.getOrCreateUser('u1', now);
  repo.updateUser('u1', { coins: 50000 });

  const petId = repo.addPet('u1', { speciesId: 'pet_dragon_tide', ivHp: 1, ivAtk: 1, ivDef: 1, ivSpd: 1, caughtAt: now });
  repo.updatePet('u1', petId, { level: 20 });
  repo.addItem('u1', 'evo_stone', 3);
  repo.addItem('u1', 'iv_tonic', 1);
  repo.addItem('u1', 'collar_abyss', 1);
  repo.addItem('u1', 'armor_dragon', 1);
  repo.addItem('u1', 'crest_mythic', 1);

  assert.equal(evolvePet({ db, repo, userId: 'u1', petId }).newStars, 2);
  assert.equal(evolvePet({ db, repo, userId: 'u1', petId }).newStars, 3);
  const tonicRes = usePetFoodItem({ db, repo, userId: 'u1', petId, itemId: 'iv_tonic', nowMs: now });
  assert.equal(tonicRes.ok, true);
  assert.ok(tonicRes.ivSum >= 30);

  equipPetGear({ db, repo, userId: 'u1', petId, itemId: 'collar_abyss' });
  equipPetGear({ db, repo, userId: 'u1', petId, itemId: 'armor_dragon' });
  equipPetGear({ db, repo, userId: 'u1', petId, itemId: 'crest_mythic' });
  setActivePet({ db, repo, userId: 'u1', petId });
  renamePet({ db, repo, userId: 'u1', petId, nickname: 'Long Bảo' });

  const bonuses = getActivePetBonuses(repo, 'u1');
  assert.ok(bonuses.luckBonus > 0 && bonuses.luckBonus <= 45);
  assert.ok(bonuses.giantBonus <= 0.06);
  assert.ok(bonuses.cooldownReductionMs <= 400);
  assert.ok(bonuses.sellBonus <= 0.10);
  assert.ok(bonuses.aquariumBonus <= 0.18);
  assert.ok(bonuses.afkSpeedBonusMs <= 10_000);
  assert.ok(bonuses.chestBonus <= 0.25);

  // Verify 2-way hooks into fishing, sell, aquarium, AFK, quests, titles, leaderboard
  const fId = repo.addFish('u1', { fishId: 'ca_ro', rarity: 'common', weight: 0.4, price: 100 });
  const sellRes = sellFish({ db, repo, userId: 'u1', scope: 'all', nowMs: now });
  assert.ok(sellRes.totalCoins > 100);

  const aqFish = repo.addFish('u1', { fishId: 'ca_koi_hoang_kim', rarity: 'legendary', weight: 5, price: 1000 });
  db.prepare('UPDATE inventory_fish SET in_aquarium = 1 WHERE id = ?').run(aqFish);
  repo.updateUser('u1', { aquarium_last_claim_at: now - 3600_000 });
  const aqSummary = getAquariumSummary(repo, 'u1', now);
  assert.ok(aqSummary.accruedCoins > 120);

  const afkSummary = getAfkSummary(repo, 'u1', '', now);
  assert.ok(afkSummary.totalLuck >= bonuses.luckBonus);

  const castRes = castRod({ db, repo, userId: 'u1', nowMs: now, rng: () => 0.99 });
  assert.equal(castRes.ok, true);
  assert.ok(castRes.totalLuck >= bonuses.luckBonus);

  repo.addItem('u1', 'beast_fang', 2);
  repo.addItem('u1', 'driftwood', 2);
  const craftRes = craftPetRecipe({ db, repo, userId: 'u1', recipeId: 'craft_trap_steel' });
  assert.equal(craftRes.ok, true);
  assert.equal(buyPetShopItem({ db, repo, userId: 'u1', itemId: 'trap_rope', quantity: 2 }).ok, true);
  assert.equal(upgradePetCapacity({ db, repo, userId: 'u1' }).newCapacity, 8);

  repo.updateArenaStats('u1', { elo: 1250, pvp_wins: 5 });
  const unlocked = evaluateAndUnlockTitles(db, repo, 'u1', now);
  const ids = unlocked.map((t) => t.id);
  assert.ok(ids.includes('title_pet_legend'));
  assert.ok(ids.includes('title_pet_evo_3'));
  assert.ok(ids.includes('title_arena_elo_1200'));

  const lb = getLeaderboard(db, 'arena_elo', 5);
  assert.equal(lb[0].user_id, 'u1');
  assert.equal(lb[0].elo, 1250);

  // Quest hooks accept hunt_pet and win_arena
  db.prepare("INSERT INTO user_quests (user_id, quest_date, quest_type, progress, target, reward_coins, reward_xp) VALUES ('u1', '2026-11-28', 'hunt_pet', 0, 2, 500, 110)").run();
  db.prepare("INSERT INTO user_quests (user_id, quest_date, quest_type, progress, target, reward_coins, reward_xp) VALUES ('u1', '2026-11-28', 'win_arena', 0, 1, 550, 120)").run();
  advanceQuests(db, 'u1', { type: 'hunt', amount: 1 }, new Date('2026-11-28T12:00:00+07:00'));
  const qAfter = advanceQuests(db, 'u1', { type: 'arena_win', amount: 1 }, new Date('2026-11-28T12:00:00+07:00'));
  assert.equal(qAfter.find((q) => q.quest_type === 'hunt_pet').progress, 1);
  assert.equal(qAfter.find((q) => q.quest_type === 'win_arena').progress, 1);
  db.close();
});

test('getActivePetBonuses applies 1.25x resonance within caps only when weather matches preferredWeather', async () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  repo.getOrCreateUser('u_w');
  const pCrab = repo.addPet('u_w', { speciesId: 'pet_crab_ember' }); // preferredWeather: 'sunny', luck: 5, sellBonus: 0.02
  setActivePet({ db, repo, userId: 'u_w', petId: pCrab });

  const base = getActivePetBonuses(repo, 'u_w');
  assert.equal(base.weatherMatched, false);
  assert.equal(base.luckBonus, 5);
  assert.equal(base.sellBonus, 0.02);

  const wrongWeather = getActivePetBonuses(repo, 'u_w', 'rain');
  assert.equal(wrongWeather.weatherMatched, false);
  assert.equal(wrongWeather.luckBonus, 5);

  const matched = getActivePetBonuses(repo, 'u_w', 'sunny');
  assert.equal(matched.weatherMatched, true);
  assert.equal(matched.luckBonus, 6);
  assert.equal(matched.sellBonus, 0.025);

  // Capped even at max level/stars + gear
  const pDragon = repo.addPet('u_w', { speciesId: 'pet_dragon_tide' });
  repo.updatePet('u_w', pDragon, { level: MAX_PET_LEVEL, stars: 3 });
  repo.addItem('u_w', 'collar_abyss', 1);
  repo.addItem('u_w', 'crest_mythic', 1);
  equipPetGear({ db, repo, userId: 'u_w', petId: pDragon, itemId: 'collar_abyss' });
  equipPetGear({ db, repo, userId: 'u_w', petId: pDragon, itemId: 'crest_mythic' });
  setActivePet({ db, repo, userId: 'u_w', petId: pDragon });

  const cappedMatched = getActivePetBonuses(repo, 'u_w', 'blood_moon');
  assert.equal(cappedMatched.weatherMatched, true);
  assert.ok(cappedMatched.luckBonus <= 45);
  assert.ok(cappedMatched.sellBonus <= 0.10);
  assert.ok(cappedMatched.aquariumBonus <= 0.18);

  // Verify remaining 4 caps (giantBonus, cooldownReductionMs, afkSpeedBonusMs, chestBonus) under matched weather
  const pAbyss = repo.addPet('u_w', { speciesId: 'pet_eel_abyss' }); // storm: cd, afkSpeed
  repo.updatePet('u_w', pAbyss, { level: MAX_PET_LEVEL, stars: 3 });
  setActivePet({ db, repo, userId: 'u_w', petId: pAbyss });
  const stormMatched = getActivePetBonuses(repo, 'u_w', 'storm');
  assert.equal(stormMatched.weatherMatched, true);
  assert.ok(stormMatched.cooldownReductionMs <= 400);
  assert.ok(stormMatched.afkSpeedBonusMs <= 10_000);

  const pKraken = repo.addPet('u_w', { speciesId: 'pet_kraken_abyss' }); // blood_moon: giantBonus, chestBonus
  repo.updatePet('u_w', pKraken, { level: MAX_PET_LEVEL, stars: 3 });
  setActivePet({ db, repo, userId: 'u_w', petId: pKraken });
  const bloodMatched = getActivePetBonuses(repo, 'u_w', 'blood_moon');
  assert.equal(bloodMatched.weatherMatched, true);
  assert.ok(bloodMatched.giantBonus <= 0.06);
  assert.ok(bloodMatched.chestBonus <= 0.25);

  // Integration with persisted server weather across fishing, economy, aquarium, and AFK
  const { getSellEstimate } = await import('../src/game/economy.js');
  const { claimAquariumCoins } = await import('../src/game/aquarium.js');
  const { startAfk, settleAfk } = await import('../src/game/afk.js');
  const now = 1_700_000_000_000;
  repo.setServerState('weather', 'sunny');
  repo.setServerState('weather_next_change_at', String(now + 3_600_000));
  setActivePet({ db, repo, userId: 'u_w', petId: pCrab }); // sunny: sellBonus 0.025 (vs 0.02), luck 6 (vs 5)
  repo.addFish('u_w', { fishId: 'ca_ro', rarity: 'common', weight: 0.4, price: 1000 });
  const estMatched = getSellEstimate({ db, repo, userId: 'u_w', guildId: 'g_int', nowMs: now });
  assert.equal(estMatched.multiplier, Number((1 + 0.10 + 0.025).toFixed(2)));
  const sellRes = sellFish({ db, repo, userId: 'u_w', scope: 'all', guildId: 'g_int', nowMs: now });
  assert.equal(sellRes.multiplier, estMatched.multiplier);

  const castMatched = castRod({ db, repo, userId: 'u_w', guildId: 'g_int', nowMs: now, rng: () => 0.1 });
  assert.equal(castMatched.totalLuck, 6);

  // Switch to rain for pet_turtle_moss -> aquariumBonus 0.02 -> 0.025, AFK uses server weather
  const pTurtle = repo.addPet('u_w', { speciesId: 'pet_turtle_moss' });
  setActivePet({ db, repo, userId: 'u_w', petId: pTurtle });
  repo.setServerState('weather', 'rain');
  repo.setServerState('weather_next_change_at', String(now + 3_600_000));
  const aqFish = repo.addFish('u_w', { fishId: 'ca_koi_hoang_kim', rarity: 'legendary', weight: 5, price: 1000 });
  db.prepare('UPDATE inventory_fish SET in_aquarium = 1 WHERE id = ?').run(aqFish);
  repo.updateUser('u_w', { aquarium_last_claim_at: now - 3_600_000 });
  const aqSum = getAquariumSummary(repo, 'u_w', now, 'g_int');
  assert.equal(aqSum.ratePerHour, Math.round(120 * 1.025));
  const aqClaim = claimAquariumCoins({ db, repo, userId: 'u_w', guildId: 'g_int', nowMs: now });
  assert.equal(aqClaim.claimedCoins, 123);

  const afkStart = startAfk({ db, repo, userId: 'u_w', guildId: 'g_int', nowMs: now });
  assert.equal(afkStart.ok, true);
  assert.equal(afkStart.session.total_luck, 25); // 20 rain + 5 matched turtle luck
  const afkSum = getAfkSummary(repo, 'u_w', 'g_int', now + 600_000);
  assert.equal(afkSum.totalLuck, 25);
  const afkSettle = settleAfk({ db, repo, userId: 'u_w', guildId: 'g_int', keepRunning: false, nowMs: now + 600_000, rng: () => 0.99 });
  assert.equal(afkSettle.ok, true);

  db.close();
});
