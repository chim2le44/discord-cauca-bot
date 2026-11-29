import { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } from 'discord.js';
import { FISH_MAP, RARITIES } from '../data/fish.js';
import { BAITS, CHESTS, HOOKS, LINES, RODS } from '../data/items.js';
import { RECIPES } from '../data/recipes.js';
import { TITLE_MAP } from '../data/titles.js';
import { ZONES } from '../data/zones.js';
import { BAG_FILTERS, BAG_SORTS, resolveBagQueryParts } from '../db/repositories.js';
import { getAquariumUpgradeCost, getBagUpgradeCost, MAX_AQUARIUM_CAPACITY, MAX_BAG_CAPACITY } from '../game/economy.js';
import { DIRECTIONS } from '../game/minigame.js';
import { formatCoins } from './theme.js';

function backToHubButton(ownerId, label = 'Hồ sơ') {
  return new ButtonBuilder()
    .setCustomId(`hub:home:${ownerId}`)
    .setLabel(label)
    .setEmoji('👤')
    .setStyle(ButtonStyle.Secondary);
}

export function buildDashboardComponents(ownerId) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`fish:cast:${ownerId}`).setLabel('Quăng cần').setEmoji('🎣').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`fish:bag:${ownerId}`).setLabel('Giỏ cá').setEmoji('🎒').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`fish:sellmenu:${ownerId}`).setLabel('Bán cá').setEmoji('💰').setStyle(ButtonStyle.Success),
      backToHubButton(ownerId, 'Hồ sơ')
    )
  ];
}

export function buildProfileHubComponents(ownerId, { pendingQuests = 0 } = {}) {
  const questLabel = pendingQuests > 0 ? 'Nhiệm vụ ●' : 'Nhiệm vụ';
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`fish:home:${ownerId}`).setLabel('Đi câu').setEmoji('🎣').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`pet:home:${ownerId}`).setLabel('Pet').setEmoji('🐾').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`afk:home:${ownerId}`).setLabel('Treo AFK').setEmoji('🌙').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`hub:quest:${ownerId}`).setLabel(questLabel).setStyle(ButtonStyle.Secondary).setEmoji('📜')
  );
  const row2 = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`hub:more:${ownerId}`)
      .setPlaceholder('📂 Mở thêm tính năng...')
      .addOptions([
        { label: 'Khu vực & Thời tiết', description: 'Đổi bến câu, mở khóa vùng mới & xem thời tiết', value: 'zone', emoji: '🗺️' },
        { label: 'Treo câu AFK', description: 'Treo máy tự câu & xem chỉ số AFK (tối đa 8 giờ)', value: 'afk', emoji: '🌙' },
        { label: 'Nhiệm vụ & Điểm danh', description: 'Nhận quà điểm danh ngày & 3 nhiệm vụ', value: 'quest', emoji: '📜' },
        { label: 'Rương & Chế tạo', description: 'Mở rương kho báu & ghép nguyên liệu', value: 'chest', emoji: '📦' },
        { label: 'Bách khoa cá', description: 'Xem các loài đã sưu tầm & kỷ lục', value: 'dex', emoji: '📖' },
        { label: 'Danh hiệu', description: 'Chọn danh hiệu gắn lên Hồ sơ', value: 'title', emoji: '🏅' },
        { label: 'Bảng xếp hạng', description: 'Top Phú Ông, Cấp độ, Tổng cá, Cá nặng, Đấu Trường', value: 'top', emoji: '🏆' },
        { label: 'Trung tâm Pet & Đấu Trường', description: 'Nuôi Thủy Thú, đi săn & thách đấu 1v1', value: 'pet', emoji: '🐾' }
      ])
  );
  return [row1, row2];
}

export function buildProfileSectionButtons(ownerId) {
  return {
    equip: new ButtonBuilder().setCustomId(`hub:equip:${ownerId}`).setLabel('Đổi đồ').setStyle(ButtonStyle.Secondary),
    aquarium: new ButtonBuilder().setCustomId(`hub:aquarium:${ownerId}`).setLabel('Mở bể').setStyle(ButtonStyle.Success),
    shop: new ButtonBuilder().setCustomId(`hub:shop:${ownerId}`).setLabel('Cửa hàng').setStyle(ButtonStyle.Primary)
  };
}

export function buildMinigameComponents(ownerId) {
  return [
    new ActionRowBuilder().addComponents(
      DIRECTIONS.map((d) =>
        new ButtonBuilder()
          .setCustomId(`mg:${d.id}:${ownerId}`)
          .setLabel(d.label)
          .setEmoji(d.emoji)
          .setStyle(ButtonStyle.Primary)
      )
    )
  ];
}

export function buildBagComponents(ownerId, page, totalPages, fishList, { filter = 'all', sort = 'new' } = {}) {
  const { filterMeta, sortMeta } = resolveBagQueryParts(filter, sort);
  const safeFilter = filterMeta.code;
  const safeSort = sortMeta.code;

  const rows = [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`bag:prev:${safeFilter}:${safeSort}:${page}:${ownerId}`).setLabel('◀ Trước').setStyle(ButtonStyle.Secondary).setDisabled(page <= 1),
      new ButtonBuilder().setCustomId(`bag:next:${safeFilter}:${safeSort}:${page}:${ownerId}`).setLabel('Sau ▶').setStyle(ButtonStyle.Secondary).setDisabled(page >= totalPages),
      new ButtonBuilder().setCustomId(`fish:sellmenu:${ownerId}`).setLabel('Bán cá').setEmoji('💰').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`fish:home:${ownerId}`).setLabel('Đi câu').setEmoji('🎣').setStyle(ButtonStyle.Primary),
      backToHubButton(ownerId)
    ),
    new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(`bag:filter:${safeSort}:${ownerId}`)
        .setPlaceholder('🔍 Lọc cá trong giỏ...')
        .addOptions(
          Object.values(BAG_FILTERS).map((f) => ({
            label: f.label,
            value: f.code,
            default: f.code === safeFilter
          }))
        )
    ),
    new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(`bag:sort:${safeFilter}:${ownerId}`)
        .setPlaceholder('↕️ Sắp xếp giỏ cá...')
        .addOptions(
          Object.values(BAG_SORTS).map((s) => ({
            label: s.label,
            value: s.code,
            default: s.code === safeSort
          }))
        )
    )
  ];

  if (fishList.length > 0) {
    const select = new StringSelectMenuBuilder()
      .setCustomId(`bag:lock:${safeFilter}:${safeSort}:${page}:${ownerId}`)
      .setPlaceholder('🔒 Chọn cá để Khóa / Mở khóa...')
      .addOptions(
        fishList.slice(0, 25).map((row) => {
          const fish = FISH_MAP[row.fish_id];
          const r = RARITIES[row.rarity];
          return {
            label: `#${row.id} ${fish?.name || row.fish_id} (${row.weight}kg)`,
            description: `${r.name} • ${row.locked ? 'Đang khóa 🔒' : 'Chưa khóa'}`,
            value: String(row.id)
          };
        })
      );
    rows.push(new ActionRowBuilder().addComponents(select));
  }
  return rows;
}

const SELL_TIER_KEYS = ['common', 'uncommon', 'rare', 'epic'];

export function buildSellConfirmComponents(ownerId, tierEstimates = null) {
  const tierSelect = new StringSelectMenuBuilder()
    .setCustomId(`sell:tier:${ownerId}`)
    .setPlaceholder('💰 Hoặc chọn bán nhanh theo bậc hiếm...')
    .addOptions(
      SELL_TIER_KEYS.map((key) => {
        const r = RARITIES[key];
        const info = tierEstimates?.byRarity?.[key];
        const desc = info
          ? `${info.count} con chưa khóa • Ước tính ~${formatCoins(info.estimatedCoins)} xu`
          : `Bán tất cả cá bậc ${r.name} chưa khóa`;
        return {
          label: `Bán bậc ${r.name}`,
          description: desc,
          value: key,
          emoji: r.emoji
        };
      })
    );

  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`sell:all:${ownerId}`).setLabel('Bán hết').setEmoji('💰').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`sell:common:${ownerId}`).setLabel('Bán Thường').setEmoji('⚪').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`sell:uncommon:${ownerId}`).setLabel('Bán Khá').setEmoji('🟢').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`fish:home:${ownerId}`).setLabel('Đi câu').setEmoji('🎣').setStyle(ButtonStyle.Primary),
      backToHubButton(ownerId)
    ),
    new ActionRowBuilder().addComponents(tierSelect)
  ];
}

export function buildShopComponents(ownerId, category, ownedSet = new Set(), user = null) {
  const catRow = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`shop:cat:${ownerId}`)
      .setPlaceholder('🏪 Chọn danh mục cửa hàng...')
      .addOptions([
        { label: 'Cần câu', value: 'rod', emoji: '🎣', default: category === 'rod' },
        { label: 'Dây câu', value: 'line', emoji: '🧵', default: category === 'line' },
        { label: 'Lưỡi câu', value: 'hook', emoji: '⚓', default: category === 'hook' },
        { label: 'Mồi câu', value: 'bait', emoji: '🐛', default: category === 'bait' },
        { label: 'Nâng cấp Túi & Bể', value: 'upgrade', emoji: '⬆️', default: category === 'upgrade' }
      ])
  );

  const gearDesc = (item) => {
    if (user && user[`equipped_${category}`] === item.id) return '⭐ Đang dùng';
    if (ownedSet.has(item.id)) return '✅ Đã sở hữu';
    if (user) {
      return user.coins >= item.price
        ? '✅ Đủ xu mua'
        : `Thiếu ${formatCoins(item.price - user.coins)} xu`;
    }
    return 'Chưa sở hữu';
  };

  let buyOptions = [];
  if (category === 'rod') {
    buyOptions = RODS.filter((r) => r.price > 0).map((r) => ({ label: `${r.name} (${formatCoins(r.price)} xu)`, description: gearDesc(r), value: `item:${r.id}:1`, emoji: r.emoji }));
  } else if (category === 'line') {
    buyOptions = LINES.filter((l) => l.price > 0).map((l) => ({ label: `${l.name} (${formatCoins(l.price)} xu)`, description: gearDesc(l), value: `item:${l.id}:1`, emoji: l.emoji }));
  } else if (category === 'hook') {
    buyOptions = HOOKS.filter((h) => h.price > 0).map((h) => ({ label: `${h.name} (${formatCoins(h.price)} xu)`, description: gearDesc(h), value: `item:${h.id}:1`, emoji: h.emoji }));
  } else if (category === 'bait') {
    for (const b of BAITS.filter((x) => x.price > 0)) {
      for (const qty of [5, 20, 50]) {
        buyOptions.push({
          label: `${b.name} x${qty} (${formatCoins(b.price * qty)} xu)`,
          value: `item:${b.id}:${qty}`,
          emoji: b.emoji
        });
      }
    }
  } else {
    const bagCost = user ? getBagUpgradeCost(user.bag_capacity) : 1500;
    const aqCost = user ? getAquariumUpgradeCost(user.aquarium_capacity) : 2500;
    const bagMaxed = user && user.bag_capacity >= MAX_BAG_CAPACITY;
    const aqMaxed = user && user.aquarium_capacity >= MAX_AQUARIUM_CAPACITY;
    buyOptions = [
      {
        label: bagMaxed ? `Giỏ cá (Đã tối đa ${MAX_BAG_CAPACITY} ô)` : `Nâng cấp Giỏ cá (+50 ô · ${formatCoins(bagCost)} xu)`,
        description: bagMaxed ? '✅ Đã tối đa' : (user ? (user.coins >= bagCost ? '✅ Đủ xu nâng cấp' : `Thiếu ${formatCoins(bagCost - user.coins)} xu`) : undefined),
        value: 'upgrade:bag',
        emoji: '🎒'
      },
      {
        label: aqMaxed ? `Bể cá (Đã tối đa ${MAX_AQUARIUM_CAPACITY} ô)` : `Nâng cấp Bể cá (+1 ô · ${formatCoins(aqCost)} xu)`,
        description: aqMaxed ? '✅ Đã tối đa' : (user ? (user.coins >= aqCost ? '✅ Đủ xu nâng cấp' : `Thiếu ${formatCoins(aqCost - user.coins)} xu`) : undefined),
        value: 'upgrade:aquarium',
        emoji: '🐠'
      }
    ];
  }

  const buyRow = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`shop:buy:${category}:${ownerId}`)
      .setPlaceholder('🛍️ Chọn món muốn mua...')
      .addOptions(buyOptions.slice(0, 25))
  );

  const navRow = new ActionRowBuilder().addComponents(backToHubButton(ownerId));
  return [catRow, buyRow, navRow];
}

export function buildAquariumComponents(ownerId, aqFish, bagFish, user = null) {
  const isFull = user ? aqFish.length >= user.aquarium_capacity : false;
  const rows = [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`aq:claim:${ownerId}`).setLabel('Thu hoạch xu').setEmoji('💰').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`aq:autofill:${ownerId}`).setLabel('Lấp ô trống').setEmoji('✨').setStyle(ButtonStyle.Primary).setDisabled(isFull || bagFish.length === 0),
      new ButtonBuilder().setCustomId(`aq:upgrade:${ownerId}`).setLabel('Mở thêm ô bể').setEmoji('⬆️').setStyle(ButtonStyle.Secondary),
      backToHubButton(ownerId)
    )
  ];

  if (bagFish.length > 0) {
    rows.push(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`aq:add:${ownerId}`)
          .setPlaceholder('🐠 Thả cá từ giỏ vào bể...')
          .addOptions(
            bagFish.slice(0, 25).map((f) => ({
              label: `#${f.id} ${FISH_MAP[f.fish_id]?.name || f.fish_id} (${f.weight}kg)`,
              description: `${RARITIES[f.rarity].name} • Giá ${formatCoins(f.price)} xu`,
              value: String(f.id)
            }))
          )
      )
    );
  }

  if (aqFish.length > 0) {
    rows.push(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`aq:rm:${ownerId}`)
          .setPlaceholder('🎒 Rút cá từ bể về giỏ...')
          .addOptions(
            aqFish.slice(0, 25).map((f) => ({
              label: `#${f.id} ${FISH_MAP[f.fish_id]?.name || f.fish_id} (${f.weight}kg)`,
              description: RARITIES[f.rarity].name,
              value: String(f.id)
            }))
          )
      )
    );
  }
  return rows;
}

export function buildChestOpenButton(chest, count, ownerId) {
  return new ButtonBuilder()
    .setCustomId(`chest:open:${chest.id}:${ownerId}`)
    .setLabel(count > 0 ? `Mở (${count})` : 'Hết (0)')
    .setStyle(count > 0 ? ButtonStyle.Primary : ButtonStyle.Secondary)
    .setDisabled(count <= 0);
}

export function buildChestNavComponents(ownerId, totalChests = 0) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`chest:openall:${ownerId}`)
        .setLabel(`Mở tất cả (${totalChests})`)
        .setEmoji('🎁')
        .setStyle(ButtonStyle.Success)
        .setDisabled(totalChests <= 0),
      new ButtonBuilder().setCustomId(`hub:craft:${ownerId}`).setLabel('Bàn Chế Tạo').setEmoji('🛠️').setStyle(ButtonStyle.Secondary),
      backToHubButton(ownerId)
    )
  ];
}

export function buildChestComponents(ownerId, counts) {
  return [
    new ActionRowBuilder().addComponents(
      CHESTS.map((c) =>
        new ButtonBuilder()
          .setCustomId(`chest:open:${c.id}:${ownerId}`)
          .setLabel(`Mở ${c.name} (${counts[c.id] || 0})`)
          .setEmoji(c.emoji)
          .setStyle(ButtonStyle.Primary)
          .setDisabled((counts[c.id] || 0) <= 0)
      )
    ),
    ...buildChestNavComponents(ownerId)
  ];
}

export function buildCraftComponents(ownerId) {
  return [
    new ActionRowBuilder().addComponents(
      RECIPES.slice(0, 3).map((r) =>
        new ButtonBuilder().setCustomId(`craft:make:${r.id}:${ownerId}`).setLabel(r.name).setEmoji(r.emoji).setStyle(ButtonStyle.Primary)
      )
    ),
    new ActionRowBuilder().addComponents(
      RECIPES.slice(3).map((r) =>
        new ButtonBuilder().setCustomId(`craft:make:${r.id}:${ownerId}`).setLabel(r.name).setEmoji(r.emoji).setStyle(ButtonStyle.Secondary)
      )
    ),
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`hub:chest:${ownerId}`).setLabel('Kho rương').setEmoji('📦').setStyle(ButtonStyle.Secondary),
      backToHubButton(ownerId)
    )
  ];
}

export function buildDailyButton(ownerId) {
  return new ButtonBuilder()
    .setCustomId(`quest:daily:${ownerId}`)
    .setLabel('Điểm danh')
    .setEmoji('📅')
    .setStyle(ButtonStyle.Primary);
}

export function buildQuestComponents(ownerId, hasClaimable) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`quest:claim:${ownerId}`).setLabel('Nhận thưởng').setEmoji('🎁').setStyle(ButtonStyle.Success).setDisabled(!hasClaimable),
      new ButtonBuilder().setCustomId(`fish:home:${ownerId}`).setLabel('Đi câu').setEmoji('🎣').setStyle(ButtonStyle.Secondary),
      backToHubButton(ownerId)
    )
  ];
}

export function buildZoneComponents(ownerId, unlockedZones, currentZone) {
  return [
    new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(`zone:pick:${ownerId}`)
        .setPlaceholder('🗺️ Chọn hoặc mở khóa khu vực...')
        .addOptions(
          ZONES.map((z) => {
            const isUnlocked = unlockedZones.includes(z.id);
            const tag = z.id === currentZone ? 'Đang ở đây' : isUnlocked ? 'Đã mở khóa' : `Mở: Lv.${z.minLevel} & ${formatCoins(z.unlockCost)} xu`;
            return {
              label: `${z.name}`,
              description: tag,
              value: z.id,
              emoji: z.emoji,
              default: z.id === currentZone
            };
          })
        )
    ),
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`fish:home:${ownerId}`).setLabel('Đi câu').setEmoji('🎣').setStyle(ButtonStyle.Primary),
      backToHubButton(ownerId)
    )
  ];
}

export function buildDexComponents(ownerId, currentZoneId) {
  return [
    new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(`dex:zone:${ownerId}`)
        .setPlaceholder('📖 Chọn khu vực muốn tra cứu...')
        .addOptions(
          ZONES.map((z) => ({
            label: z.name,
            value: z.id,
            emoji: z.emoji,
            default: z.id === currentZoneId
          }))
        )
    ),
    new ActionRowBuilder().addComponents(backToHubButton(ownerId))
  ];
}

export function buildLeaderboardComponents(ownerId, currentMetric) {
  const tabs = [
    ['coins', 'Xu', '💰'],
    ['level', 'Cấp độ', '⭐'],
    ['total_caught', 'Tổng cá', '🐟'],
    ['heaviest_catch', 'Cá nặng', '🏆'],
    ['arena_elo', 'Đấu Trường', '⚔️']
  ];
  return [
    new ActionRowBuilder().addComponents(
      tabs.map(([key, label, emoji]) =>
        new ButtonBuilder()
          .setCustomId(`top:${key}:${ownerId}`)
          .setLabel(label)
          .setEmoji(emoji)
          .setStyle(key === currentMetric ? ButtonStyle.Primary : ButtonStyle.Secondary)
      )
    ),
    new ActionRowBuilder().addComponents(backToHubButton(ownerId))
  ];
}

export function buildEquipComponents(ownerId, ownedMap, user) {
  const buildSelect = (slot, list, placeholder, allowBasic = false) => {
    const opts = list
      .filter((item) => (allowBasic && item.isInfinite) || (ownedMap.get(item.id) || 0) > 0)
      .map((item) => ({
        label: item.isInfinite ? item.name : `${item.name}${slot === 'bait' ? ` (x${ownedMap.get(item.id) || 0})` : ''}`,
        value: item.id,
        emoji: item.emoji,
        default: user[`equipped_${slot}`] === item.id
      }));
    return new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(`equip:${slot}:${ownerId}`)
        .setPlaceholder(placeholder)
        .addOptions(opts.slice(0, 25))
    );
  };

  return [
    buildSelect('rod', RODS, '🎣 Chọn Cần câu...'),
    buildSelect('line', LINES, '🧵 Chọn Dây câu...'),
    buildSelect('hook', HOOKS, '⚓ Chọn Lưỡi câu...'),
    buildSelect('bait', BAITS, '🐛 Chọn Mồi câu...', true),
    new ActionRowBuilder().addComponents(backToHubButton(ownerId))
  ];
}

export function buildTitleComponents(ownerId, ownedTitleIds, activeTitle) {
  const opts = [
    { label: 'Gỡ danh hiệu', value: 'none', emoji: '🚫', default: !activeTitle },
    ...ownedTitleIds
      .map((id) => TITLE_MAP[id])
      .filter(Boolean)
      .slice(0, 24)
      .map((t) => ({
        label: t.name,
        description: t.requirementText,
        value: t.id,
        emoji: t.emoji,
        default: activeTitle === t.id
      }))
  ];
  return [
    new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(`title:pick:${ownerId}`)
        .setPlaceholder('🏅 Chọn danh hiệu gắn lên hồ sơ...')
        .addOptions(opts)
    ),
    new ActionRowBuilder().addComponents(backToHubButton(ownerId))
  ];
}

export function buildBossComponents(disabled = false) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('boss:attack:global')
        .setLabel('Hợp Lực Kéo!')
        .setEmoji('⚔️')
        .setStyle(ButtonStyle.Danger)
        .setDisabled(disabled)
    )
  ];
}

export function buildAfkComponents(ownerId, { isActive, hasPending }) {
  if (!isActive) {
    return [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`afk:start:${ownerId}`).setLabel('Bắt đầu AFK').setEmoji('🌙').setStyle(ButtonStyle.Primary),
        new ButtonBuilder().setCustomId(`fish:home:${ownerId}`).setLabel('Đi câu').setEmoji('🎣').setStyle(ButtonStyle.Secondary),
        backToHubButton(ownerId)
      )
    ];
  }
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`afk:refresh:${ownerId}`).setLabel('Làm mới').setEmoji('🔄').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`afk:claim:${ownerId}`).setLabel('Thu hoạch & Treo tiếp').setEmoji('💰').setStyle(ButtonStyle.Success).setDisabled(!hasPending),
      new ButtonBuilder().setCustomId(`afk:stop:${ownerId}`).setLabel('Dừng & Thu hoạch').setEmoji('🛑').setStyle(ButtonStyle.Danger),
      backToHubButton(ownerId)
    )
  ];
}

export function buildAfkBlockedComponents(ownerId) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`afk:home:${ownerId}`).setLabel('Mở bảng AFK').setEmoji('🌙').setStyle(ButtonStyle.Primary)
    )
  ];
}
