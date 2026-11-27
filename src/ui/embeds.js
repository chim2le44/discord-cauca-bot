import { EmbedBuilder } from 'discord.js';
import { FISH_LIST, FISH_MAP, RARITIES } from '../data/fish.js';
import { BAITS, CHESTS, HOOKS, ITEM_MAP, LINES, MATERIALS, RODS } from '../data/items.js';
import { RECIPES } from '../data/recipes.js';
import { TITLE_MAP } from '../data/titles.js';
import { ZONE_MAP } from '../data/zones.js';
import { getCoinsPerHour } from '../game/aquarium.js';
import { getAquariumUpgradeCost, getBagUpgradeCost, MAX_AQUARIUM_CAPACITY, MAX_BAG_CAPACITY } from '../game/economy.js';
import { QUEST_LABELS } from '../game/quests.js';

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

export function buildFishDashboardEmbed({ username, user, bagCount, baitQty, weatherState, xpNeeded, activeBuffs = [] }) {
  const zone = ZONE_MAP[user.current_zone];
  const rod = ITEM_MAP[user.equipped_rod] || ITEM_MAP.rod_bamboo;
  const line = ITEM_MAP[user.equipped_line] || ITEM_MAP.line_basic;
  const hook = ITEM_MAP[user.equipped_hook] || ITEM_MAP.hook_iron;
  const bait = ITEM_MAP[user.equipped_bait] || ITEM_MAP.bait_basic;
  const baitText = bait.isInfinite ? `${bait.emoji} ${bait.name} (∞)` : `${bait.emoji} ${bait.name} (x${baitQty})`;

  const lines = [
    `📍 **Khu vực:** ${zone.emoji} ${zone.name}  •  ${weatherState.weather.emoji} **${weatherState.weather.name}** (${weatherState.weather.description})`
  ];
  if (weatherState.isGoldenHour) {
    lines.push(`✨ **Sự kiện:** Giờ Vàng x2 May Mắn & +25% giá bán (còn ${formatRemaining(weatherState.goldenHourUntil - Date.now())})`);
  }
  if (activeBuffs.length > 0) {
    const buffText = activeBuffs
      .map((b) => (b.buff_id === 'buff_luck' ? '🍀 Bùa May Mắn' : '⚡ Lọ Tăng Tốc') + ` (${formatRemaining(b.expires_at - Date.now())})`)
      .join(' • ');
    lines.push(`🧪 **Buff:** ${buffText}`);
  }
  lines.push(
    `${rod.emoji} **Cần:** ${rod.name} (Lv.${rod.tier})  •  **Mồi:** ${baitText}`,
    `${line.emoji} **Phụ kiện:** ${line.name} • ${hook.name}`,
    `💰 **${formatCoins(user.coins)} xu**  •  ⭐ **Cấp ${user.level}** (${user.xp}/${xpNeeded} XP)  •  🎒 **${bagCount}/${user.bag_capacity}**`
  );

  return new EmbedBuilder()
    .setColor(0x1abc9c)
    .setTitle(`🎣 BẢNG CÂU CÁ — ${username}`)
    .setDescription(lines.join('\n'))
    .setFooter({ text: 'Dùng nút bên dưới hoặc gõ .f để câu nhanh!' });
}

export function buildCatchResultEmbed({ username, outcome, baitUsed, newlyUnlockedTitles = [] }) {
  if (!outcome.caught) {
    const lines = [
      `Con **${outcome.fish.emoji} ${outcome.fish.name}** quá khỏe và đã giật đứt dây!`,
      `✨ Nhận an ủi: **+${outcome.xpGained} XP** và **+1 🪵 Gỗ Trôi Cổ**.`
    ];
    if (outcome.leveledUp) lines.push(`🎉 **Lên cấp ${outcome.newLevel}!** (+${formatCoins(outcome.levelUpCoins)} xu)`);
    return new EmbedBuilder()
      .setColor(0x95a5a6)
      .setTitle(`💨 Hụt mất rồi — ${username}`)
      .setDescription(lines.join('\n'));
  }

  const rarity = RARITIES[outcome.fish.rarity];
  const row = outcome.fishRow;
  const giantTag = row.is_giant ? ' 👑 **KHỔNG LỒ!**' : '';
  const lockTag = row.locked ? ' 🔒 *(Đã tự động khóa)*' : '';
  const lines = [
    `🎣 **${outcome.fish.emoji} ${outcome.fish.name}**${giantTag}${lockTag}`,
    `🏷️ Độ hiếm: ${rarity.emoji} **${rarity.name}**`,
    `⚖️ Cân nặng: **${row.weight} kg**  •  💰 Giá gốc: **${formatCoins(row.price)} xu**`,
    `✨ Kinh nghiệm: **+${outcome.xpGained} XP**${baitUsed && !baitUsed.isInfinite ? `  •  🪱 Dùng 1 ${baitUsed.name}` : ''}`
  ];
  if (outcome.isPersonalRecord) lines.push('🏆 **Kỷ lục cân nặng cá nhân mới!**');
  if (outcome.leveledUp) lines.push(`🎉 **Lên cấp ${outcome.newLevel}!** (+${formatCoins(outcome.levelUpCoins)} xu)`);
  if (outcome.chestDropped) {
    const chest = ITEM_MAP[outcome.chestDropped];
    lines.push(`🎁 **May mắn vớt thêm:** ${chest.emoji} **${chest.name}**! (Dùng \`.ruong\` để mở)`);
  }
  if (newlyUnlockedTitles.length > 0) {
    lines.push(`🏅 **Mở khóa danh hiệu:** ${newlyUnlockedTitles.map((t) => `${t.emoji} ${t.name}`).join(', ')}`);
  }

  return new EmbedBuilder()
    .setColor(rarity.color)
    .setTitle(`🐟 ${username} câu được cá!`)
    .setDescription(lines.join('\n'));
}

export function buildMinigameEmbed({ username, session, fish }) {
  const rarity = RARITIES[fish.rarity];
  const dirIcons = { left: '⬅️', up: '⬆️', right: '➡️' };
  const nextDir = session.sequence[session.stepIndex];
  const seqView = session.sequence
    .map((d, idx) => (idx < session.stepIndex ? '✅' : idx === session.stepIndex ? `👉 **${dirIcons[d]}**` : '⬜'))
    .join(' ');
  const secLeft = Math.max(1, Math.ceil((session.expiresAt - Date.now()) / 1000));

  return new EmbedBuilder()
    .setColor(rarity.color)
    .setTitle(`⚡ CÁ QUÝ CẮN CÂU! — ${username}`)
    .setDescription([
      `Phát hiện bóng cá ${rarity.emoji} **${rarity.name}** đang vùng vẫy dữ dội!`,
      `Bấm đúng nút **${dirIcons[nextDir]}** theo chỉ dẫn:`,
      `\n${seqView}\n`,
      `⏱️ Còn khoảng **${secLeft}s**  •  ❌ Lỗi: **${session.mistakes}/${session.maxMistakes + 1}**`
    ].join('\n'));
}

export function buildBagEmbed({ username, user, fishList, totalBagCount, page, totalPages }) {
  const body = fishList.length === 0
    ? '*Túi cá đang trống. Hãy quăng cần câu ngay!*'
    : fishList.map((row) => {
        const fish = FISH_MAP[row.fish_id];
        const r = RARITIES[row.rarity];
        const tags = [row.locked ? '🔒' : '', row.is_giant ? '👑' : ''].filter(Boolean).join('');
        return `\`#${row.id}\` ${r.emoji} **${fish?.name || row.fish_id}** ${tags} — **${row.weight}kg** (${formatCoins(row.price)} xu)`;
      }).join('\n');

  return new EmbedBuilder()
    .setColor(0x3498db)
    .setTitle(`🎒 Túi cá của ${username} (${totalBagCount}/${user.bag_capacity})`)
    .setDescription(body)
    .setFooter({ text: `Trang ${page}/${totalPages} • Chọn cá bên dưới để Khóa/Mở khóa` });
}

export function buildShopEmbed({ username, user, category = 'rod' }) {
  let listText = '';
  if (category === 'rod') {
    listText = RODS.filter((r) => r.price > 0).map((r) => `${r.emoji} **${r.name}** — ${formatCoins(r.price)} xu\n└ ${r.description}`).join('\n');
  } else if (category === 'line') {
    listText = LINES.filter((l) => l.price > 0).map((l) => `${l.emoji} **${l.name}** — ${formatCoins(l.price)} xu\n└ ${l.description}`).join('\n');
  } else if (category === 'hook') {
    listText = HOOKS.filter((h) => h.price > 0).map((h) => `${h.emoji} **${h.name}** — ${formatCoins(h.price)} xu\n└ ${h.description}`).join('\n');
  } else if (category === 'bait') {
    listText = BAITS.filter((b) => b.price > 0).map((b) => `${b.emoji} **${b.name}** — ${formatCoins(b.price)} xu/cái (x10 = ${formatCoins(b.price * 10)} xu)\n└ ${b.description}`).join('\n');
  } else {
    const bagText = user.bag_capacity >= MAX_BAG_CAPACITY
      ? '🎒 Túi đồ: **Đã tối đa (500 ô)**'
      : `🎒 Nâng cấp Túi đồ (+50 ô → ${user.bag_capacity + 50}): **${formatCoins(getBagUpgradeCost(user.bag_capacity))} xu**`;
    const aqText = user.aquarium_capacity >= MAX_AQUARIUM_CAPACITY
      ? '🐠 Bể cá: **Đã tối đa (10 ô)**'
      : `🐠 Nâng cấp Bể cá (+1 ô → ${user.aquarium_capacity + 1}): **${formatCoins(getAquariumUpgradeCost(user.aquarium_capacity))} xu**`;
    listText = `${bagText}\n${aqText}`;
  }

  return new EmbedBuilder()
    .setColor(0xf39c12)
    .setTitle(`🏪 Cửa Hàng Cần Thủ — ${username}`)
    .setDescription(`💰 Số dư hiện tại: **${formatCoins(user.coins)} xu**\n\n${listText}`);
}

export function buildAquariumEmbed({ username, summary, user }) {
  const list = summary.fishList.length === 0
    ? '*Bể cá chưa có cá nào. Chọn cá từ menu bên dưới để thả vào!*'
    : summary.fishList.map((row) => {
        const fish = FISH_MAP[row.fish_id];
        const r = RARITIES[row.rarity];
        return `\`#${row.id}\` ${r.emoji} **${fish?.name || row.fish_id}** (${row.weight}kg) — **+${formatCoins(getCoinsPerHour(row))} xu/giờ**`;
      }).join('\n');

  return new EmbedBuilder()
    .setColor(0x00bcd4)
    .setTitle(`🐠 Bể Cá của ${username} (${summary.fishList.length}/${user.aquarium_capacity} ô)`)
    .setDescription([
      list,
      '',
      `⚡ Sản lượng: **+${formatCoins(summary.ratePerHour)} xu/giờ** *(tích tối đa 24h)*`,
      `💰 Xu có thể thu hoạch: **${formatCoins(summary.totalClaimable)} xu**`
    ].join('\n'));
}

export function buildChestEmbed({ username, counts }) {
  const lines = CHESTS.map((c) => `${c.emoji} **${c.name}:** \`${counts[c.id] || 0}\` rương (${formatCoins(c.minCoins)}–${formatCoins(c.maxCoins)} xu + Mồi + Nguyên liệu)`);
  return new EmbedBuilder()
    .setColor(0xe67e22)
    .setTitle(`📦 Kho Rương Kho Báu — ${username}`)
    .setDescription(lines.join('\n'));
}

export function buildCraftEmbed({ username, user, itemMap, activeBuffs }) {
  const matLine = MATERIALS.map((m) => `${m.emoji} ${m.name}: **${itemMap.get(m.id) || 0}**`).join('  •  ');
  const recipeLines = RECIPES.map((r, i) => {
    const ings = r.ingredients.map((g) => `${ITEM_MAP[g.itemId].emoji}${g.quantity}`).join(' + ');
    const coinText = r.coinCost > 0 ? ` + ${formatCoins(r.coinCost)} xu` : '';
    return `**${i + 1}. ${r.emoji} ${r.name}**\n└ Cần: ${ings}${coinText} — *${r.description}*`;
  }).join('\n');

  const buffText = activeBuffs.length > 0
    ? `\n🧪 Buff đang bật: ${activeBuffs.map((b) => (b.buff_id === 'buff_luck' ? '🍀 Bùa May Mắn' : '⚡ Lọ Tăng Tốc')).join(', ')}`
    : '';

  return new EmbedBuilder()
    .setColor(0x9b59b6)
    .setTitle(`🛠️ Bàn Chế Tạo — ${username}`)
    .setDescription(`💰 Xu: **${formatCoins(user.coins)}**\n${matLine}${buffText}\n\n${recipeLines}`);
}

export function buildQuestEmbed({ username, user, quests }) {
  const qLines = quests.map((q) => {
    const label = QUEST_LABELS[q.quest_type] || q.quest_type;
    const status = q.claimed ? '✅ Đã nhận' : q.progress >= q.target ? '🎁 Sẵn sàng nhận!' : `${q.progress}/${q.target}`;
    return `• **${label}** — \`${status}\` (${formatCoins(q.reward_coins)} xu + ${q.reward_xp} XP)`;
  });

  return new EmbedBuilder()
    .setColor(0x2ecc71)
    .setTitle(`📜 Nhiệm Vụ & Điểm Danh — ${username}`)
    .setDescription([
      `📅 Chuỗi điểm danh: **${user.daily_streak} ngày**`,
      '',
      ...qLines
    ].join('\n'));
}

export function buildProfileEmbed({ username, user, dexCount, totalFishCount, aquariumSummary, title }) {
  const zone = ZONE_MAP[user.current_zone];
  const rod = ITEM_MAP[user.equipped_rod] || ITEM_MAP.rod_bamboo;
  const titleLine = title ? `${title.emoji} **${title.name}**` : '*Chưa gắn danh hiệu*';
  const heaviestFish = user.heaviest_catch_fish_id ? FISH_MAP[user.heaviest_catch_fish_id] : null;
  const heaviestText = heaviestFish ? `${heaviestFish.emoji} ${heaviestFish.name} (${user.heaviest_catch_kg} kg)` : 'Chưa có';

  return new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle(`🪪 Hồ Sơ Cần Thủ — ${username}`)
    .setDescription([
      `🏷️ Danh hiệu: ${titleLine}`,
      `⭐ Cấp độ: **${user.level}** (${user.xp} XP)  •  💰 Xu: **${formatCoins(user.coins)}**`,
      `📍 Khu vực: ${zone.emoji} ${zone.name}  •  ${rod.emoji} Cần: ${rod.name}`,
      `🐟 Tổng cá đã câu: **${formatCoins(user.total_caught)}**  •  ⚔️ Hạ Boss: **${user.boss_kills}**`,
      `📖 Bách khoa: **${dexCount}/${totalFishCount}** loài`,
      `🏆 Cá nặng nhất: **${heaviestText}**`,
      `🐠 Bể cá: **${aquariumSummary.fishList.length}/${user.aquarium_capacity} ô** (+${formatCoins(aquariumSummary.ratePerHour)} xu/giờ)`
    ].join('\n'));
}

export function buildLeaderboardEmbed({ metric, rows }) {
  const titles = {
    coins: '💰 Top Phú Ông (Xu hiện có)',
    level: '⭐ Top Cấp Độ Cần Thủ',
    total_caught: '🐟 Top Sát Cá (Tổng số cá)',
    heaviest_catch: '🏆 Top Cá Khổng Lồ (Nặng nhất)'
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
              : `${r.heaviest_catch_kg || 0} kg`;
        return `${medal} <@${r.user_id}> — **${val}**`;
      }).join('\n');

  return new EmbedBuilder()
    .setColor(0xf1c40f)
    .setTitle(`🏆 BẢNG XẾP HẠNG — ${titles[metric] || titles.coins}`)
    .setDescription(body);
}

export function buildDexEmbed({ username, zone, zoneFish, dexMap, serverRecords }) {
  const unlockedCount = zoneFish.filter((f) => dexMap.has(f.id)).length;
  const lines = zoneFish.map((f) => {
    const r = RARITIES[f.rarity];
    const entry = dexMap.get(f.id);
    if (!entry) return `${r.emoji} **???** *(${r.name})*`;
    const srv = serverRecords.get(f.id);
    const srvText = srv ? ` • Kỷ lục server: ${srv.max_weight}kg` : '';
    return `${r.emoji} ${f.emoji} **${f.name}** — ${entry.count} con (Max: ${entry.max_weight}kg${srvText})`;
  });

  return new EmbedBuilder()
    .setColor(0x1f8b4c)
    .setTitle(`📖 Bách Khoa: ${zone.emoji} ${zone.name} (${unlockedCount}/${zoneFish.length}) — ${username}`)
    .setDescription(lines.join('\n'));
}

export function buildWeatherEmbed({ weatherState, nowMs = Date.now() }) {
  const left = formatRemaining(Math.max(0, weatherState.nextChangeAt - nowMs));
  const lines = [
    `${weatherState.weather.emoji} **Thời tiết hiện tại:** ${weatherState.weather.name}`,
    `✨ **Hiệu ứng:** ${weatherState.weather.description}`,
    `⏳ **Đổi thời tiết sau:** ${left}`
  ];
  if (weatherState.isGoldenHour) {
    lines.push(`🌟 **Giờ Vàng đang diễn ra:** x2 May Mắn & +25% giá bán (còn ${formatRemaining(weatherState.goldenHourUntil - nowMs)})`);
  }
  return new EmbedBuilder()
    .setColor(0x3498db)
    .setTitle('🌤️ Dự Báo Thời Tiết Biển Trời')
    .setDescription(lines.join('\n'));
}

export function buildBossEmbed({ bossState, ended = false, defeated = false, payouts = [] }) {
  const { boss, hp, maxHp, expiresAt } = bossState;
  const bar = renderProgressBar(hp, maxHp, 16);

  if (!ended) {
    const secLeft = Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000));
    return new EmbedBuilder()
      .setColor(0xe74c3c)
      .setTitle(`🚨 BOSS SERVER XUẤT HIỆN: ${boss.emoji} ${boss.name}!`)
      .setDescription([
        boss.description,
        '',
        `❤️ **Máu Boss:** \`[${bar}]\` **${formatCoins(hp)}/${formatCoins(maxHp)} HP**`,
        `⏱️ Thời gian còn lại: **${formatRemaining(secLeft * 1000)}**`,
        `👥 Số người tham chiến: **${bossState.damageByUser.size}**`
      ].join('\n'))
      .setFooter({ text: 'Bấm nút bên dưới để hợp lực kéo Boss (4s hồi chiêu/người)!' });
  }

  const topLines = payouts.slice(0, 5).map((p) => {
    const chestTxt = p.chestId ? ` + ${ITEM_MAP[p.chestId].emoji} ${ITEM_MAP[p.chestId].name}` : '';
    return `#${p.rank} <@${p.userId}> — ${formatCoins(p.damage)} ST → **+${formatCoins(p.coins)} xu**${chestTxt}`;
  });

  return new EmbedBuilder()
    .setColor(defeated ? 0x2ecc71 : 0x95a5a6)
    .setTitle(defeated ? `🎉 ĐÃ HẠ GỤC ${boss.emoji} ${boss.name}!` : `💨 ${boss.emoji} ${boss.name} ĐÃ TRỐN THOÁT!`)
    .setDescription(topLines.length > 0 ? topLines.join('\n') : '*Không có ai tham chiến trong đợt này.*');
}

export function buildHelpEmbed() {
  return new EmbedBuilder()
    .setColor(0x1abc9c)
    .setTitle('📘 Hướng Dẫn Bot Câu Cá')
    .setDescription([
      '**⚡ Lệnh gõ nhanh (dấu chấm `.`):**',
      '`.f` (`.cau`) — Quăng cần câu cá',
      '`.ban` — Mở bảng bán cá (`.ban all` / `.ban thuong`)',
      '`.tui` — Xem túi cá & khóa cá quý',
      '`.shop` — Mua cần, phụ kiện, mồi & nâng cấp',
      '`.daily` — Điểm danh nhận xu & quà mỗi ngày',
      '`.nv` — Xem & nhận thưởng 3 nhiệm vụ ngày',
      '`.beca` — Quản lý Bể cá sinh xu thụ động',
      '`.ruong` — Mở Rương Kho Báu',
      '`.chetao` — Chế tạo mồi xịn, bùa & lọ tăng tốc',
      '`.khu` — Đổi / mở khóa khu vực mới',
      '`.top` — Bảng xếp hạng • `.tu` — Bách khoa cá • `.hoso` — Hồ sơ',
      '',
      '**🎛️ Lệnh Slash (`/`):**',
      '`/fish` — Mở bảng điều khiển câu cá có sẵn nút bấm',
      '`/trangbi` — Đổi cần, dây, lưỡi, mồi đang có',
      '`/danhhieu` — Gắn danh hiệu • `/thoitiet` — Xem thời tiết',
      '`/hoso`, `/bachkhoa` — Tra cứu chi tiết • `/admin` — Quản trị'
    ].join('\n'));
}
