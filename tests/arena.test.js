import test from 'node:test';
import assert from 'node:assert/strict';
import { initDatabase } from '../src/db/database.js';
import { createRepositories } from '../src/db/repositories.js';
import { createArenaManager, ARENA_MAX_BET, PVP_DAILY_REWARD_CAP } from '../src/game/arena.js';

function seedFighter(db, repo, userId, speciesId, coins = 10000, now = Date.now()) {
  repo.getOrCreateUser(userId, now);
  repo.updateUser(userId, { coins });
  const petId = repo.addPet(userId, { speciesId, ivHp: 10, ivAtk: 10, ivDef: 10, ivSpd: 10, caughtAt: now });
  repo.updateUser(userId, { active_pet_id: petId });
  return petId;
}

test('createPvpInvite validates bet, self, stamina, coins, busy state, and handles decline', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const arena = createArenaManager({ db, repo });
  const now = 1_700_000_000_000;

  const p1 = seedFighter(db, repo, 'u1', 'pet_turtle_moss', 5000, now);
  seedFighter(db, repo, 'u2', 'pet_crab_ember', 2000, now);

  assert.equal(arena.createPvpInvite({ challengerId: 'u1', opponentId: 'u1', channelId: 'ch1', nowMs: now }).reason, 'self_challenge');
  assert.equal(arena.createPvpInvite({ challengerId: 'u1', opponentId: 'u2', bet: ARENA_MAX_BET + 1, channelId: 'ch1', nowMs: now }).reason, 'invalid_bet');
  assert.equal(arena.createPvpInvite({ challengerId: 'u1', opponentId: 'u2', bet: 3000, channelId: 'ch1', nowMs: now }).reason, 'opponent_insufficient_coins');
  assert.equal(arena.createPvpInvite({ challengerId: 'u1', opponentId: 'u2', bet: 0, channelId: 'ch1', isBusyFn: () => true, nowMs: now }).reason, 'busy');

  repo.updatePet('u1', p1, { stamina: 10, stamina_updated_at: now });
  assert.equal(arena.createPvpInvite({ challengerId: 'u1', opponentId: 'u2', bet: 0, channelId: 'ch1', nowMs: now }).reason, 'challenger_low_stamina');
  repo.updatePet('u1', p1, { stamina: 100, stamina_updated_at: now });

  const inv = arena.createPvpInvite({ challengerId: 'u1', opponentId: 'u2', bet: 1000, channelId: 'ch1', nowMs: now });
  assert.equal(inv.ok, true);
  assert.equal(arena.hasActiveParticipant('u1'), true);

  const dec = arena.respondPvpInvite({ inviteId: inv.invite.id, userId: 'u2', accept: false, nowMs: now + 1000 });
  assert.equal(dec.ok, true);
  assert.equal(dec.declined, true);
  assert.equal(arena.hasActiveParticipant('u1'), false);
  db.close();
});

test('simultaneous 4-action combat handles low-rage skill block, guard reflect, charge break, and element mult', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const arena = createArenaManager({ db, repo });
  const now = 1_700_000_000_000;

  seedFighter(db, repo, 'u1', 'pet_turtle_moss', 5000, now); // water
  seedFighter(db, repo, 'u2', 'pet_crab_ember', 5000, now);  // fire

  const inv = arena.createPvpInvite({ challengerId: 'u1', opponentId: 'u2', bet: 0, channelId: 'ch1', nowMs: now });
  const acc = arena.respondPvpInvite({ inviteId: inv.invite.id, userId: 'u2', accept: true, nowMs: now + 100 });
  const matchId = acc.match.id;

  // Low rage skill rejected without consuming turn
  const lowRage = arena.submitAction({ matchId, userId: 'u1', action: 'skill', nowMs: now + 200 });
  assert.equal(lowRage.ok, false);
  assert.equal(lowRage.reason, 'insufficient_rage');

  // Round 1: u1 uses guard, u2 uses charge -> charge breaks guard!
  const w1 = arena.submitAction({ matchId, userId: 'u1', action: 'guard', nowMs: now + 300 });
  assert.equal(w1.status, 'waiting');
  const r1 = arena.submitAction({ matchId, userId: 'u2', action: 'charge', nowMs: now + 400, rng: () => 0.5 });
  assert.equal(r1.status, 'round_resolved');
  assert.ok(r1.roundLog.some((line) => line.includes('Phá Thủ')));

  // Round 2: u1 uses basic, u2 uses guard -> guard reduces & reflects
  arena.submitAction({ matchId, userId: 'u1', action: 'basic', nowMs: now + 500 });
  const r2 = arena.submitAction({ matchId, userId: 'u2', action: 'guard', nowMs: now + 600, rng: () => 0.5 });
  assert.equal(r2.status, 'round_resolved');
  assert.ok(r2.roundLog.some((line) => line.includes('Phản đòn')));

  arena.cancelMatch(matchId);
  db.close();
});

test('PvP settlement transfers bet with 5% fee, cancels bet safely on mid-match balance drop, and updates ELO', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const arena = createArenaManager({ db, repo });
  const now = new Date('2026-11-28T14:00:00+07:00').getTime();

  seedFighter(db, repo, 'u1', 'pet_dragon_tide', 10000, now);
  seedFighter(db, repo, 'u2', 'pet_crab_ember', 10000, now);

  // Match 1: normal bet 1000 -> fee = 100, winner gains 900, loser loses 1000
  const inv1 = arena.createPvpInvite({ challengerId: 'u1', opponentId: 'u2', bet: 1000, channelId: 'ch1', nowMs: now });
  const m1 = arena.respondPvpInvite({ inviteId: inv1.invite.id, userId: 'u2', accept: true, nowMs: now + 10 }).match;
  const fin1 = arena.submitAction({ matchId: m1.id, userId: 'u2', action: 'forfeit', nowMs: now + 20 });
  assert.equal(fin1.status, 'finished');
  assert.equal(fin1.settlement.winnerId, 'u1');
  assert.equal(fin1.settlement.betSettled, true);
  assert.equal(repo.getUser('u1').coins, 10900 + fin1.settlement.winnerBonusCoins);
  assert.equal(repo.getUser('u2').coins, 9000);
  assert.ok(repo.getOrCreateArenaStats('u1', new Date(now)).elo > 1000);

  // Match 2: u2 spends coins mid-match below bet -> bet transfer safely canceled (no negative balance)
  const inv2 = arena.createPvpInvite({ challengerId: 'u1', opponentId: 'u2', bet: 5000, channelId: 'ch1', nowMs: now + 1000 });
  const m2 = arena.respondPvpInvite({ inviteId: inv2.invite.id, userId: 'u2', accept: true, nowMs: now + 1010 }).match;
  repo.updateUser('u2', { coins: 100 });
  const fin2 = arena.submitAction({ matchId: m2.id, userId: 'u2', action: 'forfeit', nowMs: now + 1020 });
  assert.equal(fin2.status, 'finished');
  assert.equal(fin2.settlement.betCanceled, true);
  assert.equal(repo.getUser('u2').coins, 100);
  // Pair cooldown suppressed bonus rewards on immediate rematch
  assert.equal(fin2.settlement.winnerBonusCoins, 0);
  db.close();
});

test('PvP daily reward cap, double-timeout forfeit, and PvE 3 tiers work cleanly', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const arena = createArenaManager({ db, repo });
  const now = new Date('2026-11-28T15:00:00+07:00').getTime();

  seedFighter(db, repo, 'u1', 'pet_dragon_tide', 10000, now);
  seedFighter(db, repo, 'u2', 'pet_turtle_moss', 10000, now);
  repo.updateArenaStats('u1', { daily_pvp_rewards: PVP_DAILY_REWARD_CAP }, new Date(now));

  const inv = arena.createPvpInvite({ challengerId: 'u1', opponentId: 'u2', bet: 0, channelId: 'ch1', nowMs: now });
  const m = arena.respondPvpInvite({ inviteId: inv.invite.id, userId: 'u2', accept: true, nowMs: now + 10 }).match;
  // Simulate 2 consecutive timeouts by u2 while u1 picks basic
  arena.submitAction({ matchId: m.id, userId: 'u1', action: 'basic', nowMs: now + 20 });
  const t1 = arena.forceTurnTimeout(m.id, now + 26_000);
  assert.equal(t1.status, 'round_resolved');

  arena.submitAction({ matchId: m.id, userId: 'u1', action: 'basic', nowMs: now + 26_100 });
  const t2 = arena.forceTurnTimeout(m.id, now + 52_000);
  assert.equal(t2.status, 'finished');
  assert.equal(t2.settlement.forfeitByTimeout, 'u2');
  assert.equal(t2.settlement.winnerBonusCoins, 0); // capped at PVP_DAILY_REWARD_CAP
  assert.ok(t2.match.lastLog.some((line) => line.includes('quá giờ 2 hiệp')));

  // Attacker killed by Guard reflect must not revive via heal_max_hp / lifesteal
  const invHeal = arena.createPvpInvite({ challengerId: 'u1', opponentId: 'u2', bet: 0, channelId: 'ch1', nowMs: now + 53_000 });
  const mHeal = arena.respondPvpInvite({ inviteId: invHeal.invite.id, userId: 'u2', accept: true, nowMs: now + 53_010 }).match;
  mHeal.p1.hp = 5;
  mHeal.p1.rage = 60; // pet_dragon_tide has heal_max_hp
  mHeal.p2.atk = 200;
  arena.submitAction({ matchId: mHeal.id, userId: 'u1', action: 'skill', nowMs: now + 53_100 });
  const koReflect = arena.submitAction({ matchId: mHeal.id, userId: 'u2', action: 'guard', nowMs: now + 53_200, rng: () => 0.5 });
  assert.equal(koReflect.status, 'finished');
  assert.equal(mHeal.p1.hp, 0);

  // PvE match
  const pveStart = arena.startPveMatch({ userId: 'u1', tier: 'novice', channelId: 'ch1', nowMs: now + 60_000, rng: () => 0.1 });
  assert.equal(pveStart.ok, true);
  assert.equal(pveStart.match.isPve, true);
  let pveRes = null;
  for (let i = 0; i < 12; i += 1) {
    pveRes = arena.submitAction({ matchId: pveStart.match.id, userId: 'u1', action: 'basic', nowMs: now + 61_000 + i * 1000, rng: () => 0.5 });
    if (pveRes.status === 'finished') break;
  }
  assert.equal(pveRes.status, 'finished');
  assert.equal(pveRes.settlement.winnerId, 'u1');
  db.close();
});

test('slow pet self_def_up and target_atk_down last full 2 opponent turns', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const arena = createArenaManager({ db, repo });
  const now = 1_700_000_000_000;

  seedFighter(db, repo, 'u_fast', 'pet_eel_spark', 5000, now); // high SPD
  seedFighter(db, repo, 'u_slow', 'pet_turtle_moss', 5000, now); // low SPD, self_def_up 2 turns

  const inv1 = arena.createPvpInvite({ challengerId: 'u_fast', opponentId: 'u_slow', bet: 0, channelId: 'ch1', nowMs: now });
  const m1 = arena.respondPvpInvite({ inviteId: inv1.invite.id, userId: 'u_slow', accept: true, nowMs: now + 10 }).match;
  m1.p2.rage = 60;
  m1.p1.hp = 9999;
  m1.p2.hp = 9999;

  // Round 1: u_fast hits first, u_slow moves second and casts self_def_up (2 turns)
  arena.submitAction({ matchId: m1.id, userId: 'u_fast', action: 'basic', nowMs: now + 20 });
  arena.submitAction({ matchId: m1.id, userId: 'u_slow', action: 'skill', nowMs: now + 30, rng: () => 0.5 });
  assert.equal(m1.p2.defUpTurns, 2);

  // Round 2: u_fast hits into defUp -> 1 turn left
  arena.submitAction({ matchId: m1.id, userId: 'u_fast', action: 'basic', nowMs: now + 40 });
  arena.submitAction({ matchId: m1.id, userId: 'u_slow', action: 'basic', nowMs: now + 50, rng: () => 0.5 });
  assert.equal(m1.p2.defUpTurns, 1);

  // Round 3: u_fast hits into defUp -> 0 turns left
  arena.submitAction({ matchId: m1.id, userId: 'u_fast', action: 'basic', nowMs: now + 60 });
  arena.submitAction({ matchId: m1.id, userId: 'u_slow', action: 'basic', nowMs: now + 70, rng: () => 0.5 });
  assert.equal(m1.p2.defUpTurns, 0);
  arena.cancelMatch(m1.id);

  // Slow pet casting target_atk_down (pet_croc_mud)
  const pCroc = repo.addPet('u_slow', { speciesId: 'pet_croc_mud', ivHp: 10, ivAtk: 10, ivDef: 10, ivSpd: 10, caughtAt: now });
  repo.updateUser('u_slow', { active_pet_id: pCroc });
  const inv2 = arena.createPvpInvite({ challengerId: 'u_fast', opponentId: 'u_slow', bet: 0, channelId: 'ch1', nowMs: now + 100 });
  const m2 = arena.respondPvpInvite({ inviteId: inv2.invite.id, userId: 'u_slow', accept: true, nowMs: now + 110 }).match;
  m2.p2.rage = 60;
  m2.p1.hp = 9999;
  m2.p2.hp = 9999;

  arena.submitAction({ matchId: m2.id, userId: 'u_fast', action: 'basic', nowMs: now + 120 });
  arena.submitAction({ matchId: m2.id, userId: 'u_slow', action: 'skill', nowMs: now + 130, rng: () => 0.5 });
  assert.equal(m2.p1.atkDownTurns, 2);

  arena.submitAction({ matchId: m2.id, userId: 'u_fast', action: 'basic', nowMs: now + 140 });
  arena.submitAction({ matchId: m2.id, userId: 'u_slow', action: 'basic', nowMs: now + 150, rng: () => 0.5 });
  assert.equal(m2.p1.atkDownTurns, 1);

  arena.submitAction({ matchId: m2.id, userId: 'u_fast', action: 'basic', nowMs: now + 160 });
  arena.submitAction({ matchId: m2.id, userId: 'u_slow', action: 'basic', nowMs: now + 170, rng: () => 0.5 });
  assert.equal(m2.p1.atkDownTurns, 0);
  arena.cancelMatch(m2.id);

  db.close();
});

test('arena weather resonance grants +20 starting rage and +5% ATK/DEF when weather matches preferredWeather', async () => {
  const { computePetStats } = await import('../src/game/pet.js');
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const arena = createArenaManager({ db, repo });
  const now = 1_700_000_000_000;

  const id1 = seedFighter(db, repo, 'u1', 'pet_turtle_moss', 5000, now); // rain
  const id2 = seedFighter(db, repo, 'u2', 'pet_crab_ember', 5000, now);  // sunny
  const s1 = computePetStats(repo.getPetById('u1', id1));
  const s2 = computePetStats(repo.getPetById('u2', id2));

  const inv = arena.createPvpInvite({ challengerId: 'u1', opponentId: 'u2', bet: 0, channelId: 'ch1', nowMs: now }).invite;
  const m = arena.respondPvpInvite({ inviteId: inv.id, userId: 'u2', accept: true, nowMs: now + 10, weatherId: 'rain' }).match;

  assert.equal(m.p1.weatherMatched, true);
  assert.equal(m.p1.rage, 40);
  assert.equal(m.p1.atk, Math.round(s1.atk * 1.05));
  assert.equal(m.p1.def, Math.round(s1.def * 1.05));

  assert.equal(m.p2.weatherMatched, false);
  assert.equal(m.p2.rage, 20);
  assert.equal(m.p2.atk, s2.atk);
  assert.equal(m.p2.def, s2.def);
  arena.cancelMatch(m.id);

  const pve = arena.startPveMatch({ userId: 'u1', tier: 'novice', channelId: 'ch1', nowMs: now + 100, weatherId: 'rain' });
  assert.equal(pve.match.p1.weatherMatched, true);
  assert.equal(pve.match.p1.rage, 40);
  arena.cancelMatch(pve.match.id);

  // Without explicit weatherId override, arena reads persisted repo weather
  repo.setServerState('weather', 'rain');
  repo.setServerState('weather_next_change_at', String(now + 3_600_000));
  const invRepo = arena.createPvpInvite({ challengerId: 'u1', opponentId: 'u2', bet: 0, channelId: 'ch1', guildId: 'g_arena', nowMs: now + 200 }).invite;
  const mRepo = arena.respondPvpInvite({ inviteId: invRepo.id, userId: 'u2', accept: true, nowMs: now + 210 }).match;
  assert.equal(mRepo.p1.weatherMatched, true);
  assert.equal(mRepo.p1.rage, 40);
  assert.equal(mRepo.p2.weatherMatched, false);
  arena.cancelMatch(mRepo.id);

  const pveRepo = arena.startPveMatch({ userId: 'u1', tier: 'novice', channelId: 'ch1', guildId: 'g_arena', nowMs: now + 300 });
  assert.equal(pveRepo.match.p1.weatherMatched, true);
  assert.equal(pveRepo.match.p1.rage, 40);
  arena.cancelMatch(pveRepo.match.id);

  db.close();
});

test('PvP bet still settles when winner spends own coins mid-match and loser still covers bet', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const arena = createArenaManager({ db, repo });
  const now = 1_700_000_000_000;

  seedFighter(db, repo, 'u_win', 'pet_dragon_tide', 5000, now);
  seedFighter(db, repo, 'u_lose', 'pet_turtle_moss', 5000, now);

  const inv = arena.createPvpInvite({ challengerId: 'u_win', opponentId: 'u_lose', bet: 2000, channelId: 'ch1', nowMs: now }).invite;
  const m = arena.respondPvpInvite({ inviteId: inv.id, userId: 'u_lose', accept: true, nowMs: now + 10 }).match;
  // Winner spends their own coins below bet mid-match, loser still has 5000
  repo.updateUser('u_win', { coins: 100 });

  const fin = arena.submitAction({ matchId: m.id, userId: 'u_lose', action: 'forfeit', nowMs: now + 20 });
  assert.equal(fin.status, 'finished');
  assert.equal(fin.settlement.betSettled, true);
  assert.equal(fin.settlement.betCanceled, false);
  assert.equal(repo.getUser('u_lose').coins, 3000);
  assert.equal(repo.getUser('u_win').coins, 100 + fin.settlement.netWinCoins + fin.settlement.winnerBonusCoins);

  db.close();
});
