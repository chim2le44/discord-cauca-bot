import { PET_SPECIES, getElementMultiplier } from '../data/pets.js';
import { runInTransaction, getVnDateString } from '../db/database.js';
import { applyPetXp, computePetStats, getEffectiveStamina } from './pet.js';
import { getWeatherState } from './weather.js';

export const ARENA_MAX_BET = 50_000;
export const ARENA_BET_FEE_RATE = 0.05;
export const ARENA_TURN_TTL_MS = 25_000;
export const ARENA_INVITE_TTL_MS = 60_000;
export const ARENA_MAX_ROUNDS = 12;
export const PVP_STAMINA_COST = 20;
export const PVE_STAMINA_COST = 15;
export const PVP_DAILY_REWARD_CAP = 5;
export const PVE_DAILY_REWARD_CAP = 8;
export const PAIR_COOLDOWN_MS = 600_000;

export const PVE_TIERS = {
  novice: { id: 'novice', name: 'Đấu Sĩ Tập Sự', emoji: '🥉', scale: 0.85, coins: 250 },
  veteran: { id: 'veteran', name: 'Đấu Sĩ Kỳ Cựu', emoji: '🥈', scale: 1.00, coins: 550 },
  abyss: { id: 'abyss', name: 'Bá Chủ Vực Sâu', emoji: '🥇', scale: 1.15, coins: 950 }
};

export const ARENA_ACTIONS = [
  { id: 'basic', emoji: '⚔️', label: 'Đánh Thường' },
  { id: 'skill', emoji: '✨', label: 'Kỹ Năng' },
  { id: 'guard', emoji: '🛡️', label: 'Thủ & Phản' },
  { id: 'charge', emoji: '⚡', label: 'Tụ Lực' }
];

function makePairKey(a, b) {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function buildFighterState(userId, displayName, pet, stats, isNpc = false, weatherId = null) {
  const weatherMatched = Boolean(weatherId && stats.species.preferredWeather === weatherId);
  return {
    userId,
    displayName,
    isNpc,
    petId: pet?.id || 0,
    species: stats.species,
    nickname: pet?.nickname || stats.species.name,
    level: pet?.level || 1,
    stars: pet?.stars || 1,
    element: stats.species.element,
    maxHp: stats.maxHp,
    hp: stats.maxHp,
    atk: weatherMatched ? Math.round(stats.atk * 1.05) : stats.atk,
    def: weatherMatched ? Math.round(stats.def * 1.05) : stats.def,
    spd: stats.spd,
    rage: weatherMatched ? 40 : 20,
    weatherMatched,
    totalDamageDealt: 0,
    burnTurns: 0,
    burnPct: 0,
    defUpTurns: 0,
    defUpPct: 0,
    atkDownTurns: 0,
    atkDownPct: 0,
    charged: false,
    consecutiveTimeouts: 0
  };
}

function buildNpcFighter(tierCfg, playerLevel, rng, weatherId = null) {
  const species = PET_SPECIES[Math.floor(rng() * PET_SPECIES.length)];
  const npcLevel = Math.max(1, Math.min(30, Math.round(playerLevel * tierCfg.scale)));
  const iv = tierCfg.id === 'abyss' ? 12 : tierCfg.id === 'veteran' ? 9 : 6;
  const fakePet = {
    id: 0,
    species_id: species.id,
    nickname: `${species.name} (${tierCfg.name})`,
    level: npcLevel,
    stars: tierCfg.id === 'abyss' ? 2 : 1,
    iv_hp: iv,
    iv_atk: iv,
    iv_def: iv,
    iv_spd: iv
  };
  const stats = computePetStats(fakePet);
  return buildFighterState(`npc_${tierCfg.id}`, tierCfg.name, fakePet, stats, true, weatherId);
}

export function createArenaManager({ db, repo }) {
  const invites = new Map();
  const matches = new Map();
  const pairCooldowns = new Map();
  let seq = 0;

  function nextId(prefix) {
    seq += 1;
    return `${prefix}_${Date.now().toString(36)}_${seq}`;
  }

  function hasActiveParticipant(userId) {
    for (const inv of invites.values()) {
      if (inv.challengerId === userId || inv.opponentId === userId) return true;
    }
    for (const m of matches.values()) {
      if (!m.finished && (m.p1.userId === userId || m.p2.userId === userId)) return true;
    }
    return false;
  }

  function getInvite(inviteId) {
    return invites.get(inviteId) || null;
  }

  function getMatch(matchId) {
    return matches.get(matchId) || null;
  }

  function clearInviteTimer(inv) {
    if (inv?.timer) {
      clearTimeout(inv.timer);
      inv.timer = null;
    }
  }

  function clearMatchTimer(match) {
    if (match?.turnTimer) {
      clearTimeout(match.turnTimer);
      match.turnTimer = null;
    }
  }

  function cancelInvite(inviteId) {
    const inv = invites.get(inviteId);
    if (inv) {
      clearInviteTimer(inv);
      invites.delete(inviteId);
    }
  }

  function cancelMatch(matchId) {
    const m = matches.get(matchId);
    if (m) {
      clearMatchTimer(m);
      matches.delete(matchId);
    }
  }

  function validateFighter(userId, minStamina, minCoins, nowMs) {
    const user = repo.getOrCreateUser(userId, nowMs);
    if (!user.active_pet_id) return { ok: false, reason: 'no_active_pet' };
    const pet = repo.getPetById(userId, user.active_pet_id);
    if (!pet) return { ok: false, reason: 'no_active_pet' };
    const eff = getEffectiveStamina(pet, nowMs);
    if (eff.stamina < minStamina) {
      return { ok: false, reason: 'low_stamina', stamina: eff.stamina, required: minStamina };
    }
    if (minCoins > 0 && user.coins < minCoins) {
      return { ok: false, reason: 'insufficient_coins', balance: user.coins, needed: minCoins };
    }
    const stats = computePetStats(pet);
    return { ok: true, user, pet, eff, stats };
  }

  function createPvpInvite({
    challengerId,
    challengerName = 'Người chơi 1',
    opponentId,
    opponentName = 'Người chơi 2',
    bet = 0,
    channelId,
    guildId = '',
    isBusyFn = null,
    nowMs = Date.now(),
    onExpire = null
  }) {
    if (!challengerId || !opponentId || challengerId === opponentId) {
      return { ok: false, reason: 'self_challenge' };
    }
    if (!Number.isInteger(bet) || bet < 0 || bet > ARENA_MAX_BET) {
      return { ok: false, reason: 'invalid_bet' };
    }
    if (hasActiveParticipant(challengerId) || (typeof isBusyFn === 'function' && isBusyFn(challengerId))) {
      return { ok: false, reason: 'busy' };
    }
    if (hasActiveParticipant(opponentId) || (typeof isBusyFn === 'function' && isBusyFn(opponentId))) {
      return { ok: false, reason: 'opponent_busy' };
    }

    const cCheck = validateFighter(challengerId, PVP_STAMINA_COST, bet, nowMs);
    if (!cCheck.ok) {
      return {
        ok: false,
        reason: cCheck.reason === 'no_active_pet'
          ? 'challenger_no_pet'
          : cCheck.reason === 'low_stamina'
            ? 'challenger_low_stamina'
            : 'challenger_insufficient_coins',
        detail: cCheck
      };
    }

    const oCheck = validateFighter(opponentId, PVP_STAMINA_COST, bet, nowMs);
    if (!oCheck.ok) {
      return {
        ok: false,
        reason: oCheck.reason === 'no_active_pet'
          ? 'opponent_no_pet'
          : oCheck.reason === 'low_stamina'
            ? 'opponent_low_stamina'
            : 'opponent_insufficient_coins',
        detail: oCheck
      };
    }

    const invite = {
      id: nextId('inv'),
      challengerId,
      challengerName,
      opponentId,
      opponentName,
      bet,
      channelId,
      guildId,
      challengerStats: cCheck.stats,
      opponentStats: oCheck.stats,
      expiresAt: nowMs + ARENA_INVITE_TTL_MS,
      timer: null,
      messageRef: null
    };

    if (typeof onExpire === 'function') {
      invite.timer = setTimeout(() => {
        if (invites.get(invite.id) === invite) {
          invites.delete(invite.id);
          Promise.resolve(onExpire(invite)).catch((err) => console.error('[Arena Invite Expire Error]', err));
        }
      }, ARENA_INVITE_TTL_MS);
      invite.timer.unref?.();
    }

    invites.set(invite.id, invite);
    return { ok: true, invite };
  }

  function armTurnTimer(match, onTurnTimeout) {
    clearMatchTimer(match);
    if (match.finished || typeof onTurnTimeout !== 'function') return;
    match.turnTimer = setTimeout(() => {
      if (matches.get(match.id) === match && !match.finished) {
        const res = forceTurnTimeout(match.id, Date.now());
        Promise.resolve(onTurnTimeout(res, match)).catch((err) => console.error('[Arena Turn Timeout Error]', err));
      }
    }, ARENA_TURN_TTL_MS);
    match.turnTimer.unref?.();
  }

  function respondPvpInvite({ inviteId, userId, accept, nowMs = Date.now(), onTurnTimeout = null, weatherId = null }) {
    const invite = invites.get(inviteId);
    if (!invite) return { ok: false, reason: 'missing_invite' };
    if (userId !== invite.opponentId) return { ok: false, reason: 'not_opponent' };
    if (nowMs > invite.expiresAt) {
      cancelInvite(inviteId);
      return { ok: false, reason: 'expired' };
    }

    cancelInvite(inviteId);
    if (!accept) {
      return { ok: true, declined: true, invite };
    }

    const cCheck = validateFighter(invite.challengerId, PVP_STAMINA_COST, invite.bet, nowMs);
    const oCheck = validateFighter(invite.opponentId, PVP_STAMINA_COST, invite.bet, nowMs);
    if (!cCheck.ok || !oCheck.ok) {
      return { ok: false, reason: 'precheck_failed', challengerOk: cCheck.ok, opponentOk: oCheck.ok };
    }

    const effectiveWeatherId = weatherId ?? getWeatherState(repo, nowMs, invite.guildId || '').weather.id;
    const match = {
      id: nextId('match'),
      isPve: false,
      tier: null,
      guildId: invite.guildId,
      channelId: invite.channelId,
      bet: invite.bet,
      round: 1,
      turnExpiresAt: nowMs + ARENA_TURN_TTL_MS,
      p1: buildFighterState(invite.challengerId, invite.challengerName, cCheck.pet, cCheck.stats, false, effectiveWeatherId),
      p2: buildFighterState(invite.opponentId, invite.opponentName, oCheck.pet, oCheck.stats, false, effectiveWeatherId),
      pendingActions: new Map(),
      lastLog: ['Trận đấu bắt đầu! Cả hai hãy chọn chiêu thức cho Hiệp 1.'],
      finished: false,
      turnTimer: null,
      onTurnTimeout,
      messageRef: null
    };

    matches.set(match.id, match);
    armTurnTimer(match, onTurnTimeout);
    return { ok: true, declined: false, match };
  }

  function startPveMatch({
    userId,
    displayName = 'Cần thủ',
    tier = 'novice',
    channelId,
    guildId = '',
    isBusyFn = null,
    nowMs = Date.now(),
    rng = Math.random,
    onTurnTimeout = null,
    weatherId = null
  }) {
    const tierCfg = PVE_TIERS[tier];
    if (!tierCfg) return { ok: false, reason: 'invalid_tier' };
    if (hasActiveParticipant(userId) || (typeof isBusyFn === 'function' && isBusyFn(userId))) {
      return { ok: false, reason: 'busy' };
    }

    const check = validateFighter(userId, PVE_STAMINA_COST, 0, nowMs);
    if (!check.ok) {
      return { ok: false, reason: check.reason, detail: check };
    }

    const effectiveWeatherId = weatherId ?? getWeatherState(repo, nowMs, guildId).weather.id;
    const p1 = buildFighterState(userId, displayName, check.pet, check.stats, false, effectiveWeatherId);
    const p2 = buildNpcFighter(tierCfg, check.pet.level, rng, effectiveWeatherId);

    const match = {
      id: nextId('pve'),
      isPve: true,
      tier: tierCfg,
      guildId,
      channelId,
      bet: 0,
      round: 1,
      turnExpiresAt: nowMs + ARENA_TURN_TTL_MS,
      p1,
      p2,
      pendingActions: new Map(),
      lastLog: [`Đấu Sĩ AI **${p2.nickname}** (${p2.species.emoji}) đã vào sân! Chọn chiêu cho Hiệp 1.`],
      finished: false,
      turnTimer: null,
      onTurnTimeout,
      messageRef: null
    };

    matches.set(match.id, match);
    armTurnTimer(match, onTurnTimeout);
    return { ok: true, match };
  }

  function resolveSingleStrike(attacker, defender, action, otherAction, actedFirst, rng, logs) {
    if (attacker.hp <= 0) return;

    if (action === 'guard') {
      attacker.rage = Math.min(100, attacker.rage + 20);
      logs.push(`🛡️ **${attacker.nickname}** vào thế Thủ & Phản Đòn (+20 Nộ).`);
      if (attacker.atkDownTurns > 0) attacker.atkDownTurns -= 1;
      if (defender.defUpTurns > 0) defender.defUpTurns -= 1;
      return;
    }

    let moveMult = 1.0;
    let piercePct = 0;
    let bonusCrit = 0;
    let skillEffect = null;
    let moveName = 'Đánh Thường';

    if (action === 'skill') {
      const sk = attacker.species.skill;
      moveName = sk.name;
      attacker.rage = Math.max(0, attacker.rage - sk.rageCost);
      moveMult = sk.mult;
      skillEffect = sk.effect;
      if (skillEffect?.type === 'pierce_def') piercePct = skillEffect.pct;
      if (skillEffect?.type === 'bonus_crit') bonusCrit = skillEffect.pct;
      if (skillEffect?.type === 'first_strike_bonus' && actedFirst) {
        moveMult *= (1 + skillEffect.bonusPct);
      }
      if (skillEffect?.type === 'self_def_up' || skillEffect?.type === 'self_def_up_cleanse') {
        attacker.defUpTurns = skillEffect.turns;
        attacker.defUpPct = skillEffect.pct;
        if (skillEffect.type === 'self_def_up_cleanse') attacker.burnTurns = 0;
      }
    } else if (action === 'charge') {
      if (otherAction === 'guard') {
        moveName = 'Phá Thủ';
        moveMult = 1.35;
        piercePct = 0.50;
      } else {
        moveName = 'Tụ Lực';
        moveMult = 0.75;
        attacker.rage = Math.min(100, attacker.rage + 35);
        attacker.charged = true;
      }
    } else {
      attacker.rage = Math.min(100, attacker.rage + 25);
    }

    const elemMult = getElementMultiplier(attacker.element, defender.element);
    const critChance = 0.10 + bonusCrit;
    const isCrit = rng() < critChance;
    const critMult = isCrit ? 1.45 : 1.0;

    let chargeMult = 1.0;
    if (action !== 'charge' && attacker.charged) {
      chargeMult = 1.30;
      attacker.charged = false;
    }

    const effAtk = attacker.atk * (attacker.atkDownTurns > 0 ? 1 - attacker.atkDownPct : 1);
    const rawDef = defender.def * (defender.defUpTurns > 0 ? 1 + defender.defUpPct : 1);
    const effDef = Math.max(0, rawDef * (1 - piercePct));
    const variance = 0.95 + rng() * 0.10;

    const rawDmg = Math.max(
      8,
      Math.round(effAtk * moveMult * elemMult * critMult * chargeMult * (100 / (100 + effDef)) * variance)
    );

    let finalDmg = rawDmg;
    let reflected = 0;
    const defenderGuarding = otherAction === 'guard' && action !== 'charge';
    if (defenderGuarding) {
      finalDmg = Math.max(4, Math.round(rawDmg * 0.45));
      reflected = Math.max(4, Math.round(rawDmg * 0.35));
    }

    defender.hp = Math.max(0, defender.hp - finalDmg);
    attacker.totalDamageDealt += finalDmg;

    const tagParts = [];
    if (action === 'charge' && otherAction === 'guard') tagParts.push('💥 Phá Thủ');
    if (elemMult > 1) tagParts.push('Khắc hệ');
    if (isCrit) tagParts.push('Chí mạng');
    const tagText = tagParts.length > 0 ? ` *(${tagParts.join(' · ')})*` : '';
    logs.push(`${attacker.species.emoji} **${attacker.nickname}** dùng **${moveName}** → **-${finalDmg} HP**${tagText}`);

    if (reflected > 0 && defender.hp > 0) {
      attacker.hp = Math.max(0, attacker.hp - reflected);
      defender.totalDamageDealt += reflected;
      logs.push(`🛡️ **${defender.nickname}** Phản đòn → **-${reflected} HP**`);
    }

    if (skillEffect) {
      if (skillEffect.type === 'heal_max_hp' && attacker.hp > 0) {
        const heal = Math.round(attacker.maxHp * skillEffect.pct);
        attacker.hp = Math.min(attacker.maxHp, attacker.hp + heal);
        logs.push(`💚 **${attacker.nickname}** hồi **+${heal} HP**`);
      } else if ((skillEffect.type === 'lifesteal' || skillEffect.type === 'lifesteal_atk_down') && attacker.hp > 0) {
        const pct = skillEffect.lifestealPct || skillEffect.pct;
        const heal = Math.max(1, Math.round(finalDmg * pct));
        attacker.hp = Math.min(attacker.maxHp, attacker.hp + heal);
        if (skillEffect.type === 'lifesteal_atk_down') {
          defender.atkDownTurns = skillEffect.turns;
          defender.atkDownPct = skillEffect.atkDownPct;
        }
        logs.push(`🩸 **${attacker.nickname}** hút **+${heal} HP**`);
      } else if (skillEffect.type === 'burn') {
        defender.burnTurns = skillEffect.turns;
        defender.burnPct = skillEffect.pctMaxHp;
      } else if (skillEffect.type === 'target_atk_down') {
        defender.atkDownTurns = skillEffect.turns;
        defender.atkDownPct = skillEffect.pct;
      }
    }
    if (attacker.atkDownTurns > 0) attacker.atkDownTurns -= 1;
    if (defender.defUpTurns > 0) defender.defUpTurns -= 1;
  }

  function tickStatusEffects(fighter, logs) {
    if (fighter.burnTurns > 0 && fighter.hp > 0) {
      const burnDmg = Math.max(5, Math.round(fighter.maxHp * fighter.burnPct));
      fighter.hp = Math.max(0, fighter.hp - burnDmg);
      fighter.burnTurns -= 1;
      logs.push(`🔥 **${fighter.nickname}** chịu Thiêu Đốt **-${burnDmg} HP**`);
    }
  }

  function settleFinishedMatch(match, winnerId, reason, nowMs, rng = Math.random) {
    clearMatchTimer(match);
    match.finished = true;
    matches.delete(match.id);

    const todayDate = new Date(nowMs);
    const todayVn = getVnDateString(todayDate);

    return runInTransaction(db, () => {
      const isDraw = !winnerId;
      const p1Won = winnerId === match.p1.userId;

      const applyPetOutcome = (fighter, won) => {
        if (fighter.isNpc || !fighter.petId) return;
        const pet = repo.getPetById(fighter.userId, fighter.petId);
        if (!pet) return;
        const eff = getEffectiveStamina(pet, nowMs);
        const cost = match.isPve ? PVE_STAMINA_COST : PVP_STAMINA_COST;
        const nextStam = Math.max(0, eff.stamina - (isDraw ? Math.ceil(cost / 2) : cost));
        const xpGain = match.isPve
          ? (won ? (match.tier.id === 'abyss' ? 140 : match.tier.id === 'veteran' ? 90 : 50) : 25)
          : (won ? 80 : 25);
        const xpRes = applyPetXp(pet, xpGain);
        repo.updatePet(fighter.userId, fighter.petId, {
          stamina: nextStam,
          stamina_updated_at: nowMs,
          level: xpRes.level,
          xp: xpRes.xp
        });
      };

      applyPetOutcome(match.p1, p1Won);
      applyPetOutcome(match.p2, !p1Won && !isDraw);

      if (match.isPve) {
        const stats = repo.getOrCreateArenaStats(match.p1.userId, todayDate);
        let coinsGained = 0;
        const itemsGained = [];

        if (p1Won) {
          const canReward = stats.daily_pve_rewards < PVE_DAILY_REWARD_CAP;
          if (canReward) {
            coinsGained = match.tier.coins;
            const user = repo.getUser(match.p1.userId);
            repo.updateUser(match.p1.userId, {
              coins: user.coins + coinsGained,
              total_earned: user.total_earned + coinsGained
            });

            if (match.tier.id === 'novice') {
              const fangs = rng() < 0.5 ? 2 : 1;
              repo.addItem(match.p1.userId, 'beast_fang', fangs);
              itemsGained.push({ itemId: 'beast_fang', quantity: fangs });
              if (rng() < 0.15) {
                repo.addItem(match.p1.userId, 'bait_beast', 1);
                itemsGained.push({ itemId: 'bait_beast', quantity: 1 });
              }
            } else if (match.tier.id === 'veteran') {
              repo.addItem(match.p1.userId, 'abyss_soul', 1);
              repo.addItem(match.p1.userId, 'spirit_shard', 1);
              itemsGained.push({ itemId: 'abyss_soul', quantity: 1 }, { itemId: 'spirit_shard', quantity: 1 });
              if (rng() < 0.20) {
                repo.addItem(match.p1.userId, 'bait_beast', 1);
                itemsGained.push({ itemId: 'bait_beast', quantity: 1 });
              }
            } else {
              const shards = rng() < 0.5 ? 2 : 1;
              repo.addItem(match.p1.userId, 'abyss_soul', 2);
              repo.addItem(match.p1.userId, 'spirit_shard', shards);
              itemsGained.push({ itemId: 'abyss_soul', quantity: 2 }, { itemId: 'spirit_shard', quantity: shards });
              if (rng() < 0.15) {
                repo.addItem(match.p1.userId, 'evo_stone', 1);
                itemsGained.push({ itemId: 'evo_stone', quantity: 1 });
              }
              if (rng() < 0.20) {
                repo.addItem(match.p1.userId, 'bait_spirit', 1);
                itemsGained.push({ itemId: 'bait_spirit', quantity: 1 });
              }
            }
          }

          repo.updateArenaStats(match.p1.userId, {
            pve_wins: stats.pve_wins + 1,
            daily_date: todayVn,
            daily_pve_rewards: canReward ? stats.daily_pve_rewards + 1 : stats.daily_pve_rewards
          }, todayDate);
        }

        return {
          isPve: true,
          isDraw,
          winnerId,
          reason,
          coinsGained,
          itemsGained
        };
      }

      // PvP Settlement
      const winner = p1Won ? match.p1 : match.p2;
      const loser = p1Won ? match.p2 : match.p1;
      const sWin = repo.getOrCreateArenaStats(winner.userId, todayDate);
      const sLose = repo.getOrCreateArenaStats(loser.userId, todayDate);

      let eloDelta = 0;
      if (!isDraw) {
        const expected = 1 / (1 + Math.pow(10, (sLose.elo - sWin.elo) / 400));
        eloDelta = Math.max(6, Math.min(36, Math.round(24 * (1 - expected))));
      }

      let betSettled = false;
      let betCanceled = false;
      let netWinCoins = 0;
      let fee = 0;

      if (!isDraw && match.bet > 0) {
        const uWin = repo.getUser(winner.userId);
        const uLose = repo.getUser(loser.userId);
        if (uWin.coins >= match.bet && uLose.coins >= match.bet) {
          const loseRes = db.prepare('UPDATE users SET coins = coins - ? WHERE user_id = ? AND coins >= ?')
            .run(match.bet, loser.userId, match.bet);
          if (loseRes.changes === 1) {
            fee = Math.floor(match.bet * 2 * ARENA_BET_FEE_RATE);
            netWinCoins = match.bet - fee;
            db.prepare('UPDATE users SET coins = coins + ?, total_earned = total_earned + ? WHERE user_id = ?')
              .run(netWinCoins, netWinCoins, winner.userId);
            betSettled = true;
          } else {
            betCanceled = true;
          }
        } else {
          betCanceled = true;
        }
      }

      // Pair cooldown & daily reward cap
      const pairKey = makePairKey(match.p1.userId, match.p2.userId);
      const pairExp = pairCooldowns.get(pairKey) || 0;
      const inPairCooldown = nowMs < pairExp;

      let winnerBonusCoins = 0;
      const winnerItems = [];
      const loserItems = [];

      if (!isDraw && !inPairCooldown) {
        pairCooldowns.set(pairKey, nowMs + PAIR_COOLDOWN_MS);
        if (pairCooldowns.size > 200) {
          for (const [k, exp] of pairCooldowns) {
            if (exp <= nowMs) pairCooldowns.delete(k);
          }
        }

        if (sWin.daily_pvp_rewards < PVP_DAILY_REWARD_CAP) {
          winnerBonusCoins = 250;
          db.prepare('UPDATE users SET coins = coins + ?, total_earned = total_earned + ? WHERE user_id = ?')
            .run(winnerBonusCoins, winnerBonusCoins, winner.userId);
          repo.addItem(winner.userId, 'spirit_shard', 1);
          winnerItems.push({ itemId: 'spirit_shard', quantity: 1 });
          if (rng() < 0.35) {
            repo.addItem(winner.userId, 'abyss_soul', 1);
            winnerItems.push({ itemId: 'abyss_soul', quantity: 1 });
          }
          repo.updateArenaStats(winner.userId, { daily_pvp_rewards: sWin.daily_pvp_rewards + 1 }, todayDate);
        }

        if (sLose.daily_pvp_rewards < PVP_DAILY_REWARD_CAP) {
          repo.addItem(loser.userId, 'beast_fang', 1);
          loserItems.push({ itemId: 'beast_fang', quantity: 1 });
          repo.updateArenaStats(loser.userId, { daily_pvp_rewards: sLose.daily_pvp_rewards + 1 }, todayDate);
        }
      }

      if (!isDraw) {
        const nextStreak = sWin.win_streak + 1;
        repo.updateArenaStats(winner.userId, {
          elo: sWin.elo + eloDelta,
          pvp_wins: sWin.pvp_wins + 1,
          win_streak: nextStreak,
          best_streak: Math.max(sWin.best_streak, nextStreak)
        }, todayDate);
        repo.updateArenaStats(loser.userId, {
          elo: Math.max(100, sLose.elo - eloDelta),
          pvp_losses: sLose.pvp_losses + 1,
          win_streak: 0
        }, todayDate);
      }

      return {
        isPve: false,
        isDraw,
        winnerId: isDraw ? null : winner.userId,
        loserId: isDraw ? null : loser.userId,
        reason,
        forfeitByTimeout: reason === 'timeout_forfeit' ? loser.userId : null,
        eloDelta,
        betSettled,
        betCanceled,
        netWinCoins,
        fee,
        winnerBonusCoins,
        winnerItems,
        loserItems,
        inPairCooldown
      };
    });
  }

  function resolveRound(match, act1, act2, nowMs, rng) {
    const logs = [`**— Hiệp ${match.round} —**`];
    tickStatusEffects(match.p1, logs);
    tickStatusEffects(match.p2, logs);

    if (match.p1.hp <= 0 || match.p2.hp <= 0) {
      const winnerId = match.p1.hp <= 0 && match.p2.hp <= 0
        ? null
        : match.p1.hp > 0 ? match.p1.userId : match.p2.userId;
      match.lastLog = logs;
      const settlement = settleFinishedMatch(match, winnerId, 'ko', nowMs, rng);
      return { ok: true, status: 'finished', roundLog: logs, settlement, match };
    }

    const p1Priority = act1 === 'skill' && match.p1.species.skill.effect?.type === 'priority';
    const p2Priority = act2 === 'skill' && match.p2.species.skill.effect?.type === 'priority';
    let p1First = true;
    if (p1Priority !== p2Priority) {
      p1First = p1Priority;
    } else if (match.p1.spd !== match.p2.spd) {
      p1First = match.p1.spd > match.p2.spd;
    } else {
      p1First = rng() < 0.5;
    }

    if (p1First) {
      resolveSingleStrike(match.p1, match.p2, act1, act2, true, rng, logs);
      resolveSingleStrike(match.p2, match.p1, act2, act1, false, rng, logs);
    } else {
      resolveSingleStrike(match.p2, match.p1, act2, act1, true, rng, logs);
      resolveSingleStrike(match.p1, match.p2, act1, act2, false, rng, logs);
    }

    match.pendingActions.clear();
    match.lastLog = logs;

    if (match.p1.hp <= 0 || match.p2.hp <= 0) {
      const winnerId = match.p1.hp <= 0 && match.p2.hp <= 0
        ? null
        : match.p1.hp > 0 ? match.p1.userId : match.p2.userId;
      const settlement = settleFinishedMatch(match, winnerId, 'ko', nowMs, rng);
      return { ok: true, status: 'finished', roundLog: logs, settlement, match };
    }

    if (match.round >= ARENA_MAX_ROUNDS) {
      const pct1 = match.p1.hp / match.p1.maxHp;
      const pct2 = match.p2.hp / match.p2.maxHp;
      let winnerId = null;
      if (Math.abs(pct1 - pct2) > 0.0001) {
        winnerId = pct1 > pct2 ? match.p1.userId : match.p2.userId;
      } else if (match.p1.totalDamageDealt !== match.p2.totalDamageDealt) {
        winnerId = match.p1.totalDamageDealt > match.p2.totalDamageDealt ? match.p1.userId : match.p2.userId;
      }
      const settlement = settleFinishedMatch(match, winnerId, 'max_rounds', nowMs, rng);
      return { ok: true, status: 'finished', roundLog: logs, settlement, match };
    }

    match.round += 1;
    match.turnExpiresAt = nowMs + ARENA_TURN_TTL_MS;
    armTurnTimer(match, match.onTurnTimeout);
    return { ok: true, status: 'round_resolved', roundLog: logs, match };
  }

  function forceTurnTimeout(matchId, nowMs = Date.now(), rng = Math.random) {
    const match = matches.get(matchId);
    if (!match || match.finished) return { ok: false, status: 'error', reason: 'missing_match' };

    const a1 = match.pendingActions.get(match.p1.userId);
    const a2 = match.isPve ? 'basic' : match.pendingActions.get(match.p2.userId);

    if (!a1) match.p1.consecutiveTimeouts += 1;
    else match.p1.consecutiveTimeouts = 0;

    if (!match.isPve) {
      if (!a2) match.p2.consecutiveTimeouts += 1;
      else match.p2.consecutiveTimeouts = 0;
    }

    if (match.p1.consecutiveTimeouts >= 2 && (!match.isPve && match.p2.consecutiveTimeouts >= 2)) {
      const logs = ['⏱️ Cả hai quá giờ liên tiếp — hòa!'];
      match.lastLog = logs;
      const settlement = settleFinishedMatch(match, null, 'double_timeout_draw', nowMs, rng);
      return { ok: true, status: 'finished', roundLog: logs, settlement, match };
    }
    if (match.p1.consecutiveTimeouts >= 2) {
      const logs = [`⏱️ **${match.p1.nickname}** quá giờ 2 hiệp liên tiếp — xử thua!`];
      match.lastLog = logs;
      const settlement = settleFinishedMatch(match, match.p2.userId, 'timeout_forfeit', nowMs, rng);
      return { ok: true, status: 'finished', roundLog: logs, settlement, match };
    }
    if (!match.isPve && match.p2.consecutiveTimeouts >= 2) {
      const logs = [`⏱️ **${match.p2.nickname}** quá giờ 2 hiệp liên tiếp — xử thua!`];
      match.lastLog = logs;
      const settlement = settleFinishedMatch(match, match.p1.userId, 'timeout_forfeit', nowMs, rng);
      return { ok: true, status: 'finished', roundLog: logs, settlement, match };
    }

    return resolveRound(match, a1 || 'basic', a2 || 'basic', nowMs, rng);
  }

  function submitAction({ matchId, userId, action, nowMs = Date.now(), rng = Math.random }) {
    const match = matches.get(matchId);
    if (!match || match.finished) {
      return { ok: false, status: 'error', reason: 'missing_match' };
    }

    const isP1 = match.p1.userId === userId;
    const isP2 = !match.isPve && match.p2.userId === userId;
    if (!isP1 && !isP2) {
      return { ok: false, status: 'error', reason: 'not_participant' };
    }

    if (action === 'forfeit') {
      const winnerId = isP1 ? match.p2.userId : match.p1.userId;
      const actor = isP1 ? match.p1 : match.p2;
      const logs = [`🏳️ **${actor.nickname}** đã đầu hàng!`];
      match.lastLog = logs;
      const settlement = settleFinishedMatch(match, winnerId, 'forfeit', nowMs, rng);
      return { ok: true, status: 'finished', roundLog: logs, settlement, match };
    }

    if (!['basic', 'skill', 'guard', 'charge'].includes(action)) {
      return { ok: false, status: 'error', reason: 'invalid_action' };
    }

    const actor = isP1 ? match.p1 : match.p2;
    if (action === 'skill' && actor.rage < actor.species.skill.rageCost) {
      return { ok: false, status: 'error', reason: 'insufficient_rage', rage: actor.rage, needed: actor.species.skill.rageCost };
    }

    actor.consecutiveTimeouts = 0;
    match.pendingActions.set(userId, action);

    if (match.isPve) {
      const aiAction = match.p2.rage >= match.p2.species.skill.rageCost && rng() < 0.7
        ? 'skill'
        : ['basic', 'basic', 'guard', 'charge'][Math.floor(rng() * 4)];
      return resolveRound(match, action, aiAction, nowMs, rng);
    }

    const act1 = match.pendingActions.get(match.p1.userId);
    const act2 = match.pendingActions.get(match.p2.userId);
    if (!act1 || !act2) {
      return { ok: true, status: 'waiting', match };
    }

    return resolveRound(match, act1, act2, nowMs, rng);
  }

  return {
    hasActiveParticipant,
    getInvite,
    getMatch,
    cancelInvite,
    cancelMatch,
    createPvpInvite,
    respondPvpInvite,
    startPveMatch,
    submitAction,
    forceTurnTimeout
  };
}
