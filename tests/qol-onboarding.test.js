import test from 'node:test';
import assert from 'node:assert/strict';
import { initDatabase } from '../src/db/database.js';
import { createRepositories } from '../src/db/repositories.js';
import { autoFillAquarium, addFishToAquarium, getCoinsPerHour } from '../src/game/aquarium.js';
import { openAllChests } from '../src/game/crafting.js';
import { getSellEstimatesByTier } from '../src/game/economy.js';
import { getDashboardHint, getProfileReminders } from '../src/game/hints.js';
import { getVnDateString } from '../src/game/weather.js';

test('Task 1: repo bag filter/sort whitelist and getSellEstimatesByTier', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  repo.getOrCreateUser('u1', 1000);

  const id1 = repo.addFish('u1', { fishId: 'ca_ro', rarity: 'common', weight: 0.4, price: 30, isGiant: false, locked: false, caughtAt: 100 });
  const id2 = repo.addFish('u1', { fishId: 'ca_chep', rarity: 'uncommon', weight: 2.5, price: 120, isGiant: true, locked: false, caughtAt: 200 });
  const id3 = repo.addFish('u1', { fishId: 'ca_ngu', rarity: 'rare', weight: 8.0, price: 400, isGiant: false, locked: true, caughtAt: 300 });
  const id4 = repo.addFish('u1', { fishId: 'ca_map', rarity: 'epic', weight: 15.0, price: 900, isGiant: false, locked: false, caughtAt: 400 });

  assert.equal(repo.countBagFish('u1', 0), 4);
  assert.equal(repo.countBagFish('u1', 0, 'unl'), 3);
  assert.equal(repo.countBagFish('u1', 0, 'lck'), 1);
  assert.equal(repo.countBagFish('u1', 0, 'gia'), 1);
  assert.equal(repo.countBagFish('u1', 0, 'rar'), 2);
  assert.equal(repo.countBagFish('u1', 0, 'invalid_filter'), 4);

  const byPriceDesc = repo.listBagFish('u1', { limit: 10, offset: 0, filter: 'unl', sort: 'pd' });
  assert.deepEqual(byPriceDesc.map((f) => f.id), [id4, id2, id1]);

  const byPriceAsc = repo.listBagFish('u1', { limit: 10, offset: 0, filter: 'all', sort: 'pa' });
  assert.deepEqual(byPriceAsc.map((f) => f.id), [id1, id2, id3, id4]);

  const byWeightDesc = repo.listBagFish('u1', { limit: 10, offset: 0, filter: 'rar', sort: 'wd' });
  assert.deepEqual(byWeightDesc.map((f) => f.id), [id4, id3]);

  const fallbackOrder = repo.listBagFish('u1', { limit: 10, offset: 0, filter: 'bad', sort: 'bad' });
  assert.deepEqual(fallbackOrder.map((f) => f.id), [id4, id3, id2, id1]);

  // Locked rare fish (id3) must be excluded from sell estimates
  const est = getSellEstimatesByTier({ db, repo, userId: 'u1', nowMs: 1000 });
  assert.equal(est.totalCount, 3);
  assert.equal(est.byRarity.common.count, 1);
  assert.equal(est.byRarity.uncommon.count, 1);
  assert.equal(est.byRarity.rare.count, 0);
  assert.equal(est.byRarity.epic.count, 1);
  assert.equal(est.totalCoins, Math.round((30 + 120 + 900) * est.multiplier));

  db.close();
});

test('Task 2: autoFillAquarium ranks by xu/h, banks accrued coins, and respects capacity/empty bag', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  repo.getOrCreateUser('u_aq', 1000);

  // Empty bag -> no_candidates without changing aquarium_last_claim_at
  const emptyRes = autoFillAquarium({ db, repo, userId: 'u_aq', nowMs: 5000 });
  assert.equal(emptyRes.ok, false);
  assert.equal(emptyRes.reason, 'no_candidates');
  assert.equal(repo.getUser('u_aq').aquarium_last_claim_at, 0);

  // Put 1 common fish in aquarium (capacity = 3)
  const existingId = repo.addFish('u_aq', { fishId: 'ca_ro', rarity: 'common', weight: 0.5, price: 250, isGiant: false, locked: false, caughtAt: 1000 });
  addFishToAquarium({ db, repo, userId: 'u_aq', fishRowId: existingId, nowMs: 1000 });

  // Bag candidates: epic 1800 price (180 xu/h) > common 2000 price (80 xu/h) > uncommon 1200 price (60 xu/h)
  const epicId = repo.addFish('u_aq', { fishId: 'ca_map', rarity: 'epic', weight: 10, price: 1800, isGiant: false, locked: false, caughtAt: 2000 });
  const commonHighPriceId = repo.addFish('u_aq', { fishId: 'ca_chep', rarity: 'common', weight: 5, price: 2000, isGiant: false, locked: false, caughtAt: 2000 });
  const uncommonId = repo.addFish('u_aq', { fishId: 'ca_tre', rarity: 'uncommon', weight: 3, price: 1200, isGiant: false, locked: false, caughtAt: 2000 });

  const oneHourLater = 1000 + 3600_000;
  const fillRes = autoFillAquarium({ db, repo, userId: 'u_aq', nowMs: oneHourLater });
  assert.equal(fillRes.ok, true);
  assert.equal(fillRes.addedCount, 2);
  assert.deepEqual(fillRes.addedFish.map((f) => f.id), [epicId, commonHighPriceId]);
  // Existing fish had 10 xu/h accrued over 1h
  assert.equal(fillRes.bankedCoins, getCoinsPerHour({ rarity: 'common', price: 250 }));
  assert.equal(repo.getFishById('u_aq', uncommonId).in_aquarium, 0);

  const fullRes = autoFillAquarium({ db, repo, userId: 'u_aq', nowMs: oneHourLater + 1000 });
  assert.equal(fullRes.ok, false);
  assert.equal(fullRes.reason, 'aquarium_full');

  db.close();
});

test('Task 2: openAllChests opens atomically, handles 0 chests, and enforces maxCount cap', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  repo.getOrCreateUser('u_ch', 1000);
  const startCoins = repo.getUser('u_ch').coins;

  const noneRes = openAllChests({ db, repo, userId: 'u_ch' });
  assert.equal(noneRes.ok, false);
  assert.equal(noneRes.reason, 'no_chests');

  repo.addItem('u_ch', 'wood_chest', 2);
  repo.addItem('u_ch', 'silver_chest', 1);
  repo.addItem('u_ch', 'gold_chest', 1);

  const res = openAllChests({ db, repo, userId: 'u_ch', rng: () => 0.1 });
  assert.equal(res.ok, true);
  assert.equal(res.totalOpened, 4);
  assert.equal(res.remainingTotal, 0);
  assert.equal(res.openedByType.wood_chest, 2);
  assert.equal(res.openedByType.silver_chest, 1);
  assert.equal(res.openedByType.gold_chest, 1);
  assert.ok(res.totalCoins > 0);
  assert.equal(repo.getUser('u_ch').coins, startCoins + res.totalCoins);
  assert.equal(repo.getItemQty('u_ch', 'wood_chest'), 0);
  assert.equal(repo.getItemQty('u_ch', 'silver_chest'), 0);
  assert.equal(repo.getItemQty('u_ch', 'gold_chest'), 0);
  assert.ok(res.itemsAwarded.length > 0);

  // Cap test: 205 chests with maxCount = 200
  repo.addItem('u_ch', 'wood_chest', 205);
  const cappedRes = openAllChests({ db, repo, userId: 'u_ch', rng: () => 0.5, maxCount: 200 });
  assert.equal(cappedRes.ok, true);
  assert.equal(cappedRes.totalOpened, 200);
  assert.equal(cappedRes.remainingTotal, 5);
  assert.equal(repo.getItemQty('u_ch', 'wood_chest'), 5);

  db.close();
});

test('Task 3: getDashboardHint priority order and read-only getProfileReminders', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  const nowMs = Date.UTC(2026, 10, 29, 5, 0, 0);
  const todayVn = getVnDateString(new Date(nowMs));

  const newbie = repo.getOrCreateUser('u_hint', nowMs);
  assert.match(getDashboardHint({ db, repo, userId: 'u_hint', user: newbie, bagCount: 0, nowMs }), /Tân thủ/);

  // Near-full bag overrides quest/zone hints
  const caughtUser = repo.updateUser('u_hint', { total_caught: 5, level: 4, coins: 2000, last_daily_date: todayVn });
  assert.match(getDashboardHint({ db, repo, userId: 'u_hint', user: caughtUser, bagCount: 146, nowMs }), /sắp đầy/);

  // Unclaimed completed quest overrides zone unlock
  db.prepare(`
    INSERT INTO user_quests (user_id, quest_date, quest_type, target_meta, progress, target, reward_coins, reward_xp, claimed)
    VALUES ('u_hint', ?, 'catch_any', '{}', 15, 15, 350, 80, 0)
  `).run(todayVn);
  assert.match(getDashboardHint({ db, repo, userId: 'u_hint', user: caughtUser, bagCount: 10, nowMs }), /Nhiệm vụ/);

  // Mark quest claimed -> zone unlock takes priority (level 4, coins 2000 -> Sông Lớn)
  db.prepare('UPDATE user_quests SET claimed = 1 WHERE user_id = ?').run('u_hint');
  assert.match(getDashboardHint({ db, repo, userId: 'u_hint', user: caughtUser, bagCount: 10, nowMs }), /Sông Lớn/);

  // Unlock song_lon, keep coins 1000 -> affordable rod (rod_fiberglass = 800 xu)
  const unlockedUser = repo.updateUser('u_hint', { unlocked_zones: '["ao_lang","song_lon"]', coins: 1000 });
  assert.match(getDashboardHint({ db, repo, userId: 'u_hint', user: unlockedUser, bagCount: 10, nowMs }), /Cần Sợi Thủy Tinh/);

  // Low level milestone (< 4, not enough for song_lon or rod)
  const lv2 = repo.updateUser('u_hint', { level: 2, coins: 100, unlocked_zones: '["ao_lang"]', equipped_rod: 'rod_bamboo' });
  assert.match(getDashboardHint({ db, repo, userId: 'u_hint', user: lv2, bagCount: 10, nowMs }), /Mục tiêu tiếp/);

  // Settled veteran -> null
  const vet = repo.updateUser('u_hint', { level: 12, coins: 100, last_daily_date: todayVn, equipped_rod: 'rod_carbon' });
  assert.equal(getDashboardHint({ db, repo, userId: 'u_hint', user: vet, bagCount: 10, nowMs }), null);

  // getProfileReminders must remain read-only (0 rows added to user_quests)
  repo.getOrCreateUser('u_rem', nowMs);
  const uRem = repo.updateUser('u_rem', { level: 4, coins: 2000 });
  repo.addItem('u_rem', 'wood_chest', 2);
  const rem = getProfileReminders({
    db,
    repo,
    userId: 'u_rem',
    user: uRem,
    aquariumSummary: { totalClaimable: 120 },
    nowMs
  });
  assert.equal(rem.pendingQuestOrDailyCount, 1);
  assert.ok(rem.items.some((s) => s.includes('điểm danh')));
  assert.ok(rem.items.some((s) => s.includes('2 rương')));
  assert.ok(rem.items.some((s) => s.includes('120 xu')));
  assert.ok(rem.items.some((s) => s.includes('Sông Lớn')));
  const questRowCount = db.prepare('SELECT COUNT(*) AS cnt FROM user_quests WHERE user_id = ?').get('u_rem').cnt;
  assert.equal(questRowCount, 0);

  db.close();
});


