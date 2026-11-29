import { MessageFlags } from 'discord.js';
import { ZONE_MAP } from '../data/zones.js';
import { advanceQuests } from '../game/quests.js';
import { evaluateAndUnlockTitles } from '../game/titles.js';
import { getWeatherState } from '../game/weather.js';
import { getActivePetBonuses } from '../game/pet.js';
import { ASSET_NAMES, getAssetFiles, getHuntResultGifName, getPetAssetName } from '../ui/assets.js';
import {
  buildArenaBattleEmbed,
  buildArenaInviteEmbed,
  buildArenaPveSelectEmbed,
  buildHuntPrepEmbed,
  buildHuntResultEmbed,
  buildHuntSessionEmbed,
  buildPetCraftEmbed,
  buildPetFeedEmbed,
  buildPetHubEmbed,
  buildPetTeamEmbed
} from '../ui/petEmbeds.js';
import {
  buildArenaBattleComponents,
  buildArenaInviteComponents,
  buildArenaPveSelectComponents,
  buildHuntPrepComponents,
  buildHuntResultComponents,
  buildHuntSessionComponents,
  buildPetCraftComponents,
  buildPetFeedComponents,
  buildPetHubComponents,
  buildPetTeamComponents
} from '../ui/petComponents.js';
import { toUpdatePayload } from './views.js';

export function buildPetHubView(ctx, userId, username, guildId = '') {
  const nowMs = Date.now();
  const user = ctx.repo.getOrCreateUser(userId, nowMs);
  const activePet = user.active_pet_id ? ctx.repo.getPetById(userId, user.active_pet_id) : null;
  const stats = ctx.repo.getOrCreateArenaStats(userId, new Date(nowMs));
  const weatherId = getWeatherState(ctx.repo, nowMs, guildId).weather.id;
  const bonuses = getActivePetBonuses(ctx.repo, userId, weatherId);
  const petCount = ctx.repo.countUserPets(userId);
  const assetName = activePet ? getPetAssetName(activePet.species_id) : ASSET_NAMES.IDLE_PNG;
  return {
    embeds: [buildPetHubEmbed({ username, user, activePet, stats, bonuses, petCount, nowMs })],
    components: buildPetHubComponents(userId, Boolean(activePet)),
    files: getAssetFiles(assetName)
  };
}

export function buildPetTeamView(ctx, userId, username, selectedPetId = 0) {
  const nowMs = Date.now();
  const user = ctx.repo.getOrCreateUser(userId, nowMs);
  const pets = ctx.repo.listUserPets(userId);
  const selectedPet = pets.find((p) => p.id === selectedPetId)
    || pets.find((p) => p.id === user.active_pet_id)
    || pets[0]
    || null;
  const itemMap = new Map(ctx.repo.listUserItems(userId).map((i) => [i.item_id, i.quantity]));
  return {
    embeds: [buildPetTeamEmbed({ username, pets, selectedPet, user, nowMs })],
    components: buildPetTeamComponents(userId, pets, selectedPet, user, itemMap),
    files: selectedPet ? getAssetFiles(getPetAssetName(selectedPet.species_id)) : []
  };
}

export function buildPetFeedView(ctx, userId, username, petId = 0) {
  const nowMs = Date.now();
  const user = ctx.repo.getOrCreateUser(userId, nowMs);
  const pets = ctx.repo.listUserPets(userId);
  const pet = pets.find((p) => p.id === petId) || pets.find((p) => p.id === user.active_pet_id) || pets[0] || null;
  if (!pet) return buildPetTeamView(ctx, userId, username, 0);
  const fishList = ctx.repo.listUnlockedSellableFish(userId, 25);
  const itemMap = new Map(ctx.repo.listUserItems(userId).map((i) => [i.item_id, i.quantity]));
  return {
    embeds: [buildPetFeedEmbed({ username, pet, fishList, itemMap, nowMs })],
    components: buildPetFeedComponents(userId, pet, fishList, itemMap),
    files: getAssetFiles(getPetAssetName(pet.species_id))
  };
}

export function buildPetCraftView(ctx, userId, username, category = 'trap') {
  const user = ctx.repo.getOrCreateUser(userId);
  const itemMap = new Map(ctx.repo.listUserItems(userId).map((i) => [i.item_id, i.quantity]));
  return {
    embeds: [buildPetCraftEmbed({ username, user, itemMap, category })],
    components: buildPetCraftComponents(userId, category)
  };
}

export function buildHuntPrepView(ctx, userId, username, { zoneId = null, trapId = 'trap_rope', guildId = '' } = {}) {
  const nowMs = Date.now();
  const user = ctx.repo.getOrCreateUser(userId, nowMs);
  const unlocked = JSON.parse(user.unlocked_zones || '["ao_lang"]');
  const targetZoneId = zoneId && unlocked.includes(zoneId) ? zoneId : user.current_zone;
  const zone = ZONE_MAP[targetZoneId] || ZONE_MAP.ao_lang;
  const weather = getWeatherState(ctx.repo, nowMs, guildId).weather;
  const stats = ctx.repo.getOrCreateArenaStats(userId, new Date(nowMs));
  const cheapFish = ctx.repo.listUnlockedSellableFish(userId, 15);
  const rareFish = ctx.repo.listUnlockedPriciestFish?.(userId, 10) || [];
  const seenFish = new Set();
  const fishList = [...cheapFish, ...rareFish].filter((f) => {
    if (seenFish.has(f.id)) return false;
    seenFish.add(f.id);
    return true;
  }).slice(0, 25);
  const itemMap = new Map(ctx.repo.listUserItems(userId).map((i) => [i.item_id, i.quantity]));
  return {
    embeds: [buildHuntPrepEmbed({ username, user, zone, weather, stats, fishList, itemMap, selectedTrapId: trapId })],
    components: buildHuntPrepComponents(userId, unlocked, targetZoneId, fishList, itemMap, trapId),
    files: getAssetFiles(ASSET_NAMES.HUNT_PREP_GIF)
  };
}

export function buildArenaPveView(ctx, userId, username) {
  const nowMs = Date.now();
  const user = ctx.repo.getOrCreateUser(userId, nowMs);
  const activePet = user.active_pet_id ? ctx.repo.getPetById(userId, user.active_pet_id) : null;
  const stats = ctx.repo.getOrCreateArenaStats(userId, new Date(nowMs));
  return {
    embeds: [buildArenaPveSelectEmbed({ username, activePet, stats })],
    components: buildArenaPveSelectComponents(userId),
    files: getAssetFiles(activePet ? getPetAssetName(activePet.species_id) : ASSET_NAMES.IDLE_PNG)
  };
}

function mapHuntError(res) {
  if (res.reason === 'busy') return '⏳ Bạn đang dở chuyến đi săn hoặc trận đấu khác!';
  if (res.reason === 'cooldown') return `⏱️ Nghỉ lấy sức chút, đợi **${Math.ceil((res.remainingMs || 1000) / 1000)}s** nữa nhé!`;
  if (res.reason === 'daily_cap') return '📅 Bạn đã đạt giới hạn **12 chuyến săn/ngày** hôm nay rồi!';
  if (res.reason === 'no_trap') return `🕸️ Bạn đã hết **${res.trap?.name || 'Lưới Săn'}** — vào **Kho & Chế Đồ** để mua hoặc chế tạo thêm!`;
  if (res.reason === 'invalid_bait_fish') return '🐟 Cá mồi không hợp lệ (hoặc đang bị khóa / nằm trong bể cá).';
  if (res.reason === 'zone_locked') return '🔒 Bạn chưa mở khóa khu vực săn này.';
  return '⚠️ Không thể bắt đầu chuyến săn lúc này.';
}

function mapArenaError(res) {
  const map = {
    self_challenge: '😅 Bạn không thể tự thách đấu chính mình!',
    invalid_bet: '💰 Mức cược phải từ **0** đến **50,000 xu**.',
    busy: '⏳ Bạn đang ở trong trận đấu hoặc chuyến săn khác!',
    opponent_busy: '⏳ Đối thủ đang bận trong trận đấu hoặc chuyến săn khác!',
    challenger_no_pet: '🐾 Bạn chưa chọn **Pet xuất chiến**! Hãy dùng `/pet` để chọn trước.',
    opponent_no_pet: '🐾 Đối thủ chưa chọn **Pet xuất chiến**!',
    challenger_low_stamina: '❤️ Pet của bạn không đủ Thể lực (cần tối thiểu 20 Thể lực; hãy cho ăn cá hoặc đợi hồi).',
    opponent_low_stamina: '❤️ Pet của đối thủ không đủ Thể lực (cần tối thiểu 20 Thể lực).',
    challenger_insufficient_coins: '💸 Bạn không đủ xu để đặt mức cược này.',
    opponent_insufficient_coins: '💸 Đối thủ không đủ xu để theo mức cược này.',
    no_active_pet: '🐾 Bạn chưa chọn **Pet xuất chiến**! Hãy dùng `/pet` để chọn trước.',
    low_stamina: '❤️ Pet của bạn không đủ Thể lực để vào đấu (cần tối thiểu 15 Thể lực).'
  };
  return map[res.reason] || '⚠️ Không thể khởi tạo trận đấu lúc này.';
}

export async function executeHuntStartFlow(ctx, { userId, username, zoneId = null, fishRowId, trapId = 'trap_rope', guildId = '', sendFn }) {
  const res = ctx.huntManager.startHunt({
    userId,
    zoneId,
    fishRowId,
    trapId,
    guildId,
    isBusyFn: ctx.isUserBusy,
    onTimeout: async (result, session) => {
      advanceQuests(ctx.db, userId, { type: 'hunt', amount: 1 }, new Date(), ctx.repo);
      evaluateAndUnlockTitles(ctx.db, ctx.repo, userId);
      if (typeof session.editRef === 'function') {
        await session.editRef(
          toUpdatePayload({
            embeds: [buildHuntResultEmbed({ username, result })],
            components: buildHuntResultComponents(userId),
            files: [...getAssetFiles(getPetAssetName(result.species.id)), ...getAssetFiles(getHuntResultGifName(result))]
          })
        ).catch(() => {});
      }
    }
  });

  if (!res.ok) {
    return sendFn({ content: mapHuntError(res), flags: MessageFlags.Ephemeral });
  }

  let sentMsg;
  try {
    sentMsg = await sendFn(
      toUpdatePayload({
        embeds: [buildHuntSessionEmbed({ username, session: res.session })],
        components: buildHuntSessionComponents(userId),
        files: [...getAssetFiles(getPetAssetName(res.session.species.id)), ...getAssetFiles(ASSET_NAMES.HUNT_ENCOUNTER_GIF)]
      })
    );
  } catch (err) {
    ctx.huntManager.cancelHuntSession(userId);
    throw err;
  }

  if (sentMsg && typeof sentMsg.edit === 'function') {
    res.session.editRef = (payload) => sentMsg.edit(payload);
  }
  return sentMsg;
}

export async function executePvpChallengeFlow(ctx, { challengerId, challengerName, opponentUser, bet = 0, channelId, guildId = '', sendFn }) {
  if (!opponentUser || opponentUser.bot) {
    return sendFn({ content: '🤖 Không thể thách đấu PvP với Bot (hãy dùng **Đấu PvE** trong `/pet`)!', flags: MessageFlags.Ephemeral });
  }

  const res = ctx.arenaManager.createPvpInvite({
    challengerId,
    challengerName,
    opponentId: opponentUser.id,
    opponentName: opponentUser.globalName || opponentUser.username || 'Đối thủ',
    bet,
    channelId,
    guildId,
    isBusyFn: ctx.isUserBusy,
    onExpire: async (invite) => {
      if (typeof invite.messageRef?.edit === 'function') {
        await invite.messageRef.edit({
          content: '⏱️ Lời mời thách đấu đã hết hạn.',
          embeds: [buildArenaInviteEmbed(invite)],
          components: buildArenaInviteComponents(invite.id, true),
          files: getAssetFiles(getPetAssetName(invite.challengerStats.species.id))
        }).catch(() => {});
      }
    }
  });

  if (!res.ok) {
    return sendFn({ content: mapArenaError(res), flags: MessageFlags.Ephemeral });
  }

  let sentMsg;
  try {
    sentMsg = await sendFn({
      content: `<@${opponentUser.id}>`,
      embeds: [buildArenaInviteEmbed(res.invite)],
      components: buildArenaInviteComponents(res.invite.id, false),
      files: getAssetFiles(getPetAssetName(res.invite.challengerStats.species.id))
    });
  } catch (err) {
    ctx.arenaManager.cancelInvite(res.invite.id);
    throw err;
  }

  if (sentMsg && typeof sentMsg.edit === 'function') {
    res.invite.messageRef = sentMsg;
  }
  return sentMsg;
}

export function createArenaTimeoutHandler(ctx) {
  return async (res, m) => {
    if (!res?.ok) return;
    if (res.status === 'finished' && res.settlement) {
      const winnerIsHuman = res.settlement.winnerId && !res.settlement.isDraw && (!res.settlement.isPve || res.settlement.winnerId === m.p1.userId);
      if (winnerIsHuman) {
        advanceQuests(ctx.db, res.settlement.winnerId, { type: 'arena_win', amount: 1 }, new Date(), ctx.repo);
        evaluateAndUnlockTitles(ctx.db, ctx.repo, res.settlement.winnerId);
      }
      if (res.settlement.loserId && !res.settlement.isPve) {
        evaluateAndUnlockTitles(ctx.db, ctx.repo, res.settlement.loserId);
      }
      if (typeof m.messageRef?.edit === 'function') {
        const winSpecies = (res.settlement.winnerId === m.p1.userId ? m.p1 : m.p2).species;
        await m.messageRef.edit(
          toUpdatePayload({
            embeds: [buildArenaBattleEmbed({ match: m, settlement: res.settlement })],
            components: buildArenaBattleComponents(m),
            files: getAssetFiles(getPetAssetName(winSpecies.id))
          })
        ).catch(() => {});
      }
      return;
    }
    if (res.status === 'round_resolved' && typeof m.messageRef?.edit === 'function') {
      await m.messageRef.edit(
        toUpdatePayload({
          embeds: [buildArenaBattleEmbed({ match: m })],
          components: buildArenaBattleComponents(m),
          files: getAssetFiles(getPetAssetName(m.p2.species.id))
        })
      ).catch(() => {});
    }
  };
}

export async function executePveStartFlow(ctx, { userId, username, tier, channelId, guildId = '', sendFn }) {
  const res = ctx.arenaManager.startPveMatch({
    userId,
    displayName: username,
    tier,
    channelId,
    guildId,
    isBusyFn: ctx.isUserBusy,
    onTurnTimeout: createArenaTimeoutHandler(ctx)
  });

  if (!res.ok) {
    return sendFn({ content: mapArenaError(res), flags: MessageFlags.Ephemeral });
  }

  let sentMsg;
  try {
    sentMsg = await sendFn(
      toUpdatePayload({
        embeds: [buildArenaBattleEmbed({ match: res.match })],
        components: buildArenaBattleComponents(res.match),
        files: getAssetFiles(getPetAssetName(res.match.p2.species.id))
      })
    );
  } catch (err) {
    ctx.arenaManager.cancelMatch(res.match.id);
    throw err;
  }

  if (sentMsg && typeof sentMsg.edit === 'function') {
    res.match.messageRef = sentMsg;
  }
  return sentMsg;
}
