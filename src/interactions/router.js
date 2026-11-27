import { FISH_MAP } from '../data/fish.js';
import { ITEM_MAP } from '../data/items.js';
import { addFishToAquarium, claimAquariumCoins, removeFishFromAquarium } from '../game/aquarium.js';
import { craftRecipe, openChest } from '../game/crafting.js';
import { buyShopItem, equipItem, sellFish, switchOrUnlockZone, toggleLockFish, upgradeAquarium, upgradeBag } from '../game/economy.js';
import { finalizeCatch } from '../game/fishing.js';
import { advanceQuests, claimCompletedQuests, claimDaily } from '../game/quests.js';
import { equipTitle, evaluateAndUnlockTitles } from '../game/titles.js';
import { ASSET_NAMES, createAssetAttachment } from '../ui/assets.js';
import { buildBossComponents, buildDashboardComponents } from '../ui/components.js';
import { buildBossEmbed, buildCatchResultEmbed, buildMinigameEmbed, formatCoins, getCatchGifName } from '../ui/embeds.js';
import { extractOwnerId, isChannelAllowed } from './guards.js';
import {
  broadcastRareCatchIfNeeded,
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
  toUpdatePayload
} from './views.js';

const bossEditTimestamps = new Map();

export async function handleComponentInteraction(ctx, interaction) {
  const customId = interaction.customId || '';
  const ownerId = extractOwnerId(customId);
  const userId = interaction.user.id;
  const username = interaction.member?.displayName || interaction.user.username;

  if (ownerId && ownerId !== userId) {
    return interaction.reply({
      content: 'Đây là bảng của người khác — bạn hãy gõ `/hoso` hoặc `/fish` để dùng bảng của riêng mình nhé!',
      ephemeral: true
    });
  }

  const parts = customId.split(':');
  const ns = parts[0];
  const action = parts[1];

  if (ns !== 'boss' && !isChannelAllowed(ctx.repo, interaction.channelId)) {
    return interaction.reply({
      content: '🚫 Kênh này không được phép dùng thao tác câu cá.',
      ephemeral: true
    });
  }

  if (ns === 'fish') {
    if (action === 'cast') {
      return executeCastFlow(ctx, {
        userId,
        username,
        sendFn: (payload) => interaction.reply(payload),
        updateFn: (payload) => interaction.update(payload),
        editMessageFn: (_msg, payload) => interaction.editReply(payload),
        channel: interaction.channel
      });
    }
    if (action === 'home') return interaction.update(toUpdatePayload(buildDashboardView(ctx, userId, username)));
    if (action === 'bag') return interaction.update(toUpdatePayload(buildBagView(ctx, userId, username, 1)));
    if (action === 'sellmenu') return interaction.update(toUpdatePayload(buildSellPromptView(ctx, userId)));
  }

  if (ns === 'hub') {
    if (action === 'home') return interaction.update(toUpdatePayload(buildProfileHubView(ctx, userId, username, { interactive: true })));
    if (action === 'equip') return interaction.update(toUpdatePayload(buildEquipView(ctx, userId)));
    if (action === 'shop') return interaction.update(toUpdatePayload(buildShopView(ctx, userId, username, 'rod')));
    if (action === 'aquarium') return interaction.update(toUpdatePayload(buildAquariumView(ctx, userId, username)));
    if (action === 'chest') return interaction.update(toUpdatePayload(buildChestView(ctx, userId, username)));
    if (action === 'craft') return interaction.update(toUpdatePayload(buildCraftView(ctx, userId, username)));
    if (action === 'more') {
      const choice = interaction.values[0];
      if (choice === 'zone') return interaction.update(toUpdatePayload(buildZoneView(ctx, userId)));
      if (choice === 'quest') return interaction.update(toUpdatePayload(buildQuestView(ctx, userId, username)));
      if (choice === 'chest') return interaction.update(toUpdatePayload(buildChestView(ctx, userId, username)));
      if (choice === 'dex') return interaction.update(toUpdatePayload(buildDexView(ctx, userId, username)));
      if (choice === 'title') return interaction.update(toUpdatePayload(buildTitleView(ctx, userId)));
      if (choice === 'top') return interaction.update(toUpdatePayload(buildLeaderboardView(ctx, userId, 'coins')));
    }
  }

  if (ns === 'mg') {
    const res = ctx.minigameManager.handleButton(userId, action);
    if (res.status === 'missing') {
      return interaction.reply({ content: '⏱️ Phiên kéo cá này đã kết thúc rồi.', ephemeral: true });
    }
    if (res.status === 'continue') {
      return interaction.update({
        embeds: [buildMinigameEmbed({ username, session: res.session, fish: res.session.rolledCatch.fish })]
      });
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
    const gifName = won ? getCatchGifName(outcome) : ASSET_NAMES.IDLE_GIF;
    const { attachment } = createAssetAttachment(gifName);
    await interaction.update(
      toUpdatePayload({
        embeds: [buildCatchResultEmbed({ username, outcome, newlyUnlockedTitles: unlocked, user: userAfter, bagCount })],
        components: buildDashboardComponents(userId),
        files: [attachment]
      })
    );
    if (won) {
      await broadcastRareCatchIfNeeded(interaction.channel, username, outcome);
    }
    return;
  }

  if (ns === 'bag') {
    const page = Number(parts[2]) || 1;
    if (action === 'prev') return interaction.update(toUpdatePayload(buildBagView(ctx, userId, username, page - 1)));
    if (action === 'next') return interaction.update(toUpdatePayload(buildBagView(ctx, userId, username, page + 1)));
    if (action === 'lock') {
      const rowId = Number(interaction.values[0]);
      toggleLockFish({ db: ctx.db, repo: ctx.repo, userId, fishRowId: rowId });
      return interaction.update(toUpdatePayload(buildBagView(ctx, userId, username, page)));
    }
  }

  if (ns === 'sell') {
    const res = sellFish({ db: ctx.db, repo: ctx.repo, userId, scope: action });
    if (res.soldCount === 0) {
      return interaction.reply({ content: '📦 Không có cá phù hợp để bán (cá khóa 🔒 & cá trong bể 🐠 được giữ lại).', ephemeral: true });
    }
    advanceQuests(ctx.db, userId, { type: 'sell', amount: res.totalCoins }, new Date(), ctx.repo);
    evaluateAndUnlockTitles(ctx.db, ctx.repo, userId);
    return interaction.update(
      toUpdatePayload({
        content: `💰 Đã bán **${res.soldCount}** con cá, thu về **${formatCoins(res.totalCoins)} xu** (hệ số x${res.multiplier}). Số dư: **${formatCoins(res.newBalance)} xu**.`,
        embeds: [],
        components: buildDashboardComponents(userId)
      })
    );
  }

  if (ns === 'shop') {
    if (action === 'cat') {
      return interaction.update(toUpdatePayload(buildShopView(ctx, userId, username, interaction.values[0])));
    }
    if (action === 'buy') {
      const category = parts[2];
      const val = interaction.values[0];
      let msg = '';
      if (val === 'upgrade:bag') {
        const up = upgradeBag({ db: ctx.db, repo: ctx.repo, userId });
        msg = up.ok
          ? `✅ Đã nâng cấp Giỏ cá lên **${up.newCapacity} ô** (-${formatCoins(up.cost)} xu)!`
          : up.reason === 'max_reached'
            ? '⚠️ Giỏ cá đã đạt mức tối đa (500 ô)!'
            : `💸 Bạn cần **${formatCoins(up.needed)} xu** (hiện có ${formatCoins(up.balance)} xu).`;
      } else if (val === 'upgrade:aquarium') {
        const up = upgradeAquarium({ db: ctx.db, repo: ctx.repo, userId });
        msg = up.ok
          ? `✅ Đã nâng cấp Bể cá lên **${up.newCapacity} ô** (-${formatCoins(up.cost)} xu)!`
          : up.reason === 'max_reached'
            ? '⚠️ Bể cá đã đạt mức tối đa (10 ô)!'
            : `💸 Bạn cần **${formatCoins(up.needed)} xu** (hiện có ${formatCoins(up.balance)} xu).`;
      } else {
        const [, itemId, qtyStr] = val.split(':');
        const buy = buyShopItem({ db: ctx.db, repo: ctx.repo, userId, itemId, quantity: Number(qtyStr) || 1 });
        msg = buy.ok
          ? `✅ Đã mua & trang bị **${buy.item.emoji} ${buy.item.name} x${buy.quantity}** (-${formatCoins(buy.totalCost)} xu)!`
          : buy.reason === 'already_owned'
            ? `ℹ️ Bạn đã sở hữu **${buy.item.name}** rồi (vào **Hồ sơ → Trang bị** để đổi).`
            : `💸 Cần **${formatCoins(buy.needed)} xu** (hiện có ${formatCoins(buy.balance)} xu).`;
      }
      await interaction.update(toUpdatePayload(buildShopView(ctx, userId, username, category)));
      return interaction.followUp({ content: msg, ephemeral: true });
    }
  }

  if (ns === 'aq') {
    if (action === 'claim') {
      const res = claimAquariumCoins({ db: ctx.db, repo: ctx.repo, userId });
      if (res.claimedCoins > 0) {
        advanceQuests(ctx.db, userId, { type: 'aquarium', amount: 1 }, new Date(), ctx.repo);
        evaluateAndUnlockTitles(ctx.db, ctx.repo, userId);
      }
      await interaction.update(toUpdatePayload(buildAquariumView(ctx, userId, username)));
      return interaction.followUp({
        content: res.claimedCoins > 0 ? `💰 Đã thu hoạch **+${formatCoins(res.claimedCoins)} xu** từ Bể cá!` : '⏳ Bể cá chưa tích lũy đủ xu để thu hoạch.',
        ephemeral: true
      });
    }
    if (action === 'upgrade') {
      const up = upgradeAquarium({ db: ctx.db, repo: ctx.repo, userId });
      await interaction.update(toUpdatePayload(buildAquariumView(ctx, userId, username)));
      return interaction.followUp({
        content: up.ok
          ? `✅ Đã mở rộng Bể cá lên **${up.newCapacity} ô** (-${formatCoins(up.cost)} xu)!`
          : up.reason === 'max_reached'
            ? '⚠️ Bể cá đã đạt tối đa (10 ô)!'
            : `💸 Cần **${formatCoins(up.needed)} xu** để nâng cấp.`,
        ephemeral: true
      });
    }
    if (action === 'add') {
      const res = addFishToAquarium({ db: ctx.db, repo: ctx.repo, userId, fishRowId: Number(interaction.values[0]) });
      await interaction.update(toUpdatePayload(buildAquariumView(ctx, userId, username)));
      const f = res.fish ? FISH_MAP[res.fish.fish_id] : null;
      return interaction.followUp({
        content: res.ok ? `🐠 Đã thả **${f?.name || 'cá'}** vào Bể cá!` : '⚠️ Bể cá đã đầy hoặc cá không hợp lệ.',
        ephemeral: true
      });
    }
    if (action === 'rm') {
      const res = removeFishFromAquarium({ db: ctx.db, repo: ctx.repo, userId, fishRowId: Number(interaction.values[0]) });
      await interaction.update(toUpdatePayload(buildAquariumView(ctx, userId, username)));
      return interaction.followUp({
        content: res.ok
          ? '🎒 Đã rút cá về Giỏ cá!'
          : res.reason === 'bag_full'
            ? '🎒 Giỏ cá đang đầy, không thể rút cá ra!'
            : '⚠️ Không tìm thấy cá trong bể.',
        ephemeral: true
      });
    }
  }

  if (ns === 'chest' && action === 'open') {
    const chestId = parts[2];
    const res = openChest({ db: ctx.db, repo: ctx.repo, userId, chestId });
    if (!res.ok) {
      return interaction.reply({ content: '📦 Bạn không còn rương loại này!', ephemeral: true });
    }
    advanceQuests(ctx.db, userId, { type: 'chest', amount: 1 }, new Date(), ctx.repo);
    evaluateAndUnlockTitles(ctx.db, ctx.repo, userId);
    const loot = res.itemsAwarded.map((it) => `${it.item.emoji} ${it.item.name} x${it.quantity}`).join(', ');
    await interaction.update(toUpdatePayload(buildChestView(ctx, userId, username)));
    return interaction.followUp({
      content: `${res.chest.emoji} Mở **${res.chest.name}** nhận: **+${formatCoins(res.coins)} xu** và ${loot}!`,
      ephemeral: true
    });
  }

  if (ns === 'craft' && action === 'make') {
    const recipeId = parts[2];
    const res = craftRecipe({ db: ctx.db, repo: ctx.repo, userId, recipeId });
    await interaction.update(toUpdatePayload(buildCraftView(ctx, userId, username)));
    if (!res.ok) {
      const errMsg = res.reason === 'insufficient_coins'
        ? `💸 Không đủ xu (cần ${formatCoins(res.needed)} xu).`
        : `🪵 Thiếu nguyên liệu **${ITEM_MAP[res.missingItemId]?.name || ''}**!`;
      return interaction.followUp({ content: errMsg, ephemeral: true });
    }
    return interaction.followUp({ content: `🛠️ Chế tạo thành công **${res.recipe.emoji} ${res.recipe.name}**!`, ephemeral: true });
  }

  if (ns === 'quest') {
    if (action === 'claim') {
      const res = claimCompletedQuests(ctx.db, userId);
      await interaction.update(toUpdatePayload(buildQuestView(ctx, userId, username)));
      return interaction.followUp({
        content: res.claimedCount > 0
          ? `🎁 Nhận thưởng **${res.claimedCount}** nhiệm vụ: **+${formatCoins(res.totalCoins)} xu** & **+${res.totalXp} XP**!`
          : '📜 Chưa có nhiệm vụ nào hoàn thành để nhận.',
        ephemeral: true
      });
    }
    if (action === 'daily') {
      const res = claimDaily({ db: ctx.db, repo: ctx.repo, userId });
      await interaction.update(toUpdatePayload(buildQuestView(ctx, userId, username)));
      if (!res.ok) {
        return interaction.followUp({ content: `📅 Bạn đã điểm danh hôm nay rồi (chuỗi **${res.streak} ngày**).`, ephemeral: true });
      }
      evaluateAndUnlockTitles(ctx.db, ctx.repo, userId);
      return interaction.followUp({ content: `📅 Điểm danh Ngày ${res.dayIndex} (+${formatCoins(res.reward.coins)} xu & quà)!`, ephemeral: true });
    }
  }

  if (ns === 'zone' && action === 'pick') {
    const res = switchOrUnlockZone({ db: ctx.db, repo: ctx.repo, userId, zoneId: interaction.values[0] });
    if (!res.ok) {
      const msg = res.reason === 'level_too_low'
        ? `⭐ Cần đạt **Cấp ${res.requiredLevel}** để mở ${res.zone.name} (bạn đang Cấp ${res.currentLevel}).`
        : `💸 Cần **${formatCoins(res.needed)} xu** để mở ${res.zone.name}.`;
      return interaction.reply({ content: msg, ephemeral: true });
    }
    await interaction.update(toUpdatePayload(buildZoneView(ctx, userId)));
    return interaction.followUp({
      content: res.unlockedNow
        ? `🎉 Đã mở khóa & chuyển tới ${res.zone.emoji} **${res.zone.name}**!`
        : `📍 Đã chuyển tới ${res.zone.emoji} **${res.zone.name}**!`,
      ephemeral: true
    });
  }

  if (ns === 'dex' && action === 'zone') {
    return interaction.update(toUpdatePayload(buildDexView(ctx, userId, username, interaction.values[0])));
  }

  if (ns === 'top') {
    return interaction.update(toUpdatePayload(buildLeaderboardView(ctx, userId, action)));
  }

  if (ns === 'equip') {
    equipItem({ db: ctx.db, repo: ctx.repo, userId, itemId: interaction.values[0] });
    return interaction.update(toUpdatePayload(buildEquipView(ctx, userId)));
  }

  if (ns === 'title' && action === 'pick') {
    const val = interaction.values[0];
    equipTitle(ctx.repo, userId, val === 'none' ? '' : val);
    return interaction.update(toUpdatePayload(buildTitleView(ctx, userId)));
  }

  if (ns === 'boss' && action === 'attack') {
    const res = ctx.bossManager.attackBoss({ userId });
    if (!res.ok) {
      if (res.reason === 'cooldown') {
        return interaction.reply({ content: `⏱️ Chờ **${(res.remainingMs / 1000).toFixed(1)}s** rồi kéo tiếp!`, ephemeral: true });
      }
      if (res.reason === 'expired' && res.timeoutResult) {
        await interaction.update({
          embeds: [buildBossEmbed({ bossState: res.timeoutResult.bossState, ended: true, defeated: false, payouts: res.timeoutResult.payouts })],
          components: buildBossComponents(true)
        });
        return;
      }
      return interaction.reply({ content: '💨 Trận Boss này đã kết thúc rồi!', ephemeral: true });
    }

    if (res.defeated) {
      for (const p of res.payouts) {
        evaluateAndUnlockTitles(ctx.db, ctx.repo, p.userId);
      }
      await interaction.update({
        embeds: [buildBossEmbed({ bossState: res.bossState, ended: true, defeated: true, payouts: res.payouts })],
        components: buildBossComponents(true)
      });
      return interaction.followUp({
        content: `⚔️ Bạn tung đòn quyết định gây **${res.damage}** sát thương${res.isCrit ? ' 💥 CHÍ MẠNG' : ''} hạ gục Boss!`,
        ephemeral: true
      });
    }

    const nowMs = Date.now();
    const lastEdit = bossEditTimestamps.get(interaction.message?.id) || 0;
    if (nowMs - lastEdit >= 1500 && interaction.message?.edit) {
      bossEditTimestamps.set(interaction.message.id, nowMs);
      await interaction.update({
        embeds: [buildBossEmbed({ bossState: res.bossState })],
        components: buildBossComponents(false)
      });
    } else {
      await interaction.reply({
        content: `⚔️ Bạn gây **${res.damage}** sát thương${res.isCrit ? ' 💥 CHÍ MẠNG' : ''}! (Boss còn **${formatCoins(res.hp)} HP**)`,
        ephemeral: true
      });
    }
  }
}
