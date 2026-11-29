import { MessageFlags } from 'discord.js';
import { FISH_LIST } from '../data/fish.js';
import { CHESTS, ITEM_MAP } from '../data/items.js';
import { TITLE_MAP, TITLES } from '../data/titles.js';
import { ZONE_MAP } from '../data/zones.js';
import { getAfkSummary } from '../game/afk.js';
import { getAquariumSummary } from '../game/aquarium.js';
import { getSellEstimate, getSellEstimatesByTier } from '../game/economy.js';
import { castRod, finalizeCatch, releaseCastingLock, xpToNextLevel } from '../game/fishing.js';
import { getDashboardHint, getProfileReminders } from '../game/hints.js';
import { getLeaderboard } from '../game/leaderboard.js';
import { advanceQuests, getOrGenerateDailyQuests } from '../game/quests.js';
import { evaluateAndUnlockTitles } from '../game/titles.js';
import { getWeatherState } from '../game/weather.js';
import { THEME } from '../ui/theme.js';
import { card, text, toV2UpdatePayload, v2Payload } from '../ui/v2.js';
import {
  buildAfkBlockedView,
  buildAfkViewPayload,
  buildAquariumViewPayload,
  buildBagFullView,
  buildBagViewPayload,
  buildCatchResultView,
  buildChestViewPayload,
  buildCraftViewPayload,
  buildDexViewPayload,
  buildEquipViewPayload,
  buildFishDashboardView,
  buildHelpView as buildHelpV2View,
  buildLeaderboardViewPayload,
  buildMinigameView,
  buildProfileViewPayload,
  buildQuestViewPayload,
  buildRareCatchSpotlightView,
  buildSellPromptPayload,
  buildShopViewPayload,
  buildTitleViewPayload,
  buildZoneViewPayload
} from '../ui/embeds.js';

/**
 * Chuẩn hóa payload khi cập nhật in-place để xóa sạch tệp đính kèm cũ nếu chuyển màn hình.
 */
export function toUpdatePayload(view) {
  return toV2UpdatePayload(view);
}

/**
 * Cập nhật tương tác tại chỗ, tự deferUpdate nếu cần gửi file đính kèm (ASSET_BASE_URL=local).
 */
export async function updateInPlace(interaction, view) {
  const payload = toUpdatePayload(view);
  if (payload.files.length > 0 && typeof interaction.deferUpdate === 'function' && typeof interaction.editReply === 'function') {
    await interaction.deferUpdate();
    return interaction.editReply(payload);
  }
  return interaction.update(payload);
}

export function buildDashboardView(ctx, userId, username, guildId = '') {
  const nowMs = Date.now();
  const user = ctx.repo.getOrCreateUser(userId, nowMs);
  const bagCount = ctx.repo.countBagFish(userId, 0);
  const baitQty = ctx.repo.getItemQty(userId, user.equipped_bait);
  const weatherState = getWeatherState(ctx.repo, nowMs, guildId);
  const activeBuffs = ctx.repo.getActiveBuffs(userId, nowMs);
  const hint = getDashboardHint({ db: ctx.db, repo: ctx.repo, userId, user, bagCount, nowMs });

  return buildFishDashboardView({
    username,
    user,
    userId,
    bagCount,
    baitQty,
    weatherState,
    xpNeeded: xpToNextLevel(user.level),
    activeBuffs,
    hint
  });
}

export function buildProfileHubView(ctx, userId, username, { interactive = true, guildId = '' } = {}) {
  const nowMs = Date.now();
  const user = interactive ? ctx.repo.getOrCreateUser(userId, nowMs) : ctx.repo.getUser(userId);
  if (!user) {
    return v2Payload({
      components: [card(THEME.muted, [text(`ℹ️ **${username}** chưa bắt đầu câu cá!`)])]
    });
  }
  const dexRows = ctx.repo.listUserDex(userId);
  const aquariumSummary = getAquariumSummary(ctx.repo, userId, nowMs, guildId);
  const title = user.active_title ? TITLE_MAP[user.active_title] : null;
  const weatherState = getWeatherState(ctx.repo, nowMs, guildId);
  const reminders = interactive
    ? getProfileReminders({ db: ctx.db, repo: ctx.repo, userId, user, aquariumSummary, nowMs })
    : null;

  return buildProfileViewPayload({
    username,
    userId,
    user,
    dexCount: dexRows.length,
    totalFishCount: FISH_LIST.length,
    aquariumSummary,
    title,
    weatherState,
    xpNeeded: xpToNextLevel(user.level),
    interactive,
    reminders
  });
}

export function buildBagView(ctx, userId, username, page = 1, filter = 'all', sort = 'new') {
  const user = ctx.repo.getOrCreateUser(userId);
  const totalBagCount = ctx.repo.countBagFish(userId, 0);
  const filteredCount = ctx.repo.countBagFish(userId, 0, filter);
  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(filteredCount / pageSize));
  const safePage = Math.min(totalPages, Math.max(1, Math.floor(Number(page) || 1)));
  const fishList = ctx.repo.listBagFish(userId, { limit: pageSize, offset: (safePage - 1) * pageSize, inAquarium: 0, filter, sort });
  return buildBagViewPayload({ username, userId, user, fishList, totalBagCount, filteredCount, page: safePage, totalPages, filter, sort });
}

export function buildShopView(ctx, userId, username, category = 'rod') {
  const user = ctx.repo.getOrCreateUser(userId);
  const ownedSet = new Set(ctx.repo.listUserItems(userId).map((i) => i.item_id));
  return buildShopViewPayload({ username, userId, user, category, ownedSet });
}

export function buildAquariumView(ctx, userId, username, guildId = '') {
  const user = ctx.repo.getOrCreateUser(userId);
  const summary = getAquariumSummary(ctx.repo, userId, Date.now(), guildId);
  const bagFish = ctx.repo.listAquariumCandidates(userId, 25);
  return buildAquariumViewPayload({ username, userId, summary, user, bagFish });
}

export function buildChestView(ctx, userId, username) {
  ctx.repo.getOrCreateUser(userId);
  const counts = Object.fromEntries(CHESTS.map((c) => [c.id, ctx.repo.getItemQty(userId, c.id)]));
  return buildChestViewPayload({ username, userId, counts });
}

export function buildCraftView(ctx, userId, username) {
  const nowMs = Date.now();
  const user = ctx.repo.getOrCreateUser(userId, nowMs);
  const itemMap = new Map(ctx.repo.listUserItems(userId).map((i) => [i.item_id, i.quantity]));
  const activeBuffs = ctx.repo.getActiveBuffs(userId, nowMs);
  return buildCraftViewPayload({ username, userId, user, itemMap, activeBuffs });
}

export function buildQuestView(ctx, userId, username) {
  const now = new Date();
  const user = ctx.repo.getOrCreateUser(userId, now.getTime());
  const quests = getOrGenerateDailyQuests(ctx.db, ctx.repo, userId, now);
  const hasClaimable = quests.some((q) => !q.claimed && q.progress >= q.target);
  return buildQuestViewPayload({ username, userId, user, quests, hasClaimable });
}

export function buildZoneView(ctx, userId, guildId = '') {
  const nowMs = Date.now();
  const user = ctx.repo.getOrCreateUser(userId, nowMs);
  const unlocked = JSON.parse(user.unlocked_zones || '["ao_lang"]');
  const weatherState = getWeatherState(ctx.repo, nowMs, guildId);
  return buildZoneViewPayload({ user, userId, unlockedZones: unlocked, weatherState, nowMs });
}

export function buildLeaderboardView(ctx, ownerId, metric = 'coins') {
  const rows = getLeaderboard(ctx.db, metric, 10);
  return buildLeaderboardViewPayload({ ownerId, metric, rows });
}

export function buildDexView(ctx, userId, username, zoneId = null) {
  const user = ctx.repo.getOrCreateUser(userId);
  const targetZoneId = zoneId && ZONE_MAP[zoneId] ? zoneId : user.current_zone;
  const zone = ZONE_MAP[targetZoneId];
  const zoneFish = FISH_LIST.filter((f) => f.zoneId === targetZoneId);
  const dexMap = new Map(ctx.repo.listUserDex(userId).map((d) => [d.fish_id, d]));
  const serverRecords = ctx.repo.getServerRecordWeights(zoneFish.map((f) => f.id));
  return buildDexViewPayload({ username, userId, zone, zoneFish, dexMap, serverRecords });
}

export function buildEquipView(ctx, userId) {
  const user = ctx.repo.getOrCreateUser(userId);
  const ownedMap = new Map(ctx.repo.listUserItems(userId).map((i) => [i.item_id, i.quantity]));
  const rod = ITEM_MAP[user.equipped_rod] || ITEM_MAP.rod_bamboo;
  const line = ITEM_MAP[user.equipped_line] || ITEM_MAP.line_basic;
  const hook = ITEM_MAP[user.equipped_hook] || ITEM_MAP.hook_iron;
  const bait = ITEM_MAP[user.equipped_bait] || ITEM_MAP.bait_basic;
  return buildEquipViewPayload({ userId, ownedMap, user, rod, line, hook, bait });
}

export function buildTitleView(ctx, userId) {
  const user = ctx.repo.getOrCreateUser(userId);
  evaluateAndUnlockTitles(ctx.db, ctx.repo, userId);
  const owned = ctx.repo.listUserTitles(userId).map((t) => t.title_id);
  const current = user.active_title ? TITLE_MAP[user.active_title] : null;
  return buildTitleViewPayload({
    userId,
    owned,
    ownedCount: owned.length,
    totalCount: TITLES.length,
    currentTitle: current,
    activeTitle: user.active_title
  });
}

export function buildSellPromptView(ctx, userId, guildId = '') {
  const user = ctx.repo.getOrCreateUser(userId);
  const estimate = getSellEstimate({ db: ctx.db, repo: ctx.repo, userId, guildId });
  const tierEstimates = getSellEstimatesByTier({ db: ctx.db, repo: ctx.repo, userId, guildId });
  return buildSellPromptPayload({ user, userId, estimate, tierEstimates });
}

export function buildHelpView({ isAdmin = false } = {}) {
  return buildHelpV2View({ isAdmin });
}

export function buildAfkView(ctx, userId, username, guildId = '', lastReport = null) {
  const nowMs = Date.now();
  const user = ctx.repo.getOrCreateUser(userId, nowMs);
  const summary = getAfkSummary(ctx.repo, userId, guildId, nowMs);

  return buildAfkViewPayload({
    username,
    user,
    userId,
    summary,
    xpNeeded: xpToNextLevel(user.level),
    lastReport
  });
}

export async function broadcastRareCatchIfNeeded(channel, username, outcome, zoneName = '') {
  if (!channel?.send || !outcome?.caught) return;
  const r = outcome.fish?.rarity;
  if (r !== 'legendary' && r !== 'mythic') return;
  const resolvedZone = zoneName || ZONE_MAP[outcome.fish?.zoneId]?.name || '';
  await channel
    .send(buildRareCatchSpotlightView({ username, outcome, zoneName: resolvedZone }))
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
      return sendFn(buildAfkBlockedView(userId));
    }
    if (cast.reason === 'busy') {
      return sendFn({ content: '⏳ Bạn đang kéo một con cá khác, hãy hoàn tất trước đã!', flags: MessageFlags.Ephemeral });
    }
    if (cast.reason === 'cooldown') {
      const sec = (cast.remainingMs / 1000).toFixed(1);
      return sendFn({ content: `⏱️ Cần đang thu dây, đợi **${sec}s** nữa nhé!`, flags: MessageFlags.Ephemeral });
    }
    if (cast.reason === 'bag_full') {
      return sendFn(buildBagFullView({ bagCount: cast.bagCount, bagCapacity: cast.bagCapacity, ownerId: userId }));
    }
    return sendFn({ content: '⚠️ Không thể quăng cần lúc này.', flags: MessageFlags.Ephemeral });
  }

  if (cast.type === 'instant') {
    advanceQuests(ctx.db, userId, { type: 'catch', rarity: cast.result.fish.rarity, amount: 1 }, new Date(), ctx.repo);
    const unlocked = evaluateAndUnlockTitles(ctx.db, ctx.repo, userId);
    const userAfter = ctx.repo.getUser(userId);
    const bagCount = ctx.repo.countBagFish(userId, 0);
    const payload = buildCatchResultView({
      username,
      userId,
      outcome: cast.result,
      baitUsed: cast.baitUsed,
      newlyUnlockedTitles: unlocked,
      user: userAfter,
      bagCount
    });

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
          toUpdatePayload(buildCatchResultView({ username, userId, outcome }))
        ).catch(() => {});
      }
    }
  });

  let sentMsg;
  try {
    const mgPayload = buildMinigameView({ username, userId, session, fish: rc.fish });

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
