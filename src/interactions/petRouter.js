import { ActionRowBuilder, MessageFlags, ModalBuilder, TextInputBuilder, TextInputStyle } from 'discord.js';
import { PET_ITEM_MAP } from '../data/petItems.js';
import { ITEM_MAP } from '../data/items.js';
import { advanceQuests } from '../game/quests.js';
import { evaluateAndUnlockTitles } from '../game/titles.js';
import {
  buyPetShopItem,
  craftPetRecipe,
  equipPetGear,
  evolvePet,
  feedPetWithFish,
  MAX_PET_CAPACITY,
  releasePet,
  renamePet,
  setActivePet,
  togglePetLock,
  upgradePetCapacity,
  usePetFoodItem
} from '../game/pet.js';
import { formatCoins } from '../ui/embeds.js';
import { ASSET_NAMES, getAssetFiles, getHuntResultGifName, getPetAssetName } from '../ui/assets.js';
import { buildArenaBattleEmbed, buildArenaInviteEmbed, buildHuntResultEmbed, buildHuntSessionEmbed } from '../ui/petEmbeds.js';
import { buildArenaBattleComponents, buildArenaInviteComponents, buildHuntResultComponents, buildHuntSessionComponents } from '../ui/petComponents.js';
import { toUpdatePayload } from './views.js';
import {
  buildArenaPveView,
  buildHuntPrepView,
  buildPetCraftView,
  buildPetFeedView,
  buildPetHubView,
  buildPetTeamView,
  createArenaTimeoutHandler,
  executeHuntStartFlow,
  executePveStartFlow
} from './petViews.js';

function getItemMeta(id) {
  return ITEM_MAP[id] || PET_ITEM_MAP[id] || { name: id, emoji: '📦' };
}

async function updatePetInPlace(interaction, view) {
  const payload = toUpdatePayload(view);
  if (payload.files.length > 0 && typeof interaction.deferUpdate === 'function' && typeof interaction.editReply === 'function') {
    await interaction.deferUpdate();
    return interaction.editReply(payload);
  }
  return interaction.update(payload);
}

async function handlePet({ ctx, interaction, action, parts, userId, username, guildId }) {
  if (action === 'home') {
    return updatePetInPlace(interaction, buildPetHubView(ctx, userId, username, guildId));
  }
  if (action === 'team') {
    const petId = Number(parts[2]) || 0;
    return updatePetInPlace(interaction, buildPetTeamView(ctx, userId, username, petId));
  }
  if (action === 'pick') {
    const petId = Number(interaction.values[0]) || 0;
    return updatePetInPlace(interaction, buildPetTeamView(ctx, userId, username, petId));
  }
  if (action === 'rename') {
    const petId = Number(parts[2]) || 0;
    const modal = new ModalBuilder()
      .setCustomId(`pet:renamesubmit:${petId}:${userId}`)
      .setTitle('Đổi Tên Thủy Thú')
      .addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('nickname')
            .setLabel('Tên mới (tối đa 24 ký tự)')
            .setStyle(TextInputStyle.Short)
            .setMinLength(1)
            .setMaxLength(24)
            .setRequired(true)
        )
      );
    return interaction.showModal(modal);
  }
  if (action === 'renamesubmit') {
    const petId = Number(parts[2]) || 0;
    const nickname = interaction.fields.getTextInputValue('nickname');
    const res = renamePet({ db: ctx.db, repo: ctx.repo, userId, petId, nickname });
    const view = buildPetTeamView(ctx, userId, username, petId);
    if (typeof interaction.update === 'function') {
      await updatePetInPlace(interaction, view);
      return interaction.followUp({
        content: res.ok ? `✏️ Đã đổi tên Pet #${petId} thành **${res.nickname}**!` : '⚠️ Tên không hợp lệ.',
        flags: MessageFlags.Ephemeral
      });
    }
    return interaction.reply({
      content: res.ok ? `✏️ Đã đổi tên Pet #${petId} thành **${res.nickname}**!` : '⚠️ Tên không hợp lệ.',
      ...toUpdatePayload(view),
      flags: MessageFlags.Ephemeral
    });
  }
  if (action === 'activate') {
    const petId = Number(parts[2]) || 0;
    const res = setActivePet({ db: ctx.db, repo: ctx.repo, userId, petId });
    await updatePetInPlace(interaction, buildPetTeamView(ctx, userId, username, res.ok ? petId : 0));
    return interaction.followUp({
      content: res.ok ? `⭐ Đã chọn Pet **#${petId}** làm đồng hành xuất chiến!` : '⚠️ Không tìm thấy Pet này (có thể đã được phóng thích).',
      flags: MessageFlags.Ephemeral
    });
  }
  if (action === 'lock') {
    const petId = Number(parts[2]) || 0;
    const res = togglePetLock({ db: ctx.db, repo: ctx.repo, userId, petId });
    await updatePetInPlace(interaction, buildPetTeamView(ctx, userId, username, res.ok ? petId : 0));
    const msg = !res.ok
      ? '⚠️ Không tìm thấy Pet này (có thể đã được phóng thích).'
      : res.locked
        ? `🔒 Đã khóa Pet #${petId}.`
        : `🔓 Đã mở khóa Pet #${petId}.`;
    return interaction.followUp({ content: msg, flags: MessageFlags.Ephemeral });
  }
  if (action === 'gearpick') {
    const petId = Number(parts[2]) || 0;
    const itemId = interaction.values[0];
    const res = equipPetGear({ db: ctx.db, repo: ctx.repo, userId, petId, itemId });
    await updatePetInPlace(interaction, buildPetTeamView(ctx, userId, username, petId));
    const msg = res.ok
      ? (res.item ? `🧰 Đã gắn **${res.item.emoji} ${res.item.name}** cho Pet #${petId}!` : '🚫 Đã tháo trang bị!')
      : res.reason === 'all_equipped'
        ? '⚠️ Món này đang được Pet khác sử dụng hết rồi (hãy tháo ra hoặc chế thêm)!'
        : '⚠️ Không thể gắn trang bị này.';
    return interaction.followUp({ content: msg, flags: MessageFlags.Ephemeral });
  }
  if (action === 'evolve') {
    const petId = Number(parts[2]) || 0;
    const res = evolvePet({ db: ctx.db, repo: ctx.repo, userId, petId });
    if (res.ok) evaluateAndUnlockTitles(ctx.db, ctx.repo, userId);
    await updatePetInPlace(interaction, buildPetTeamView(ctx, userId, username, petId));
    const msg = res.ok
      ? `🌟 Tiến hóa thành công lên **${'★'.repeat(res.newStars)}** (-${formatCoins(res.cost)} xu, -${res.stonesUsed} 💎)!`
      : res.reason === 'level_too_low'
        ? `⭐ Cần đạt **Cấp ${res.requiredLevel}** để tiến hóa (hiện Cấp ${res.currentLevel}).`
        : res.reason === 'missing_stones'
          ? `💎 Cần **${res.requiredStones} Đá Tiến Hóa** để nâng sao.`
          : res.reason === 'insufficient_coins'
            ? `💸 Cần **${formatCoins(res.needed)} xu** để tiến hóa.`
            : '⚠️ Pet này đã đạt cấp sao tối đa!';
    return interaction.followUp({ content: msg, flags: MessageFlags.Ephemeral });
  }
  if (action === 'release') {
    const petId = Number(parts[2]) || 0;
    const res = releasePet({ db: ctx.db, repo: ctx.repo, userId, petId });
    await updatePetInPlace(interaction, buildPetTeamView(ctx, userId, username, 0));
    const msg = res.ok
      ? `🕊️ Đã phóng thích Pet #${petId}, thu về **+${res.shardsGained} ✨ Mảnh Linh Thú**!`
      : res.reason === 'active_pet'
        ? '⚠️ Không thể phóng thích Pet đang xuất chiến!'
        : res.reason === 'locked'
          ? '🔒 Hãy mở khóa Pet trước khi phóng thích.'
          : '⚠️ Không tìm thấy Pet.';
    return interaction.followUp({ content: msg, flags: MessageFlags.Ephemeral });
  }
  if (action === 'capacity') {
    const up = upgradePetCapacity({ db: ctx.db, repo: ctx.repo, userId });
    await updatePetInPlace(interaction, buildPetTeamView(ctx, userId, username, 0));
    const msg = up.ok
      ? `✅ Đã mở rộng Kho Pet lên **${up.newCapacity} ô** (-${formatCoins(up.cost)} xu)!`
      : up.reason === 'max_reached'
        ? `⚠️ Kho Pet đã đạt tối đa (${MAX_PET_CAPACITY} ô)!`
        : `💸 Cần **${formatCoins(up.needed)} xu** để mở rộng kho.`;
    return interaction.followUp({ content: msg, flags: MessageFlags.Ephemeral });
  }
  if (action === 'feedview') {
    const petId = Number(parts[2]) || 0;
    return updatePetInPlace(interaction, buildPetFeedView(ctx, userId, username, petId));
  }
  if (action === 'feedfish') {
    const petId = Number(parts[2]) || 0;
    const fishRowId = Number(interaction.values[0]);
    const res = feedPetWithFish({ db: ctx.db, repo: ctx.repo, userId, petId, fishRowIds: [fishRowId] });
    await updatePetInPlace(interaction, buildPetFeedView(ctx, userId, username, petId));
    const msg = res.ok
      ? `🐟 Đã cho ăn! **+${res.expGained} EXP**, **+${res.staminaGained} Thể lực**${res.leveledUp ? ` 🎉 **Lên cấp ${res.newLevel}!**` : ''}`
      : '⚠️ Cá này không hợp lệ hoặc đang được bảo vệ.';
    return interaction.followUp({ content: msg, flags: MessageFlags.Ephemeral });
  }
  if (action === 'feedquick') {
    const petId = Number(parts[2]) || 0;
    const cheap = ctx.repo.listUnlockedSellableFish(userId, 5)
      .filter((f) => f.rarity === 'common' || f.rarity === 'uncommon')
      .map((f) => f.id);
    const targets = cheap.length > 0 ? cheap : ctx.repo.listUnlockedSellableFish(userId, 5).map((f) => f.id);
    const res = feedPetWithFish({ db: ctx.db, repo: ctx.repo, userId, petId, fishRowIds: targets });
    await updatePetInPlace(interaction, buildPetFeedView(ctx, userId, username, petId));
    const msg = res.ok
      ? `🐟 Đã cho ăn nhanh **${res.fedCount} con cá**! **+${res.expGained} EXP**, **+${res.staminaGained} Thể lực**${res.leveledUp ? ` 🎉 **Lên cấp ${res.newLevel}!**` : ''}`
      : '🐟 Không còn cá chưa khóa để cho ăn.';
    return interaction.followUp({ content: msg, flags: MessageFlags.Ephemeral });
  }
  if (action === 'feeditem') {
    const petId = Number(parts[2]) || 0;
    const itemId = parts[3];
    const res = usePetFoodItem({ db: ctx.db, repo: ctx.repo, userId, petId, itemId });
    await updatePetInPlace(interaction, buildPetFeedView(ctx, userId, username, petId));
    const msg = !res.ok
      ? '⚠️ Bạn không đủ vật phẩm này!'
      : itemId === 'iv_tonic'
        ? `🧬 Đã tẩy lại phẩm chất IV: Hạng **${res.ivGrade}** (**${res.ivSum}/60**)!`
        : `${res.item.emoji} Dùng **${res.item.name}**: **+${res.expGained} EXP**, **+${res.staminaGained} Thể lực**${res.leveledUp ? ` 🎉 **Lên cấp ${res.newLevel}!**` : ''}`;
    return interaction.followUp({ content: msg, flags: MessageFlags.Ephemeral });
  }
  if (action === 'craftview') {
    return updatePetInPlace(interaction, buildPetCraftView(ctx, userId, username, parts[2] || 'trap'));
  }
  if (action === 'craftcat') {
    return updatePetInPlace(interaction, buildPetCraftView(ctx, userId, username, interaction.values[0]));
  }
  if (action === 'craftmake') {
    const category = parts[2] || 'trap';
    const res = craftPetRecipe({ db: ctx.db, repo: ctx.repo, userId, recipeId: interaction.values[0] });
    await updatePetInPlace(interaction, buildPetCraftView(ctx, userId, username, category));
    const msg = res.ok
      ? `🛠️ Chế tạo thành công **${res.recipe.emoji} ${res.recipe.name}**!`
      : res.reason === 'insufficient_coins'
        ? `💸 Cần **${formatCoins(res.needed)} xu** để chế tạo.`
        : `🪵 Thiếu nguyên liệu **${getItemMeta(res.missingItemId).name}**!`;
    return interaction.followUp({ content: msg, flags: MessageFlags.Ephemeral });
  }
  if (action === 'shopbuy') {
    const category = parts[2] || 'trap';
    const res = buyPetShopItem({ db: ctx.db, repo: ctx.repo, userId, itemId: interaction.values[0], quantity: 1 });
    await updatePetInPlace(interaction, buildPetCraftView(ctx, userId, username, category));
    const msg = res.ok
      ? `✅ Đã mua **${res.item.emoji} ${res.item.name} x${res.quantity}** (-${formatCoins(res.totalCost)} xu)!`
      : `💸 Cần **${formatCoins(res.needed)} xu** để mua.`;
    return interaction.followUp({ content: msg, flags: MessageFlags.Ephemeral });
  }
}

async function handleHunt({ ctx, interaction, action, parts, userId, username, guildId }) {
  if (action === 'prep') {
    const zArg = parts[2] === 'current' ? null : parts[2];
    const trapId = parts[3] || 'trap_rope';
    return updatePetInPlace(interaction, buildHuntPrepView(ctx, userId, username, { zoneId: zArg, trapId, guildId }));
  }
  if (action === 'zone') {
    const trapId = parts[2] || 'trap_rope';
    return updatePetInPlace(interaction, buildHuntPrepView(ctx, userId, username, { zoneId: interaction.values[0], trapId, guildId }));
  }
  if (action === 'trap') {
    const zoneId = parts[2] || null;
    return updatePetInPlace(interaction, buildHuntPrepView(ctx, userId, username, { zoneId, trapId: interaction.values[0], guildId }));
  }
  if (action === 'start') {
    const zoneId = parts[2];
    const trapId = parts[3];
    const fishRowId = Number(interaction.values[0]);
    return executeHuntStartFlow(ctx, {
      userId,
      username,
      zoneId,
      fishRowId,
      trapId,
      guildId,
      sendFn: async (payload) => {
        if (payload.flags === MessageFlags.Ephemeral) {
          return interaction.reply(payload);
        }
        const msg = await updatePetInPlace(interaction, payload);
        return msg || interaction.message;
      }
    });
  }
  if (action === 'step') {
    const moveId = parts[2];
    const res = ctx.huntManager.handleHuntStep({ userId, moveId });
    if (res.status === 'missing') {
      return interaction.reply({ content: '⏱️ Chuyến đi săn này đã kết thúc rồi.', flags: MessageFlags.Ephemeral });
    }
    if (res.status === 'continue') {
      return updatePetInPlace(interaction, {
        embeds: [buildHuntSessionEmbed({ username, session: res.session })],
        components: buildHuntSessionComponents(userId),
        files: [...getAssetFiles(getPetAssetName(res.session.species.id)), ...getAssetFiles(ASSET_NAMES.HUNT_ENCOUNTER_GIF)]
      });
    }
    advanceQuests(ctx.db, userId, { type: 'hunt', amount: 1 }, new Date(), ctx.repo);
    evaluateAndUnlockTitles(ctx.db, ctx.repo, userId);
    return updatePetInPlace(interaction, {
      embeds: [buildHuntResultEmbed({ username, result: res.result })],
      components: buildHuntResultComponents(userId),
      files: [...getAssetFiles(getPetAssetName(res.result.species.id)), ...getAssetFiles(getHuntResultGifName(res.result))]
    });
  }
}

async function handleArena({ ctx, interaction, action, parts, userId, username, guildId }) {
  if (action === 'pveview') {
    return updatePetInPlace(interaction, buildArenaPveView(ctx, userId, username));
  }
  if (action === 'pvestart') {
    const tier = parts[2] || 'novice';
    return executePveStartFlow(ctx, {
      userId,
      username,
      tier,
      channelId: interaction.channelId || '',
      guildId,
      sendFn: async (payload) => {
        if (payload.flags === MessageFlags.Ephemeral) {
          return interaction.reply(payload);
        }
        const msg = await updatePetInPlace(interaction, payload);
        return msg || interaction.message;
      }
    });
  }
  if (action === 'accept' || action === 'decline') {
    const inviteId = parts[2];
    const invite = ctx.arenaManager.getInvite(inviteId);
    if (!invite) {
      return interaction.reply({ content: '⏱️ Lời mời thách đấu này đã hết hạn hoặc bị hủy.', flags: MessageFlags.Ephemeral });
    }
    if (userId !== invite.opponentId) {
      return interaction.reply({ content: '⛔ Chỉ người được thách đấu mới có thể bấm nút này!', flags: MessageFlags.Ephemeral });
    }
    const res = ctx.arenaManager.respondPvpInvite({
      inviteId,
      userId,
      accept: action === 'accept',
      onTurnTimeout: createArenaTimeoutHandler(ctx)
    });
    if (!res.ok) {
      await updatePetInPlace(interaction, {
        content: res.reason === 'expired'
          ? '⏱️ Lời mời thách đấu này đã hết hạn.'
          : '⚠️ Lời mời thách đấu đã bị hủy do không còn đủ điều kiện.',
        embeds: [buildArenaInviteEmbed(invite)],
        components: buildArenaInviteComponents(inviteId, true),
        files: getAssetFiles(getPetAssetName(invite.challengerStats.species.id))
      });
      return interaction.followUp({
        content: '⚠️ Không thể bắt đầu trận đấu (kiểm tra lại Thể lực Pet hoặc số dư xu).',
        flags: MessageFlags.Ephemeral
      });
    }
    if (res.declined) {
      return updatePetInPlace(interaction, {
        content: `✖️ <@${userId}> đã từ chối lời mời thách đấu.`,
        embeds: [buildArenaInviteEmbed(res.invite)],
        components: buildArenaInviteComponents(inviteId, true),
        files: getAssetFiles(getPetAssetName(res.invite.challengerStats.species.id))
      });
    }
    let updated;
    try {
      updated = await updatePetInPlace(interaction, {
        embeds: [buildArenaBattleEmbed({ match: res.match })],
        components: buildArenaBattleComponents(res.match),
        files: getAssetFiles(getPetAssetName(res.match.p2.species.id))
      });
    } catch (err) {
      ctx.arenaManager.cancelMatch(res.match.id);
      throw err;
    }
    res.match.messageRef = updated || interaction.message;
    return updated;
  }
  if (action === 'act') {
    const matchId = parts[2];
    const move = parts[3];
    const match = ctx.arenaManager.getMatch(matchId);
    if (!match) {
      return interaction.reply({ content: '💨 Trận đấu này đã kết thúc rồi.', flags: MessageFlags.Ephemeral });
    }
    const isParticipant = userId === match.p1.userId || (!match.isPve && userId === match.p2.userId);
    if (!isParticipant) {
      return interaction.reply({ content: '👀 Bạn đang xem trận đấu của người khác!', flags: MessageFlags.Ephemeral });
    }

    const res = ctx.arenaManager.submitAction({ matchId, userId, action: move });
    if (!res.ok) {
      if (res.reason === 'insufficient_rage') {
        return interaction.reply({ content: `⚡ Chưa đủ **60 Nộ** để tung Kỹ Năng (hiện có **${res.rage}/100**)! Hãy chọn chiêu khác.`, flags: MessageFlags.Ephemeral });
      }
      return interaction.reply({ content: '💨 Trận đấu này đã kết thúc rồi.', flags: MessageFlags.Ephemeral });
    }

    if (res.status === 'waiting') {
      return interaction.reply({ content: '✅ Đã khóa chiêu cho hiệp này! Đang chờ đối thủ chọn...', flags: MessageFlags.Ephemeral });
    }

    if (res.status === 'finished' && res.settlement) {
      const winnerIsHuman = res.settlement.winnerId && !res.settlement.isDraw && (!res.settlement.isPve || res.settlement.winnerId === res.match.p1.userId);
      if (winnerIsHuman) {
        advanceQuests(ctx.db, res.settlement.winnerId, { type: 'arena_win', amount: 1 }, new Date(), ctx.repo);
        evaluateAndUnlockTitles(ctx.db, ctx.repo, res.settlement.winnerId);
      }
      if (res.settlement.loserId && !res.settlement.isPve) {
        evaluateAndUnlockTitles(ctx.db, ctx.repo, res.settlement.loserId);
      }
      const winSpecies = (res.settlement.winnerId === res.match.p1.userId ? res.match.p1 : res.match.p2).species;
      return updatePetInPlace(interaction, {
        embeds: [buildArenaBattleEmbed({ match: res.match, settlement: res.settlement })],
        components: buildArenaBattleComponents(res.match),
        files: getAssetFiles(getPetAssetName(winSpecies.id))
      });
    }

    return updatePetInPlace(interaction, {
      embeds: [buildArenaBattleEmbed({ match: res.match })],
      components: buildArenaBattleComponents(res.match),
      files: getAssetFiles(getPetAssetName(res.match.p2.species.id))
    });
  }
}

export const PET_NS_HANDLERS = {
  pet: handlePet,
  hunt: handleHunt,
  arena: handleArena
};
