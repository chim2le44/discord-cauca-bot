import { EmbedBuilder } from 'discord.js';
import { FISH_MAP, RARITIES } from '../data/fish.js';
import { BAITS, CHESTS, HOOKS, ITEM_MAP, LINES, MATERIALS, RODS } from '../data/items.js';
import { RECIPES } from '../data/recipes.js';
import { ZONE_MAP } from '../data/zones.js';
import { getCoinsPerHour } from '../game/aquarium.js';
import { AFK_MAX_DURATION_MS } from '../game/afk.js';
import { getAquariumUpgradeCost, getBagUpgradeCost, MAX_AQUARIUM_CAPACITY, MAX_BAG_CAPACITY } from '../game/economy.js';
import { QUEST_LABELS } from '../game/quests.js';
import { ASSET_NAMES, getAssetUrl } from './assets.js';

const THEME = {
  ocean: 0x0ea5e9,
  hub: 0x5865f2,
  economy: 0xf59e0b,
  aquarium: 0x06b6d4,
  craft: 0x8b5cf6,
  chest: 0xe67e22,
  success: 0x10b981,
  danger: 0xef4444,
  muted: 0x64748b
};

const SHOP_CATEGORY_LABELS = {
  rod: 'Cần Câu',
  line: 'Dây Câu',
  hook: 'Lưỡi Câu',
  bait: 'Mồi Câu',
  upgrade: 'Nâng Cấp'
};

export function formatCoins(n) {
  return Number(n || 0).toLocaleString('en-US');
}

export function renderProgressBar(current, max, width = 12) {
  const ratio = max > 0 ? Math.min(1, Math.max(0, current / max)) : 0;
  const filled = Math.round(ratio * width);
  return '█'.repeat(filled) + '░'.repeat(width - filled);
}

function formatRemaining(ms) {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return min > 0 ? `${min} phút ${sec}s` : `${sec}s`;
}

function formatDurationHm(ms) {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  if (h > 0) return `${h}g ${String(m).padStart(2, '0')}p`;
  if (m > 0) return `${m}p ${String(s).padStart(2, '0')}s`;
  return `${s}s`;
}

export function buildAfkEmbed({ username, user, summary, xpNeeded, lastReport = null }) {
  const zone = ZONE_MAP[summary.zoneId] || ZONE_MAP[user.current_zone];
  const bar = renderProgressBar(summary.cappedElapsedMs, AFK_MAX_DURATION_MS, 12);
  const cycleText = formatDurationHm(summary.intervalMs);

  const descLines = [];
  if (lastReport) {
    if (lastReport.totalCaught === 0) {
      descLines.push('🛑 **Đã dừng phiên AFK.** Chưa có con cá nào kịp cắn câu trong lượt vừa rồi.');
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
        ? ` • 💰 Bán tràn giỏ **${lastReport.autoSoldCount}** con (+${formatCoins(lastReport.autoSoldCoins)} xu)`
        : '';
      const lvText = lastReport.leveledUp ? `\n🎉 **Lên cấp ${lastReport.newLevel}!** (+${formatCoins(lastReport.levelUpCoins)} xu)` : '';
      const titleText = lastReport.newlyUnlockedTitles?.length
        ? `\n🏅 **Danh hiệu mới:** ${lastReport.newlyUnlockedTitles.map((t) => `${t.emoji} ${t.name}`).join(', ')}`
        : '';
      descLines.push(
        `${lastReport.stopped ? '🛑 **Đã dừng & thu hoạch AFK!**' : '✅ **Đã thu hoạch & tiếp tục treo AFK!**'}\n` +
        `🐟 Câu được **${lastReport.totalCaught}** con (${rarParts.join(' · ')}) — 🎒 Vào giỏ **${lastReport.storedCount}**${overflowText} • ✨ **+${formatCoins(lastReport.xpGained)} XP**` +
        bestText + lvText + titleText
      );
    }
  }

  const nowMs = summary.nowMs || Date.now();
  if (summary.isActive) {
    const capAtUnix = Math.floor((summary.session.started_at + AFK_MAX_DURATION_MS) / 1000);
    const nextCatchUnix = Math.floor((nowMs + summary.nextCatchInMs) / 1000);
    const capLabel = summary.isCapped
      ? 'Đã đạt tối đa 08g 00p!'
      : `đầy <t:${capAtUnix}:R>`;
    const nextText = summary.isCapped ? 'Hãy thu hoạch để tiếp tục!' : `Cá tiếp: <t:${nextCatchUnix}:R>`;
    descLines.push(
      `⏱️ **Thời gian treo:** \`${bar}\` **${formatDurationHm(summary.cappedElapsedMs)} / 08g 00p** *(${capLabel})*`,
      `${summary.weatherState.weather.emoji} **${summary.weatherState.weather.name}**  •  ${summary.rod.emoji} ${summary.rod.name} (Tier ${summary.rod.tier})  •  ⏳ ${nextText}`
    );
  } else {
    descLines.push(
      '💤 *Hiện chưa treo câu AFK. Bấm **Bắt đầu AFK** để Kafka tự động buông cần tối đa **8 giờ**!*',
      `${summary.weatherState.weather.emoji} **${summary.weatherState.weather.name}**  •  ${summary.rod.emoji} ${summary.rod.name} (Tier ${summary.rod.tier})`
    );
  }

  if (summary.weatherState.isGoldenHour) {
    const ghUnix = Math.floor(summary.weatherState.goldenHourUntil / 1000);
    descLines.push(`✨ **Giờ Vàng:** x2 May Mắn & +25% giá bán *(hết <t:${ghUnix}:R>)*`);
  }
  if (summary.hasSpeedBuff || summary.hasLuckCharm) {
    const buffs = [];
    if (summary.hasSpeedBuff) buffs.push('⚡ Lọ Tăng Tốc (-15s/lượt)');
    if (summary.hasLuckCharm) buffs.push('🍀 Bùa May Mắn (+30 Luck)');
    descLines.push(`🧪 **Buff đang áp dụng:** ${buffs.join('  •  ')}`);
  }

  const fields = summary.isActive
    ? [
        { name: '⚡ Tốc độ câu', value: `1 con / **${cycleText}**\n*(~${summary.catchesPerHour} con/giờ)*`, inline: true },
        { name: '🍀 May mắn AFK', value: `**+${summary.totalLuck} Luck**\n*(Tối đa: 🟣 Sử Thi)*`, inline: true },
        {
          name: '🎒 Giỏ cá',
          value: `**${summary.bagCount}/${summary.bagCapacity}** ô\n*(${summary.overflowCount > 0 ? `Tràn ~${summary.overflowCount} con sẽ tự bán` : `Còn ${summary.bagFree} ô trống`})*`,
          inline: true
        },
        { name: '🐟 Cá chờ thu', value: `**${summary.pendingCatches} con**\n*(Nhấn Thu hoạch để nhận)*`, inline: true },
        { name: '💰 Ước tính giá', value: `**~${formatCoins(summary.estimatedCoins)} xu**\n*(Hệ số bán x${summary.sellMultiplier})*`, inline: true },
        { name: '✨ Ước tính XP', value: `**~${formatCoins(summary.estimatedXp)} XP**\n*(~${formatCoins(summary.hourlyXp)} XP/giờ)*`, inline: true }
      ]
    : [
        { name: '⚡ Tốc độ câu', value: `1 con / **${cycleText}**\n*(~${summary.catchesPerHour} con/giờ)*`, inline: true },
        { name: '🍀 May mắn AFK', value: `**+${summary.totalLuck} Luck**\n*(Tối đa: 🟣 Sử Thi)*`, inline: true },
        { name: '🎒 Giỏ cá', value: `**${summary.bagCount}/${summary.bagCapacity}** ô\n*(Còn ${summary.bagFree} ô trống)*`, inline: true },
        { name: '⏳ Thời lượng tối đa', value: '**8 giờ / phiên**\n*(Bền vững khi bot tắt/mở)*', inline: true },
        { name: '🪱 Mồi sử dụng', value: '**Miễn phí (∞)**\n*(Không hao mồi trong túi)*', inline: true },
        { name: '📈 Sản lượng dự kiến', value: `~**${formatCoins(summary.hourlyCoins)} xu**/giờ\n~**${formatCoins(summary.hourlyXp)} XP**/giờ`, inline: true }
      ];

  const statusTag = summary.isActive ? (summary.isCapped ? 'Đã đầy 8 giờ' : 'Đang treo máy') : 'Đang nghỉ';
  const footerExtra = summary.isActive ? 'Tự cập nhật 10p/lần' : 'Cá tràn giỏ tự bán';
  return new EmbedBuilder()
    .setColor(summary.isActive ? THEME.craft : THEME.ocean)
    .setTitle(`🌙 Treo Câu AFK · ${zone.emoji} ${zone.name} (${statusTag})`)
    .setDescription(descLines.join('\n'))
    .addFields(fields)
    .setImage(getAssetUrl(ASSET_NAMES.IDLE_GIF))
    .setFooter({ text: `${username}  •  💰 ${formatCoins(user.coins)} xu  •  ⭐ Cấp ${user.level} (${user.xp}/${xpNeeded} XP)  •  ${footerExtra}` });
}

export function getCatchGifName(outcome) {
  if (!outcome?.caught) return ASSET_NAMES.IDLE_GIF;
  const r = outcome.fish?.rarity;
  if (r === 'epic' || r === 'legendary' || r === 'mythic' || outcome.fishRow?.is_giant) {
    return ASSET_NAMES.RARE_GIF;
  }
  return ASSET_NAMES.CATCH_GIF;
}

export function buildFishDashboardEmbed({ username, user, bagCount, baitQty, weatherState, xpNeeded, activeBuffs = [] }) {
  const zone = ZONE_MAP[user.current_zone];
  const rod = ITEM_MAP[user.equipped_rod] || ITEM_MAP.rod_bamboo;
  const bait = ITEM_MAP[user.equipped_bait] || ITEM_MAP.bait_basic;
  const baitText = bait.isInfinite ? `${bait.emoji} ${bait.name} (∞)` : `${bait.emoji} ${bait.name} (x${baitQty})`;

  const descLines = [
    `${weatherState.weather.emoji} **${weatherState.weather.name}** — ${weatherState.weather.description}`
  ];
  if (user.total_caught === 0) {
    descLines.unshift('👋 **Chào mừng tân thủ!** Bạn được tặng sẵn **200 xu** & **5 🪱 Giun Đất** — bấm **Quăng cần** để bắt đầu nhé!');
  }
  if (weatherState.isGoldenHour) {
    descLines.push(`✨ **Giờ Vàng:** x2 May Mắn & +25% giá bán *(còn ${formatRemaining(weatherState.goldenHourUntil - Date.now())})*`);
  }
  if (activeBuffs.length > 0) {
    const buffText = activeBuffs
      .map((b) => (b.buff_id === 'buff_luck' ? '🍀 Bùa May Mắn' : '⚡ Lọ Tăng Tốc') + ` (${formatRemaining(b.expires_at - Date.now())})`)
      .join('  •  ');
    descLines.push(`🧪 **Buff đang bật:** ${buffText}`);
  }

  return new EmbedBuilder()
    .setColor(THEME.ocean)
    .setTitle(`🎣 Bến Câu · ${zone.emoji} ${zone.name}`)
    .setDescription(descLines.join('\n'))
    .addFields(
      { name: '🪵 Cần câu', value: `${rod.emoji} ${rod.name}`, inline: true },
      { name: '🪱 Mồi câu', value: baitText, inline: true },
      { name: '🎒 Giỏ cá', value: `**${bagCount}/${user.bag_capacity}** con`, inline: true }
    )
    .setImage(getAssetUrl(ASSET_NAMES.IDLE_GIF))
    .setFooter({ text: `${username}  •  💰 ${formatCoins(user.coins)} xu  •  ⭐ Cấp ${user.level} (${user.xp}/${xpNeeded} XP)` });
}

export function buildCatchResultEmbed({ username, outcome, baitUsed, newlyUnlockedTitles = [], user = null, bagCount = null }) {
  if (!outcome.caught) {
    const lines = [
      `Con **${outcome.fish.emoji} ${outcome.fish.name}** quá khỏe và đã giật đứt dây!`,
      `✨ An ủi: **+${outcome.xpGained} XP**  •  +1 🪵 Gỗ Trôi Cổ`
    ];
    if (outcome.leveledUp) lines.push(`🎉 **Lên cấp ${outcome.newLevel}!** (+${formatCoins(outcome.levelUpCoins)} xu)`);
    return new EmbedBuilder()
      .setColor(THEME.muted)
      .setTitle(`💨 Hụt Mất Rồi · ${username}`)
      .setDescription(lines.join('\n'))
      .setImage(getAssetUrl(ASSET_NAMES.IDLE_GIF))
      .setFooter({ text: `${username}  •  Thử nâng cấp dây hoặc lưỡi câu để dễ kéo hơn` });
  }

  const rarity = RARITIES[outcome.fish.rarity];
  const row = outcome.fishRow;
  const giantTag = row.is_giant ? ' 👑 KHỔNG LỒ!' : '';
  const notes = [];
  if (row.locked) notes.push('🔒 *Cá quý đã tự động khóa an toàn*');
  if (outcome.isPersonalRecord) notes.push('🏆 **Kỷ lục cân nặng cá nhân mới!**');
  if (outcome.leveledUp) notes.push(`🎉 **Lên cấp ${outcome.newLevel}!** (+${formatCoins(outcome.levelUpCoins)} xu)`);
  if (outcome.chestDropped) {
    const chest = ITEM_MAP[outcome.chestDropped];
    notes.push(`🎁 **Vớt thêm:** ${chest.emoji} **${chest.name}**`);
  }
  if (newlyUnlockedTitles.length > 0) {
    notes.push(`🏅 **Danh hiệu mới:** ${newlyUnlockedTitles.map((t) => `${t.emoji} ${t.name}`).join(', ')}`);
  }

  const embed = new EmbedBuilder()
    .setColor(rarity.color)
    .setTitle(`${rarity.emoji} ${outcome.fish.emoji} ${outcome.fish.name}${giantTag}`)
    .addFields(
      { name: '⚖️ Cân nặng', value: `**${row.weight} kg**`, inline: true },
      { name: '💰 Giá gốc', value: `**${formatCoins(row.price)} xu**`, inline: true },
      { name: '✨ Kinh nghiệm', value: `**+${outcome.xpGained} XP**`, inline: true }
    )
    .setImage(getAssetUrl(getCatchGifName(outcome)));

  if (notes.length > 0) {
    embed.setDescription(notes.join('\n'));
  }

  const footerParts = [`${username}`, `🏷️ ${rarity.name}`];
  if (baitUsed && !baitUsed.isInfinite) footerParts.push(`🪱 Dùng 1 ${baitUsed.name}`);
  if (user && bagCount !== null) footerParts.push(`🎒 ${bagCount}/${user.bag_capacity}`);
  embed.setFooter({ text: footerParts.join('  •  ') });
  return embed;
}

export function buildMinigameEmbed({ username, session, fish }) {
  const rarity = RARITIES[fish.rarity];
  const dirIcons = { left: '⬅️', up: '⬆️', right: '➡️' };
  const nextDir = session.sequence[session.stepIndex];
  const seqView = session.sequence
    .map((d, idx) => (idx < session.stepIndex ? '✅' : idx === session.stepIndex ? `👉 **${dirIcons[d]}**` : '⬜'))
    .join('  ');
  const secLeft = Math.max(1, Math.ceil((session.expiresAt - Date.now()) / 1000));

  return new EmbedBuilder()
    .setColor(rarity.color)
    .setTitle(`⚡ Cá Quý Cắn Câu! · ${username}`)
    .setDescription([
      `Phát hiện bóng cá ${rarity.emoji} **${rarity.name}** đang vùng vẫy dữ dội!`,
      `Bấm đúng nút **${dirIcons[nextDir]}** theo thứ tự:`,
      seqView
    ].join('\n\n'))
    .addFields(
      { name: '⏱️ Thời gian còn', value: `**~${secLeft}s**`, inline: true },
      { name: '❌ Số lần sai', value: `**${session.mistakes}/${session.maxMistakes + 1}**`, inline: true }
    )
    .setImage(getAssetUrl(ASSET_NAMES.BITE_GIF))
    .setFooter({ text: `${username}  •  Hoàn tất chuỗi phím trước khi hết giờ` });
}

export function buildBagEmbed({ username, user, fishList, totalBagCount, page, totalPages }) {
  const body = fishList.length === 0
    ? '*Giỏ cá đang trống. Hãy ra bến câu ngay!*'
    : fishList.map((row) => {
        const fish = FISH_MAP[row.fish_id];
        const r = RARITIES[row.rarity];
        const tags = [row.locked ? ' 🔒' : '', row.is_giant ? ' 👑' : ''].join('');
        return `\`#${row.id}\` ${r.emoji} **${fish?.name || row.fish_id}**${tags} — **${row.weight}kg** · \`${formatCoins(row.price)} xu\``;
      }).join('\n');

  return new EmbedBuilder()
    .setColor(THEME.ocean)
    .setTitle(`🎒 Giỏ Cá · ${username}`)
    .setDescription(body)
    .setFooter({ text: `Trang ${page}/${totalPages}  •  Giỏ ${totalBagCount}/${user.bag_capacity} con  •  Chọn cá bên dưới để Khóa / Mở khóa` });
}

export function buildShopEmbed({ username, user, category = 'rod', ownedSet = new Set() }) {
  const gearTag = (id) => {
    if (user[`equipped_${category}`] === id) return ' · ⭐ **Đang dùng**';
    if (ownedSet.has(id)) return ' · ✅ *Đã sở hữu*';
    return '';
  };

  let listText = '';
  if (category === 'rod') {
    listText = RODS.filter((r) => r.price > 0).map((r) => `${r.emoji} **${r.name}** — \`${formatCoins(r.price)} xu\`${gearTag(r.id)}\n└ *${r.description}*`).join('\n\n');
  } else if (category === 'line') {
    listText = LINES.filter((l) => l.price > 0).map((l) => `${l.emoji} **${l.name}** — \`${formatCoins(l.price)} xu\`${gearTag(l.id)}\n└ *${l.description}*`).join('\n\n');
  } else if (category === 'hook') {
    listText = HOOKS.filter((h) => h.price > 0).map((h) => `${h.emoji} **${h.name}** — \`${formatCoins(h.price)} xu\`${gearTag(h.id)}\n└ *${h.description}*`).join('\n\n');
  } else if (category === 'bait') {
    listText = BAITS.filter((b) => b.price > 0).map((b) => `${b.emoji} **${b.name}** — \`${formatCoins(b.price)} xu/cái\` *(x20 = ${formatCoins(b.price * 20)} xu)*\n└ *${b.description}*`).join('\n\n');
  } else {
    const bagText = user.bag_capacity >= MAX_BAG_CAPACITY
      ? `🎒 **Giỏ cá** — Đã đạt tối đa (\`${MAX_BAG_CAPACITY} ô\`)`
      : `🎒 **Nâng cấp Giỏ cá (+50 → ${user.bag_capacity + 50} ô)** — \`${formatCoins(getBagUpgradeCost(user.bag_capacity))} xu\`\n└ *Mở rộng sức chứa tối đa lên ${MAX_BAG_CAPACITY} ô.*`;
    const aqText = user.aquarium_capacity >= MAX_AQUARIUM_CAPACITY
      ? `🐠 **Bể cá** — Đã đạt tối đa (\`${MAX_AQUARIUM_CAPACITY} ô\`)`
      : `🐠 **Nâng cấp Bể cá (+1 → ${user.aquarium_capacity + 1} ô)** — \`${formatCoins(getAquariumUpgradeCost(user.aquarium_capacity))} xu\`\n└ *Thêm chỗ nuôi cá sinh xu thụ động (tối đa ${MAX_AQUARIUM_CAPACITY} ô).*`;
    listText = `${bagText}\n\n${aqText}`;
  }

  const catLabel = SHOP_CATEGORY_LABELS[category] || 'Cần Câu';
  return new EmbedBuilder()
    .setColor(THEME.economy)
    .setTitle(`🏪 Cửa Hàng · ${catLabel}`)
    .setDescription(`💰 Số dư hiện tại: **${formatCoins(user.coins)} xu**\n\n${listText}`)
    .setFooter({ text: `${username}  •  Chọn danh mục hoặc món muốn mua bên dưới` });
}

export function buildAquariumEmbed({ username, summary, user }) {
  const list = summary.fishList.length === 0
    ? '*Bể cá chưa có cá nào. Chọn cá giá cao bên dưới để thả vào!*'
    : summary.fishList.map((row) => {
        const fish = FISH_MAP[row.fish_id];
        const r = RARITIES[row.rarity];
        return `\`#${row.id}\` ${r.emoji} **${fish?.name || row.fish_id}** (${row.weight}kg) — \`+${formatCoins(getCoinsPerHour(row))} xu/giờ\``;
      }).join('\n');

  return new EmbedBuilder()
    .setColor(THEME.aquarium)
    .setTitle(`🐠 Bể Cá · ${username}`)
    .setDescription(list)
    .addFields(
      { name: '⚡ Sản lượng', value: `**+${formatCoins(summary.ratePerHour)} xu/giờ**`, inline: true },
      { name: '💰 Chờ thu hoạch', value: `**${formatCoins(summary.totalClaimable)} xu**`, inline: true },
      { name: '📦 Sức chứa', value: `**${summary.fishList.length}/${user.aquarium_capacity} ô**`, inline: true }
    )
    .setFooter({ text: `${username}  •  Tích lũy tối đa 24 giờ khi không vào game` });
}

export function buildChestEmbed({ username, counts }) {
  const lines = CHESTS.map((c) => `${c.emoji} **${c.name}** — \`${counts[c.id] || 0} rương\`\n└ *${formatCoins(c.minCoins)}–${formatCoins(c.maxCoins)} xu + Mồi + Nguyên liệu*`);
  return new EmbedBuilder()
    .setColor(THEME.chest)
    .setTitle(`📦 Kho Rương · ${username}`)
    .setDescription(lines.join('\n\n'))
    .setFooter({ text: `${username}  •  Vớt rương khi câu cá hoặc đánh Boss Server` });
}

export function buildCraftEmbed({ username, user, itemMap, activeBuffs }) {
  const matLine = MATERIALS.map((m) => `${m.emoji} ${m.name}: **${itemMap.get(m.id) || 0}**`).join('  •  ');
  const recipeLines = RECIPES.map((r, i) => {
    const ings = r.ingredients.map((g) => `${ITEM_MAP[g.itemId].emoji}${g.quantity}`).join(' + ');
    const coinText = r.coinCost > 0 ? ` + \`${formatCoins(r.coinCost)} xu\`` : '';
    return `**${i + 1}. ${r.emoji} ${r.name}**\n└ Cần: ${ings}${coinText} — *${r.description}*`;
  }).join('\n\n');

  const buffText = activeBuffs.length > 0
    ? `\n🧪 **Buff đang bật:** ${activeBuffs.map((b) => (b.buff_id === 'buff_luck' ? '🍀 Bùa May Mắn' : '⚡ Lọ Tăng Tốc')).join('  •  ')}`
    : '';

  return new EmbedBuilder()
    .setColor(THEME.craft)
    .setTitle(`🛠️ Bàn Chế Tạo · ${username}`)
    .setDescription(`💰 Số dư: **${formatCoins(user.coins)} xu**\n${matLine}${buffText}\n\n${recipeLines}`)
    .setFooter({ text: `${username}  •  Bấm nút công thức bên dưới để chế tạo ngay` });
}

export function buildQuestEmbed({ username, user, quests }) {
  const qLines = quests.map((q) => {
    const label = QUEST_LABELS[q.quest_type] || q.quest_type;
    const bar = renderProgressBar(q.progress, q.target, 8);
    const status = q.claimed ? '✅ Đã nhận' : q.progress >= q.target ? '🎁 Sẵn sàng!' : `${q.progress}/${q.target}`;
    return `• **${label}** — \`${bar}\` **${status}**\n└ Thưởng: **${formatCoins(q.reward_coins)} xu** + **${q.reward_xp} XP**`;
  });

  return new EmbedBuilder()
    .setColor(THEME.success)
    .setTitle(`📜 Nhiệm Vụ & Điểm Danh · ${username}`)
    .setDescription([`📅 Chuỗi điểm danh: **${user.daily_streak} ngày**`, ...qLines].join('\n\n'))
    .setFooter({ text: `${username}  •  Làm mới vào 00:00 mỗi ngày (giờ VN)` });
}

export function buildProfileEmbed({ username, user, dexCount, totalFishCount, aquariumSummary, title, weatherState = null, xpNeeded = null }) {
  const zone = ZONE_MAP[user.current_zone];
  const rod = ITEM_MAP[user.equipped_rod] || ITEM_MAP.rod_bamboo;
  const bait = ITEM_MAP[user.equipped_bait] || ITEM_MAP.bait_basic;
  const titleLine = title ? `${title.emoji} **${title.name}**` : '*Chưa gắn danh hiệu*';
  const heaviestFish = user.heaviest_catch_fish_id ? FISH_MAP[user.heaviest_catch_fish_id] : null;
  const heaviestText = heaviestFish ? `${heaviestFish.name} (${user.heaviest_catch_kg} kg)` : 'Chưa có';

  const descParts = [`🏷️ ${titleLine}`];
  if (weatherState) {
    const ghText = weatherState.isGoldenHour ? '  •  ✨ **Đang Giờ Vàng!**' : '';
    descParts.push(`${weatherState.weather.emoji} **${weatherState.weather.name}** (${weatherState.weather.description})${ghText}`);
  }

  const levelValue = xpNeeded
    ? `Cấp **${user.level}**\n\`${renderProgressBar(user.xp, xpNeeded, 10)}\` ${user.xp}/${xpNeeded} XP`
    : `Cấp **${user.level}** (${user.xp} XP)`;

  return new EmbedBuilder()
    .setColor(THEME.hub)
    .setTitle(`🪪 Hồ Sơ · ${username}`)
    .setDescription(descParts.join('\n'))
    .addFields(
      { name: '💰 Tài sản', value: `**${formatCoins(user.coins)} xu**`, inline: true },
      { name: '⭐ Cấp độ', value: levelValue, inline: true },
      { name: '📍 Khu vực', value: `${zone.emoji} ${zone.name}`, inline: true },
      { name: '🎣 Trang bị', value: `${rod.emoji} ${rod.name}\n${bait.emoji} ${bait.name}`, inline: true },
      { name: '🐠 Bể cá', value: `**${aquariumSummary.fishList.length}/${user.aquarium_capacity} ô**\n(+${formatCoins(aquariumSummary.ratePerHour)} xu/h)`, inline: true },
      { name: '📖 Bách khoa', value: `**${dexCount}/${totalFishCount}** loài`, inline: true }
    )
    .setThumbnail(getAssetUrl(ASSET_NAMES.IDLE_PNG))
    .setFooter({ text: `🐟 Đã câu: ${formatCoins(user.total_caught)}  •  ⚔️ Hạ Boss: ${user.boss_kills}  •  🏆 Nặng nhất: ${heaviestText}` });
}

export function buildZoneWeatherEmbed({ user, weatherState, nowMs = Date.now() }) {
  const current = ZONE_MAP[user.current_zone];
  const left = formatRemaining(Math.max(0, weatherState.nextChangeAt - nowMs));
  const lines = [
    'Chọn khu vực câu mới bên dưới hoặc theo dõi thời tiết biển trời hiện tại.'
  ];
  if (weatherState.isGoldenHour) {
    lines.push(`✨ **Giờ Vàng đang diễn ra:** x2 May Mắn & +25% giá bán *(còn ${formatRemaining(weatherState.goldenHourUntil - nowMs)})*`);
  }

  return new EmbedBuilder()
    .setColor(THEME.ocean)
    .setTitle('🗺️ Khu Vực & Thời Tiết')
    .setDescription(lines.join('\n\n'))
    .addFields(
      { name: '📍 Khu vực hiện tại', value: `${current.emoji} **${current.name}**\n*${current.description}*`, inline: false },
      { name: '🌤️ Thời tiết', value: `${weatherState.weather.emoji} **${weatherState.weather.name}**\n${weatherState.weather.description}`, inline: true },
      { name: '⏳ Đổi thời tiết sau', value: `**${left}**`, inline: true }
    )
    .setFooter({ text: 'Thời tiết xoay vòng mỗi 45 phút  •  Đêm Trăng Máu mở khóa cá Thần Thoại' });
}

export function buildLeaderboardEmbed({ metric, rows }) {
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

  return new EmbedBuilder()
    .setColor(THEME.economy)
    .setTitle(`🏆 Bảng Xếp Hạng · ${titles[metric] || titles.coins}`)
    .setDescription(body)
    .setFooter({ text: 'Top 10 dẫn đầu  •  Bấm các nút bên dưới để đổi hạng mục' });
}

export function buildDexEmbed({ username, zone, zoneFish, dexMap, serverRecords }) {
  const unlockedCount = zoneFish.filter((f) => dexMap.has(f.id)).length;
  const bar = renderProgressBar(unlockedCount, zoneFish.length, 12);
  const lines = zoneFish.map((f) => {
    const r = RARITIES[f.rarity];
    const entry = dexMap.get(f.id);
    if (!entry) return `${r.emoji} **???** *(${r.name})*`;
    const srv = serverRecords.get(f.id);
    const srvText = srv ? ` • Kỷ lục server: ${srv.max_weight}kg` : '';
    return `${r.emoji} ${f.emoji} **${f.name}** — ${entry.count} con *(Max: ${entry.max_weight}kg${srvText})*`;
  });

  return new EmbedBuilder()
    .setColor(THEME.success)
    .setTitle(`📖 Bách Khoa · ${zone.emoji} ${zone.name}`)
    .setDescription(`Tiến độ khu vực: \`${bar}\` **${unlockedCount}/${zoneFish.length}** loài\n\n${lines.join('\n')}`)
    .setFooter({ text: `${username}  •  Chọn khu vực khác ở menu bên dưới` });
}

export function buildEquipEmbed({ rod, line, hook, bait }) {
  return new EmbedBuilder()
    .setColor(THEME.hub)
    .setTitle('🧰 Trang Bị Hiện Tại')
    .addFields(
      { name: '🎣 Cần câu', value: `${rod.emoji} **${rod.name}**\n*${rod.description}*`, inline: true },
      { name: '🧵 Dây câu', value: `${line.emoji} **${line.name}**\n*${line.description}*`, inline: true },
      { name: '🪝 Lưỡi câu', value: `${hook.emoji} **${hook.name}**\n*${hook.description}*`, inline: true },
      { name: '🪱 Mồi câu', value: `${bait.emoji} **${bait.name}**\n*${bait.description}*`, inline: true }
    )
    .setFooter({ text: 'Chọn món đã sở hữu ở các menu bên dưới để đổi ngay' });
}

export function buildTitleEmbed({ ownedCount, totalCount, currentTitle }) {
  const bar = renderProgressBar(ownedCount, totalCount, 12);
  const activeText = currentTitle ? `${currentTitle.emoji} **${currentTitle.name}**` : '*Chưa gắn danh hiệu*';
  const desc = ownedCount === 0
    ? `Danh hiệu đang gắn: ${activeText}\nTiến độ: \`${bar}\` **0/${totalCount}** danh hiệu\n\n*Bạn chưa mở khóa danh hiệu nào. Hãy đi câu để mở khóa nhé!*`
    : `Danh hiệu đang gắn: ${activeText}\nTiến độ: \`${bar}\` **${ownedCount}/${totalCount}** danh hiệu`;

  return new EmbedBuilder()
    .setColor(THEME.craft)
    .setTitle('🏅 Danh Hiệu')
    .setDescription(desc)
    .setFooter({ text: 'Danh hiệu sẽ hiển thị nổi bật trên Hồ Sơ Cần Thủ của bạn' });
}

export function buildSellPromptEmbed({ user, estimate = null }) {
  const lines = [
    'Cá đã **🔒 Khóa** hoặc đang trong **🐠 Bể cá** sẽ luôn được giữ lại an toàn.'
  ];
  if (estimate) {
    lines.push(`📦 Cá hợp lệ: **${estimate.count} con**  •  💰 Ước tính bán hết: **${formatCoins(estimate.estimatedCoins)} xu** *(hệ số x${estimate.multiplier})*`);
  }
  lines.push('Chọn cách bán bên dưới hoặc gõ `.ban all`:');

  return new EmbedBuilder()
    .setColor(THEME.success)
    .setTitle('💰 Bán Cá Trong Giỏ')
    .setDescription(lines.join('\n\n'))
    .setFooter({ text: `Số dư hiện tại: ${formatCoins(user.coins)} xu` });
}

export function buildStatusEmbed({ uptimeMs, memoryMb, guildCount, userCount, fishCount, weatherState, activeBoss, lastBackupDate }) {
  const totalSec = Math.max(0, Math.floor(uptimeMs / 1000));
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const uptimeText = `${h}g ${m}p ${s}s`;
  const bossText = activeBoss ? `${activeBoss.boss.emoji} ${activeBoss.boss.name} (${formatCoins(activeBoss.hp)} HP)` : 'Không có';
  const ghText = weatherState.isGoldenHour ? 'Đang bật ✨' : 'Chưa bật';

  return new EmbedBuilder()
    .setColor(THEME.ocean)
    .setTitle('🩺 Trạng Thái Bot Câu Cá')
    .addFields(
      { name: '⏱️ Hoạt động', value: `**${uptimeText}**`, inline: true },
      { name: '🧠 RAM sử dụng', value: `**${memoryMb} MB**`, inline: true },
      { name: '🌐 Số server', value: `**${guildCount}**`, inline: true },
      { name: '👥 Người chơi', value: `**${formatCoins(userCount)}**`, inline: true },
      { name: '🐟 Tổng cá đã lưu', value: `**${formatCoins(fishCount)}**`, inline: true },
      { name: '💾 Sao lưu cuối', value: `**${lastBackupDate || 'Chưa có'}**`, inline: true },
      { name: '🌤️ Thời tiết', value: `${weatherState.weather.emoji} ${weatherState.weather.name}`, inline: true },
      { name: '✨ Giờ Vàng', value: ghText, inline: true },
      { name: '🚨 Boss server', value: bossText, inline: true }
    )
    .setFooter({ text: 'Dữ liệu chỉ hiển thị riêng cho quản trị viên' });
}

export function buildBossEmbed({ bossState, ended = false, defeated = false, payouts = [] }) {
  const { boss, hp, maxHp, expiresAt } = bossState;
  const bar = renderProgressBar(hp, maxHp, 16);

  if (!ended) {
    const secLeft = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
    return new EmbedBuilder()
      .setColor(THEME.danger)
      .setTitle(`🚨 Boss Server · ${boss.emoji} ${boss.name}`)
      .setDescription([
        boss.description,
        `❤️ **Máu Boss:** \`[${bar}]\` **${formatCoins(hp)}/${formatCoins(maxHp)} HP**`,
        `⏱️ Còn lại: **${formatRemaining(secLeft * 1000)}**  •  👥 Tham chiến: **${bossState.damageByUser.size}**`
      ].join('\n\n'))
      .setFooter({ text: 'Bấm nút bên dưới để hợp lực kéo Boss (4s hồi chiêu/người)!' });
  }

  const topLines = payouts.slice(0, 5).map((p) => {
    const chestTxt = p.chestId ? ` + ${ITEM_MAP[p.chestId].emoji} ${ITEM_MAP[p.chestId].name}` : '';
    return `#${p.rank} <@${p.userId}> — ${formatCoins(p.damage)} ST → **+${formatCoins(p.coins)} xu**${chestTxt}`;
  });

  return new EmbedBuilder()
    .setColor(defeated ? THEME.success : THEME.muted)
    .setTitle(defeated ? `🎉 Đã Hạ Gục · ${boss.emoji} ${boss.name}` : `💨 Boss Đã Trốn Thoát · ${boss.emoji} ${boss.name}`)
    .setDescription(topLines.length > 0 ? topLines.join('\n') : '*Không có ai tham chiến trong đợt này.*')
    .setFooter({ text: defeated ? 'Phần thưởng đã được gửi vào túi đồ của người tham chiến' : 'Người tham chiến vẫn nhận được xu an ủi' });
}

export function buildHelpEmbed() {
  return new EmbedBuilder()
    .setColor(THEME.ocean)
    .setTitle('📘 Danh Sách Lệnh Đầy Đủ — Bot Câu Cá')
    .addFields(
      {
        name: '🎛️ Lệnh Slash (/)',
        value: [
          '`/fish` — Mở bến câu tối giản (Quăng cần, Giỏ cá, Bán cá, Hồ sơ)',
          '`/hoso [nguoi_choi]` — Trung tâm hồ sơ của bạn (hoặc xem người khác)',
          '`/afk` — Mở bảng treo câu tự động (tối đa 8 giờ/phiên)',
          '`/pet` — Trung tâm Pet & Đấu Trường (Đội Pet, Đi Săn, Đấu PvE, Chế đồ)',
          '`/dau <nguoi_choi> [cuoc]` — Thách đấu Pet 1v1 PvP (cược tối đa 50,000 xu)'
        ].join('\n')
      },
      {
        name: '⚡ Lệnh gõ nhanh (dấu chấm `.`)',
        value: [
          '`.f` / `.cau` — Quăng cần câu cá nhanh',
          '`.afk` — Mở bảng treo câu AFK (tối đa 8 giờ)',
          '`.ban` / `.sell` `[all | thuong | kha | hiem | suthi | huyenthoai | thanthoai]` — Mở bảng bán hoặc bán nhanh theo bậc',
          '`.hoso` / `.profile` `[@người_chơi]` — Mở trung tâm Hồ sơ (Cửa hàng, Giỏ cá, Bể cá, Điểm danh, Nhiệm vụ, Rương, Chế tạo, Khu vực, Bách khoa, BXH...)',
          '`.pet` — Mở Trung tâm Pet & Đấu Trường',
          '`.san` — Chuẩn bị đi săn Thủy Thú tại khu vực hiện tại',
          '`.dau @người_chơi [xu]` — Thách đấu PvP 1v1 nhanh',
          '`.hd` / `.help` — Hiện danh sách lệnh này'
        ].join('\n')
      },
      {
        name: '🛠️ Quản Trị Server (`/admin`)',
        value: [
          '`/admin kenh-cau` — Khóa/mở danh sách kênh được phép câu',
          '`/admin kenh-sukien` — Đặt kênh thông báo Boss & Giờ Vàng',
          '`/admin goi-boss` — Triệu hồi Boss Server',
          '`/admin gio-vang` — Bật Giờ Vàng thủ công (5–120 phút)',
          '`/admin trang-thai` — Xem uptime, RAM, thống kê & sao lưu',
          '`/admin thuong` *(Chủ bot)* — Cộng/trừ xu người chơi',
          '`/admin backup` *(Chủ bot)* — Tạo & tải file sao lưu SQLite `.db.gz`'
        ].join('\n')
      }
    )
    .setFooter({ text: 'Mẹo: Bấm nút trên /fish, /afk hoặc /hoso để thao tác nhanh tại chỗ' });
}
