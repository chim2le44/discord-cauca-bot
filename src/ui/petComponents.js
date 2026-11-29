import { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } from 'discord.js';
import { FISH_MAP, RARITIES } from '../data/fish.js';
import { ITEM_MAP } from '../data/items.js';
import { PET_MAP } from '../data/pets.js';
import { PET_FOODS, PET_GEAR, PET_ITEM_MAP, PET_RECIPES, PET_SHOP_ITEMS, PET_TRAPS } from '../data/petItems.js';
import { ZONES } from '../data/zones.js';
import { ARENA_ACTIONS, PVE_TIERS } from '../game/arena.js';
import { HUNT_MOVES } from '../game/hunt.js';
import { formatCoins } from './theme.js';

function getItemMeta(id) {
  return ITEM_MAP[id] || PET_ITEM_MAP[id] || { name: id, emoji: '📦' };
}

export function buildPetHubComponents(ownerId, hasActivePet) {
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`pet:team:0:${ownerId}`).setLabel('Đội Pet').setEmoji('🐾').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId(`pet:feedview:0:${ownerId}`).setLabel('Cho Ăn').setEmoji('🍖').setStyle(ButtonStyle.Secondary).setDisabled(!hasActivePet),
    new ButtonBuilder().setCustomId(`hunt:prep:current:trap_rope:${ownerId}`).setLabel('Đi Săn').setEmoji('🏹').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`arena:pveview:${ownerId}`).setLabel('Đấu PvE').setEmoji('⚔️').setStyle(ButtonStyle.Danger).setDisabled(!hasActivePet)
  );
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`pet:craftview:trap:${ownerId}`).setLabel('Kho & Chế Đồ').setEmoji('🛠️').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`top:arena_elo:${ownerId}`).setLabel('BXH Đấu Trường').setEmoji('🏆').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId(`hub:home:${ownerId}`).setLabel('Về Hồ Sơ').setEmoji('👤').setStyle(ButtonStyle.Secondary)
  );
  return [row1, row2];
}

export function buildPetTeamComponents(ownerId, pets, selectedPet, user, itemMap) {
  const rows = [];
  if (pets.length > 0) {
    rows.push(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`pet:pick:${ownerId}`)
          .setPlaceholder('🐾 Chọn Thủy Thú để xem / xuất chiến...')
          .addOptions(
            pets.slice(0, 25).map((p) => {
              const s = PET_MAP[p.species_id];
              return {
                label: `#${p.id} ${p.nickname || s?.name || p.species_id} (Lv.${p.level} ${'★'.repeat(p.stars)})`,
                description: `${p.id === user.active_pet_id ? '⭐ Đang xuất chiến' : 'Đang nghỉ'}${p.locked ? ' • 🔒' : ''}`,
                value: String(p.id),
                emoji: s?.emoji || '🐾',
                default: selectedPet?.id === p.id
              };
            })
          )
      )
    );
  }

  if (selectedPet) {
    const isActive = user.active_pet_id === selectedPet.id;
    rows.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`pet:activate:${selectedPet.id}:${ownerId}`).setLabel(isActive ? 'Đang xuất chiến' : 'Xuất chiến').setEmoji('⭐').setStyle(ButtonStyle.Primary).setDisabled(isActive),
        new ButtonBuilder().setCustomId(`pet:feedview:${selectedPet.id}:${ownerId}`).setLabel('Cho Ăn').setEmoji('🍖').setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`pet:evolve:${selectedPet.id}:${ownerId}`).setLabel('Tiến Hóa').setEmoji('🌟').setStyle(ButtonStyle.Success).setDisabled(selectedPet.stars >= 3),
        new ButtonBuilder().setCustomId(`pet:lock:${selectedPet.id}:${ownerId}`).setLabel(selectedPet.locked ? 'Mở khóa' : 'Khóa').setEmoji(selectedPet.locked ? '🔓' : '🔒').setStyle(ButtonStyle.Secondary),
        new ButtonBuilder().setCustomId(`pet:release:${selectedPet.id}:${ownerId}`).setLabel('Phóng thích').setEmoji('🕊️').setStyle(ButtonStyle.Danger).setDisabled(isActive || Boolean(selectedPet.locked))
      )
    );

    const ownedGearOpts = [];
    if (selectedPet.equip_collar) ownedGearOpts.push({ label: 'Tháo Vòng Cổ', value: 'none:collar', emoji: '🚫' });
    if (selectedPet.equip_armor) ownedGearOpts.push({ label: 'Tháo Giáp Vảy', value: 'none:armor', emoji: '🚫' });
    if (selectedPet.equip_crest) ownedGearOpts.push({ label: 'Tháo Ấn Nguyên Tố', value: 'none:crest', emoji: '🚫' });
    for (const g of PET_GEAR) {
      const qty = itemMap.get(g.id) || 0;
      if (qty > 0) {
        ownedGearOpts.push({
          label: `${g.name} (x${qty})`,
          description: g.description.slice(0, 100),
          value: g.id,
          emoji: g.emoji
        });
      }
    }
    if (ownedGearOpts.length > 0) {
      rows.push(
        new ActionRowBuilder().addComponents(
          new StringSelectMenuBuilder()
            .setCustomId(`pet:gearpick:${selectedPet.id}:${ownerId}`)
            .setPlaceholder('🧰 Gắn hoặc tháo trang bị Pet...')
            .addOptions(ownedGearOpts.slice(0, 25))
        )
      );
    }
  }

  const navButtons = [
    new ButtonBuilder().setCustomId(`pet:capacity:${ownerId}`).setLabel('Mở rộng kho (+2 ô)').setEmoji('⬆️').setStyle(ButtonStyle.Secondary).setDisabled((user.pet_capacity ?? 6) >= 12),
    new ButtonBuilder().setCustomId(`pet:home:${ownerId}`).setLabel('Trung tâm Pet').setEmoji('🐾').setStyle(ButtonStyle.Primary)
  ];
  if (selectedPet) {
    navButtons.splice(1, 0, new ButtonBuilder().setCustomId(`pet:rename:${selectedPet.id}:${ownerId}`).setLabel('Đổi tên').setEmoji('✏️').setStyle(ButtonStyle.Secondary));
  }
  rows.push(new ActionRowBuilder().addComponents(...navButtons));
  return rows;
}

export function buildPetFeedComponents(ownerId, pet, fishList, itemMap) {
  const rows = [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`pet:feedquick:${pet.id}:${ownerId}`).setLabel('Ăn nhanh 5 cá rẻ').setEmoji('🐟').setStyle(ButtonStyle.Primary).setDisabled(fishList.length === 0),
      ...PET_FOODS.map((f) =>
        new ButtonBuilder()
          .setCustomId(`pet:feeditem:${pet.id}:${f.id}:${ownerId}`)
          .setLabel(`${f.name} (${itemMap.get(f.id) || 0})`)
          .setEmoji(f.emoji)
          .setStyle(ButtonStyle.Secondary)
          .setDisabled((itemMap.get(f.id) || 0) <= 0)
      )
    )
  ];

  if (fishList.length > 0) {
    rows.push(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`pet:feedfish:${pet.id}:${ownerId}`)
          .setPlaceholder('🐟 Chọn 1 con cá để cho Pet ăn...')
          .addOptions(
            fishList.slice(0, 25).map((f) => {
              const meta = FISH_MAP[f.fish_id];
              const r = RARITIES[f.rarity];
              return {
                label: `#${f.id} ${meta?.name || f.fish_id} (${f.weight}kg)`,
                description: `${r.name} • Giá ${formatCoins(f.price)} xu`,
                value: String(f.id)
              };
            })
          )
      )
    );
  }

  rows.push(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`pet:team:${pet.id}:${ownerId}`).setLabel('Về Đội Pet').setEmoji('🐾').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`pet:home:${ownerId}`).setLabel('Trung tâm Pet').setEmoji('🏠').setStyle(ButtonStyle.Secondary)
    )
  );
  return rows;
}

export function buildPetCraftComponents(ownerId, category = 'trap') {
  const catRow = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`pet:craftcat:${ownerId}`)
      .setPlaceholder('📂 Chọn nhóm công thức chế tạo...')
      .addOptions([
        { label: 'Lưới & Bẫy Săn', value: 'trap', emoji: '🕸️', default: category === 'trap' },
        { label: 'Thức Ăn, Thuốc & Đá Tiến Hóa', value: 'food', emoji: '🍰', default: category === 'food' },
        { label: 'Mồi Câu Cá (Từ Săn)', value: 'bait', emoji: '🥩', default: category === 'bait' },
        { label: 'Trang Bị Pet (3 Ô)', value: 'gear', emoji: '🛡️', default: category === 'gear' }
      ])
  );

  const recipes = PET_RECIPES.filter((r) => r.category === category);
  const craftRow = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`pet:craftmake:${category}:${ownerId}`)
      .setPlaceholder('🔨 Chọn món muốn chế tạo...')
      .addOptions(
        recipes.slice(0, 25).map((r) => ({
          label: r.name,
          description: r.ingredients.map((i) => `${getItemMeta(i.itemId).name} x${i.quantity}`).join(' + ').slice(0, 100),
          value: r.id,
          emoji: r.emoji
        }))
      )
  );

  const shopRow = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`pet:shopbuy:${category}:${ownerId}`)
      .setPlaceholder('🏪 Mua nhanh Lưới / Thức ăn bằng Xu...')
      .addOptions(
        PET_SHOP_ITEMS.map((it) => ({
          label: `${it.name} (${formatCoins(it.price)} xu)`,
          description: it.description.slice(0, 100),
          value: it.id,
          emoji: it.emoji
        }))
      )
  );

  const navRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId(`pet:home:${ownerId}`).setLabel('Trung tâm Pet').setEmoji('🐾').setStyle(ButtonStyle.Primary)
  );

  return [catRow, craftRow, shopRow, navRow];
}

export function buildHuntPrepComponents(ownerId, unlockedZones, currentZoneId, fishList, itemMap, selectedTrapId = 'trap_rope') {
  const rows = [
    new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(`hunt:zone:${selectedTrapId}:${ownerId}`)
        .setPlaceholder('🗺️ Chọn khu vực đi săn...')
        .addOptions(
          ZONES.filter((z) => unlockedZones.includes(z.id)).map((z) => ({
            label: z.name,
            value: z.id,
            emoji: z.emoji,
            default: z.id === currentZoneId
          }))
        )
    ),
    new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId(`hunt:trap:${currentZoneId}:${ownerId}`)
        .setPlaceholder('🕸️ Chọn Lưới / Bẫy Săn...')
        .addOptions(
          PET_TRAPS.map((t) => ({
            label: `${t.name} (x${itemMap.get(t.id) || 0})`,
            description: t.description.slice(0, 100),
            value: t.id,
            emoji: t.emoji,
            default: t.id === selectedTrapId
          }))
        )
    )
  ];

  if (fishList.length > 0) {
    rows.push(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`hunt:start:${currentZoneId}:${selectedTrapId}:${ownerId}`)
          .setPlaceholder('🐟 Chọn 1 cá mồi & Bắt đầu Săn ngay!')
          .addOptions(
            fishList.slice(0, 25).map((f) => {
              const meta = FISH_MAP[f.fish_id];
              const r = RARITIES[f.rarity];
              return {
                label: `#${f.id} ${meta?.name || f.fish_id} (${f.weight}kg)`,
                description: `Bậc ${r.name} • Dùng làm mồi săn`,
                value: String(f.id)
              };
            })
          )
      )
    );
  }

  rows.push(
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`pet:craftview:trap:${ownerId}`).setLabel('Mua / Chế Lưới').setEmoji('🛠️').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId(`pet:home:${ownerId}`).setLabel('Trung tâm Pet').setEmoji('🐾').setStyle(ButtonStyle.Primary)
    )
  );
  return rows;
}

export function buildHuntSessionComponents(ownerId) {
  return [
    new ActionRowBuilder().addComponents(
      HUNT_MOVES.map((m) =>
        new ButtonBuilder()
          .setCustomId(`hunt:step:${m.id}:${ownerId}`)
          .setLabel(m.label)
          .setEmoji(m.emoji)
          .setStyle(ButtonStyle.Primary)
      )
    )
  ];
}

export function buildHuntResultComponents(ownerId) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`hunt:prep:current:trap_rope:${ownerId}`).setLabel('Săn Tiếp').setEmoji('🏹').setStyle(ButtonStyle.Success),
      new ButtonBuilder().setCustomId(`pet:team:0:${ownerId}`).setLabel('Đội Pet').setEmoji('🐾').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId(`pet:home:${ownerId}`).setLabel('Trung tâm Pet').setEmoji('🏠').setStyle(ButtonStyle.Secondary)
    )
  ];
}

export function buildArenaPveSelectComponents(ownerId) {
  return [
    new ActionRowBuilder().addComponents(
      Object.values(PVE_TIERS).map((t) =>
        new ButtonBuilder()
          .setCustomId(`arena:pvestart:${t.id}:${ownerId}`)
          .setLabel(t.name)
          .setEmoji(t.emoji)
          .setStyle(t.id === 'abyss' ? ButtonStyle.Danger : t.id === 'veteran' ? ButtonStyle.Primary : ButtonStyle.Success)
      ),
      new ButtonBuilder().setCustomId(`pet:home:${ownerId}`).setLabel('Trung tâm Pet').setEmoji('🐾').setStyle(ButtonStyle.Secondary)
    )
  ];
}

export function buildArenaInviteComponents(inviteId, disabled = false) {
  return [
    new ActionRowBuilder().addComponents(
      new ButtonBuilder().setCustomId(`arena:accept:${inviteId}:global`).setLabel('Chấp nhận').setEmoji('⚔️').setStyle(ButtonStyle.Success).setDisabled(disabled),
      new ButtonBuilder().setCustomId(`arena:decline:${inviteId}:global`).setLabel('Từ chối').setEmoji('✖️').setStyle(ButtonStyle.Danger).setDisabled(disabled)
    )
  ];
}

export function buildArenaBattleComponents(match) {
  const disabled = Boolean(match.finished);
  const rows = [
    new ActionRowBuilder().addComponents(
      ...ARENA_ACTIONS.map((a) =>
        new ButtonBuilder()
          .setCustomId(`arena:act:${match.id}:${a.id}:global`)
          .setLabel(a.label)
          .setEmoji(a.emoji)
          .setStyle(a.id === 'skill' ? ButtonStyle.Danger : a.id === 'guard' ? ButtonStyle.Secondary : ButtonStyle.Primary)
          .setDisabled(disabled)
      ),
      new ButtonBuilder()
        .setCustomId(`arena:act:${match.id}:forfeit:global`)
        .setLabel('Đầu Hàng')
        .setEmoji('🏳️')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(disabled)
    )
  ];

  if (disabled) {
    const backRow = match.isPve
      ? new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId(`arena:pveview:${match.p1.userId}`).setLabel('Quay lại Đấu PvE').setEmoji('↩️').setStyle(ButtonStyle.Primary),
          new ButtonBuilder().setCustomId(`pet:home:${match.p1.userId}`).setLabel('Trung tâm Pet').setEmoji('🐾').setStyle(ButtonStyle.Secondary)
        )
      : new ActionRowBuilder().addComponents(
          new ButtonBuilder().setCustomId('pet:home:global').setLabel('Quay lại Trung tâm Pet').setEmoji('↩️').setStyle(ButtonStyle.Primary)
        );
    rows.push(backRow);
  }

  return rows;
}
