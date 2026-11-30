import { FISH_MAP, RARITIES } from '../data/fish.js';
import { BAITS, CHESTS, HOOKS, ITEM_MAP, LINES, MATERIALS, RODS } from '../data/items.js';
import { PET_ITEM_MAP } from '../data/petItems.js';
import { RECIPES } from '../data/recipes.js';
import { TITLES } from '../data/titles.js';
import { ZONE_MAP } from '../data/zones.js';
import { resolveBagQueryParts } from '../db/repositories.js';
import { getCoinsPerHour } from '../game/aquarium.js';
import { AFK_MAX_DURATION_MS } from '../game/afk.js';
import { getAquariumUpgradeCost, getBagUpgradeCost, MAX_AQUARIUM_CAPACITY, MAX_BAG_CAPACITY } from '../game/economy.js';
import { QUEST_LABELS } from '../game/quests.js';
import { ASSET_NAMES, getAssetUrl, getUniqueAssetFiles } from './assets.js';
import {
  buildAfkBlockedComponents,
  buildAfkComponents,
  buildAquariumComponents,
  buildBagComponents,
  buildBossComponents,
  buildChestNavComponents,
  buildChestOpenButton,
  buildCraftComponents,
  buildDailyButton,
  buildDashboardComponents,
  buildDexComponents,
  buildEquipComponents,
  buildLeaderboardComponents,
  buildMinigameComponents,
  buildProfileHubComponents,
  buildProfileSectionButtons,
  buildQuestComponents,
  buildSellConfirmComponents,
  buildShopComponents,
  buildTitleComponents,
  buildZoneComponents
} from './components.js';
import { formatCoins, formatDurationHm, formatRemaining, renderProgressBar, THEME, WEATHER_ACCENTS } from './theme.js';
import { card, gallery, sectionBtn, sectionThumb, sep, subtext, text, v2Payload } from './v2.js';

export { formatCoins, renderProgressBar };

const SHOP_CATEGORY_LABELS = {
  rod: 'Cần Câu',
  line: 'Dây Câu',
  hook: 'Lưỡi Câu',
  bait: 'Mồi Câu',
  upgrade: 'Nâng Cấp'
};

export function buildAfkViewPayload({ username, user, userId = user?.user_id, summary, xpNeeded, lastReport = null }) {
  const zone = ZONE_MAP[summary.zoneId] || ZONE_MAP[user.current_zone];
  const bar = renderProgressBar(summary.cappedElapsedMs, AFK_MAX_DURATION_MS, 12);
  const cycleText = formatDurationHm(summary.intervalMs);

  const metaParts = [
    summary.isActive ? (summary.isCapped ? 'Đã đầy 8 giờ' : 'Đang treo máy') : 'Đang nghỉ',
    `${summary.weatherState.weather.emoji} ${summary.weatherState.weather.name}`,
    `${summary.rod.emoji} ${summary.rod.name} (Tier ${summary.rod.tier})`
  ];
  const subLines = [metaParts.join(' · ')];
  if (summary.weatherState.isGoldenHour) {
    const ghUnix = Math.floor(summary.weatherState.goldenHourUntil / 1000);
    subLines.push(`✨ Giờ Vàng: ×2 May Mắn & +25% giá bán (hết <t:${ghUnix}:R>)`);
  }
  if (summary.hasSpeedBuff || summary.hasLuckCharm) {
    const buffs = [];
    if (summary.hasSpeedBuff) buffs.push('⚡ Lọ Tăng Tốc (-15s/lượt)');
    if (summary.hasLuckCharm) buffs.push('🍀 Bùa May Mắn (+30 Luck)');
    subLines.push(`🧪 Buff: ${buffs.join(' · ')}`);
  }

  const bodyLines = [];
  if (lastReport) {
    if (lastReport.totalCaught === 0) {
      bodyLines.push('🛑 **Đã dừng phiên AFK.** Chưa có con cá nào kịp cắn câu trong lượt vừa rồi.');
    } else {
      const rarParts = [];
      if (lastReport.rarityCounts?.epic) rarParts.push(`🟣 ${lastReport.rarityCounts.epic}`);
      if (lastReport.rarityCounts?.rare) rarParts.push(`🔵 ${lastReport.rarityCounts.rare}`);
      if (lastReport.rarityCounts?.uncommon) rarParts.push(`🟢 ${lastReport.rarityCounts.uncommon}`);
      if (lastReport.rarityCounts?.common) rarParts.push(`⚪ ${lastReport.rarityCounts.common}`);
      const bestText = lastReport.bestCatch
        ? `\n🏆 Xịn nhất: ${lastReport.bestCatch.fish.emoji} **${lastReport.bestCatch.fish.name}** (${lastReport.bestCatch.weight}kg · \`${formatCoins(lastReport.bestCatch.price)} xu\`)`
        : '';
      const overflowText = lastReport.autoSoldCount > 0
        ? ` · 💰 Bán tràn giỏ **${lastReport.autoSoldCount}** con (+${formatCoins(lastReport.autoSoldCoins)} xu)`
        : '';
      const lvText = lastReport.leveledUp ? `\n🎉 **Lên cấp ${lastReport.newLevel}!** (+${formatCoins(lastReport.levelUpCoins)} xu)` : '';
      const titleText = lastReport.newlyUnlockedTitles?.length
        ? `\n🏅 **Danh hiệu mới:** ${lastReport.newlyUnlockedTitles.map((t) => `${t.emoji} ${t.name}`).join(', ')}`
        : '';
      bodyLines.push(
        `${lastReport.stopped ? '🛑 **Đã dừng & thu hoạch AFK!**' : '✅ **Đã thu hoạch & tiếp tục treo AFK!**'}\n` +
        `🐟 Câu được **${lastReport.totalCaught}** con (${rarParts.join(' · ')}) — 🎒 Vào giỏ **${lastReport.storedCount}**${overflowText} · ✨ **+${formatCoins(lastReport.xpGained)} XP**` +
        bestText + lvText + titleText
      );
    }
  }

  const nowMs = summary.nowMs || Date.now();
  if (summary.isActive) {
    const capAtUnix = Math.floor((summary.session.started_at + AFK_MAX_DURATION_MS) / 1000);
    const nextCatchUnix = Math.floor((nowMs + summary.nextCatchInMs) / 1000);
    const capLabel = summary.isCapped ? 'Đã đạt tối đa 08g 00p!' : `đầy <t:${capAtUnix}:R>`;
    const nextText = summary.isActive && summary.isCapped ? 'Hãy thu hoạch để tiếp tục!' : `Cá tiếp: <t:${nextCatchUnix}:R>`;
    bodyLines.push(
      `⏱️ \`${bar}\` **${formatDurationHm(summary.cappedElapsedMs)} / 08g 00p** *(${capLabel})* · ⏳ ${nextText}`,
      `⚡ **1 con/${cycleText}** (~${summary.catchesPerHour}/giờ) · 🍀 **+${summary.totalLuck} Luck** *(tối đa 🟣)* · 🎒 **${summary.bagCount}/${summary.bagCapacity}** (${summary.overflowCount > 0 ? `tràn ~${summary.overflowCount} tự bán` : `còn ${summary.bagFree} ô`})`,
      `🐟 Chờ thu: **${summary.pendingCatches} con** · 💰 Ước tính: **~${formatCoins(summary.estimatedCoins)} xu** *(×${summary.sellMultiplier})* · ✨ **~${formatCoins(summary.estimatedXp)} XP**`
    );
  } else {
    bodyLines.push(
      '💤 *Hiện chưa treo câu AFK. Bấm **Bắt đầu AFK** để Kafka tự động buông cần tối đa **8 giờ**!*',
      `⚡ **1 con/${cycleText}** (~${summary.catchesPerHour}/giờ) · 🍀 **+${summary.totalLuck} Luck** *(tối đa 🟣)* · 🎒 **${summary.bagCount}/${summary.bagCapacity}** (còn ${summary.bagFree} ô)`,
      `🐛 Mồi: **Miễn phí (∞)** · 📈 Dự kiến: **~${formatCoins(summary.hourlyCoins)} xu/h** & **~${formatCoins(summary.hourlyXp)} XP/h**`
    );
  }

  const footerExtra = summary.isActive ? 'Tự cập nhật 10p/lần' : 'Cá tràn giỏ tự bán';
  const c = card(summary.isActive ? THEME.craft : THEME.ocean, [
    text(`## 🌙 Treo Câu AFK · ${zone.emoji} ${zone.name}`),
    subtext(subLines.join('\n')),
    sep(),
    text(bodyLines.join('\n')),
    gallery([getAssetUrl(ASSET_NAMES.IDLE_GIF)]),
    subtext(`${username} · 💰 ${formatCoins(user.coins)} xu · ⭐ Cấp ${user.level} (${user.xp}/${xpNeeded} XP) · ${footerExtra}`),
    sep(),
    ...buildAfkComponents(userId, {
      isActive: summary.isActive,
      hasPending: summary.pendingCatches > 0
    })
  ]);

  return v2Payload({
    components: [c],
    files: getUniqueAssetFiles(ASSET_NAMES.IDLE_GIF)
  });
}

export function getCatchGifName(outcome) {
  if (!outcome?.caught) return ASSET_NAMES.IDLE_GIF;
  const r = outcome.fish?.rarity;
  if (r === 'epic' || r === 'legendary' || r === 'mythic' || outcome.fishRow?.is_giant) {
    return ASSET_NAMES.RARE_GIF;
  }
  return ASSET_NAMES.CATCH_GIF;
}

export function buildFishDashboardView({ username, user, userId = user?.user_id, bagCount, baitQty, weatherState, xpNeeded, activeBuffs = [], hint = null }) {
  const zone = ZONE_MAP[user.current_zone];
  const rod = ITEM_MAP[user.equipped_rod] || ITEM_MAP.rod_bamboo;
  const bait = ITEM_MAP[user.equipped_bait] || ITEM_MAP.bait_basic;
  const baitText = bait.isInfinite ? `${bait.emoji} **${bait.name}** (∞)` : `${bait.emoji} **${bait.name}** \`×${baitQty}\``;

  const metaParts = [`${weatherState.weather.emoji} ${weatherState.weather.name} (${weatherState.weather.description})`];
  if (weatherState.isGoldenHour) {
    metaParts.push(`✨ Giờ Vàng ×2 Luck & +25% bán (còn ${formatRemaining(weatherState.goldenHourUntil - Date.now())})`);
  }
  const subLines = [metaParts.join(' · ')];
  if (activeBuffs.length > 0) {
    const buffText = activeBuffs
      .map((b) => (b.buff_id === 'buff_luck' ? '🍀 Bùa May Mắn' : '⚡ Lọ Tăng Tốc') + ` (${formatRemaining(b.expires_at - Date.now())})`)
      .join(' · ');
    subLines.push(`🧪 Buff: ${buffText}`);
  }
  if (hint) {
    subLines.push(hint);
  }

  const bar = renderProgressBar(user.xp, xpNeeded, 10);
  const items = [
    text(`## 🎣 Bến Câu · ${zone.emoji} ${zone.name}`),
    subtext(subLines.join('\n')),
    sep(),
    text(`🎋 **${rod.name}** · ${baitText} · 🎒 **${bagCount}/${user.bag_capacity}**`),
    gallery([getAssetUrl(ASSET_NAMES.IDLE_GIF)]),
    subtext(`${username} · 💰 ${formatCoins(user.coins)} xu · ⭐ Cấp ${user.level} ${bar} ${user.xp}/${xpNeeded} XP`),
    sep(),
    ...buildDashboardComponents(userId)
  ];
  return v2Payload({
    components: [card(THEME.ocean, items)],
    files: getUniqueAssetFiles(ASSET_NAMES.IDLE_GIF)
  });
}

export function buildCatchResultView({ username, userId, outcome, baitUsed = null, newlyUnlockedTitles = [], user = null, bagCount = null }) {
  if (!outcome.caught) {
    const rewardLine = `✨ An ủi: **+${outcome.xpGained} XP** · **+1 🌲 Gỗ Trôi Cổ**${outcome.leveledUp ? ` · 🎉 **Lên cấp ${outcome.newLevel}!** (+${formatCoins(outcome.levelUpCoins)} xu)` : ''}`;
    const c = card(THEME.muted, [
      text(`## 💨 Hụt Mất Rồi · ${outcome.fish.emoji} ${outcome.fish.name}`),
      subtext(`Con cá quá khỏe và đã giật đứt dây câu!`),
      sep(),
      text(rewardLine),
      gallery([getAssetUrl(ASSET_NAMES.IDLE_PNG)]),
      subtext(`${username} · Nâng cấp dây hoặc lưỡi câu để dễ kéo hơn`),
      sep(),
      ...buildDashboardComponents(userId)
    ]);
    return v2Payload({
      components: [c],
      files: getUniqueAssetFiles(ASSET_NAMES.IDLE_PNG)
    });
  }

  const rarity = RARITIES[outcome.fish.rarity];
  const row = outcome.fishRow;
  const giantTag = row.is_giant ? ' · 👑 KHỔNG LỒ!' : '';
  const notes = [];
  if (row.locked) notes.push('🔒 Cá quý đã tự động khóa an toàn');
  if (outcome.isPersonalRecord) notes.push('🏆 Kỷ lục cân nặng cá nhân mới!');
  if (outcome.leveledUp) notes.push(`🎉 Lên cấp ${outcome.newLevel}! (+${formatCoins(outcome.levelUpCoins)} xu)`);
  if (outcome.chestDropped) {
    const chest = ITEM_MAP[outcome.chestDropped];
    notes.push(`🎁 Vớt thêm: ${chest.emoji} ${chest.name}`);
  }
  if (newlyUnlockedTitles.length > 0) {
    notes.push(`🏅 Danh hiệu mới: ${newlyUnlockedTitles.map((t) => `${t.emoji} ${t.name}`).join(', ')}`);
  }

  const footerParts = [username, `${rarity.emoji} ${rarity.name}`];
  if (baitUsed && !baitUsed.isInfinite) footerParts.push(`🐛 Dùng 1 ${baitUsed.name}`);
  if (user && bagCount !== null) footerParts.push(`🎒 ${bagCount}/${user.bag_capacity}`);
  const statsLine = `⚖️ **${row.weight} kg** · 💰 **${formatCoins(row.price)} xu** · ✨ **+${outcome.xpGained} XP**`;
  const gifName = getCatchGifName(outcome);

  const items = [
    text(`## ${rarity.emoji} ${outcome.fish.emoji} ${outcome.fish.name}${giantTag}`),
    notes.length > 0 ? subtext(notes.join(' · ')) : null,
    sep(),
    text(statsLine),
    gallery([getAssetUrl(gifName)]),
    subtext(footerParts.join(' · ')),
    sep(),
    ...buildDashboardComponents(userId)
  ];
  return v2Payload({
    components: [card(rarity.color, items)],
    files: getUniqueAssetFiles(gifName)
  });
}

export function buildMinigameView({ username, userId, session, fish }) {
  const rarity = RARITIES[fish.rarity];
  const dirIcons = { left: '⬅️', up: '⬆️', right: '➡️' };
  const nextDir = session.sequence[session.stepIndex];
  const seqView = session.sequence
    .map((d, idx) => (idx < session.stepIndex ? '✅' : idx === session.stepIndex ? `👉 **${dirIcons[d]}**` : '⬜'))
    .join('  ');
  const secLeft = Math.max(1, Math.ceil((session.expiresAt - Date.now()) / 1000));

  return v2Payload({
    components: [
      card(rarity.color, [
        text(`## ⚡ Cá Quý Cắn Câu! · ${username}`),
        subtext(`Phát hiện bóng cá ${rarity.emoji} ${rarity.name} đang vùng vẫy · ⏱️ ~${secLeft}s · ❌ Sai ${session.mistakes}/${session.maxMistakes + 1}`),
        sep(),
        text(`Bấm đúng nút **${dirIcons[nextDir]}** theo thứ tự:\n${seqView}`),
        gallery([getAssetUrl(ASSET_NAMES.BITE_GIF)]),
        subtext(`${username} · Hoàn tất chuỗi phím trước khi hết giờ`),
        sep(),
        ...buildMinigameComponents(userId)
      ])
    ],
    files: getUniqueAssetFiles(ASSET_NAMES.BITE_GIF)
  });
}

export function buildBagViewPayload({
  username,
  userId,
  user,
  fishList,
  totalBagCount,
  filteredCount = totalBagCount,
  page,
  totalPages,
  filter = 'all',
  sort = 'new'
}) {
  const { filterMeta, sortMeta } = resolveBagQueryParts(filter, sort);
  const emptyText = filterMeta.code === 'all'
    ? '*Giỏ cá đang trống. Hãy ra bến câu ngay!*'
    : `*Không có con cá nào khớp bộ lọc **${filterMeta.label}**.*`;

  const body = fishList.length === 0
    ? emptyText
    : fishList.map((row) => {
        const fish = FISH_MAP[row.fish_id];
        const r = RARITIES[row.rarity];
        const tags = [row.locked ? ' 🔒' : '', row.is_giant ? ' 👑' : ''].join('');
        return `\`#${row.id}\` ${r.emoji} **${fish?.name || row.fish_id}**${tags} — **${row.weight}kg** · \`${formatCoins(row.price)} xu\``;
      }).join('\n');

  const countText = filterMeta.code === 'all'
    ? `🎒 ${totalBagCount}/${user.bag_capacity}`
    : `Hiển thị ${filteredCount} (Tổng ${totalBagCount}/${user.bag_capacity})`;

  return v2Payload({
    components: [
      card(THEME.ocean, [
        text(`## 🎒 Giỏ Cá · ${username}`),
        sep(),
        text(body),
        subtext(`Trang ${page}/${totalPages} · ${countText} · ${filterMeta.label} · ${sortMeta.label}`),
        sep(),
        ...buildBagComponents(userId, page, totalPages, fishList, { filter: filterMeta.code, sort: sortMeta.code })
      ])
    ]
  });
}

export function buildShopViewPayload({ username, userId = user?.user_id, user, category = 'rod', ownedSet = new Set() }) {
  const gearTag = (item) => {
    if (user[`equipped_${category}`] === item.id) return ' · ⭐ **Đang dùng**';
    if (ownedSet.has(item.id)) return ' · ✅ *Đã sở hữu*';
    if (user.coins >= item.price) return ' · ✅ **Đủ xu**';
    return '';
  };

  let listText = '';
  let nextSuggestion = '';
  if (category === 'rod' || category === 'line' || category === 'hook') {
    const catalog = category === 'rod' ? RODS : category === 'line' ? LINES : HOOKS;
    const equippedItem = catalog.find((i) => i.id === user[`equipped_${category}`]) || catalog[0];
    const nextUp = catalog.find(
      (i) => i.tier > equippedItem.tier && i.price > 0 && !ownedSet.has(i.id) && user.coins >= i.price
    );
    if (nextUp) {
      nextSuggestion = `\n💡 **Gợi ý:** Đủ xu nâng cấp lên ${nextUp.emoji} **${nextUp.name}**!`;
    }
    listText = catalog.filter((item) => item.price > 0)
      .map((item) => `${item.emoji} **${item.name}** — \`${formatCoins(item.price)} xu\`${gearTag(item)}\n-# ${item.description}`)
      .join('\n');
  } else if (category === 'bait') {
    listText = BAITS.filter((b) => b.price > 0)
      .map((b) => `${b.emoji} **${b.name}** — \`${formatCoins(b.price)} xu\` *(x20 = ${formatCoins(b.price * 20)} xu)* · *${b.description}*`)
      .join('\n');
  } else {
    const bagText = user.bag_capacity >= MAX_BAG_CAPACITY
      ? `🎒 **Giỏ cá** — Đã đạt tối đa (\`${MAX_BAG_CAPACITY} ô\`)`
      : `🎒 **Nâng cấp Giỏ cá (+50 → ${user.bag_capacity + 50} ô)** — \`${formatCoins(getBagUpgradeCost(user.bag_capacity))} xu\`${user.coins >= getBagUpgradeCost(user.bag_capacity) ? ' · ✅ **Đủ xu**' : ''}\n-# Mở rộng sức chứa tối đa lên ${MAX_BAG_CAPACITY} ô.`;
    const aqText = user.aquarium_capacity >= MAX_AQUARIUM_CAPACITY
      ? `🐠 **Bể cá** — Đã đạt tối đa (\`${MAX_AQUARIUM_CAPACITY} ô\`)`
      : `🐠 **Nâng cấp Bể cá (+1 → ${user.aquarium_capacity + 1} ô)** — \`${formatCoins(getAquariumUpgradeCost(user.aquarium_capacity))} xu\`${user.coins >= getAquariumUpgradeCost(user.aquarium_capacity) ? ' · ✅ **Đủ xu**' : ''}\n-# Thêm chỗ nuôi cá sinh xu thụ động (tối đa ${MAX_AQUARIUM_CAPACITY} ô).`;
    listText = `${bagText}\n\n${aqText}`;
  }

  const catLabel = SHOP_CATEGORY_LABELS[category] || 'Cần Câu';
  const c = card(THEME.gold, [
    text(`## 🏪 Cửa Hàng · ${catLabel}`),
    text(`💰 Số dư hiện tại: **${formatCoins(user.coins)} xu**${nextSuggestion}`),
    sep(),
    text(listText),
    subtext(`${username} · Chọn danh mục hoặc món muốn mua bên dưới`),
    sep(),
    ...buildShopComponents(userId, category, ownedSet, user)
  ]);
  return v2Payload({ components: [c] });
}

export function buildAquariumViewPayload({ username, userId = user?.user_id, summary, user, bagFish = [] }) {
  const list = summary.fishList.length === 0
    ? '*Bể cá chưa có cá nào. Bấm **Lấp ô trống** hoặc chọn cá bên dưới để thả vào!*'
    : summary.fishList.map((row) => {
        const fish = FISH_MAP[row.fish_id];
        const r = RARITIES[row.rarity];
        return `\`#${row.id}\` ${r.emoji} **${fish?.name || row.fish_id}** (${row.weight}kg) — \`+${formatCoins(getCoinsPerHour(row))} xu/giờ\``;
      }).join('\n');

  const c = card(THEME.teal, [
    text(`## 🐠 Bể Cá · ${username}`),
    text(`⚡ Sản lượng: **+${formatCoins(summary.ratePerHour)} xu/giờ** · 💰 Chờ thu: **${formatCoins(summary.totalClaimable)} xu** · 📦 Sức chứa: **${summary.fishList.length}/${user.aquarium_capacity} ô**`),
    sep(),
    text(list),
    subtext(`${username} · Tích lũy tối đa 24 giờ khi không vào game`),
    sep(),
    ...buildAquariumComponents(userId, summary.fishList, bagFish, user)
  ]);
  return v2Payload({ components: [c] });
}

export function buildChestViewPayload({ username, userId, counts }) {
  const chestSections = [];
  let totalChests = 0;
  CHESTS.forEach((c, idx) => {
    const qty = counts[c.id] || 0;
    totalChests += qty;
    if (idx > 0) chestSections.push(sep());
    chestSections.push(
      sectionBtn(
        [
          `${c.emoji} **${c.name}** — \`${qty} rương\``,
          `-# ${formatCoins(c.minCoins)}–${formatCoins(c.maxCoins)} xu + Mồi + Nguyên liệu`
        ],
        buildChestOpenButton(c, qty, userId)
      )
    );
  });

  const c = card(THEME.chest, [
    text(`## 📦 Kho Rương · ${username}`),
    sep(),
    ...chestSections,
    subtext(`${username} · Tổng cộng ${totalChests} rương · Vớt rương khi câu cá hoặc đánh Boss`),
    sep(),
    ...buildChestNavComponents(userId, totalChests)
  ]);
  return v2Payload({ components: [c] });
}

export function buildCraftViewPayload({ username, userId = user?.user_id, user, itemMap, activeBuffs }) {
  const matLine = MATERIALS.map((m) => `${m.emoji} ${m.name}: **${itemMap.get(m.id) || 0}**`).join(' · ');
  const recipeLines = RECIPES.map((r, i) => {
    const ings = r.ingredients.map((g) => `${ITEM_MAP[g.itemId].emoji}${g.quantity}`).join(' + ');
    const coinText = r.coinCost > 0 ? ` + \`${formatCoins(r.coinCost)} xu\`` : '';
    return `**${i + 1}. ${r.emoji} ${r.name}**\n-# Cần: ${ings}${coinText} — *${r.description}*`;
  }).join('\n');

  const buffText = activeBuffs.length > 0
    ? `\n🧪 **Buff đang bật:** ${activeBuffs.map((b) => (b.buff_id === 'buff_luck' ? '🍀 Bùa May Mắn' : '⚡ Lọ Tăng Tốc')).join(' · ')}`
    : '';

  const c = card(THEME.craft, [
    text(`## 🛠️ Bàn Chế Tạo · ${username}`),
    text(`💰 Số dư: **${formatCoins(user.coins)} xu**\n${matLine}${buffText}`),
    sep(),
    text(recipeLines),
    subtext(`${username} · Bấm nút công thức bên dưới để chế tạo ngay`),
    sep(),
    ...buildCraftComponents(userId)
  ]);
  return v2Payload({ components: [c] });
}

export function buildQuestViewPayload({ username, userId = user?.user_id, user, quests, hasClaimable }) {
  const qLines = quests.map((q) => {
    const label = QUEST_LABELS[q.quest_type] || q.quest_type;
    const bar = renderProgressBar(q.progress, q.target, 8);
    const status = q.claimed ? '✅ Đã nhận' : q.progress >= q.target ? '🎁 Sẵn sàng!' : `${q.progress}/${q.target}`;
    return `• **${label}** — \`${bar}\` **${status}**\n-# Thưởng: **${formatCoins(q.reward_coins)} xu** + **${q.reward_xp} XP**`;
  });

  const c = card(THEME.emerald, [
    sectionBtn(
      [
        `## 📜 Nhiệm Vụ & Điểm Danh · ${username}`,
        `📅 Chuỗi điểm danh: **${user.daily_streak} ngày**`
      ],
      buildDailyButton(userId)
    ),
    sep(),
    text(qLines.join('\n')),
    subtext(`${username} · Làm mới vào 00:00 mỗi ngày (giờ VN)`),
    sep(),
    ...buildQuestComponents(userId, hasClaimable)
  ]);
  return v2Payload({ components: [c] });
}

export function buildProfileViewPayload({
  username,
  userId = user?.user_id,
  user,
  dexCount,
  totalFishCount,
  aquariumSummary,
  title,
  weatherState = null,
  xpNeeded = null,
  interactive = true,
  reminders = null
}) {
  const zone = ZONE_MAP[user.current_zone];
  const rod = ITEM_MAP[user.equipped_rod] || ITEM_MAP.rod_bamboo;
  const bait = ITEM_MAP[user.equipped_bait] || ITEM_MAP.bait_basic;
  const titleLine = `🏷️ ${title ? `${title.emoji} **${title.name}**` : '*Chưa gắn danh hiệu*'}`;
  const heaviestFish = user.heaviest_catch_fish_id ? FISH_MAP[user.heaviest_catch_fish_id] : null;
  const heaviestText = heaviestFish ? `${heaviestFish.name} (${user.heaviest_catch_kg} kg)` : 'Chưa có';

  const headerLines = [`## 👤 Hồ Sơ · ${username}`, titleLine];
  if (weatherState) {
    const ghText = weatherState.isGoldenHour ? ' · ✨ **Đang Giờ Vàng!**' : '';
    headerLines.push(`${weatherState.weather.emoji} **${weatherState.weather.name}** (${weatherState.weather.description})${ghText}`);
  }

  const levelValue = xpNeeded
    ? `Cấp **${user.level}** \`${renderProgressBar(user.xp, xpNeeded, 10)}\` ${user.xp}/${xpNeeded} XP`
    : `Cấp **${user.level}** (${user.xp} XP)`;

  const hubRows = interactive
    ? buildProfileHubComponents(userId, { pendingQuests: reminders?.pendingQuestOrDailyCount || 0 })
    : [];
  const card1Items = [
    sectionThumb(headerLines, getAssetUrl(ASSET_NAMES.IDLE_PNG), `Hồ sơ ${username}`),
    sep(),
    text([
      `💰 Tài sản: **${formatCoins(user.coins)} xu** · ⭐ ${levelValue}`,
      `📍 Khu vực: ${zone.emoji} **${zone.name}** · 📖 Bách khoa: **${dexCount}/${totalFishCount}** loài`,
      `⚔️ Hạ Boss: **${user.boss_kills}** · 🏆 Nặng nhất: **${heaviestText}**`
    ].join('\n')),
    subtext(`🐟 Đã câu: ${formatCoins(user.total_caught)} con`)
  ];
  if (interactive && reminders?.items?.length > 0) {
    card1Items.push(subtext(`🔔 ${reminders.items.slice(0, 4).join(' · ')}`));
  }
  if (interactive) {
    card1Items.push(sep(), hubRows[0]);
  }
  const card1 = card(THEME.ocean, card1Items);

  if (!interactive) {
    return v2Payload({
      components: [card1],
      files: getUniqueAssetFiles(ASSET_NAMES.IDLE_PNG)
    });
  }

  const btns = buildProfileSectionButtons(userId);
  const card2 = card(THEME.teal, [
    sectionBtn([`### 🎒 Trang Bị`, `${rod.emoji} **${rod.name}** · ${bait.emoji} **${bait.name}**`], btns.equip),
    sep(),
    sectionBtn(
      [`### 🐠 Bể Cá`, `**${aquariumSummary.fishList.length}/${user.aquarium_capacity} ô** · **+${formatCoins(aquariumSummary.ratePerHour)} xu/giờ**`],
      btns.aquarium
    ),
    sep(),
    sectionBtn([`### 🏪 Cửa Hàng`, `💰 Số dư: **${formatCoins(user.coins)} xu**`], btns.shop)
  ]);

  return v2Payload({
    components: [card1, card2, hubRows[1]],
    files: getUniqueAssetFiles(ASSET_NAMES.IDLE_PNG)
  });
}

export function buildZoneViewPayload({ user, userId = user?.user_id, unlockedZones, weatherState, nowMs = Date.now() }) {
  const current = ZONE_MAP[user.current_zone];
  const left = formatRemaining(Math.max(0, weatherState.nextChangeAt - nowMs));
  const accent = weatherState.isGoldenHour
    ? THEME.goldenHour
    : (WEATHER_ACCENTS[weatherState.weather.id] || THEME.ocean);

  const infoLines = [
    `📍 **Khu vực hiện tại:** ${current.emoji} **${current.name}** — *${current.description}*`,
    `🌤️ **Thời tiết:** ${weatherState.weather.emoji} **${weatherState.weather.name}** (${weatherState.weather.description}) · ⏳ Đổi sau **${left}**`
  ];
  if (weatherState.isGoldenHour) {
    infoLines.push(`✨ **Giờ Vàng đang diễn ra:** ×2 May Mắn & +25% giá bán *(còn ${formatRemaining(weatherState.goldenHourUntil - nowMs)})*`);
  }

  const c = card(accent, [
    text('## 🗺️ Khu Vực & Thời Tiết'),
    text(infoLines.join('\n')),
    subtext('Thời tiết xoay vòng mỗi 45 phút · Đêm Trăng Máu mở khóa cá Thần Thoại'),
    sep(),
    ...buildZoneComponents(userId, unlockedZones, user.current_zone)
  ]);
  return v2Payload({ components: [c] });
}

export function buildLeaderboardViewPayload({ ownerId, metric, rows }) {
  const titles = {
    coins: 'Phú Ông (Xu hiện có)',
    level: 'Cấp Độ Cần Thủ',
    total_caught: 'Sát Cá (Tổng số cá)',
    heaviest_catch: 'Cá Khổng Lồ (Nặng nhất)',
    arena_elo: 'Đấu Trường Pet (ELO)'
  };
  const body = rows.length === 0
    ? '*Chưa có cần thủ nào trên bảng xếp hạng.*'
    : rows.map((r, i) => {
        const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `\`#${i + 1}\``;
        const val = metric === 'coins'
          ? `${formatCoins(r.coins)} xu`
          : metric === 'level'
            ? `Cấp ${r.level} (${r.xp} XP)`
            : metric === 'total_caught'
              ? `${formatCoins(r.total_caught)} con`
              : metric === 'arena_elo'
                ? `${formatCoins(r.elo)} ELO (${r.pvp_wins || 0}W-${r.pvp_losses || 0}L)`
                : `${r.heaviest_catch_kg || 0} kg`;
        return `${medal} <@${r.user_id}> — **${val}**`;
      }).join('\n');

  const c = card(THEME.gold, [
    text(`## 🏆 Bảng Xếp Hạng · ${titles[metric] || titles.coins}`),
    sep(),
    text(body),
    subtext('Top 10 dẫn đầu · Bấm các nút bên dưới để đổi hạng mục'),
    sep(),
    ...buildLeaderboardComponents(ownerId, metric)
  ]);
  return v2Payload({ components: [c] });
}

export function buildDexViewPayload({ username, userId, zone, zoneFish, dexMap, serverRecords }) {
  const unlockedCount = zoneFish.filter((f) => dexMap.has(f.id)).length;
  const bar = renderProgressBar(unlockedCount, zoneFish.length, 12);
  const lines = zoneFish.map((f) => {
    const r = RARITIES[f.rarity];
    const entry = dexMap.get(f.id);
    if (!entry) return `${r.emoji} **???** *(${r.name})*`;
    const srv = serverRecords.get(f.id);
    const srvText = srv ? ` · Kỷ lục server: ${srv.max_weight}kg` : '';
    return `${r.emoji} ${f.emoji} **${f.name}** — ${entry.count} con *(Max: ${entry.max_weight}kg${srvText})*`;
  });

  const c = card(THEME.emerald, [
    text(`## 📖 Bách Khoa · ${zone.emoji} ${zone.name}`),
    text(`Tiến độ khu vực: \`${bar}\` **${unlockedCount}/${zoneFish.length}** loài`),
    sep(),
    text(lines.join('\n')),
    subtext(`${username} · Chọn khu vực khác ở menu bên dưới`),
    sep(),
    ...buildDexComponents(userId, zone.id)
  ]);
  return v2Payload({ components: [c] });
}

export function buildEquipViewPayload({ userId, ownedMap, user, rod, line, hook, bait }) {
  const c = card(THEME.ocean, [
    text('## 🧰 Trang Bị Hiện Tại'),
    sep(),
    text([
      `🎣 **Cần câu:** ${rod.emoji} **${rod.name}** — *${rod.description}*`,
      `🧵 **Dây câu:** ${line.emoji} **${line.name}** — *${line.description}*`,
      `⚓ **Lưỡi câu:** ${hook.emoji} **${hook.name}** — *${hook.description}*`,
      `🐛 **Mồi câu:** ${bait.emoji} **${bait.name}** — *${bait.description}*`
    ].join('\n')),
    subtext('Chọn món đã sở hữu ở các menu bên dưới để đổi ngay'),
    sep(),
    ...buildEquipComponents(userId, ownedMap, user)
  ]);
  return v2Payload({ components: [c] });
}

export function buildTitleViewPayload({ userId, owned, ownedCount, totalCount, currentTitle, activeTitle }) {
  const bar = renderProgressBar(ownedCount, totalCount, 12);
  const activeText = currentTitle ? `${currentTitle.emoji} **${currentTitle.name}**` : '*Chưa gắn danh hiệu*';
  const ownedSet = new Set(owned);
  const titleLines = TITLES.map((t) => {
    const icon = activeTitle === t.id ? '⭐' : ownedSet.has(t.id) ? '✅' : '🔒';
    const namePart = ownedSet.has(t.id) ? `**${t.name}**` : t.name;
    return `${icon} ${t.emoji} ${namePart} — *${t.requirementText}*`;
  }).join('\n');

  const c = card(THEME.craft, [
    text('## 🏅 Danh Hiệu'),
    text(`Danh hiệu đang gắn: ${activeText}\nTiến độ: \`${bar}\` **${ownedCount}/${totalCount}** danh hiệu`),
    sep(),
    text(titleLines),
    subtext('Danh hiệu sẽ hiển thị nổi bật trên Hồ Sơ Cần Thủ của bạn'),
    sep(),
    ...buildTitleComponents(userId, owned, activeTitle)
  ]);
  return v2Payload({ components: [c] });
}

export function buildSellPromptPayload({ user, userId, estimate = null, tierEstimates = null }) {
  let estimateLine = estimate
    ? `📦 Cá hợp lệ: **${estimate.count} con** · 💰 Ước tính bán hết: **${formatCoins(estimate.estimatedCoins)} xu** *(hệ số x${estimate.multiplier})*`
    : 'Chọn cách bán bên dưới hoặc gõ `.ban all`';

  if (tierEstimates) {
    const tierSummary = ['common', 'uncommon', 'rare', 'epic']
      .map((k) => {
        const r = RARITIES[k];
        const info = tierEstimates.byRarity[k] || { count: 0, estimatedCoins: 0 };
        return `${r.emoji} ${r.name}: **${info.count}** (~${formatCoins(info.estimatedCoins)} xu)`;
      })
      .join(' · ');
    estimateLine = `📦 Tổng cá hợp lệ: **${tierEstimates.totalCount} con** → **~${formatCoins(tierEstimates.totalCoins)} xu** *(hệ số x${tierEstimates.multiplier})*\n${tierSummary}`;
  }

  return v2Payload({
    components: [
      card(THEME.emerald, [
        text('## 💰 Bán Cá Trong Giỏ'),
        subtext('Cá đã 🔒 Khóa hoặc đang trong 🐠 Bể cá luôn được giữ lại an toàn.'),
        sep(),
        text(estimateLine),
        subtext(`Số dư hiện tại: ${formatCoins(user.coins)} xu · Chọn nút hoặc bậc bên dưới, hoặc gõ .ban all`),
        sep(),
        ...buildSellConfirmComponents(userId, tierEstimates)
      ])
    ]
  });
}

export function buildSellReceiptView({ res, userId }) {
  return v2Payload({
    components: [
      card(THEME.emerald, [
        text('## 💰 Đã Bán Cá Thành Công!'),
        text(`Đã bán **${res.soldCount}** con cá, thu về **+${formatCoins(res.totalCoins)} xu** *(hệ số x${res.multiplier})*.`),
        subtext(`Số dư mới: ${formatCoins(res.newBalance)} xu`),
        sep(),
        ...buildDashboardComponents(userId)
      ])
    ]
  });
}

export function buildRareCatchSpotlightView({ username, outcome, zoneName = '' }) {
  const rarity = RARITIES[outcome.fish.rarity];
  const row = outcome.fishRow;
  const giantTag = row.is_giant ? ' 👑 KHỔNG LỒ' : '';
  const gifName = getCatchGifName(outcome);
  const metaParts = [`⚖️ ${row.weight} kg`];
  if (zoneName) metaParts.push(`📍 ${zoneName}`);
  metaParts.push(`💰 Trị giá ${formatCoins(row.price)} xu`);

  return v2Payload({
    components: [
      card(rarity.color, [
        sectionThumb(
          [
            '### ✨ KHOẢNH KHẮC HIẾM CÓ!',
            `**${username}** vừa kéo thành công ${rarity.emoji} ${outcome.fish.emoji} **${outcome.fish.name}${giantTag}**!`,
            `-# ${metaParts.join(' · ')}`
          ],
          getAssetUrl(gifName)
        )
      ])
    ],
    files: getUniqueAssetFiles(gifName)
  });
}

export function buildAfkBlockedView(ownerId) {
  return v2Payload({
    components: [
      card(THEME.gold, [
        text('### 🌙 Đang Treo Câu AFK'),
        text('Bạn đang trong phiên **Treo câu AFK**. Hãy mở bảng AFK để thu hoạch và dừng phiên trước khi câu tay nhé!'),
        ...buildAfkBlockedComponents(ownerId)
      ])
    ],
    ephemeral: true
  });
}

export function buildBagFullView({ bagCount, bagCapacity, ownerId }) {
  return v2Payload({
    components: [
      card(THEME.danger, [
        text('### 🎒 Giỏ Cá Đã Đầy'),
        text(`Giỏ cá hiện đang chứa **${bagCount}/${bagCapacity}** con. Hãy bán bớt cá bên dưới trước khi quăng cần tiếp!`),
        ...buildSellConfirmComponents(ownerId)
      ])
    ],
    ephemeral: true
  });
}

export function buildStatusView({ uptimeMs, memoryMb, guildCount, userCount, fishCount, weatherState, activeBoss, lastBackupDate }) {
  const totalSec = Math.max(0, Math.floor(uptimeMs / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const uptimeText = `${h}g ${m}p ${s}s`;
  const bossText = activeBoss ? `${activeBoss.boss.emoji} ${activeBoss.boss.name} (${formatCoins(activeBoss.hp)} HP)` : 'Không có';
  const ghText = weatherState.isGoldenHour ? 'Đang bật ✨' : 'Chưa bật';

  const c = card(THEME.ocean, [
    text('## 📊 Trạng Thái Bot Câu Cá'),
    sep(),
    text([
      `⏱️ **Hoạt động:** ${uptimeText} · 🧠 **RAM:** ${memoryMb} MB · 🌐 **Server:** ${guildCount}`,
      `👥 **Người chơi:** ${formatCoins(userCount)} · 🐟 **Cá đã lưu:** ${formatCoins(fishCount)} · 💾 **Sao lưu cuối:** ${lastBackupDate || 'Chưa có'}`,
      `🌤️ **Thời tiết:** ${weatherState.weather.emoji} ${weatherState.weather.name} · ✨ **Giờ Vàng:** ${ghText} · 🚨 **Boss:** ${bossText}`
    ].join('\n')),
    subtext('Dữ liệu chỉ hiển thị riêng cho quản trị viên')
  ]);
  return v2Payload({ components: [c] });
}

export function buildBossView({ bossState, ended = false, defeated = false, payouts = [] }) {
  const { boss, hp, maxHp, expiresAt } = bossState;
  const bar = renderProgressBar(hp, maxHp, 16);

  if (!ended) {
    const secLeft = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
    const c = card(THEME.danger, [
      text(`## 🚨 Boss Server · ${boss.emoji} ${boss.name}`),
      subtext(boss.description),
      sep(),
      text([
        `❤️ **Máu Boss:** \`${bar}\` **${formatCoins(hp)}/${formatCoins(maxHp)} HP**`,
        `⏱️ Còn lại: **${formatRemaining(secLeft * 1000)}** · 👥 Tham chiến: **${bossState.damageByUser.size}**`
      ].join('\n')),
      subtext('Bấm nút bên dưới để hợp lực kéo Boss (4s hồi chiêu/người)!'),
      sep(),
      ...buildBossComponents(false)
    ]);
    return v2Payload({ components: [c] });
  }

  const topLines = payouts.slice(0, 5).map((p) => {
    const chestTxt = p.chestId ? ` + ${ITEM_MAP[p.chestId].emoji} ${ITEM_MAP[p.chestId].name}` : '';
    const petDropTxt = (p.petDrops || []).map((d) => `${PET_ITEM_MAP[d.itemId]?.emoji || '📦'}x${d.quantity}`).join(' ');
    return `#${p.rank} <@${p.userId}> — ${formatCoins(p.damage)} ST → **+${formatCoins(p.coins)} xu**${chestTxt}${petDropTxt ? ` + ${petDropTxt}` : ''}`;
  });

  const c = card(defeated ? THEME.emerald : THEME.muted, [
    text(defeated ? `## 🎉 Đã Hạ Gục · ${boss.emoji} ${boss.name}` : `## 💨 Boss Đã Trốn Thoát · ${boss.emoji} ${boss.name}`),
    sep(),
    text(topLines.length > 0 ? topLines.join('\n') : '*Không có ai tham chiến trong đợt này.*'),
    subtext(defeated ? 'Phần thưởng đã được gửi vào túi đồ của người tham chiến' : 'Người tham chiến vẫn nhận được xu an ủi'),
    sep(),
    ...buildBossComponents(true)
  ]);
  return v2Payload({ components: [c] });
}

export function buildGoldenHourSpotlightView({ minutes, isAuto = false }) {
  const c = card(THEME.goldenHour, [
    text(isAuto ? '## ✨ GIỜ VÀNG BẤT NGỜ!' : '## ✨ GIỜ VÀNG BẮT ĐẦU!'),
    sep(),
    text(`Trong **${minutes} phút** tới: **×2 May Mắn** (tối thiểu +50) & **+25% giá bán cá**!`),
    subtext('Hãy quăng cần ngay tại bến câu để săn cá hiếm!')
  ]);
  return v2Payload({ components: [c] });
}

export function buildHelpView({ isAdmin = false } = {}) {
  const items = [
    text('## 📘 Hướng Dẫn Nhanh — Bot Câu Cá'),
    sep(),
    text([
      '**🎣 Câu Cá & Kinh Tế**',
      '`/fish` · `.f` — Quăng cần câu cá',
      '`/afk` · `.afk` — Treo câu tự động (tối đa 8 giờ)',
      '`/hoso` · `.hoso [@ai]` — Túi cá, Bể cá, Cửa hàng, Nhiệm vụ, Top...',
      '`.ban [all | thuong..thanthoai]` — Bán nhanh cá chưa khóa'
    ].join('\n')),
    sep(),
    text([
      '**🐾 Thủy Thú, Săn & Đấu Trường**',
      '`/pet` · `.pet` — Đội Pet, Cho ăn, Tiến hóa, Đấu PvE, Chế đồ',
      '`.san` — Chuẩn bị đi săn Thủy Thú',
      '`/dau @ai [xu]` · `.dau @ai [xu]` — Thách đấu Pet 1v1 PvP (cược tối đa 50k)'
    ].join('\n')),
    sep(),
    text([
      '**🎲 Minigame Giải Trí (Dùng chung Xu)**',
      '`.tx [tai|xiu|so <1-6>|tong <4-17>] [xu]` — Mở / cược Tài Xỉu (có Nổ Hũ Bộ Ba)',
      '`.bc [<bau|cua|tom|ca|ga|nai> <xu>]` — Mở / cược Bầu Cua',
      '`.sc` — Soi cầu 20 phiên Tài Xỉu · `.mc` — Xem xu & tiền đang treo'
    ].join('\n'))
  ];

  if (isAdmin) {
    items.push(
      sep(),
      text('**🛠️ Quản Trị (`/admin`)**\n`kenh-cau` · `kenh-game` · `huy-ban` · `hu-tx` · `kenh-sukien` · `goi-boss` · `gio-vang` · `trang-thai` *(+ `thuong` · `backup` cho Chủ bot)*')
    );
  }

  items.push(subtext('Mẹo: Mọi thao tác phụ đều nằm sẵn trên nút bấm trong /fish và /pet'));
  return v2Payload({ components: [card(THEME.ocean, items)] });
}
