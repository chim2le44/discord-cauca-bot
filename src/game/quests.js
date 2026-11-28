import { RARITY_KEYS } from '../data/fish.js';
import { runInTransaction } from '../db/database.js';
import { applyXp } from './fishing.js';
import { getVnDateString } from './weather.js';

export const DAILY_REWARDS = [
  { day: 1, coins: 300, items: [{ itemId: 'bait_worm', quantity: 5 }] },
  { day: 2, coins: 450, items: [{ itemId: 'bait_shrimp', quantity: 5 }] },
  { day: 3, coins: 600, items: [{ itemId: 'wood_chest', quantity: 1 }] },
  { day: 4, coins: 850, items: [{ itemId: 'bait_squid', quantity: 5 }] },
  { day: 5, coins: 1100, items: [{ itemId: 'silver_chest', quantity: 1 }] },
  { day: 6, coins: 1500, items: [{ itemId: 'bait_glow', quantity: 4 }] },
  { day: 7, coins: 2000, items: [{ itemId: 'gold_chest', quantity: 1 }, { itemId: 'bait_glow', quantity: 5 }] }
];

const THIRD_QUEST_POOL = [
  { quest_type: 'sell_coins', target: 1500, reward_coins: 500, reward_xp: 110, label: 'Bán cá kiếm 1,500 xu' },
  { quest_type: 'open_chest', target: 1, reward_coins: 450, reward_xp: 100, label: 'Mở 1 Rương Kho Báu' },
  { quest_type: 'harvest_aquarium', target: 1, reward_coins: 400, reward_xp: 90, label: 'Thu hoạch xu Bể cá 1 lần' },
  { quest_type: 'hunt_pet', target: 2, reward_coins: 500, reward_xp: 110, label: 'Đi săn Thủy Thú 2 lần' },
  { quest_type: 'win_arena', target: 1, reward_coins: 550, reward_xp: 120, label: 'Thắng 1 trận Đấu Trường' }
];

export const QUEST_LABELS = {
  catch_any: 'Câu 15 con cá bất kỳ',
  catch_rare_plus: 'Câu 3 con cá từ bậc Hiếm trở lên',
  sell_coins: 'Bán cá kiếm 1,500 xu',
  open_chest: 'Mở 1 Rương Kho Báu',
  harvest_aquarium: 'Thu hoạch xu Bể cá 1 lần',
  hunt_pet: 'Đi săn Thủy Thú 2 lần',
  win_arena: 'Thắng 1 trận Đấu Trường'
};

export function claimDaily({ db, repo, userId, now = new Date() }) {
  const todayVn = getVnDateString(now);
  const yesterdayVn = getVnDateString(new Date(now.getTime() - 86_400_000));
  const nextResetAt = Date.parse(`${todayVn}T00:00:00+07:00`) + 86_400_000;

  return runInTransaction(db, () => {
    const user = repo.getOrCreateUser(userId, now.getTime());
    if (user.last_daily_date === todayVn) {
      return { ok: false, reason: 'already_claimed', streak: user.daily_streak, nextResetAt };
    }

    const streak = user.last_daily_date === yesterdayVn ? user.daily_streak + 1 : 1;
    const dayIndex = (streak - 1) % DAILY_REWARDS.length;
    const reward = DAILY_REWARDS[dayIndex];

    const res = db.prepare(`
      UPDATE users
      SET last_daily_date = ?, daily_streak = ?, coins = coins + ?, total_earned = total_earned + ?
      WHERE user_id = ? AND last_daily_date != ?
    `).run(todayVn, streak, reward.coins, reward.coins, userId, todayVn);

    if (res.changes === 0) {
      return { ok: false, reason: 'already_claimed', streak: user.daily_streak, nextResetAt };
    }

    for (const item of reward.items) {
      repo.addItem(userId, item.itemId, item.quantity);
    }

    return { ok: true, streak, dayIndex: dayIndex + 1, reward, nextResetAt, newBalance: repo.getUser(userId).coins };
  });
}

export function getOrGenerateDailyQuests(db, repo, userId, now = new Date()) {
  const todayVn = getVnDateString(now);
  const selectStmt = db.prepare('SELECT * FROM user_quests WHERE user_id = ? AND quest_date = ? ORDER BY id ASC');
  const existing = selectStmt.all(userId, todayVn);
  if (existing.length > 0) return existing;

  return runInTransaction(db, () => {
    repo.getOrCreateUser(userId, now.getTime());
    const recheck = selectStmt.all(userId, todayVn);
    if (recheck.length > 0) return recheck;

    const baseThirdPool = THIRD_QUEST_POOL.slice(0, 3);
    const hasPet = (repo.countUserPets?.(userId) || 0) > 0;
    const pool = hasPet ? THIRD_QUEST_POOL : baseThirdPool;
    const third = pool[Math.floor(Math.random() * pool.length)];
    const defs = [
      { quest_type: 'catch_any', target: 15, reward_coins: 350, reward_xp: 80 },
      { quest_type: 'catch_rare_plus', target: 3, reward_coins: 550, reward_xp: 120 },
      third
    ];

    const insertStmt = db.prepare(`
      INSERT INTO user_quests (user_id, quest_date, quest_type, target_meta, progress, target, reward_coins, reward_xp, claimed)
      VALUES (?, ?, ?, '{}', 0, ?, ?, ?, 0)
    `);
    for (const q of defs) {
      insertStmt.run(userId, todayVn, q.quest_type, q.target, q.reward_coins, q.reward_xp);
    }
    return selectStmt.all(userId, todayVn);
  });
}

export function advanceQuests(db, userId, event, now = new Date(), repo = null) {
  const todayVn = getVnDateString(now);
  if (repo) {
    getOrGenerateDailyQuests(db, repo, userId, now);
  }
  const incStmt = db.prepare(`
    UPDATE user_quests
    SET progress = MIN(target, progress + ?)
    WHERE user_id = ? AND quest_date = ? AND quest_type = ? AND claimed = 0
  `);

  const amount = Math.max(1, Math.floor(event.amount || 1));
  if (event.type === 'catch') {
    incStmt.run(amount, userId, todayVn, 'catch_any');
    if (RARITY_KEYS.indexOf(event.rarity) >= RARITY_KEYS.indexOf('rare')) {
      incStmt.run(amount, userId, todayVn, 'catch_rare_plus');
    }
  } else if (event.type === 'sell') {
    incStmt.run(amount, userId, todayVn, 'sell_coins');
  } else if (event.type === 'chest') {
    incStmt.run(amount, userId, todayVn, 'open_chest');
  } else if (event.type === 'aquarium') {
    incStmt.run(amount, userId, todayVn, 'harvest_aquarium');
  } else if (event.type === 'hunt') {
    incStmt.run(amount, userId, todayVn, 'hunt_pet');
  } else if (event.type === 'arena_win') {
    incStmt.run(amount, userId, todayVn, 'win_arena');
  }

  return db.prepare('SELECT * FROM user_quests WHERE user_id = ? AND quest_date = ? ORDER BY id ASC').all(userId, todayVn);
}

export function claimCompletedQuests(db, userId, now = new Date()) {
  const todayVn = getVnDateString(now);

  return runInTransaction(db, () => {
    const ready = db.prepare(`
      SELECT * FROM user_quests
      WHERE user_id = ? AND quest_date = ? AND claimed = 0 AND progress >= target
    `).all(userId, todayVn);

    if (ready.length === 0) {
      return { claimedCount: 0, totalCoins: 0, totalXp: 0, leveledUp: false };
    }

    const markStmt = db.prepare('UPDATE user_quests SET claimed = 1 WHERE id = ? AND user_id = ? AND claimed = 0');
    let claimedCount = 0;
    let totalCoins = 0;
    let totalXp = 0;

    for (const q of ready) {
      if (markStmt.run(q.id, userId).changes === 1) {
        claimedCount += 1;
        totalCoins += q.reward_coins;
        totalXp += q.reward_xp;
      }
    }

    if (claimedCount === 0) {
      return { claimedCount: 0, totalCoins: 0, totalXp: 0, leveledUp: false };
    }

    const user = db.prepare('SELECT * FROM users WHERE user_id = ?').get(userId);
    const { xp, level, levelUpCoins, leveledUp } = applyXp(user, totalXp);

    const coinsGain = totalCoins + levelUpCoins;
    db.prepare('UPDATE users SET coins = coins + ?, total_earned = total_earned + ?, xp = ?, level = ? WHERE user_id = ?')
      .run(coinsGain, coinsGain, xp, level, userId);

    return { claimedCount, totalCoins: coinsGain, totalXp, leveledUp, newLevel: level };
  });
}
