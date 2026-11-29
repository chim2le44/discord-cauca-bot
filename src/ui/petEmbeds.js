import { FISH_MAP, RARITIES } from '../data/fish.js';
import { ITEM_MAP } from '../data/items.js';
import { ELEMENT_MAP, PET_MAP } from '../data/pets.js';
import { PET_FOODS, PET_ITEM_MAP, PET_MATERIALS, PET_RECIPES, PET_SHOP_ITEMS, PET_TRAPS } from '../data/petItems.js';
import { ZONE_MAP } from '../data/zones.js';
import { ARENA_MAX_ROUNDS, PVE_DAILY_REWARD_CAP, PVE_TIERS, PVP_DAILY_REWARD_CAP } from '../game/arena.js';
import { HUNT_DAILY_CAP, HUNT_MOVES } from '../game/hunt.js';
import { computePetStats, getEffectiveStamina, getPetCapacityUpgradeCost, MAX_PET_CAPACITY, MAX_PET_LEVEL, petXpToNextLevel } from '../game/pet.js';
import { ASSET_NAMES, getAssetUrl, getHuntResultGifName, getPetAssetName, getUniqueAssetFiles } from './assets.js';
import { formatCoins, renderProgressBar, THEME } from './theme.js';
import { card, gallery, sectionThumb, sep, subtext, text, v2Payload } from './v2.js';
import {
  buildArenaBattleComponents,
  buildArenaInviteComponents,
  buildArenaPveSelectComponents,
  buildHuntPrepComponents,
  buildHuntResultComponents,
  buildHuntSessionComponents,
  buildPetCraftComponents,
  buildPetFeedComponents,
  buildPetHubComponents,
  buildPetTeamComponents
} from './petComponents.js';

function getItemMeta(id) {
  return ITEM_MAP[id] || PET_ITEM_MAP[id] || { name: id, emoji: '📦' };
}

function formatPetTitle(pet, stats) {
  const stars = '★'.repeat(pet.stars || 1);
  const name = pet.nickname || stats.species.name;
  const el = ELEMENT_MAP[stats.species.element];
  return `${stats.species.emoji} ${name} ${stars} (Lv.${pet.level}) · ${el.emoji} ${el.name}`;
}

export function buildPetHubViewPayload({ username, userId = user?.user_id, user, activePet, stats, bonuses, petCount, nowMs = Date.now() }) {
  const cap = user.pet_capacity ?? 6;
  if (!activePet) {
    const emptyMsg = petCount === 0
      ? 'Bạn chưa chọn **Thủy Thú đồng hành**! Bấm **🏹 Đi Săn** (cần `1 cá tươi + 1 Lưới Săn`) để thu phục Thủy Thú đầu tiên.'
      : `Bạn chưa chọn **Thủy Thú đồng hành** (hiện có **${petCount}/${cap}** trong kho) — bấm **🐾 Đội Pet** để chọn xuất chiến.`;
    const c = card(THEME.ocean, [
      sectionThumb(
        [
          `## 🐾 Trung Tâm Pet & Đấu Trường · ${username}`,
          emptyMsg
        ],
        getAssetUrl(ASSET_NAMES.IDLE_PNG),
        username
      ),
      sep(),
      text(`🏆 **PvP ELO:** **${formatCoins(stats.elo)}** (${stats.pvp_wins}W-${stats.pvp_losses}L) · 🏹 **Săn:** **${stats.daily_hunts}/${HUNT_DAILY_CAP}** · ⚔️ **PvE:** **${stats.daily_pve_rewards}/${PVE_DAILY_REWARD_CAP}** · **PvP:** **${stats.daily_pvp_rewards}/${PVP_DAILY_REWARD_CAP}**`),
      subtext(`💰 ${formatCoins(user.coins)} xu · Gõ /dau @người_chơi để thách đấu 1v1`),
      sep(),
      ...buildPetHubComponents(userId, false)
    ]);
    return v2Payload({ components: [c], files: getUniqueAssetFiles(ASSET_NAMES.IDLE_PNG) });
  }

  const pStats = computePetStats(activePet);
  const eff = getEffectiveStamina(activePet, nowMs);
  const el = ELEMENT_MAP[pStats.species.element];
  const fmtPct = (v) => Number((v * 100).toFixed(1));
  const passiveParts = [];
  if (bonuses.luckBonus > 0) passiveParts.push(`+${bonuses.luckBonus} Luck`);
  if (bonuses.giantBonus > 0) passiveParts.push(`+${fmtPct(bonuses.giantBonus)}% Khổng Lồ`);
  if (bonuses.cooldownReductionMs > 0) passiveParts.push(`-${bonuses.cooldownReductionMs}ms hồi chiêu`);
  if (bonuses.sellBonus > 0) passiveParts.push(`+${fmtPct(bonuses.sellBonus)}% giá bán`);
  if (bonuses.aquariumBonus > 0) passiveParts.push(`+${fmtPct(bonuses.aquariumBonus)}% xu Bể cá`);
  if (bonuses.afkSpeedBonusMs > 0) passiveParts.push(`-${Math.round(bonuses.afkSpeedBonusMs / 1000)}s AFK`);
  if (bonuses.chestBonus > 0) passiveParts.push(`+${fmtPct(bonuses.chestBonus)}% Rương`);

  const gearList = [activePet.equip_collar, activePet.equip_armor, activePet.equip_crest]
    .map((id) => (id ? `${getItemMeta(id).emoji} ${getItemMeta(id).name}` : '*Trống*'))
    .join(' · ');

  const petImg = getPetAssetName(activePet.species_id);
  const c = card(el.color, [
    sectionThumb(
      [
        `## 🐾 Trung Tâm Pet · ${formatPetTitle(activePet, pStats)}`,
        `❤️ **Thể lực:** \`${eff.stamina}/100\` *(+10/30p)* · ⚡ **Lực chiến:** \`${formatCoins(pStats.power)}\` · 🧬 **IV:** \`${pStats.ivGrade} (${pStats.ivSum}/60)\``,
        `📊 HP **${pStats.maxHp}** · ATK **${pStats.atk}** · DEF **${pStats.def}** · SPD **${pStats.spd}**`
      ],
      getAssetUrl(petImg),
      pStats.species.name
    ),
    sep(),
    text([
      `✨ **Chiêu riêng (60 Nộ):** **${pStats.species.skill.name}** — *${pStats.species.skill.desc}*`,
      `🎣 **Nội tại Câu Cá:** ${passiveParts.length > 0 ? passiveParts.join(' · ') : '*Chưa có*'}${bonuses.weatherMatched ? ' ✨ *(Hợp thời tiết ×1.25)*' : ''}`,
      `🧰 **Trang bị:** ${gearList}`,
      `🐾 **Kho Pet:** **${petCount}/${cap}** · 🏆 **ELO:** **${formatCoins(stats.elo)}** (${stats.pvp_wins}W-${stats.pvp_losses}L) · 📅 Săn **${stats.daily_hunts}/${HUNT_DAILY_CAP}** · PvE **${stats.daily_pve_rewards}/${PVE_DAILY_REWARD_CAP}** · PvP **${stats.daily_pvp_rewards}/${PVP_DAILY_REWARD_CAP}**`
    ].join('\n')),
    subtext(`💰 ${formatCoins(user.coins)} xu · Gõ /dau @người_chơi [xu] để thách đấu 1v1`),
    sep(),
    ...buildPetHubComponents(userId, true)
  ]);
  return v2Payload({ components: [c], files: getUniqueAssetFiles(petImg) });
}

export function buildPetTeamViewPayload({ username, userId = user?.user_id, pets, selectedPet, user, itemMap = new Map(), nowMs = Date.now() }) {
  const cap = user.pet_capacity ?? 6;
  const upgCost = cap >= MAX_PET_CAPACITY ? 'Đã tối đa' : `${formatCoins(getPetCapacityUpgradeCost(cap))} xu (+2 ô)`;

  if (!selectedPet) {
    const c = card(THEME.muted, [
      text(`## 🐾 Đội Pet của ${username} (0/${cap})`),
      text('Kho Pet của bạn đang trống. Hãy bấm **🏹 Đi Săn** để bắt Thủy Thú nhé!'),
      subtext(`Mở rộng kho: ${upgCost}`),
      sep(),
      ...buildPetTeamComponents(userId, pets, null, user, itemMap)
    ]);
    return v2Payload({ components: [c] });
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

  const petImg = getPetAssetName(selectedPet.species_id);
  const c = card(ELEMENT_MAP[pStats.species.element].color, [
    sectionThumb(
      [
        `## 🐾 Chi Tiết Pet #${selectedPet.id} · ${formatPetTitle(selectedPet, pStats)}`,
        `${isActive ? '⭐ **Đang xuất chiến**' : '💤 Đang nghỉ'} · ${selectedPet.locked ? '🔒 Đang khóa' : '🔓 Chưa khóa'} · ❤️ **${eff.stamina}/100**`,
        `📈 **EXP:** \`${xpText}\` · 🧬 **IV:** \`${pStats.ivGrade}\` *(HP:${selectedPet.iv_hp} ATK:${selectedPet.iv_atk} DEF:${selectedPet.iv_def} SPD:${selectedPet.iv_spd})*`
      ],
      getAssetUrl(petImg),
      pStats.species.name
    ),
    sep(),
    text([
      `⚔️ **Chỉ số:** HP **${pStats.maxHp}** · ATK **${pStats.atk}** · DEF **${pStats.def}** · SPD **${pStats.spd}** *(LC: ${formatCoins(pStats.power)})*`,
      `🌟 **Tiến hóa:** ${evoText}`,
      `**Danh sách (${pets.length}/${cap} ô):**\n${listPreview}`
    ].join('\n')),
    subtext(`Mở rộng kho (+2 ô): ${upgCost} · 💰 ${formatCoins(user.coins)} xu`),
    sep(),
    ...buildPetTeamComponents(userId, pets, selectedPet, user, itemMap)
  ]);
  return v2Payload({ components: [c], files: getUniqueAssetFiles(petImg) });
}

export function buildPetFeedViewPayload({ username, userId, pet, fishList, itemMap, nowMs = Date.now() }) {
  const pStats = computePetStats(pet);
  const eff = getEffectiveStamina(pet, nowMs);
  const xpNeed = pet.level >= MAX_PET_LEVEL ? 0 : petXpToNextLevel(pet.level);
  const itemLines = PET_FOODS.map((f) => `${f.emoji} **${f.name}:** x${itemMap.get(f.id) || 0} — *${f.description}*`);
  const petImg = getPetAssetName(pet.species_id);

  const c = card(THEME.emerald, [
    sectionThumb(
      [
        `## 🍖 Cho Ăn & Tẩy Phẩm Chất · ${pStats.species.emoji} ${pet.nickname || pStats.species.name}`,
        `⭐ Cấp **${pet.level}/${MAX_PET_LEVEL}** (${pet.level >= MAX_PET_LEVEL ? 'MAX' : `${pet.xp}/${xpNeed}`}) · ❤️ **${eff.stamina}/100** · 🧬 **${pStats.ivGrade} (${pStats.ivSum}/60)**`
      ],
      getAssetUrl(petImg),
      pStats.species.name
    ),
    sep(),
    text([
      '**Vật phẩm Pet đang có:**',
      ...itemLines,
      fishList.length > 0
        ? `🐟 Có **${fishList.length}** con cá chưa khóa trong giỏ sẵn sàng cho ăn (cá 🔒 & cá 🐠 Bể cá luôn được bảo vệ).`
        : '🐟 Không có cá chưa khóa trong giỏ để cho ăn.'
    ].join('\n')),
    subtext(`${username} · Cho ăn cá tươi vừa tăng EXP vừa hồi thể lực!`),
    sep(),
    ...buildPetFeedComponents(userId, pet, fishList, itemMap)
  ]);
  return v2Payload({ components: [c], files: getUniqueAssetFiles(petImg) });
}

export function buildPetCraftViewPayload({ username, userId = user?.user_id, user, itemMap, category = 'trap' }) {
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

  const c = card(THEME.craft, [
    text(`## 🛠️ Kho & Chế Đồ Pet (${category.toUpperCase()})`),
    text(`**🎒 Nguyên liệu:**\n${mats.join(' · ')}`),
    sep(),
    text(`**🔨 Công thức (${category}):**\n${recipeLines.join('\n') || '*Không có*'}`),
    text(`**🏪 Mua nhanh bằng Xu:**\n${shopLines.join('\n')}`),
    subtext(`${username} · 💰 ${formatCoins(user.coins)} xu`),
    sep(),
    ...buildPetCraftComponents(userId, category)
  ]);
  return v2Payload({ components: [c] });
}

export function buildHuntPrepViewPayload({
  username,
  userId = user?.user_id,
  user,
  zone,
  unlockedZones = ['ao_lang'],
  weather,
  stats,
  fishList,
  itemMap,
  selectedTrapId = 'trap_rope'
}) {
  const targets = Object.values(PET_MAP).filter((p) => p.zoneId === zone.id);
  const trap = PET_TRAPS.find((t) => t.id === selectedTrapId) || PET_TRAPS[0];
  const targetLines = targets.map((p) => {
    const el = ELEMENT_MAP[p.element];
    const r = RARITIES[p.rarity];
    const pref = p.preferredWeather === weather.id ? ' ✨*(Đang hợp thời tiết +35%!)*' : '';
    return `${r.emoji} ${p.emoji} **${p.name}** (${el.emoji} ${el.name})${pref}`;
  });

  const c = card(THEME.ocean, [
    text(`## 🏹 Chuẩn Bị Đi Săn · ${zone.emoji} ${zone.name}`),
    subtext(`🌤️ Thời tiết: ${weather.emoji} ${weather.name} · 📅 Săn hôm nay: ${stats.daily_hunts}/${HUNT_DAILY_CAP} · 🕸️ ${trap.emoji} ${trap.name} (còn ${itemMap.get(trap.id) || 0})`),
    sep(),
    text([
      '**Thủy Thú xuất hiện tại khu vực này:**',
      ...targetLines,
      fishList.length > 0
        ? '🐟 Chọn **1 con cá mồi** bên dưới để lên đường (cá bậc cao tăng tỉ lệ gặp thú hiếm & tỉ lệ bắt!).'
        : '⚠️ Giỏ của bạn chưa có cá chưa khóa nào làm mồi! Hãy `/fish` câu vài con cá trước nhé.'
    ].join('\n')),
    gallery([getAssetUrl(ASSET_NAMES.HUNT_PREP_GIF)]),
    subtext(`${username} · 💰 ${formatCoins(user.coins)} xu`),
    sep(),
    ...buildHuntPrepComponents(userId, unlockedZones, zone.id, fishList, itemMap, selectedTrapId)
  ]);
  return v2Payload({ components: [c], files: getUniqueAssetFiles(ASSET_NAMES.HUNT_PREP_GIF) });
}

export function buildHuntSessionView({ username, userId, session }) {
  const zone = ZONE_MAP[session.zoneId];
  const el = ELEMENT_MAP[session.species.element];
  const r = RARITIES[session.species.rarity];
  const stepNum = Math.min(session.sequence.length, session.stepIndex + 1);
  const expectedMove = HUNT_MOVES.find((m) => m.id === session.sequence[session.stepIndex]);
  const chancePct = Math.round((session.catchChance || 0.5) * 100);
  const petImg = getPetAssetName(session.species.id);

  const c = card(r.color, [
    sectionThumb(
      [
        `## 🏹 Chuyến Săn · ${zone.emoji} ${zone.name}`,
        `Đụng độ: ${r.emoji} ${session.species.emoji} **${session.species.name}** (${el.emoji} ${el.name} · **${r.name}**)`,
        `🎯 Tỉ lệ thu phục: **${chancePct}%** *(Đúng ${session.hits}/${session.stepIndex} nhịp)*`
      ],
      getAssetUrl(petImg),
      session.species.name
    ),
    sep(),
    text([
      `**Bước ${stepNum}/${session.sequence.length}:** ${session.stepPrompts[session.stepIndex] || 'Chọn thao tác!'}`,
      `👉 Tín hiệu chuẩn: **${expectedMove?.emoji || ''} ${expectedMove?.label || ''}**`
    ].join('\n')),
    gallery([getAssetUrl(ASSET_NAMES.HUNT_ENCOUNTER_GIF)]),
    subtext(`${username} · Hết hạn trong 20 giây`),
    sep(),
    ...buildHuntSessionComponents(userId)
  ]);
  return v2Payload({
    components: [c],
    files: getUniqueAssetFiles(petImg, ASSET_NAMES.HUNT_ENCOUNTER_GIF)
  });
}

export function buildHuntResultView({ username, userId, result }) {
  const r = RARITIES[result.species.rarity];
  const petImg = getPetAssetName(result.species.id);
  const resultGif = getHuntResultGifName(result);
  const thumbUrl = getAssetUrl(petImg);
  const resultImgUrl = getAssetUrl(resultGif);

  let accent = THEME.muted;
  let headerLines;
  let footerTxt;

  if (result.caught && result.convertedToShards) {
    accent = THEME.gold;
    headerLines = [
      `## 🏹 Thu Phục Thành Công (Kho Đầy) · ${result.species.emoji} ${result.species.name}`,
      'Kho Pet đã đầy nên hệ thống tự quy đổi thành:',
      `✨ **+${result.convertShards + result.shardCount} Mảnh Linh Thú** & 🦷 **+${result.convertFang + result.fangCount} Nanh Thủy Thú**!`
    ];
    footerTxt = `${username} · Vào Đội Pet để mở rộng kho chứa`;
  } else if (result.caught) {
    accent = THEME.emerald;
    const extra = (result.bonusDrops || []).map((d) => `${getItemMeta(d.itemId).emoji} ${getItemMeta(d.itemId).name} x${d.quantity}`).join(', ');
    headerLines = [
      `## 🎉 Thu Phục Thành Công! · ${r.emoji} ${result.species.emoji} ${result.species.name}`,
      `Đã thêm **#${result.pet.id} ${result.species.name}** vào kho Pet! (IV: HP ${result.pet.iv_hp} · ATK ${result.pet.iv_atk} · DEF ${result.pet.iv_def} · SPD ${result.pet.iv_spd})`,
      `🎁 Chiến lợi phẩm: 🦷 Nanh x${result.fangCount}, ✨ Mảnh x${result.shardCount}${extra ? `, ${extra}` : ''}`
    ];
    footerTxt = `${username} · Dùng Đội Pet để xuất chiến nhận nội tại Câu Cá`;
  } else {
    headerLines = [
      `## 💨 Thủy Thú Đã Chạy Thoát · ${result.species.emoji} ${result.species.name}`,
      `Rất tiếc! Tỉ lệ bắt lúc kết thúc là **${Math.round(result.catchChance * 100)}%**.`,
      `🎁 Nhặt trên đường về: 🦷 Nanh x${result.consolationFang}${result.bonusShard ? ', ✨ Mảnh x1' : ''}${result.deepSoul ? ', 🔮 Hồn x1' : ''}`
    ];
    footerTxt = `${username} · Chế tạo Lưới tốt hơn hoặc dùng cá hiếm làm mồi nhé!`;
  }

  const c = card(accent, [
    sectionThumb(headerLines, thumbUrl, result.species.name),
    gallery([resultImgUrl]),
    subtext(footerTxt),
    sep(),
    ...buildHuntResultComponents(userId)
  ]);
  return v2Payload({
    components: [c],
    files: getUniqueAssetFiles(petImg, resultGif)
  });
}

export function buildArenaPveSelectView({ username, userId, activePet, stats }) {
  const pStats = activePet ? computePetStats(activePet) : null;
  const imgFile = activePet ? getPetAssetName(activePet.species_id) : ASSET_NAMES.IDLE_PNG;
  const c = card(THEME.danger, [
    sectionThumb(
      [
        `## ⚔️ Đấu Trường PvE · ${username}`,
        activePet
          ? `Pet xuất chiến: ${pStats.species.emoji} **${activePet.nickname || pStats.species.name}** (Lv.${activePet.level} · LC ${formatCoins(pStats.power)})`
          : '⚠️ Bạn chưa chọn **Pet xuất chiến**! Hãy vào Đội Pet để chọn 1 con trước.',
        `📅 Lượt PvE có thưởng hôm nay: **${stats.daily_pve_rewards}/${PVE_DAILY_REWARD_CAP}** *(cần 15 Thể lực/trận)*`
      ],
      getAssetUrl(imgFile),
      username
    ),
    sep(),
    text(Object.values(PVE_TIERS).map((t) => `${t.emoji} **${t.name}** (Sức mạnh ×${t.scale}) — Thưởng **${formatCoins(t.coins)} xu** + nguyên liệu`).join('\n')),
    subtext('Chọn độ khó bên dưới để bắt đầu ngay!'),
    sep(),
    ...buildArenaPveSelectComponents(userId)
  ]);
  return v2Payload({ components: [c], files: getUniqueAssetFiles(imgFile) });
}

export function buildArenaInviteView(invite, { disabled = false, statusNotice = '' } = {}) {
  const cEl = ELEMENT_MAP[invite.challengerStats.species.element];
  const oEl = ELEMENT_MAP[invite.opponentStats.species.element];
  const petImg = getPetAssetName(invite.challengerStats.species.id);

  const items = [
    sectionThumb(
      [
        '## ⚔️ Lời Mời Thách Đấu 1v1!',
        `<@${invite.challengerId}> thách đấu <@${invite.opponentId}>!`,
        `💰 **Mức cược:** ${invite.bet > 0 ? `**${formatCoins(invite.bet)} xu** *(phí sàn 5% tổng pot)*` : '**Đánh vui (0 xu)**'}`
      ],
      getAssetUrl(petImg),
      invite.challengerStats.species.name
    ),
    sep(),
    text([
      `🔵 **${invite.challengerName}:** ${invite.challengerStats.species.emoji} ${invite.challengerStats.species.name} (${cEl.emoji} ${cEl.name} · LC ${formatCoins(invite.challengerStats.power)})`,
      `🔴 **${invite.opponentName}:** ${invite.opponentStats.species.emoji} ${invite.opponentStats.species.name} (${oEl.emoji} ${oEl.name} · LC ${formatCoins(invite.opponentStats.power)})`
    ].join('\n'))
  ];

  if (statusNotice) {
    items.push(text(statusNotice));
  }
  items.push(
    subtext('Lời mời có hiệu lực trong 60 giây'),
    sep(),
    ...buildArenaInviteComponents(invite.id, disabled)
  );

  const accent = disabled && statusNotice ? THEME.muted : THEME.gold;
  return v2Payload({ components: [card(accent, items)], files: getUniqueAssetFiles(petImg) });
}

export function buildArenaBattleView({ match, settlement = null }) {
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
    const winImg = getPetAssetName(winnerSpecies.id);
    const c = card(settlement.isDraw ? THEME.muted : THEME.emerald, [
      sectionThumb(
        [
          `## ${title}`,
          `${f1.species.emoji} **${f1.nickname}** (\`${f1.hp}/${f1.maxHp} HP\`) vs ${f2.species.emoji} **${f2.nickname}** (\`${f2.hp}/${f2.maxHp} HP\`)`,
          rewardLines.join(' · ') || 'Trận đấu đã khép lại'
        ],
        getAssetUrl(winImg),
        winnerSpecies.name
      ),
      sep(),
      text((match.lastLog || []).join('\n') || '*Kết thúc trận đấu.*'),
      subtext('Đấu Trường 1v1 · cauca-bot'),
      sep(),
      ...buildArenaBattleComponents(match)
    ]);
    return v2Payload({ components: [c], files: getUniqueAssetFiles(winImg) });
  }

  const p1Picked = match.pendingActions.has(f1.userId) ? '✅' : '⏳';
  const p2Picked = match.isPve ? '🤖' : (match.pendingActions.has(f2.userId) ? '✅' : '⏳');
  const turnUnix = Math.floor((match.turnExpiresAt || Date.now()) / 1000);
  const p1Img = getPetAssetName(f1.species.id);
  const p2Img = getPetAssetName(f2.species.id);

  const card1 = card(THEME.danger, [
    text(`## ⚔️ Đấu Trường 1v1 · Hiệp ${match.round}/${ARENA_MAX_ROUNDS}${match.bet > 0 ? ` · Cược ${formatCoins(match.bet)} xu` : ''}`),
    sectionThumb(
      [
        `🔵 **${f1.displayName}** · ${f1.species.emoji} ${f1.nickname} (${el1.emoji}) ${p1Picked}`,
        `❤️ \`${bar1}\` **${f1.hp}/${f1.maxHp} HP** · ⚡ Nộ \`${f1.rage}/100\`${f1.weatherMatched ? ' 🌦️' : ''}`
      ],
      getAssetUrl(p1Img),
      f1.nickname
    ),
    sep(),
    sectionThumb(
      [
        `🔴 **${f2.displayName}** · ${f2.species.emoji} ${f2.nickname} (${el2.emoji}) ${p2Picked}`,
        `❤️ \`${bar2}\` **${f2.hp}/${f2.maxHp} HP** · ⚡ Nộ \`${f2.rage}/100\`${f2.weatherMatched ? ' 🌦️' : ''}`
      ],
      getAssetUrl(p2Img),
      f2.nickname
    )
  ]);

  const card2 = card(THEME.craft, [
    text((match.lastLog || []).join('\n') || '*Trận đấu bắt đầu! Hãy chọn chiêu thức cho hiệp này.*'),
    subtext(`⏳ Hết giờ chọn chiêu <t:${turnUnix}:R> · Nộ ≥ 60: Kỹ Năng · Thủ: -55% & phản 35% · Tụ Lực: phá Thủ 1.35×`),
    sep(),
    ...buildArenaBattleComponents(match)
  ]);

  return v2Payload({
    components: [card1, card2],
    files: getUniqueAssetFiles(p1Img, p2Img)
  });
}
