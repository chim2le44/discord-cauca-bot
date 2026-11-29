import { EmbedBuilder } from 'discord.js';
import { FISH_MAP, RARITIES } from '../data/fish.js';
import { ITEM_MAP } from '../data/items.js';
import { ELEMENT_MAP, PET_MAP } from '../data/pets.js';
import { PET_FOODS, PET_ITEM_MAP, PET_MATERIALS, PET_RECIPES, PET_SHOP_ITEMS, PET_TRAPS } from '../data/petItems.js';
import { ZONE_MAP } from '../data/zones.js';
import { ARENA_MAX_ROUNDS, PVE_DAILY_REWARD_CAP, PVE_TIERS, PVP_DAILY_REWARD_CAP } from '../game/arena.js';
import { HUNT_DAILY_CAP, HUNT_MOVES } from '../game/hunt.js';
import { computePetStats, getEffectiveStamina, getPetCapacityUpgradeCost, MAX_PET_CAPACITY, MAX_PET_LEVEL, petXpToNextLevel } from '../game/pet.js';
import { formatCoins, renderProgressBar } from './embeds.js';
import { ASSET_NAMES, getAssetUrl, getHuntResultGifName, getPetAssetName } from './assets.js';

function getItemMeta(id) {
  return ITEM_MAP[id] || PET_ITEM_MAP[id] || { name: id, emoji: '📦' };
}

function formatPetTitle(pet, stats) {
  const stars = '★'.repeat(pet.stars || 1);
  const name = pet.nickname || stats.species.name;
  const el = ELEMENT_MAP[stats.species.element];
  return `${stats.species.emoji} ${name} ${stars} (Lv.${pet.level}) · ${el.emoji} ${el.name}`;
}

export function buildPetHubEmbed({ username, user, activePet, stats, bonuses, petCount, nowMs = Date.now() }) {
  const cap = user.pet_capacity ?? 6;
  if (!activePet) {
    return new EmbedBuilder()
      .setColor(0x0ea5e9)
      .setTitle(`🐾 Trung Tâm Pet & Đấu Trường · ${username}`)
      .setDescription([
        'Bạn chưa chọn **Thủy Thú đồng hành**!',
        petCount === 0
          ? 'Hãy bấm **🏹 Đi Săn** (cần `1 cá tươi + 1 Lưới Săn`) để thu phục con Thủy Thú đầu tiên của mình.'
          : `Bạn đang có **${petCount}/${cap}** Thủy Thú trong kho — bấm **🐾 Đội Pet** để chọn xuất chiến.`
      ].join('\n\n'))
      .addFields(
        { name: '🏆 PvP ELO', value: `**${formatCoins(stats.elo)}** (${stats.pvp_wins}W-${stats.pvp_losses}L)`, inline: true },
        { name: '🏹 Săn hôm nay', value: `**${stats.daily_hunts}/${HUNT_DAILY_CAP}**`, inline: true },
        { name: '⚔️ Thưởng ngày', value: `PvE: **${stats.daily_pve_rewards}/${PVE_DAILY_REWARD_CAP}** • PvP: **${stats.daily_pvp_rewards}/${PVP_DAILY_REWARD_CAP}**`, inline: true }
      )
      .setThumbnail(getAssetUrl(ASSET_NAMES.IDLE_PNG))
      .setFooter({ text: `💰 ${formatCoins(user.coins)} xu  •  Gõ /dau @người_chơi để thách đấu 1v1` });
  }

  const pStats = computePetStats(activePet);
  const eff = getEffectiveStamina(activePet, nowMs);
  const el = ELEMENT_MAP[pStats.species.element];
  const passiveParts = [];
  if (bonuses.luckBonus > 0) passiveParts.push(`+${bonuses.luckBonus} Luck`);
  if (bonuses.giantBonus > 0) passiveParts.push(`+${(bonuses.giantBonus * 100).toFixed(1)}% Khổng Lồ`);
  if (bonuses.cooldownReductionMs > 0) passiveParts.push(`-${bonuses.cooldownReductionMs}ms hồi chiêu`);
  if (bonuses.sellBonus > 0) passiveParts.push(`+${(bonuses.sellBonus * 100).toFixed(0)}% giá bán`);
  if (bonuses.aquariumBonus > 0) passiveParts.push(`+${(bonuses.aquariumBonus * 100).toFixed(0)}% xu Bể cá`);
  if (bonuses.afkSpeedBonusMs > 0) passiveParts.push(`-${Math.round(bonuses.afkSpeedBonusMs / 1000)}s AFK`);
  if (bonuses.chestBonus > 0) passiveParts.push(`+${(bonuses.chestBonus * 100).toFixed(0)}% Rương`);

  const gearList = [activePet.equip_collar, activePet.equip_armor, activePet.equip_crest]
    .map((id) => (id ? `${getItemMeta(id).emoji} ${getItemMeta(id).name}` : '*Trống*'))
    .join(' • ');

  return new EmbedBuilder()
    .setColor(el.color)
    .setTitle(`🐾 Trung Tâm Pet · ${formatPetTitle(activePet, pStats)}`)
    .setDescription([
      `❤️ **Thể lực:** \`${eff.stamina}/100\` *(+10/30p)*  •  ⚡ **Lực chiến:** \`${formatCoins(pStats.power)}\`  •  🧬 **IV:** \`${pStats.ivGrade} (${pStats.ivSum}/60)\``,
      `📊 **Chỉ số:** HP **${pStats.maxHp}** · ATK **${pStats.atk}** · DEF **${pStats.def}** · SPD **${pStats.spd}**`,
      `✨ **Chiêu riêng (60 Nộ):** **${pStats.species.skill.name}** — *${pStats.species.skill.desc}*`,
      `🎣 **Nội tại Câu Cá:** ${passiveParts.length > 0 ? passiveParts.join(' • ') : '*Chưa có*'}${bonuses.weatherMatched ? ' ✨ *(Hợp thời tiết ×1.25)*' : ''}`,
      `🧰 **Trang bị:** ${gearList}`
    ].join('\n'))
    .addFields(
      { name: '🐾 Kho Pet', value: `**${petCount}/${cap}** ô`, inline: true },
      { name: '🏆 PvP ELO', value: `**${formatCoins(stats.elo)}** (${stats.pvp_wins}W-${stats.pvp_losses}L)`, inline: true },
      { name: '📅 Hạn mức ngày', value: `Săn **${stats.daily_hunts}/${HUNT_DAILY_CAP}** • PvE **${stats.daily_pve_rewards}/${PVE_DAILY_REWARD_CAP}** • PvP **${stats.daily_pvp_rewards}/${PVP_DAILY_REWARD_CAP}**`, inline: true }
    )
    .setThumbnail(getAssetUrl(getPetAssetName(activePet.species_id)))
    .setFooter({ text: `💰 ${formatCoins(user.coins)} xu  •  Gõ /dau @người_chơi [xu] để thách đấu 1v1` });
}

export function buildPetTeamEmbed({ username, pets, selectedPet, user, nowMs = Date.now() }) {
  const cap = user.pet_capacity ?? 6;
  const upgCost = cap >= MAX_PET_CAPACITY ? 'Đã tối đa' : `${formatCoins(getPetCapacityUpgradeCost(cap))} xu (+2 ô)`;

  if (!selectedPet) {
    return new EmbedBuilder()
      .setColor(0x64748b)
      .setTitle(`🐾 Đội Pet của ${username} (0/${cap})`)
      .setDescription('Kho Pet của bạn đang trống. Hãy bấm **🏹 Đi Săn** để bắt Thủy Thú nhé!')
      .setFooter({ text: `Mở rộng kho: ${upgCost}` });
  }

  const pStats = computePetStats(selectedPet);
  const eff = getEffectiveStamina(selectedPet, nowMs);
  const isActive = user.active_pet_id === selectedPet.id;
  const xpNeed = selectedPet.level >= MAX_PET_LEVEL ? 0 : petXpToNextLevel(selectedPet.level);
  const xpText = selectedPet.level >= MAX_PET_LEVEL ? 'MAX' : `${selectedPet.xp}/${xpNeed}`;
  const evoText = selectedPet.stars === 1
    ? '1★ → 2★: Lv.10 + 1 💎 Đá + 3,000 xu'
    : selectedPet.stars === 2
      ? '2★ → 3★: Lv.20 + 2 💎 Đá + 10,000 xu'
      : 'Đã đạt 3★ tối đa!';

  const listPreview = pets.slice(0, 8).map((p) => {
    const s = PET_MAP[p.species_id];
    const mark = p.id === user.active_pet_id ? '⭐ ' : '';
    const lock = p.locked ? '🔒' : '';
    return `${mark}\`#${p.id}\` ${s?.emoji || '🐾'} **${p.nickname || s?.name}** Lv.${p.level} (${'★'.repeat(p.stars)}) ${lock}`;
  }).join('\n');

  return new EmbedBuilder()
    .setColor(ELEMENT_MAP[pStats.species.element].color)
    .setTitle(`🐾 Chi Tiết Pet #${selectedPet.id} · ${formatPetTitle(selectedPet, pStats)}`)
    .setDescription([
      `${isActive ? '⭐ **Đang xuất chiến**' : '💤 Đang nghỉ'}  •  ${selectedPet.locked ? '🔒 Đang khóa' : '🔓 Chưa khóa'}  •  ❤️ Thể lực: **${eff.stamina}/100**`,
      `📈 **EXP:** \`${xpText}\`  •  🧬 **IV:** \`${pStats.ivGrade}\` *(HP:${selectedPet.iv_hp} ATK:${selectedPet.iv_atk} DEF:${selectedPet.iv_def} SPD:${selectedPet.iv_spd})*`,
      `⚔️ **Chỉ số:** HP **${pStats.maxHp}** · ATK **${pStats.atk}** · DEF **${pStats.def}** · SPD **${pStats.spd}** *(LC: ${formatCoins(pStats.power)})*`,
      `🌟 **Tiến hóa:** ${evoText}`,
      '',
      `**Danh sách (${pets.length}/${cap} ô):**\n${listPreview}`
    ].join('\n'))
    .setThumbnail(getAssetUrl(getPetAssetName(selectedPet.species_id)))
    .setFooter({ text: `Mở rộng kho (+2 ô): ${upgCost}  •  💰 ${formatCoins(user.coins)} xu` });
}

export function buildPetFeedEmbed({ username, pet, fishList, itemMap, nowMs = Date.now() }) {
  const pStats = computePetStats(pet);
  const eff = getEffectiveStamina(pet, nowMs);
  const xpNeed = pet.level >= MAX_PET_LEVEL ? 0 : petXpToNextLevel(pet.level);
  const itemLines = PET_FOODS.map((f) => `${f.emoji} **${f.name}:** x${itemMap.get(f.id) || 0} — *${f.description}*`);

  return new EmbedBuilder()
    .setColor(0x10b981)
    .setTitle(`🍖 Cho Ăn & Tẩy Phẩm Chất · ${pStats.species.emoji} ${pet.nickname || pStats.species.name}`)
    .setDescription([
      `⭐ Cấp **${pet.level}/${MAX_PET_LEVEL}** (EXP: ${pet.level >= MAX_PET_LEVEL ? 'MAX' : `${pet.xp}/${xpNeed}`})  •  ❤️ Thể lực: **${eff.stamina}/100**  •  🧬 IV: **${pStats.ivGrade} (${pStats.ivSum}/60)**`,
      '',
      '**Vật phẩm Pet đang có:**',
      ...itemLines,
      '',
      fishList.length > 0
        ? `🐟 Có **${fishList.length}** con cá chưa khóa trong giỏ sẵn sàng cho ăn (cá 🔒 & cá 🐠 Bể cá luôn được bảo vệ).`
        : '🐟 Không có cá chưa khóa trong giỏ để cho ăn.'
    ].join('\n'))
    .setThumbnail(getAssetUrl(getPetAssetName(pet.species_id)))
    .setFooter({ text: `${username}  •  Cho ăn cá tươi vừa tăng EXP vừa hồi thể lực!` });
}

export function buildPetCraftEmbed({ username, user, itemMap, category = 'trap' }) {
  const mats = [
    ...['driftwood', 'glow_coral', 'pearl', 'sea_scale'].map((id) => `${ITEM_MAP[id].emoji} ${ITEM_MAP[id].name}: **${itemMap.get(id) || 0}**`),
    ...PET_MATERIALS.map((m) => `${m.emoji} ${m.name}: **${itemMap.get(m.id) || 0}**`),
    `💎 Đá Tiến Hóa: **${itemMap.get('evo_stone') || 0}**`
  ];
  const recipes = PET_RECIPES.filter((r) => r.category === category);
  const recipeLines = recipes.map((r) => {
    const ingTxt = r.ingredients.map((i) => `${getItemMeta(i.itemId).emoji}x${i.quantity}`).join(' + ');
    return `${r.emoji} **${r.name}** — ${ingTxt}${r.coinCost > 0 ? ` + ${formatCoins(r.coinCost)} xu` : ''}`;
  });
  const shopLines = PET_SHOP_ITEMS.map((it) => `${it.emoji} **${it.name}:** ${formatCoins(it.price)} xu *(đang có: ${itemMap.get(it.id) || 0})*`);

  return new EmbedBuilder()
    .setColor(0x8b5cf6)
    .setTitle(`🛠️ Kho & Chế Đồ Pet (${category.toUpperCase()})`)
    .addFields(
      { name: '🎒 Nguyên liệu hiện có', value: mats.join('\n'), inline: false },
      { name: '🔨 Công thức chế tạo (nhóm đang chọn)', value: recipeLines.join('\n') || '*Không có*', inline: false },
      { name: '🏪 Mua nhanh bằng Xu', value: shopLines.join('\n'), inline: false }
    )
    .setFooter({ text: `${username}  •  💰 ${formatCoins(user.coins)} xu` });
}

export function buildHuntPrepEmbed({ username, user, zone, weather, stats, fishList, itemMap, selectedTrapId = 'trap_rope' }) {
  const zonePets = PET_MAP;
  const targets = Object.values(zonePets).filter((p) => p.zoneId === zone.id);
  const trap = PET_TRAPS.find((t) => t.id === selectedTrapId) || PET_TRAPS[0];
  const targetLines = targets.map((p) => {
    const el = ELEMENT_MAP[p.element];
    const r = RARITIES[p.rarity];
    const pref = p.preferredWeather === weather.id ? ' ✨*(Đang hợp thời tiết +35%!)*' : '';
    return `${r.emoji} ${p.emoji} **${p.name}** (${el.emoji} ${el.name})${pref}`;
  });

  return new EmbedBuilder()
    .setColor(0x0ea5e9)
    .setTitle(`🏹 Chuẩn Bị Đi Săn · ${zone.emoji} ${zone.name}`)
    .setDescription([
      `🌤️ Thời tiết: ${weather.emoji} **${weather.name}**  •  📅 Chuyến săn hôm nay: **${stats.daily_hunts}/${HUNT_DAILY_CAP}**`,
      `🕸️ Lưới đang chọn: ${trap.emoji} **${trap.name}** *(còn **${itemMap.get(trap.id) || 0}**)*`,
      '',
      '**Thủy Thú xuất hiện tại khu vực này:**',
      ...targetLines,
      '',
      fishList.length > 0
        ? `🐟 Chọn **1 con cá mồi** bên dưới để lên đường (cá bậc cao tăng tỉ lệ gặp thú hiếm & tỉ lệ bắt!).`
        : '⚠️ Giỏ của bạn chưa có cá chưa khóa nào làm mồi! Hãy `/fish` câu vài con cá trước nhé.'
    ].join('\n'))
    .setImage(getAssetUrl(ASSET_NAMES.HUNT_PREP_GIF))
    .setFooter({ text: `${username}  •  💰 ${formatCoins(user.coins)} xu` });
}

export function buildHuntSessionEmbed({ username, session }) {
  const zone = ZONE_MAP[session.zoneId];
  const el = ELEMENT_MAP[session.species.element];
  const r = RARITIES[session.species.rarity];
  const stepNum = Math.min(session.sequence.length, session.stepIndex + 1);
  const expectedMove = HUNT_MOVES.find((m) => m.id === session.sequence[session.stepIndex]);
  const chancePct = Math.round((session.catchChance || 0.5) * 100);

  return new EmbedBuilder()
    .setColor(r.color)
    .setTitle(`🏹 Chuyến Săn · ${zone.emoji} ${zone.name}`)
    .setDescription([
      `Bạn đã đụng độ: ${r.emoji} ${session.species.emoji} **${session.species.name}** (${el.emoji} ${el.name} • **${r.name}**)`,
      `🎯 Tỉ lệ thu phục hiện tại: **${chancePct}%** *(Đúng ${session.hits}/${session.stepIndex} nhịp)*`,
      '',
      `**Bước ${stepNum}/${session.sequence.length}:** ${session.stepPrompts[session.stepIndex] || 'Chọn thao tác!'}`,
      `👉 Tín hiệu chuẩn: **${expectedMove?.emoji || ''} ${expectedMove?.label || ''}**`
    ].join('\n'))
    .setThumbnail(getAssetUrl(getPetAssetName(session.species.id)))
    .setImage(getAssetUrl(ASSET_NAMES.HUNT_ENCOUNTER_GIF))
    .setFooter({ text: `${username}  •  Hết hạn trong 20 giây` });
}

export function buildHuntResultEmbed({ username, result }) {
  const r = RARITIES[result.species.rarity];
  const thumbUrl = getAssetUrl(getPetAssetName(result.species.id));
  const resultImgUrl = getAssetUrl(getHuntResultGifName(result));

  if (result.caught && result.convertedToShards) {
    return new EmbedBuilder()
      .setColor(0xf59e0b)
      .setTitle(`🏹 Thu Phục Thành Công (Kho Pet Đầy) · ${result.species.emoji} ${result.species.name}`)
      .setDescription([
        `Kho Pet đã đầy nên hệ thống tự quy đổi thành:`,
        `✨ **+${result.convertShards + result.shardCount} Mảnh Linh Thú** & 🦷 **+${result.convertFang + result.fangCount} Nanh Thủy Thú**!`
      ].join('\n'))
      .setThumbnail(thumbUrl)
      .setImage(resultImgUrl)
      .setFooter({ text: `${username}  •  Vào Đội Pet để mở rộng kho chứa` });
  }

  if (result.caught) {
    const extra = (result.bonusDrops || []).map((d) => `${getItemMeta(d.itemId).emoji} ${getItemMeta(d.itemId).name} x${d.quantity}`).join(', ');
    return new EmbedBuilder()
      .setColor(0x10b981)
      .setTitle(`🎉 Thu Phục Thành Công! · ${r.emoji} ${result.species.emoji} ${result.species.name}`)
      .setDescription([
        `Đã thêm **#${result.pet.id} ${result.species.name}** vào kho Pet!`,
        `🧬 IV: HP **${result.pet.iv_hp}** · ATK **${result.pet.iv_atk}** · DEF **${result.pet.iv_def}** · SPD **${result.pet.iv_spd}**`,
        `🎁 Chiến lợi phẩm: 🦷 Nanh Thủy Thú x${result.fangCount}, ✨ Mảnh Linh Thú x${result.shardCount}${extra ? `, ${extra}` : ''}`
      ].join('\n'))
      .setThumbnail(thumbUrl)
      .setImage(resultImgUrl)
      .setFooter({ text: `${username}  •  Dùng Đội Pet để xuất chiến nhận nội tại Câu Cá` });
  }

  return new EmbedBuilder()
    .setColor(0x64748b)
    .setTitle(`💨 Thủy Thú Đã Chạy Thoát · ${result.species.emoji} ${result.species.name}`)
    .setDescription([
      `Rất tiếc! Tỉ lệ bắt lúc kết thúc là **${Math.round(result.catchChance * 100)}%**.`,
      `🎁 Nhặt được trên đường về: 🦷 Nanh Thủy Thú x${result.consolationFang}${result.bonusShard ? ', ✨ Mảnh Linh Thú x1' : ''}${result.deepSoul ? ', 🔮 Hồn Thủy Quái x1' : ''}`
    ].join('\n'))
    .setThumbnail(thumbUrl)
    .setImage(resultImgUrl)
    .setFooter({ text: `${username}  •  Chế tạo Lưới tốt hơn hoặc dùng cá hiếm làm mồi nhé!` });
}

export function buildArenaPveSelectEmbed({ username, activePet, stats }) {
  const pStats = activePet ? computePetStats(activePet) : null;
  return new EmbedBuilder()
    .setColor(0xef4444)
    .setTitle(`⚔️ Đấu Trường PvE · ${username}`)
    .setDescription([
      activePet
        ? `Pet xuất chiến: ${pStats.species.emoji} **${activePet.nickname || pStats.species.name}** (Lv.${activePet.level} · LC ${formatCoins(pStats.power)})`
        : '⚠️ Bạn chưa chọn **Pet xuất chiến**! Hãy vào Đội Pet để chọn 1 con trước.',
      `📅 Lượt PvE có thưởng hôm nay: **${stats.daily_pve_rewards}/${PVE_DAILY_REWARD_CAP}** *(cần 15 Thể lực/trận)*`,
      '',
      Object.values(PVE_TIERS).map((t) => `${t.emoji} **${t.name}** (Sức mạnh ×${t.scale}) — Thưởng **${formatCoins(t.coins)} xu** + nguyên liệu`).join('\n')
    ].join('\n'))
    .setThumbnail(getAssetUrl(activePet ? getPetAssetName(activePet.species_id) : ASSET_NAMES.IDLE_PNG))
    .setFooter({ text: 'Chọn độ khó bên dưới để bắt đầu ngay!' });
}

export function buildArenaInviteEmbed(invite) {
  const cEl = ELEMENT_MAP[invite.challengerStats.species.element];
  const oEl = ELEMENT_MAP[invite.opponentStats.species.element];
  return new EmbedBuilder()
    .setColor(0xf59e0b)
    .setTitle(`⚔️ Lời Mời Thách Đấu 1v1!`)
    .setDescription([
      `<@${invite.challengerId}> thách đấu <@${invite.opponentId}>!`,
      `💰 **Mức cược:** ${invite.bet > 0 ? `**${formatCoins(invite.bet)} xu** *(phí sàn 5% tổng pot)*` : '**Đánh vui (0 xu)**'}`,
      '',
      `🔵 **${invite.challengerName}:** ${invite.challengerStats.species.emoji} ${invite.challengerStats.species.name} (${cEl.emoji} ${cEl.name} · LC ${formatCoins(invite.challengerStats.power)})`,
      `🔴 **${invite.opponentName}:** ${invite.opponentStats.species.emoji} ${invite.opponentStats.species.name} (${oEl.emoji} ${oEl.name} · LC ${formatCoins(invite.opponentStats.power)})`
    ].join('\n'))
    .setThumbnail(getAssetUrl(getPetAssetName(invite.challengerStats.species.id)))
    .setFooter({ text: 'Lời mời có hiệu lực trong 60 giây' });
}

export function buildArenaBattleEmbed({ match, settlement = null }) {
  const f1 = match.p1;
  const f2 = match.p2;
  const bar1 = renderProgressBar(f1.hp, f1.maxHp, 10);
  const bar2 = renderProgressBar(f2.hp, f2.maxHp, 10);
  const el1 = ELEMENT_MAP[f1.element];
  const el2 = ELEMENT_MAP[f2.element];

  if (match.finished && settlement) {
    const title = settlement.isDraw
      ? '🤝 Trận Đấu Kết Thúc — Hòa!'
      : `🏆 Chiến Thắng: ${settlement.winnerId === f1.userId ? f1.displayName : f2.displayName}!`;
    const rewardLines = [];
    if (settlement.isPve) {
      if (settlement.coinsGained > 0) {
        const items = (settlement.itemsGained || []).map((i) => `${getItemMeta(i.itemId).emoji}x${i.quantity}`).join(' ');
        rewardLines.push(`🎁 **Phần thưởng PvE:** +${formatCoins(settlement.coinsGained)} xu ${items}`);
      } else if (settlement.winnerId === f1.userId) {
        rewardLines.push('ℹ️ Đã hết lượt thưởng PvE có quà trong ngày (Pet vẫn nhận EXP).');
      }
    } else if (!settlement.isDraw) {
      rewardLines.push(`📈 **ELO:** +${settlement.eloDelta} / -${settlement.eloDelta}`);
      if (settlement.betSettled) {
        rewardLines.push(`💰 **Cược:** Người thắng nhận **+${formatCoins(settlement.netWinCoins)} xu** *(phí sàn ${formatCoins(settlement.fee)} xu)*`);
      } else if (settlement.betCanceled) {
        rewardLines.push('⚠️ *Cược xu bị hủy do số dư 1 bên không còn đủ mức cược lúc kết thúc.*');
      }
      if (settlement.winnerBonusCoins > 0) {
        const wItems = (settlement.winnerItems || []).map((i) => `${getItemMeta(i.itemId).emoji}x${i.quantity}`).join(' ');
        rewardLines.push(`🎁 **Thưởng PvP ngày:** +${formatCoins(settlement.winnerBonusCoins)} xu ${wItems}`);
      } else if (settlement.inPairCooldown) {
        rewardLines.push('⏱️ *Đang trong cooldown 10 phút cùng cặp đấu — không cộng thưởng ngày.*');
      }
    }

    const winnerSpecies = (settlement.winnerId === f1.userId ? f1 : f2).species;
    return new EmbedBuilder()
      .setColor(settlement.isDraw ? 0x64748b : 0x10b981)
      .setTitle(title)
      .setDescription([
        `${f1.species.emoji} **${f1.nickname}** (\`${f1.hp}/${f1.maxHp} HP\`) vs ${f2.species.emoji} **${f2.nickname}** (\`${f2.hp}/${f2.maxHp} HP\`)`,
        '',
        ...(match.lastLog || []),
        '',
        ...rewardLines
      ].join('\n'))
      .setThumbnail(getAssetUrl(getPetAssetName(winnerSpecies.id)))
      .setFooter({ text: 'Đấu Trường 1v1 · cauca-bot' });
  }

  const p1Picked = match.pendingActions.has(f1.userId) ? '✅' : '⏳';
  const p2Picked = match.isPve ? '🤖' : (match.pendingActions.has(f2.userId) ? '✅' : '⏳');
  const turnUnix = Math.floor((match.turnExpiresAt || Date.now()) / 1000);

  return new EmbedBuilder()
    .setColor(0xef4444)
    .setTitle(`⚔️ Đấu Trường 1v1 · Hiệp ${match.round}/${ARENA_MAX_ROUNDS}${match.bet > 0 ? ` · Cược ${formatCoins(match.bet)} xu` : ''}`)
    .setDescription([
      `**${f1.displayName}:** ${f1.species.emoji} ${f1.nickname} (${el1.emoji}) \`${bar1}\` **${f1.hp}/${f1.maxHp} HP** · Nộ \`${f1.rage}/100\`${f1.weatherMatched ? ' 🌦️' : ''} ${p1Picked}`,
      `**${f2.displayName}:** ${f2.species.emoji} ${f2.nickname} (${el2.emoji}) \`${bar2}\` **${f2.hp}/${f2.maxHp} HP** · Nộ \`${f2.rage}/100\`${f2.weatherMatched ? ' 🌦️' : ''} ${p2Picked}`,
      '',
      ...(match.lastLog || []),
      '',
      `⏳ Hết giờ chọn chiêu <t:${turnUnix}:R> *(Nộ ≥ 60 mới dùng được Kỹ Năng)*`
    ].join('\n'))
    .setThumbnail(getAssetUrl(getPetAssetName(f2.species.id)))
    .setFooter({ text: 'Lượt đồng thời: Thủ giảm 55% & phản 35% • Tụ Lực phá Thủ 1.35×' });
}
