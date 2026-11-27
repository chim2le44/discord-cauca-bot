import { FISH_LIST, RARITIES } from '../data/fish.js';
import { CHESTS, ITEM_MAP } from '../data/items.js';
import { TITLE_MAP } from '../data/titles.js';
import { ZONE_MAP } from '../data/zones.js';
import { getAquariumSummary } from '../game/aquarium.js';
import { castRod, finalizeCatch, xpToNextLevel } from '../game/fishing.js';
import { getLeaderboard } from '../game/leaderboard.js';
import { getOrGenerateDailyQuests, advanceQuests } from '../game/quests.js';
import { evaluateAndUnlockTitles } from '../game/titles.js';
import { getWeatherState } from '../game/weather.js';
import {
  buildAquariumEmbed,
  buildBagEmbed,
  buildCatchResultEmbed,
  buildChestEmbed,
  buildCraftEmbed,
  buildDexEmbed,
  buildFishDashboardEmbed,
  buildHelpEmbed,
  buildLeaderboardEmbed,
  buildMinigameEmbed,
  buildProfileEmbed,
  buildQuestEmbed,
  buildShopEmbed,
  buildWeatherEmbed
} from '../ui/embeds.js';
import {
  buildAquariumComponents,
  buildBagComponents,
  buildChestComponents,
  buildCraftComponents,
  buildDashboardComponents,
  buildEquipComponents,
  buildLeaderboardComponents,
  buildMinigameComponents,
  buildQuestComponents,
  buildSellConfirmComponents,
  buildShopComponents,
  buildTitleComponents,
  buildZoneComponents
} from '../ui/components.js';
import { EmbedBuilder } from 'discord.js';

export function buildDashboardView(ctx, userId, username) {
  const nowMs = Date.now();
  const user = ctx.repo.getOrCreateUser(userId, nowMs);
  const bagCount = ctx.repo.countBagFish(userId, 0);
  const baitQty = ctx.repo.getItemQty(userId, user.equipped_bait);
  const weatherState = getWeatherState(ctx.repo, nowMs);
  const activeBuffs = ctx.repo.getActiveBuffs(userId, nowMs);
  const chestCount = CHESTS.reduce((sum, c) => sum + ctx.repo.getItemQty(userId, c.id), 0);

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
    components: buildDashboardComponents(userId, chestCount)
  };
}

export function buildBagView(ctx, userId, username, page = 1) {
  const user = ctx.repo.getOrCreateUser(userId);
  const totalBagCount = ctx.repo.countBagFish(userId, 0);
  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(totalBagCount / pageSize));
  const safePage = Math.min(totalPages, Math.max(1, page));
  const fishList = ctx.repo.listBagFish(userId, { limit: pageSize, offset: (safePage - 1) * pageSize, inAquarium: 0 });
  return {
    embeds: [buildBagEmbed({ username, user, fishList, totalBagCount, page: safePage, totalPages })],
    components: buildBagComponents(userId, safePage, totalPages, fishList)
  };
}

export function buildShopView(ctx, userId, username, category = 'rod') {
  const user = ctx.repo.getOrCreateUser(userId);
  return {
    embeds: [buildShopEmbed({ username, user, category })],
    components: buildShopComponents(userId, category)
  };
}

export function buildAquariumView(ctx, userId, username) {
  const user = ctx.repo.getOrCreateUser(userId);
  const summary = getAquariumSummary(ctx.repo, userId);
  const bagFish = ctx.repo.listBagFish(userId, { limit: 25, offset: 0, inAquarium: 0 });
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

export function buildZoneView(ctx, userId) {
  const user = ctx.repo.getOrCreateUser(userId);
  const unlocked = JSON.parse(user.unlocked_zones || '["ao_lang"]');
  const current = ZONE_MAP[user.current_zone];
  return {
    embeds: [
      new EmbedBuilder()
        .setColor(0x1abc9c)
        .setTitle('🗺️ Chọn Khu Vực Câu Cá')
        .setDescription(`Khu vực hiện tại: ${current.emoji} **${current.name}**\n${current.description}`)
    ],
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

export function buildProfileView(ctx, userId, username) {
  const user = ctx.repo.getOrCreateUser(userId);
  const dexRows = ctx.repo.listUserDex(userId);
  const aquariumSummary = getAquariumSummary(ctx.repo, userId);
  const title = user.active_title ? TITLE_MAP[user.active_title] : null;
  return {
    embeds: [buildProfileEmbed({ username, user, dexCount: dexRows.length, totalFishCount: FISH_LIST.length, aquariumSummary, title })]
  };
}

export function buildDexView(ctx, userId, username, zoneId = null) {
  const user = ctx.repo.getOrCreateUser(userId);
  const targetZoneId = zoneId && ZONE_MAP[zoneId] ? zoneId : user.current_zone;
  const zone = ZONE_MAP[targetZoneId];
  const zoneFish = FISH_LIST.filter((f) => f.zoneId === targetZoneId);
  const dexMap = new Map(ctx.repo.listUserDex(userId).map((d) => [d.fish_id, d]));
  const serverRecords = new Map();
  for (const f of zoneFish) {
    const rec = ctx.repo.getServerRecordWeight(f.id);
    if (rec) serverRecords.set(f.id, rec);
  }
  return {
    embeds: [buildDexEmbed({ username, zone, zoneFish, dexMap, serverRecords })]
  };
}

export function buildEquipView(ctx, userId) {
  const user = ctx.repo.getOrCreateUser(userId);
  const ownedMap = new Map(ctx.repo.listUserItems(userId).map((i) => [i.item_id, i.quantity]));
  const rod = ITEM_MAP[user.equipped_rod];
  const line = ITEM_MAP[user.equipped_line];
  const hook = ITEM_MAP[user.equipped_hook];
  const bait = ITEM_MAP[user.equipped_bait];
  return {
    embeds: [
      new EmbedBuilder()
        .setColor(0x3498db)
        .setTitle('🧰 Trang Bị Hiện Tại')
        .setDescription([
          `${rod.emoji} **Cần câu:** ${rod.name}`,
          `${line.emoji} **Dây câu:** ${line.name}`,
          `${hook.emoji} **Lưỡi câu:** ${hook.name}`,
          `${bait.emoji} **Mồi câu:** ${bait.name}`
        ].join('\n'))
    ],
    components: buildEquipComponents(userId, ownedMap, user)
  };
}

export function buildTitleView(ctx, userId) {
  const user = ctx.repo.getOrCreateUser(userId);
  evaluateAndUnlockTitles(ctx.db, ctx.repo, userId);
  const owned = ctx.repo.listUserTitles(userId).map((t) => t.title_id);
  const current = user.active_title ? TITLE_MAP[user.active_title] : null;
  return {
    embeds: [
      new EmbedBuilder()
        .setColor(0x9b59b6)
        .setTitle('🏅 Danh Hiệu Của Bạn')
        .setDescription(
          owned.length === 0
            ? '*Bạn chưa mở khóa danh hiệu nào. Hãy đi câu để mở khóa nhé!*'
            : `Danh hiệu đang gắn: ${current ? `${current.emoji} **${current.name}**` : '*Không có*'}\nĐã mở khóa: **${owned.length}** danh hiệu.`
        )
    ],
    components: buildTitleComponents(userId, owned, user.active_title)
  };
}

export function buildSellPromptView(ctx, userId) {
  const user = ctx.repo.getOrCreateUser(userId);
  return {
    embeds: [
      new EmbedBuilder()
        .setColor(0x2ecc71)
        .setTitle('💰 Bán Nhanh Cá Trong Túi')
        .setDescription('Cá đã **🔒 Khóa** hoặc đang trong **🐠 Bể cá** sẽ được giữ lại an toàn tuyệt đối.\nChọn cách bán bên dưới hoặc gõ `.ban all`:')
        .setFooter({ text: `Số dư hiện tại: ${user.coins.toLocaleString()} xu` })
    ],
    components: buildSellConfirmComponents(userId)
  };
}

export function buildWeatherView(ctx) {
  const nowMs = Date.now();
  return { embeds: [buildWeatherEmbed({ weatherState: getWeatherState(ctx.repo, nowMs), nowMs })] };
}

export function buildHelpView() {
  return { embeds: [buildHelpEmbed()] };
}

/**
 * Thực thi luồng quăng cần chung cho cả `/fish`, `.f` và nút bấm.
 */
export async function executeCastFlow(ctx, { userId, username, sendFn, editMessageFn }) {
  const cast = castRod({ db: ctx.db, repo: ctx.repo, userId });
  if (!cast.ok) {
    if (cast.reason === 'busy') {
      return sendFn({ content: '⏳ Bạn đang kéo một con cá khác, hãy hoàn tất trước đã!', ephemeral: true });
    }
    if (cast.reason === 'cooldown') {
      const sec = (cast.remainingMs / 1000).toFixed(1);
      return sendFn({ content: `⏱️ Cần đang thu dây, đợi **${sec}s** nữa nhé!`, ephemeral: true });
    }
    if (cast.reason === 'bag_full') {
      return sendFn({
        content: `🎒 Túi cá đã đầy (**${cast.bagCount}/${cast.bagCapacity}**)! Hãy bán bớt cá trước khi câu tiếp:`,
        components: buildSellConfirmComponents(userId),
        ephemeral: true
      });
    }
    return sendFn({ content: '⚠️ Không thể quăng cần lúc này.', ephemeral: true });
  }

  if (cast.type === 'instant') {
    advanceQuests(ctx.db, userId, { type: 'catch', rarity: cast.result.fish.rarity, amount: 1 }, new Date(), ctx.repo);
    const unlocked = evaluateAndUnlockTitles(ctx.db, ctx.repo, userId);
    return sendFn({
      embeds: [buildCatchResultEmbed({ username, outcome: cast.result, baitUsed: cast.baitUsed, newlyUnlockedTitles: unlocked })]
    });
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
        await expiredSession.editRef({
          embeds: [buildCatchResultEmbed({ username, outcome })],
          components: []
        }).catch(() => {});
      }
    }
  });

  const sentMsg = await sendFn({
    embeds: [buildMinigameEmbed({ username, session, fish: rc.fish })],
    components: buildMinigameComponents(userId)
  });

  if (typeof editMessageFn === 'function') {
    session.editRef = (payload) => editMessageFn(sentMsg, payload);
  } else if (sentMsg && typeof sentMsg.edit === 'function') {
    session.editRef = (payload) => sentMsg.edit(payload);
  }
  return sentMsg;
}

export function formatRarityName(rarityKey) {
  return RARITIES[rarityKey]?.name || rarityKey;
}
