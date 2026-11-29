import { BOSSES, BOSS_MAP, BOSS_DURATION_MS, BOSS_ATTACK_COOLDOWN_MS, BOSS_CONSOLATION_COINS } from '../data/bosses.js';
import { ITEM_MAP } from '../data/items.js';
import { runInTransaction } from '../db/database.js';
import { guildStateKey } from '../db/repositories.js';
import { applyXp } from './fishing.js';
import { MAX_PET_LEVEL, applyPetXp, computePetStats } from './pet.js';

function computePetBossAssist(repo, user) {
  if (!user?.active_pet_id || !repo.getPetById) return null;
  const pet = repo.getPetById(user.user_id, user.active_pet_id);
  if (!pet) return null;
  const stats = computePetStats(pet);
  if (!stats) return null;
  const rawBonusDamage = Math.min(45, Math.max(8, Math.round(stats.power / 35)));
  return {
    petId: pet.id,
    name: pet.nickname || stats.species.name,
    emoji: stats.species.emoji,
    rawBonusDamage
  };
}

function getPetDropsForRank(rankIndex, damage) {
  if (rankIndex === 0) {
    return [
      { itemId: 'evo_stone', quantity: 1 },
      { itemId: 'abyss_soul', quantity: 2 },
      { itemId: 'beast_fang', quantity: 3 }
    ];
  }
  if (rankIndex <= 2) {
    return [
      { itemId: 'abyss_soul', quantity: 1 },
      { itemId: 'beast_fang', quantity: 2 }
    ];
  }
  if (damage >= 50) {
    return [{ itemId: 'beast_fang', quantity: 2 }];
  }
  return [];
}

export function createBossManager({ db, repo }) {
  const activeBosses = new Map();

  function keyOf(guildId = '') {
    return guildId || 'default';
  }

  function getActiveBoss(guildId = '') {
    return activeBosses.get(keyOf(guildId)) || null;
  }

  function listActiveBosses() {
    return [...activeBosses.values()];
  }

  function clearBoss(guildId = '') {
    activeBosses.delete(keyOf(guildId));
  }

  function spawnBoss({ bossId = null, channelId, guildId = '', nowMs = Date.now(), rng = Math.random }) {
    const key = keyOf(guildId);
    const existing = activeBosses.get(key);
    if (existing) {
      return { ok: false, reason: 'boss_active', activeBoss: existing };
    }
    const boss = (bossId && BOSS_MAP[bossId]) || BOSSES[Math.floor(rng() * BOSSES.length)];
    const bossState = {
      boss,
      hp: boss.maxHp,
      maxHp: boss.maxHp,
      guildId,
      channelId,
      messageId: null,
      startedAt: nowMs,
      expiresAt: nowMs + BOSS_DURATION_MS,
      damageByUser: new Map(),
      cooldowns: new Map(),
      finishing: false,
      lastEditAt: 0
    };
    activeBosses.set(key, bossState);
    return { ok: true, bossState };
  }

  function finishBoss(defeated, nowMs = Date.now(), guildId = '') {
    const key = keyOf(guildId);
    const activeBoss = activeBosses.get(key);
    if (!activeBoss || activeBoss.finishing) return null;
    activeBoss.finishing = true;
    const snapshot = activeBoss;
    activeBosses.delete(key);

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
          results.push({ userId, rank: i + 1, damage, coins: BOSS_CONSOLATION_COINS, xp: 0, chestId: null, petDrops: [], petExp: 0 });
          continue;
        }

        const shareCoins = Math.round(snapshot.boss.poolCoins * (damage / totalDamage));
        let coinsGain = snapshot.boss.baseCoins + shareCoins;
        const { xp, level, levelUpCoins } = applyXp(user, snapshot.boss.xpReward);
        coinsGain += levelUpCoins;

        let chestId = null;
        if (i === 0) chestId = 'gold_chest';
        else if (i <= 2) chestId = 'silver_chest';
        else if (damage >= 50) chestId = 'wood_chest';

        if (chestId) repo.addItem(userId, chestId, 1);

        const petDrops = getPetDropsForRank(i, damage);
        for (const drop of petDrops) {
          repo.addItem(userId, drop.itemId, drop.quantity);
        }

        let petExp = 0;
        if (user.active_pet_id && repo.getPetById && repo.updatePet) {
          const pet = repo.getPetById(userId, user.active_pet_id);
          if (pet && (pet.level || 1) < MAX_PET_LEVEL) {
            const gain = 25 + Math.round(snapshot.boss.xpReward * 0.15);
            const nextPet = applyPetXp(pet, gain);
            repo.updatePet(userId, pet.id, { level: nextPet.level, xp: nextPet.xp });
            petExp = gain;
          }
        }

        repo.updateUser(userId, {
          coins: user.coins + coinsGain,
          total_earned: user.total_earned + coinsGain,
          xp,
          level,
          boss_kills: user.boss_kills + 1
        });

        results.push({ userId, rank: i + 1, damage, coins: coinsGain, xp: snapshot.boss.xpReward, chestId, petDrops, petExp });
      }

      return results;
    });

    return { defeated, bossState: snapshot, payouts };
  }

  function attackBoss({ userId, guildId = '', nowMs = Date.now(), rng = Math.random }) {
    const activeBoss = activeBosses.get(keyOf(guildId));
    if (!activeBoss || activeBoss.finishing) {
      return { ok: false, reason: 'no_boss' };
    }

    if (nowMs >= activeBoss.expiresAt) {
      const timeoutRes = finishBoss(false, nowMs, guildId);
      return { ok: false, reason: 'expired', timeoutResult: timeoutRes };
    }

    const cdUntil = activeBoss.cooldowns.get(userId) || 0;
    if (nowMs < cdUntil) {
      return { ok: false, reason: 'cooldown', remainingMs: cdUntil - nowMs };
    }

    const user = repo.getOrCreateUser(userId, nowMs);
    const rod = ITEM_MAP[user.equipped_rod] || ITEM_MAP.rod_bamboo;
    const rodDmg = 25 + (rod.tier || 1) * 12 + Math.floor(rng() * 16);
    const assist = computePetBossAssist(repo, user);
    const baseDmg = rodDmg + (assist ? assist.rawBonusDamage : 0);
    const isCrit = rng() < 0.20;
    const damage = isCrit ? Math.round(baseDmg * 1.6) : baseDmg;
    const petAssist = assist
      ? {
          petId: assist.petId,
          name: assist.name,
          emoji: assist.emoji,
          bonusDamage: isCrit ? Math.round(assist.rawBonusDamage * 1.6) : assist.rawBonusDamage
        }
      : null;

    activeBoss.cooldowns.set(userId, nowMs + BOSS_ATTACK_COOLDOWN_MS);
    activeBoss.damageByUser.set(userId, (activeBoss.damageByUser.get(userId) || 0) + damage);
    activeBoss.hp = Math.max(0, activeBoss.hp - damage);
    repo.setServerState(guildStateKey(guildId, 'last_activity_at'), String(nowMs));

    if (activeBoss.hp <= 0) {
      const finish = finishBoss(true, nowMs, guildId);
      return {
        ok: true,
        defeated: true,
        damage,
        isCrit,
        petAssist,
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
      petAssist,
      hp: activeBoss.hp,
      maxHp: activeBoss.maxHp,
      boss: activeBoss.boss,
      bossState: activeBoss
    };
  }

  return {
    getActiveBoss,
    listActiveBosses,
    spawnBoss,
    attackBoss,
    finishBoss,
    clearBoss
  };
}
