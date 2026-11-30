import { MessageFlags } from 'discord.js';
import { FISH_MAP } from '../data/fish.js';
import { ITEM_MAP } from '../data/items.js';
import { addFishToAquarium, autoFillAquarium, claimAquariumCoins, removeFishFromAquarium } from '../game/aquarium.js';
import { settleAfk, startAfk } from '../game/afk.js';
import { craftRecipe, openAllChests, openChest } from '../game/crafting.js';
import { buyShopItem, equipItem, MAX_AQUARIUM_CAPACITY, MAX_BAG_CAPACITY, sellFish, switchOrUnlockZone, toggleLockFish, upgradeAquarium, upgradeBag } from '../game/economy.js';
import { finalizeCatch } from '../game/fishing.js';
import { advanceQuests, claimCompletedQuests, claimDaily } from '../game/quests.js';
import { equipTitle, evaluateAndUnlockTitles } from '../game/titles.js';
import {
  buildBossView,
  buildCatchResultView,
  buildMinigameView,
  buildSellReceiptView,
  formatCoins
} from '../ui/embeds.js';
import { extractOwnerId, isChannelAllowed } from './guards.js';
import {
  broadcastRareCatchIfNeeded,
  buildAfkView,
  buildAquariumView,
  buildBagView,
  buildChestView,
  buildCraftView,
  buildDashboardView,
  buildDexView,
  buildEquipView,
  buildLeaderboardView,
  buildProfileHubView,
  buildQuestView,
  buildSellPromptView,
  buildShopView,
  buildTitleView,
  buildZoneView,
  executeCastFlow,
  toUpdatePayload,
  updateInPlace
} from './views.js';
import { buildPetHubView } from './petViews.js';
import { PET_NS_HANDLERS } from './petRouter.js';

async function handleFish({ ctx, interaction, action, userId, username, guildId }) {
  if (action === 'cast') {
    return executeCastFlow(ctx, {
      userId,
      username,
      guildId,
      sendFn: (payload) => interaction.reply(payload),
      updateFn: (payload) => updateInPlace(interaction, payload),
      editMessageFn: (_msg, payload) => interaction.editReply(payload),
      channel: interaction.channel
    });
  }
  if (action === 'home') return updateInPlace(interaction, buildDashboardView(ctx, userId, username, guildId));
  if (action === 'bag') return updateInPlace(interaction, buildBagView(ctx, userId, username, 1));
  if (action === 'sellmenu') return updateInPlace(interaction, buildSellPromptView(ctx, userId, guildId));
}

async function handleHub({ ctx, interaction, action, userId, username, guildId }) {
  if (action === 'home') return updateInPlace(interaction, buildProfileHubView(ctx, userId, username, { interactive: true, guildId }));
  if (action === 'equip') return updateInPlace(interaction, buildEquipView(ctx, userId));
  if (action === 'shop') return updateInPlace(interaction, buildShopView(ctx, userId, username, 'rod'));
  if (action === 'aquarium') return updateInPlace(interaction, buildAquariumView(ctx, userId, username, guildId));
  if (action === 'chest') return updateInPlace(interaction, buildChestView(ctx, userId, username));
  if (action === 'craft') return updateInPlace(interaction, buildCraftView(ctx, userId, username));
  if (action === 'quest') return updateInPlace(interaction, buildQuestView(ctx, userId, username));
  if (action === 'more') {
    const choice = interaction.values[0];
    if (choice === 'zone') return updateInPlace(interaction, buildZoneView(ctx, userId, guildId));
    if (choice === 'afk') {
      await updateInPlace(interaction, buildAfkView(ctx, userId, username, guildId));
      trackAfkMessageIfActive(ctx, interaction, userId, username);
      return;
    }
    if (choice === 'quest') return updateInPlace(interaction, buildQuestView(ctx, userId, username));
    if (choice === 'chest') return updateInPlace(interaction, buildChestView(ctx, userId, username));
    if (choice === 'dex') return updateInPlace(interaction, buildDexView(ctx, userId, username));
    if (choice === 'title') return updateInPlace(interaction, buildTitleView(ctx, userId));
    if (choice === 'top') return updateInPlace(interaction, buildLeaderboardView(ctx, userId, 'coins'));
    if (choice === 'pet') return updateInPlace(interaction, buildPetHubView(ctx, userId, username, guildId));
  }
}

async function handleMinigame({ ctx, interaction, action, userId, username }) {
  const res = ctx.minigameManager.handleButton(userId, action);
  if (res.status === 'missing') {
    return interaction.reply({ content: '⏱️ Phiên kéo cá này đã kết thúc rồi.', flags: MessageFlags.Ephemeral });
  }
  if (res.status === 'continue') {
    return interaction.update(
      toUpdatePayload(buildMinigameView({ username, userId, session: res.session, fish: res.session.rolledCatch.fish }))
    );
  }

  const won = res.status === 'won';
  const outcome = finalizeCatch({
    db: ctx.db,
    repo: ctx.repo,
    userId,
    rolledCatch: res.session.rolledCatch,
    wonMinigame: won
  });
  let unlocked = [];
  if (won) {
    advanceQuests(ctx.db, userId, { type: 'catch', rarity: outcome.fish.rarity, amount: 1 }, new Date(), ctx.repo);
    unlocked = evaluateAndUnlockTitles(ctx.db, ctx.repo, userId);
  }
  const userAfter = ctx.repo.getUser(userId);
  const bagCount = ctx.repo.countBagFish(userId, 0);

  await updateInPlace(
    interaction,
    buildCatchResultView({ username, userId, outcome, newlyUnlockedTitles: unlocked, user: userAfter, bagCount })
  );

  if (won) {
    await broadcastRareCatchIfNeeded(interaction.channel, username, outcome);
  }
}

const ALLOWED_SELL_TIER_SCOPES = new Set(['common', 'uncommon', 'rare', 'epic']);

async function handleBag({ ctx, interaction, action, parts, userId, username }) {
  if (action === 'filter') {
    const sort = parts[2] || 'new';
    const filter = interaction.values?.[0] || 'all';
    return updateInPlace(interaction, buildBagView(ctx, userId, username, 1, filter, sort));
  }
  if (action === 'sort') {
    const filter = parts[2] || 'all';
    const sort = interaction.values?.[0] || 'new';
    return updateInPlace(interaction, buildBagView(ctx, userId, username, 1, filter, sort));
  }

  const isLegacy = parts.length === 4;
  const filter = isLegacy ? 'all' : (parts[2] || 'all');
  const sort = isLegacy ? 'new' : (parts[3] || 'new');
  const page = Number(isLegacy ? parts[2] : parts[4]) || 1;

  if (action === 'prev') return updateInPlace(interaction, buildBagView(ctx, userId, username, page - 1, filter, sort));
  if (action === 'next') return updateInPlace(interaction, buildBagView(ctx, userId, username, page + 1, filter, sort));
  if (action === 'lock') {
    const rowId = Number(interaction.values[0]);
    toggleLockFish({ db: ctx.db, repo: ctx.repo, userId, fishRowId: rowId });
    return updateInPlace(interaction, buildBagView(ctx, userId, username, page, filter, sort));
  }
}

async function handleSell({ ctx, interaction, action, userId, guildId }) {
  const scope = action === 'tier' ? interaction.values?.[0] : action;
  if (action === 'tier' && !ALLOWED_SELL_TIER_SCOPES.has(scope)) {
    return interaction.reply({ content: '⚠️ Bậc cá bán nhanh không hợp lệ.', flags: MessageFlags.Ephemeral });
  }
  const res = sellFish({ db: ctx.db, repo: ctx.repo, userId, scope, guildId });
  if (res.soldCount === 0) {
    return interaction.reply({ content: '📦 Không có cá phù hợp để bán (cá khóa 🔒 & cá trong bể 🐠 được giữ lại).', flags: MessageFlags.Ephemeral });
  }
  advanceQuests(ctx.db, userId, { type: 'sell', amount: res.totalCoins }, new Date(), ctx.repo);
  evaluateAndUnlockTitles(ctx.db, ctx.repo, userId);
  return updateInPlace(interaction, buildSellReceiptView({ res, userId }));
}

async function handleShop({ ctx, interaction, action, parts, userId, username }) {
  if (action === 'cat') {
    return updateInPlace(interaction, buildShopView(ctx, userId, username, interaction.values[0]));
  }
  if (action !== 'buy') return;

  const category = parts[2];
  const val = interaction.values[0];
  let msg = '';
  if (val === 'upgrade:bag') {
    const up = upgradeBag({ db: ctx.db, repo: ctx.repo, userId });
    msg = up.ok
      ? `✅ Đã nâng cấp Giỏ cá lên **${up.newCapacity} ô** (-${formatCoins(up.cost)} xu)!`
      : up.reason === 'max_reached'
        ? `⚠️ Giỏ cá đã đạt mức tối đa (${MAX_BAG_CAPACITY} ô)!`
        : `💸 Bạn cần **${formatCoins(up.needed)} xu** (hiện có ${formatCoins(up.balance)} xu).`;
  } else if (val === 'upgrade:aquarium') {
    const up = upgradeAquarium({ db: ctx.db, repo: ctx.repo, userId });
    msg = up.ok
      ? `✅ Đã nâng cấp Bể cá lên **${up.newCapacity} ô** (-${formatCoins(up.cost)} xu)!`
      : up.reason === 'max_reached'
        ? `⚠️ Bể cá đã đạt mức tối đa (${MAX_AQUARIUM_CAPACITY} ô)!`
        : `💸 Bạn cần **${formatCoins(up.needed)} xu** (hiện có ${formatCoins(up.balance)} xu).`;
  } else {
    const [, itemId, qtyStr] = val.split(':');
    const buy = buyShopItem({ db: ctx.db, repo: ctx.repo, userId, itemId, quantity: Number(qtyStr) || 1 });
    if (buy.ok) {
      evaluateAndUnlockTitles(ctx.db, ctx.repo, userId);
    }
    msg = buy.ok
      ? `✅ Đã mua & trang bị **${buy.item.emoji} ${buy.item.name} x${buy.quantity}** (-${formatCoins(buy.totalCost)} xu)!`
      : buy.reason === 'already_owned'
        ? `ℹ️ Bạn đã sở hữu **${buy.item.name}** rồi (vào **Hồ sơ → Trang bị** để đổi).`
        : `💸 Cần **${formatCoins(buy.needed)} xu** (hiện có ${formatCoins(buy.balance)} xu).`;
  }
  await updateInPlace(interaction, buildShopView(ctx, userId, username, category));
  return interaction.followUp({ content: msg, flags: MessageFlags.Ephemeral });
}

async function handleAquarium({ ctx, interaction, action, userId, username, guildId }) {
  if (action === 'claim') {
    const res = claimAquariumCoins({ db: ctx.db, repo: ctx.repo, userId, guildId });
    if (res.claimedCoins > 0) {
      advanceQuests(ctx.db, userId, { type: 'aquarium', amount: 1 }, new Date(), ctx.repo);
      evaluateAndUnlockTitles(ctx.db, ctx.repo, userId);
    }
    await updateInPlace(interaction, buildAquariumView(ctx, userId, username, guildId));
    return interaction.followUp({
      content: res.claimedCoins > 0 ? `💰 Đã thu hoạch **+${formatCoins(res.claimedCoins)} xu** từ Bể cá!` : '⏳ Bể cá chưa tích lũy đủ xu để thu hoạch.',
      flags: MessageFlags.Ephemeral
    });
  }
  if (action === 'upgrade') {
    const up = upgradeAquarium({ db: ctx.db, repo: ctx.repo, userId });
    await updateInPlace(interaction, buildAquariumView(ctx, userId, username, guildId));
    return interaction.followUp({
      content: up.ok
        ? `✅ Đã mở rộng Bể cá lên **${up.newCapacity} ô** (-${formatCoins(up.cost)} xu)!`
        : up.reason === 'max_reached'
          ? `⚠️ Bể cá đã đạt tối đa (${MAX_AQUARIUM_CAPACITY} ô)!`
          : `💸 Cần **${formatCoins(up.needed)} xu** để nâng cấp.`,
      flags: MessageFlags.Ephemeral
    });
  }
  if (action === 'add') {
    const res = addFishToAquarium({ db: ctx.db, repo: ctx.repo, userId, fishRowId: Number(interaction.values[0]), guildId });
    await updateInPlace(interaction, buildAquariumView(ctx, userId, username, guildId));
    const f = res.fish ? FISH_MAP[res.fish.fish_id] : null;
    return interaction.followUp({
      content: res.ok ? `🐠 Đã thả **${f?.name || 'cá'}** vào Bể cá!` : '⚠️ Bể cá đã đầy hoặc cá không hợp lệ.',
      flags: MessageFlags.Ephemeral
    });
  }
  if (action === 'autofill') {
    const res = autoFillAquarium({ db: ctx.db, repo: ctx.repo, userId, guildId });
    await updateInPlace(interaction, buildAquariumView(ctx, userId, username, guildId));
    const msg = res.ok
      ? `✨ Đã xếp **${res.addedCount}** con cá xịn nhất vào ô trống! Sản lượng mới: **+${formatCoins(res.totalRatePerHour)} xu/giờ**.`
      : res.reason === 'aquarium_full'
        ? '⚠️ Bể cá đã đầy ô rồi!'
        : '🎒 Giỏ cá hiện chưa có cá để xếp vào bể.';
    return interaction.followUp({ content: msg, flags: MessageFlags.Ephemeral });
  }
  if (action === 'rm') {
    const res = removeFishFromAquarium({ db: ctx.db, repo: ctx.repo, userId, fishRowId: Number(interaction.values[0]), guildId });
    await updateInPlace(interaction, buildAquariumView(ctx, userId, username, guildId));
    return interaction.followUp({
      content: res.ok
        ? '🎒 Đã rút cá về Giỏ cá!'
        : res.reason === 'bag_full'
          ? '🎒 Giỏ cá đang đầy, không thể rút cá ra!'
          : '⚠️ Không tìm thấy cá trong bể.',
      flags: MessageFlags.Ephemeral
    });
  }
}

async function handleChest({ ctx, interaction, action, parts, userId, username }) {
  if (action === 'openall') {
    const res = openAllChests({ db: ctx.db, repo: ctx.repo, userId });
    if (!res.ok) {
      return interaction.reply({ content: '📦 Bạn không có rương nào để mở!', flags: MessageFlags.Ephemeral });
    }
    advanceQuests(ctx.db, userId, { type: 'chest', amount: res.totalOpened }, new Date(), ctx.repo);
    evaluateAndUnlockTitles(ctx.db, ctx.repo, userId);
    const loot = res.itemsAwarded.map((it) => `${it.item.emoji} ${it.item.name} x${it.quantity}`).join(', ');
    const remainNote = res.remainingTotal > 0 ? ` *(Còn ${res.remainingTotal} rương — bấm tiếp để mở nốt)*` : '';
    await updateInPlace(interaction, buildChestView(ctx, userId, username));
    return interaction.followUp({
      content: `🎁 Đã mở **${res.totalOpened}** rương: **+${formatCoins(res.totalCoins)} xu** và ${loot}!${remainNote}`,
      flags: MessageFlags.Ephemeral
    });
  }
  if (action !== 'open') return;
  const chestId = parts[2];
  const res = openChest({ db: ctx.db, repo: ctx.repo, userId, chestId });
  if (!res.ok) {
    return interaction.reply({ content: '📦 Bạn không còn rương loại này!', flags: MessageFlags.Ephemeral });
  }
  advanceQuests(ctx.db, userId, { type: 'chest', amount: 1 }, new Date(), ctx.repo);
  evaluateAndUnlockTitles(ctx.db, ctx.repo, userId);
  const loot = res.itemsAwarded.map((it) => `${it.item.emoji} ${it.item.name} x${it.quantity}`).join(', ');
  await updateInPlace(interaction, buildChestView(ctx, userId, username));
  return interaction.followUp({
    content: `${res.chest.emoji} Mở **${res.chest.name}** nhận: **+${formatCoins(res.coins)} xu** và ${loot}!`,
    flags: MessageFlags.Ephemeral
  });
}

async function handleCraft({ ctx, interaction, action, parts, userId, username }) {
  if (action !== 'make') return;
  const recipeId = parts[2];
  const res = craftRecipe({ db: ctx.db, repo: ctx.repo, userId, recipeId });
  await updateInPlace(interaction, buildCraftView(ctx, userId, username));
  if (!res.ok) {
    const errMsg = res.reason === 'buff_capped'
      ? '⏳ Buff này đã đạt thời gian cộng dồn tối đa (3 giờ) rồi!'
      : res.reason === 'insufficient_coins'
        ? `💸 Không đủ xu (cần ${formatCoins(res.needed)} xu).`
        : `🌲 Thiếu nguyên liệu **${ITEM_MAP[res.missingItemId]?.name || ''}**!`;
    return interaction.followUp({ content: errMsg, flags: MessageFlags.Ephemeral });
  }
  return interaction.followUp({ content: `🛠️ Chế tạo thành công **${res.recipe.emoji} ${res.recipe.name}**!`, flags: MessageFlags.Ephemeral });
}

async function handleQuest({ ctx, interaction, action, userId, username }) {
  if (action === 'claim') {
    const res = claimCompletedQuests(ctx.db, userId);
    if (res.claimedCount > 0) {
      evaluateAndUnlockTitles(ctx.db, ctx.repo, userId);
    }
    await updateInPlace(interaction, buildQuestView(ctx, userId, username));
    const lvText = res.leveledUp ? ` 🎉 **Lên cấp ${res.newLevel}!**` : '';
    return interaction.followUp({
      content: res.claimedCount > 0
        ? `🎁 Nhận thưởng **${res.claimedCount}** nhiệm vụ: **+${formatCoins(res.totalCoins)} xu** & **+${res.totalXp} XP**!${lvText}`
        : '📜 Chưa có nhiệm vụ nào hoàn thành để nhận.',
      flags: MessageFlags.Ephemeral
    });
  }
  if (action === 'daily') {
    const res = claimDaily({ db: ctx.db, repo: ctx.repo, userId });
    await updateInPlace(interaction, buildQuestView(ctx, userId, username));
    if (!res.ok) {
      return interaction.followUp({ content: `📅 Bạn đã điểm danh hôm nay rồi (chuỗi **${res.streak} ngày**).`, flags: MessageFlags.Ephemeral });
    }
    evaluateAndUnlockTitles(ctx.db, ctx.repo, userId);
    return interaction.followUp({ content: `📅 Điểm danh Ngày ${res.dayIndex} (+${formatCoins(res.reward.coins)} xu & quà)!`, flags: MessageFlags.Ephemeral });
  }
}

async function handleZone({ ctx, interaction, action, userId, guildId }) {
  if (action !== 'pick') return;
  const res = switchOrUnlockZone({ db: ctx.db, repo: ctx.repo, userId, zoneId: interaction.values[0] });
  if (!res.ok) {
    const msg = res.reason === 'level_too_low'
      ? `⭐ Cần đạt **Cấp ${res.requiredLevel}** để mở ${res.zone.name} (bạn đang Cấp ${res.currentLevel}).`
      : `💸 Cần **${formatCoins(res.needed)} xu** để mở ${res.zone.name}.`;
    return interaction.reply({ content: msg, flags: MessageFlags.Ephemeral });
  }
  await updateInPlace(interaction, buildZoneView(ctx, userId, guildId));
  return interaction.followUp({
    content: res.unlockedNow
      ? `🎉 Đã mở khóa & chuyển tới ${res.zone.emoji} **${res.zone.name}**!`
      : `📍 Đã chuyển tới ${res.zone.emoji} **${res.zone.name}**!`,
    flags: MessageFlags.Ephemeral
  });
}

async function handleDex({ ctx, interaction, action, userId, username }) {
  if (action !== 'zone') return;
  return updateInPlace(interaction, buildDexView(ctx, userId, username, interaction.values[0]));
}

async function handleTop({ ctx, interaction, action, userId }) {
  return updateInPlace(interaction, buildLeaderboardView(ctx, userId, action));
}

async function handleEquip({ ctx, interaction, userId }) {
  equipItem({ db: ctx.db, repo: ctx.repo, userId, itemId: interaction.values[0] });
  return updateInPlace(interaction, buildEquipView(ctx, userId));
}

async function handleTitle({ ctx, interaction, action, userId }) {
  if (action !== 'pick') return;
  const val = interaction.values[0];
  equipTitle(ctx.repo, userId, val === 'none' ? '' : val);
  return updateInPlace(interaction, buildTitleView(ctx, userId));
}

async function handleBoss({ ctx, interaction, action, userId, guildId }) {
  if (action !== 'attack') return;
  const activeBoss = ctx.bossManager.getActiveBoss(guildId);
  if (activeBoss?.messageId && interaction.message?.id && interaction.message.id !== activeBoss.messageId) {
    return interaction.reply({ content: '💨 Trận Boss này đã kết thúc rồi!', flags: MessageFlags.Ephemeral });
  }
  const res = ctx.bossManager.attackBoss({ userId, guildId });
  if (!res.ok) {
    if (res.reason === 'cooldown') {
      return interaction.reply({ content: `⏱️ Chờ **${(res.remainingMs / 1000).toFixed(1)}s** rồi kéo tiếp!`, flags: MessageFlags.Ephemeral });
    }
    if (res.reason === 'expired' && res.timeoutResult) {
      await interaction.update(
        toUpdatePayload(buildBossView({ bossState: res.timeoutResult.bossState, ended: true, defeated: false, payouts: res.timeoutResult.payouts }))
      );
      return;
    }
    return interaction.reply({ content: '💨 Trận Boss này đã kết thúc rồi!', flags: MessageFlags.Ephemeral });
  }

  const assistLine = res.petAssist
    ? `\n🐾 ${res.petAssist.emoji} **${res.petAssist.name}** phụ công **+${res.petAssist.bonusDamage} ST**!`
    : '';

  if (res.defeated) {
    await interaction.update(
      toUpdatePayload(buildBossView({ bossState: res.bossState, ended: true, defeated: true, payouts: res.payouts }))
    );
    for (const p of res.payouts) {
      evaluateAndUnlockTitles(ctx.db, ctx.repo, p.userId);
    }
    return interaction.followUp({
      content: `⚔️ Bạn tung đòn quyết định gây **${res.damage}** sát thương${res.isCrit ? ' 💥 CHÍ MẠNG' : ''} hạ gục Boss!${assistLine}`,
      flags: MessageFlags.Ephemeral
    });
  }

  const nowMs = Date.now();
  const lastEdit = res.bossState.lastEditAt || 0;
  if (nowMs - lastEdit >= 1500 && interaction.message?.edit) {
    res.bossState.lastEditAt = nowMs;
    await interaction.update(toUpdatePayload(buildBossView({ bossState: res.bossState })));
  } else {
    await interaction.reply({
      content: `⚔️ Bạn gây **${res.damage}** sát thương${res.isCrit ? ' 💥 CHÍ MẠNG' : ''}! (Boss còn **${formatCoins(res.hp)} HP**)${assistLine}`,
      flags: MessageFlags.Ephemeral
    });
  }
}

function trackAfkMessageIfActive(ctx, interaction, userId, username) {
  if (interaction.message?.id && ctx.repo.getAfkSession?.(userId)) {
    ctx.repo.setAfkMessage?.(userId, {
      channelId: interaction.channelId || '',
      messageId: interaction.message.id,
      displayName: username,
      lastUpdateAt: Date.now()
    });
  }
}

async function handleAfk({ ctx, interaction, action, userId, username, guildId }) {
  if (action === 'home' || action === 'refresh') {
    await updateInPlace(interaction, buildAfkView(ctx, userId, username, guildId));
    trackAfkMessageIfActive(ctx, interaction, userId, username);
    return;
  }
  if (action === 'start') {
    if (ctx.huntManager?.hasActiveHunt?.(userId) || ctx.arenaManager?.hasActiveParticipant?.(userId)) {
      return interaction.reply({ content: '⏳ Bạn đang dở chuyến Đi Săn hoặc Đấu Trường, hãy hoàn tất trước khi bật AFK nhé!', flags: MessageFlags.Ephemeral });
    }
    const res = startAfk({ db: ctx.db, repo: ctx.repo, userId, guildId });
    if (!res.ok) {
      const msg = res.reason === 'busy_minigame'
        ? '⏳ Bạn đang kéo cá ở mini-game, hãy hoàn tất trước khi bật AFK nhé!'
        : '🌙 Phiên AFK của bạn đang chạy rồi!';
      return interaction.reply({ content: msg, flags: MessageFlags.Ephemeral });
    }
    await updateInPlace(interaction, buildAfkView(ctx, userId, username, guildId));
    trackAfkMessageIfActive(ctx, interaction, userId, username);
    return;
  }
  if (action === 'claim' || action === 'stop') {
    const keepRunning = action === 'claim';
    const res = settleAfk({ db: ctx.db, repo: ctx.repo, userId, guildId, keepRunning });
    if (!res.ok) {
      if (res.reason === 'nothing_to_claim') {
        const secLeft = Math.max(1, Math.ceil((res.nextCatchInMs || 1000) / 1000));
        return interaction.reply({
          content: `⏳ Chưa đủ 1 chu kỳ để thu hoạch — đợi thêm **${secLeft}s** nữa nhé!`,
          flags: MessageFlags.Ephemeral
        });
      }
      return interaction.reply({ content: '💤 Bạn chưa bật phiên AFK nào.', flags: MessageFlags.Ephemeral });
    }

    let unlocked = [];
    if (res.totalCaught > 0) {
      const nowDate = new Date();
      for (const [rarity, count] of Object.entries(res.rarityCounts || {})) {
        if (count > 0) {
          advanceQuests(ctx.db, userId, { type: 'catch', rarity, amount: count }, nowDate, ctx.repo);
        }
      }
      if (res.autoSoldCoins > 0) {
        advanceQuests(ctx.db, userId, { type: 'sell', amount: res.autoSoldCoins }, nowDate, ctx.repo);
      }
      unlocked = evaluateAndUnlockTitles(ctx.db, ctx.repo, userId);
    }

    await updateInPlace(
      interaction,
      buildAfkView(ctx, userId, username, guildId, { ...res, newlyUnlockedTitles: unlocked })
    );
    if (keepRunning) {
      trackAfkMessageIfActive(ctx, interaction, userId, username);
    }
  }
}

const NS_HANDLERS = {
  fish: handleFish,
  hub: handleHub,
  afk: handleAfk,
  mg: handleMinigame,
  bag: handleBag,
  sell: handleSell,
  shop: handleShop,
  aq: handleAquarium,
  chest: handleChest,
  craft: handleCraft,
  quest: handleQuest,
  zone: handleZone,
  dex: handleDex,
  top: handleTop,
  equip: handleEquip,
  title: handleTitle,
  boss: handleBoss,
  ...PET_NS_HANDLERS
};

export async function handleComponentInteraction(ctx, interaction) {
  const customId = interaction.customId || '';
  const ownerId = extractOwnerId(customId);
  const userId = interaction.user.id;
  const username = interaction.member?.displayName || interaction.user.username;

  if (ownerId && ownerId !== userId) {
    return interaction.reply({
      content: 'Đây là bảng của người khác — bạn hãy gõ `/hoso` hoặc `/fish` để dùng bảng của riêng mình nhé!',
      flags: MessageFlags.Ephemeral
    });
  }

  const parts = customId.split(':');
  const ns = parts[0];
  const action = parts[1];
  const guildId = interaction.guildId || '';

  if (ns === 'casino') {
    return ctx.casinoController?.handleComponentInteraction(interaction);
  }

  if (ns !== 'boss' && !isChannelAllowed(ctx.repo, interaction.channelId, guildId)) {
    return interaction.reply({
      content: '🚫 Kênh này không được phép dùng thao tác câu cá.',
      flags: MessageFlags.Ephemeral
    });
  }

  const isAfkTarget = ns === 'afk' || (ns === 'hub' && action === 'more' && interaction.values?.[0] === 'afk');
  if (!isAfkTarget && interaction.message?.id) {
    ctx.repo.clearAfkMessageIfMatch?.(userId, interaction.message.id);
  }

  const handler = NS_HANDLERS[ns];
  if (handler) {
    return handler({ ctx, interaction, action, parts, userId, username, guildId });
  }
}
