import { MessageFlags } from 'discord.js';
import { FISH_LIST, RARITIES } from '../data/fish.js';
import { CHESTS, ITEM_MAP } from '../data/items.js';
import { TITLE_MAP, TITLES } from '../data/titles.js';
import { ZONE_MAP } from '../data/zones.js';
import { getAfkSummary } from '../game/afk.js';
import { getAquariumSummary } from '../game/aquarium.js';
import { getSellEstimate } from '../game/economy.js';
import { castRod, finalizeCatch, releaseCastingLock, xpToNextLevel } from '../game/fishing.js';
import { getLeaderboard } from '../game/leaderboard.js';
import { advanceQuests, getOrGenerateDailyQuests } from '../game/quests.js';
import { evaluateAndUnlockTitles } from '../game/titles.js';
import { getWeatherState } from '../game/weather.js';
import { ASSET_NAMES, getAssetFiles } from '../ui/assets.js';
import {
  buildAfkEmbed,
  buildAquariumEmbed,
  buildBagEmbed,
  buildCatchResultEmbed,
  buildChestEmbed,
  buildCraftEmbed,
  buildDexEmbed,
  buildEquipEmbed,
  buildFishDashboardEmbed,
  buildHelpEmbed,
  buildLeaderboardEmbed,
  buildMinigameEmbed,
  buildProfileEmbed,
  buildQuestEmbed,
  buildSellPromptEmbed,
  buildShopEmbed,
  buildTitleEmbed,
  buildZoneWeatherEmbed,
  getCatchGifName
} from '../ui/embeds.js';
import {
  buildAfkBlockedComponents,
  buildAfkComponents,
  buildAquariumComponents,
  buildBagComponents,
  buildChestComponents,
  buildCraftComponents,
  buildDashboardComponents,
  buildDexComponents,
  buildEquipComponents,
  buildLeaderboardComponents,
  buildMinigameComponents,
  buildProfileHubComponents,
  buildQuestComponents,
  buildSellConfirmComponents,
  buildShopComponents,
  buildTitleComponents,
  buildZoneComponents
} from '../ui/components.js';

/**
 * Chuẩn hóa payload khi cập nhật in-place để xóa sạch tệp đính kèm cũ nếu chuyển màn hình.
 */
export function toUpdatePayload(view) {
  return {
    content: '',
    ...view,
    files: view.files || [],
    attachments: []
  };
}

export function buildDashboardView(ctx, userId, username, guildId = '') {
  const nowMs = Date.now();
  const user = ctx.repo.getOrCreateUser(userId, nowMs);
  const bagCount = ctx.repo.countBagFish(userId, 0);
  const baitQty = ctx.repo.getItemQty(userId, user.equipped_bait);
  const weatherState = getWeatherState(ctx.repo, nowMs, guildId);
  const activeBuffs = ctx.repo.getActiveBuffs(userId, nowMs);

  return {
    embeds: [
      buildFishDashboardEmbed({
        username,
        user,
        bagCount,
        baitQty,
        weatherState,
        xpNeeded: xpToNextLevel(user.level),
        activeBuffs
      })
    ],
    components: buildDashboardComponents(userId),
    files: getAssetFiles(ASSET_NAMES.IDLE_GIF)
  };
}

export function buildProfileHubView(ctx, userId, username, { interactive = true, guildId = '' } = {}) {
  const nowMs = Date.now();
  const user = interactive ? ctx.repo.getOrCreateUser(userId, nowMs) : ctx.repo.getUser(userId);
  if (!user) {
    return {
      content: `ℹ️ **${username}** chưa bắt đầu câu cá!`,
      embeds: [],
      components: [],
      files: []
    };
  }
  const dexRows = ctx.repo.listUserDex(userId);
  const aquariumSummary = getAquariumSummary(ctx.repo, userId, nowMs, guildId);
  const title = user.active_title ? TITLE_MAP[user.active_title] : null;
  const weatherState = getWeatherState(ctx.repo, nowMs, guildId);

  return {
    embeds: [
      buildProfileEmbed({
        username,
        user,
        dexCount: dexRows.length,
        totalFishCount: FISH_LIST.length,
        aquariumSummary,
        title,
        weatherState,
        xpNeeded: xpToNextLevel(user.level)
      })
    ],
    components: interactive ? buildProfileHubComponents(userId) : [],
    files: getAssetFiles(ASSET_NAMES.IDLE_PNG)
  };
}

export function buildBagView(ctx, userId, username, page = 1) {
  const user = ctx.repo.getOrCreateUser(userId);
  const totalBagCount = ctx.repo.countBagFish(userId, 0);
  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(totalBagCount / pageSize));
  const safePage = Math.min(totalPages, Math.max(1, Math.floor(Number(page) || 1)));
  const fishList = ctx.repo.listBagFish(userId, { limit: pageSize, offset: (safePage - 1) * pageSize, inAquarium: 0 });
  return {
    embeds: [buildBagEmbed({ username, user, fishList, totalBagCount, page: safePage, totalPages })],
    components: buildBagComponents(userId, safePage, totalPages, fishList)
  };
}

export function buildShopView(ctx, userId, username, category = 'rod') {
  const user = ctx.repo.getOrCreateUser(userId);
  const ownedSet = new Set(ctx.repo.listUserItems(userId).map((i) => i.item_id));
  return {
    embeds: [buildShopEmbed({ username, user, category, ownedSet })],
    components: buildShopComponents(userId, category, ownedSet, user)
  };
}

export function buildAquariumView(ctx, userId, username, guildId = '') {
  const user = ctx.repo.getOrCreateUser(userId);
  const summary = getAquariumSummary(ctx.repo, userId, Date.now(), guildId);
  const bagFish = ctx.repo.listAquariumCandidates(userId, 25);
  return {
    embeds: [buildAquariumEmbed({ username, summary, user })],
    components: buildAquariumComponents(userId, summary.fishList, bagFish)
  };
}

export function buildChestView(ctx, userId, username) {
  ctx.repo.getOrCreateUser(userId);
  const counts = Object.fromEntries(CHESTS.map((c) => [c.id, ctx.repo.getItemQty(userId, c.id)]));
  return {
    embeds: [buildChestEmbed({ username, counts })],
    components: buildChestComponents(userId, counts)
  };
}

export function buildCraftView(ctx, userId, username) {
  const nowMs = Date.now();
  const user = ctx.repo.getOrCreateUser(userId, nowMs);
  const itemMap = new Map(ctx.repo.listUserItems(userId).map((i) => [i.item_id, i.quantity]));
  const activeBuffs = ctx.repo.getActiveBuffs(userId, nowMs);
  return {
    embeds: [buildCraftEmbed({ username, user, itemMap, activeBuffs })],
    components: buildCraftComponents(userId)
  };
}

export function buildQuestView(ctx, userId, username) {
  const now = new Date();
  const user = ctx.repo.getOrCreateUser(userId, now.getTime());
  const quests = getOrGenerateDailyQuests(ctx.db, ctx.repo, userId, now);
  const hasClaimable = quests.some((q) => !q.claimed && q.progress >= q.target);
  return {
    embeds: [buildQuestEmbed({ username, user, quests })],
    components: buildQuestComponents(userId, hasClaimable)
  };
}

export function buildZoneView(ctx, userId, guildId = '') {
  const nowMs = Date.now();
  const user = ctx.repo.getOrCreateUser(userId, nowMs);
  const unlocked = JSON.parse(user.unlocked_zones || '["ao_lang"]');
  const weatherState = getWeatherState(ctx.repo, nowMs, guildId);
  return {
    embeds: [buildZoneWeatherEmbed({ user, weatherState, nowMs })],
    components: buildZoneComponents(userId, unlocked, user.current_zone)
  };
}

export function buildLeaderboardView(ctx, ownerId, metric = 'coins') {
  const rows = getLeaderboard(ctx.db, metric, 10);
  return {
    embeds: [buildLeaderboardEmbed({ metric, rows })],
    components: buildLeaderboardComponents(ownerId, metric)
  };
}

export function buildDexView(ctx, userId, username, zoneId = null) {
  const user = ctx.repo.getOrCreateUser(userId);
  const targetZoneId = zoneId && ZONE_MAP[zoneId] ? zoneId : user.current_zone;
  const zone = ZONE_MAP[targetZoneId];
  const zoneFish = FISH_LIST.filter((f) => f.zoneId === targetZoneId);
  const dexMap = new Map(ctx.repo.listUserDex(userId).map((d) => [d.fish_id, d]));
  const serverRecords = ctx.repo.getServerRecordWeights(zoneFish.map((f) => f.id));
  return {
    embeds: [buildDexEmbed({ username, zone, zoneFish, dexMap, serverRecords })],
    components: buildDexComponents(userId, targetZoneId)
  };
}

export function buildEquipView(ctx, userId) {
  const user = ctx.repo.getOrCreateUser(userId);
  const ownedMap = new Map(ctx.repo.listUserItems(userId).map((i) => [i.item_id, i.quantity]));
  const rod = ITEM_MAP[user.equipped_rod] || ITEM_MAP.rod_bamboo;
  const line = ITEM_MAP[user.equipped_line] || ITEM_MAP.line_basic;
  const hook = ITEM_MAP[user.equipped_hook] || ITEM_MAP.hook_iron;
  const bait = ITEM_MAP[user.equipped_bait] || ITEM_MAP.bait_basic;
  return {
    embeds: [buildEquipEmbed({ rod, line, hook, bait })],
    components: buildEquipComponents(userId, ownedMap, user)
  };
}

export function buildTitleView(ctx, userId) {
  const user = ctx.repo.getOrCreateUser(userId);
  evaluateAndUnlockTitles(ctx.db, ctx.repo, userId);
  const owned = ctx.repo.listUserTitles(userId).map((t) => t.title_id);
  const current = user.active_title ? TITLE_MAP[user.active_title] : null;
  return {
    embeds: [buildTitleEmbed({ ownedCount: owned.length, totalCount: TITLES.length, currentTitle: current })],
    components: buildTitleComponents(userId, owned, user.active_title)
  };
}

export function buildSellPromptView(ctx, userId, guildId = '') {
  const user = ctx.repo.getOrCreateUser(userId);
  const estimate = getSellEstimate({ db: ctx.db, repo: ctx.repo, userId, guildId });
  return {
    embeds: [buildSellPromptEmbed({ user, estimate })],
    components: buildSellConfirmComponents(userId)
  };
}

export function buildHelpView({ isAdmin = false } = {}) {
  return { embeds: [buildHelpEmbed({ isAdmin })] };
}

export function buildAfkView(ctx, userId, username, guildId = '', lastReport = null) {
  const nowMs = Date.now();
  const user = ctx.repo.getOrCreateUser(userId, nowMs);
  const summary = getAfkSummary(ctx.repo, userId, guildId, nowMs);

  return {
    embeds: [
      buildAfkEmbed({
        username,
        user,
        summary,
        xpNeeded: xpToNextLevel(user.level),
        lastReport
      })
    ],
    components: buildAfkComponents(userId, {
      isActive: summary.isActive,
      hasPending: summary.pendingCatches > 0
    }),
    files: getAssetFiles(ASSET_NAMES.IDLE_GIF)
  };
}

export async function broadcastRareCatchIfNeeded(channel, username, outcome) {
  if (!channel?.send || !outcome?.caught) return;
  const r = outcome.fish?.rarity;
  if (r !== 'legendary' && r !== 'mythic') return;
  const rMeta = RARITIES[r];
  const giant = outcome.fishRow?.is_giant ? ' 👑 KHỔNG LỒ' : '';
  await channel
    .send(`🎉 **${username}** vừa câu được cá ${rMeta.emoji} **${rMeta.name}**: **${outcome.fish.emoji} ${outcome.fish.name}${giant}** (${outcome.fishRow.weight} kg)!`)
    .catch(() => {});
}

/**
 * Thực thi luồng quăng cần chung cho cả nút `/fish` (cập nhật tại chỗ) và lệnh `.f`.
 */
export async function executeCastFlow(ctx, { userId, username, guildId = '', sendFn, updateFn = null, editMessageFn, channel = null }) {
  if (ctx.huntManager?.hasActiveHunt?.(userId) || ctx.arenaManager?.hasActiveParticipant?.(userId)) {
    return sendFn({ content: '⏳ Bạn đang bận Đi Săn hoặc Đấu Trường, hãy hoàn tất trước khi câu cá nhé!', flags: MessageFlags.Ephemeral });
  }
  const cast = castRod({ db: ctx.db, repo: ctx.repo, userId, guildId });
  if (!cast.ok) {
    if (cast.reason === 'afk_active') {
      return sendFn({
        content: '🌙 Bạn đang trong phiên **Treo câu AFK**! Hãy bấm nút bên dưới để mở bảng AFK và dừng trước khi câu tay nhé:',
        components: buildAfkBlockedComponents(userId),
        flags: MessageFlags.Ephemeral
      });
    }
    if (cast.reason === 'busy') {
      return sendFn({ content: '⏳ Bạn đang kéo một con cá khác, hãy hoàn tất trước đã!', flags: MessageFlags.Ephemeral });
    }
    if (cast.reason === 'cooldown') {
      const sec = (cast.remainingMs / 1000).toFixed(1);
      return sendFn({ content: `⏱️ Cần đang thu dây, đợi **${sec}s** nữa nhé!`, flags: MessageFlags.Ephemeral });
    }
    if (cast.reason === 'bag_full') {
      return sendFn({
        content: `🎒 Giỏ cá đã đầy (**${cast.bagCount}/${cast.bagCapacity}**)! Hãy bán bớt cá trước khi câu tiếp:`,
        components: buildSellConfirmComponents(userId),
        flags: MessageFlags.Ephemeral
      });
    }
    return sendFn({ content: '⚠️ Không thể quăng cần lúc này.', flags: MessageFlags.Ephemeral });
  }

  if (cast.type === 'instant') {
    advanceQuests(ctx.db, userId, { type: 'catch', rarity: cast.result.fish.rarity, amount: 1 }, new Date(), ctx.repo);
    const unlocked = evaluateAndUnlockTitles(ctx.db, ctx.repo, userId);
    const userAfter = ctx.repo.getUser(userId);
    const bagCount = ctx.repo.countBagFish(userId, 0);
    const payload = {
      embeds: [buildCatchResultEmbed({ username, outcome: cast.result, baitUsed: cast.baitUsed, newlyUnlockedTitles: unlocked, user: userAfter, bagCount })],
      components: buildDashboardComponents(userId),
      files: getAssetFiles(getCatchGifName(cast.result))
    };

    const res = updateFn ? await updateFn(toUpdatePayload(payload)) : await sendFn(payload);
    await broadcastRareCatchIfNeeded(channel, username, cast.result);
    return res;
  }

  // Mini-game cho cá Sử Thi / Huyền Thoại / Thần Thoại
  const rc = cast.rolledCatch;
  const session = ctx.minigameManager.startSession({
    userId,
    rarity: rc.fish.rarity,
    bonusSec: rc.bonusSec,
    extraMistakes: rc.extraMistakes,
    rolledCatch: rc,
    onTimeout: async (expiredSession) => {
      const outcome = finalizeCatch({
        db: ctx.db,
        repo: ctx.repo,
        userId,
        rolledCatch: expiredSession.rolledCatch,
        wonMinigame: false
      });
      if (typeof expiredSession.editRef === 'function') {
        await expiredSession.editRef(
          toUpdatePayload({
            embeds: [buildCatchResultEmbed({ username, outcome })],
            components: buildDashboardComponents(userId),
            files: getAssetFiles(ASSET_NAMES.IDLE_GIF)
          })
        ).catch(() => {});
      }
    }
  });

  let sentMsg;
  try {
    const mgPayload = {
      embeds: [buildMinigameEmbed({ username, session, fish: rc.fish })],
      components: buildMinigameComponents(userId),
      files: getAssetFiles(ASSET_NAMES.BITE_GIF)
    };

    sentMsg = updateFn ? await updateFn(toUpdatePayload(mgPayload)) : await sendFn(mgPayload);
  } catch (err) {
    ctx.minigameManager.cancelUserSession(userId);
    releaseCastingLock(userId);
    throw err;
  }

  if (typeof editMessageFn === 'function') {
    session.editRef = (payload) => editMessageFn(sentMsg, payload);
  } else if (sentMsg && typeof sentMsg.edit === 'function') {
    session.editRef = (payload) => sentMsg.edit(payload);
  }
  return sentMsg;
}
