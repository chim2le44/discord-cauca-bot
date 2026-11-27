import { BOSSES, BOSS_MAP, BOSS_DURATION_MS, BOSS_ATTACK_COOLDOWN_MS, BOSS_CONSOLATION_COINS } from '../data/bosses.js';
import { ITEM_MAP } from '../data/items.js';
import { runInTransaction } from '../db/database.js';
import { xpToNextLevel } from './fishing.js';

export function createBossManager({ db, repo }) {
  let activeBoss = null;

  function getActiveBoss() {
    return activeBoss;
  }

  function clearBoss() {
    activeBoss = null;
  }

  function spawnBoss({ bossId = null, channelId, nowMs = Date.now(), rng = Math.random }) {
    if (activeBoss) {
      return { ok: false, reason: 'boss_active', activeBoss };
    }
    const boss = (bossId && BOSS_MAP[bossId]) || BOSSES[Math.floor(rng() * BOSSES.length)];
    activeBoss = {
      boss,
      hp: boss.maxHp,
      maxHp: boss.maxHp,
      channelId,
      messageId: null,
      startedAt: nowMs,
      expiresAt: nowMs + BOSS_DURATION_MS,
      damageByUser: new Map(),
      cooldowns: new Map(),
      finishing: false
    };
    return { ok: true, bossState: activeBoss };
  }

  function finishBoss(defeated, nowMs = Date.now()) {
    if (!activeBoss || activeBoss.finishing) return null;
    activeBoss.finishing = true;
    const snapshot = activeBoss;
    activeBoss = null;

    const entries = [...snapshot.damageByUser.entries()].sort((a, b) => b[1] - a[1]);
    if (entries.length === 0) {
      return { defeated, bossState: snapshot, payouts: [] };
    }

    const payouts = runInTransaction(db, () => {
      const totalDamage = entries.reduce((sum, [, dmg]) => sum + dmg, 0) || 1;
      const results = [];

      for (let i = 0; i < entries.length; i += 1) {
        const [userId, damage] = entries[i];
        const user = repo.getOrCreateUser(userId, nowMs);

        if (!defeated) {
          repo.updateUser(userId, {
            coins: user.coins + BOSS_CONSOLATION_COINS,
            total_earned: user.total_earned + BOSS_CONSOLATION_COINS
          });
          results.push({ userId, rank: i + 1, damage, coins: BOSS_CONSOLATION_COINS, xp: 0, chestId: null });
          continue;
        }

        const shareCoins = Math.round(snapshot.boss.poolCoins * (damage / totalDamage));
        let coinsGain = snapshot.boss.baseCoins + shareCoins;
        let xp = user.xp + snapshot.boss.xpReward;
        let level = user.level;
        while (xp >= xpToNextLevel(level)) {
          xp -= xpToNextLevel(level);
          level += 1;
          coinsGain += level * 100;
        }

        let chestId = null;
        if (i === 0) chestId = 'gold_chest';
        else if (i <= 2) chestId = 'silver_chest';
        else if (damage >= 50) chestId = 'wood_chest';

        if (chestId) repo.addItem(userId, chestId, 1);

        repo.updateUser(userId, {
          coins: user.coins + coinsGain,
          total_earned: user.total_earned + coinsGain,
          xp,
          level,
          boss_kills: user.boss_kills + 1
        });

        results.push({ userId, rank: i + 1, damage, coins: coinsGain, xp: snapshot.boss.xpReward, chestId });
      }

      return results;
    });

    return { defeated, bossState: snapshot, payouts };
  }

  function attackBoss({ userId, nowMs = Date.now(), rng = Math.random }) {
    if (!activeBoss || activeBoss.finishing) {
      return { ok: false, reason: 'no_boss' };
    }

    if (nowMs >= activeBoss.expiresAt) {
      const timeoutRes = finishBoss(false, nowMs);
      return { ok: false, reason: 'expired', timeoutResult: timeoutRes };
    }

    const cdUntil = activeBoss.cooldowns.get(userId) || 0;
    if (nowMs < cdUntil) {
      return { ok: false, reason: 'cooldown', remainingMs: cdUntil - nowMs };
    }

    const user = repo.getOrCreateUser(userId, nowMs);
    const rod = ITEM_MAP[user.equipped_rod] || ITEM_MAP.rod_bamboo;
    const baseDmg = 25 + (rod.tier || 1) * 12 + Math.floor(rng() * 16);
    const isCrit = rng() < 0.20;
    const damage = isCrit ? Math.round(baseDmg * 1.6) : baseDmg;

    activeBoss.cooldowns.set(userId, nowMs + BOSS_ATTACK_COOLDOWN_MS);
    activeBoss.damageByUser.set(userId, (activeBoss.damageByUser.get(userId) || 0) + damage);
    activeBoss.hp = Math.max(0, activeBoss.hp - damage);
    repo.setServerState('last_activity_at', String(nowMs));

    if (activeBoss.hp <= 0) {
      const finish = finishBoss(true, nowMs);
      return {
        ok: true,
        defeated: true,
        damage,
        isCrit,
        hp: 0,
        maxHp: finish.bossState.maxHp,
        boss: finish.bossState.boss,
        payouts: finish.payouts,
        bossState: finish.bossState
      };
    }

    return {
      ok: true,
      defeated: false,
      damage,
      isCrit,
      hp: activeBoss.hp,
      maxHp: activeBoss.maxHp,
      boss: activeBoss.boss,
      bossState: activeBoss
    };
  }

  return {
    getActiveBoss,
    spawnBoss,
    attackBoss,
    finishBoss,
    clearBoss
  };
}
