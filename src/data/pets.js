export const ELEMENTS = [
  { id: 'water', name: 'Thủy', emoji: '💧', color: 0x0ea5e9, beats: 'fire', weakTo: 'shadow' },
  { id: 'fire', name: 'Hỏa', emoji: '🔥', color: 0xef4444, beats: 'thunder', weakTo: 'water' },
  { id: 'thunder', name: 'Lôi', emoji: '⚡', color: 0xf59e0b, beats: 'shadow', weakTo: 'fire' },
  { id: 'shadow', name: 'U Ám', emoji: '🌑', color: 0x8b5cf6, beats: 'water', weakTo: 'thunder' }
];

export const ELEMENT_MAP = Object.fromEntries(ELEMENTS.map((e) => [e.id, e]));

export function getElementMultiplier(attackerEl, defenderEl) {
  const meta = ELEMENT_MAP[attackerEl];
  if (!meta) return 1.0;
  if (meta.beats === defenderEl) return 1.2;
  if (meta.weakTo === defenderEl) return 0.85;
  return 1.0;
}

export const IV_GRADES = [
  { grade: 'SS', minSum: 56 },
  { grade: 'S', minSum: 48 },
  { grade: 'A', minSum: 36 },
  { grade: 'B', minSum: 24 },
  { grade: 'C', minSum: 0 }
];

export const PET_SPECIES = [
  // 1. Ao Làng
  {
    id: 'pet_turtle_moss',
    name: 'Rùa Rêu Cổ',
    emoji: '🐢',
    zoneId: 'ao_lang',
    element: 'water',
    rarity: 'rare',
    preferredWeather: 'rain',
    base: { hp: 135, atk: 22, def: 24, spd: 14 },
    growth: { hp: 10, atk: 2.2, def: 2.4, spd: 1.0 },
    skill: { name: 'Mai Thạch Giáp', rageCost: 60, mult: 1.45, effect: { type: 'self_def_up', pct: 0.30, turns: 2 }, desc: 'Đánh 1.45× & tự tăng +30% DEF trong 2 lượt' },
    fishingPassive: { luck: 4, aquariumBonus: 0.02 }
  },
  {
    id: 'pet_crab_ember',
    name: 'Cua Lửa Đồng',
    emoji: '🦀',
    zoneId: 'ao_lang',
    element: 'fire',
    rarity: 'rare',
    preferredWeather: 'sunny',
    base: { hp: 110, atk: 28, def: 18, spd: 18 },
    growth: { hp: 8, atk: 2.8, def: 1.7, spd: 1.4 },
    skill: { name: 'Kẹp Nung Đỏ', rageCost: 60, mult: 1.55, effect: { type: 'burn', pctMaxHp: 0.08, turns: 2 }, desc: 'Đánh 1.55× & Thiêu Đốt 8% maxHP/lượt trong 2 lượt' },
    fishingPassive: { luck: 5, sellBonus: 0.02 }
  },
  {
    id: 'pet_eel_spark',
    name: 'Lươn Tia Chớp',
    emoji: '⚡',
    zoneId: 'ao_lang',
    element: 'thunder',
    rarity: 'epic',
    preferredWeather: 'storm',
    base: { hp: 105, atk: 30, def: 15, spd: 26 },
    growth: { hp: 8, atk: 3.0, def: 1.5, spd: 2.0 },
    skill: { name: 'Xung Điện Xoáy', rageCost: 60, mult: 1.50, effect: { type: 'pierce_def', pct: 0.35 }, desc: 'Đánh 1.50×, xuyên 35% DEF' },
    fishingPassive: { luck: 8, cooldownReductionMs: 60 }
  },

  // 2. Sông Lớn
  {
    id: 'pet_croc_mud',
    name: 'Cá Sấu Phù Sa',
    emoji: '🐊',
    zoneId: 'song_lon',
    element: 'water',
    rarity: 'rare',
    preferredWeather: 'rain',
    base: { hp: 145, atk: 26, def: 23, spd: 15 },
    growth: { hp: 11, atk: 2.6, def: 2.2, spd: 1.1 },
    skill: { name: 'Hàm Nghiền', rageCost: 60, mult: 1.55, effect: { type: 'target_atk_down', pct: 0.20, turns: 2 }, desc: 'Đánh 1.55× & giảm 20% ATK đối thủ 2 lượt' },
    fishingPassive: { luck: 6, giantBonus: 0.01 }
  },
  {
    id: 'pet_fox_river',
    name: 'Hồ Ly Lửa Sông',
    emoji: '🦊',
    zoneId: 'song_lon',
    element: 'fire',
    rarity: 'epic',
    preferredWeather: 'sunny',
    base: { hp: 115, atk: 33, def: 16, spd: 24 },
    growth: { hp: 9, atk: 3.2, def: 1.6, spd: 1.8 },
    skill: { name: 'Hỏa Ảnh Bộc', rageCost: 60, mult: 1.65, effect: { type: 'first_strike_bonus', bonusPct: 0.15 }, desc: 'Đánh 1.65× (+15% sát thương nếu ra trước)' },
    fishingPassive: { luck: 10, sellBonus: 0.03 }
  },
  {
    id: 'pet_catfish_storm',
    name: 'Ngư Lôi Sông Cái',
    emoji: '🐡',
    zoneId: 'song_lon',
    element: 'thunder',
    rarity: 'epic',
    preferredWeather: 'storm',
    base: { hp: 125, atk: 31, def: 19, spd: 22 },
    growth: { hp: 10, atk: 3.0, def: 1.8, spd: 1.6 },
    skill: { name: 'Sấm Ngầm', rageCost: 60, mult: 1.55, effect: { type: 'heal_max_hp', pct: 0.15 }, desc: 'Đánh 1.55× & hồi 15% maxHP bản thân' },
    fishingPassive: { luck: 9, cooldownReductionMs: 80, chestBonus: 0.03 }
  },

  // 3. Bờ Biển
  {
    id: 'pet_dolphin_tide',
    name: 'Cá Heo Triều Cường',
    emoji: '🐬',
    zoneId: 'bo_bien',
    element: 'water',
    rarity: 'epic',
    preferredWeather: 'rain',
    base: { hp: 130, atk: 29, def: 21, spd: 25 },
    growth: { hp: 10, atk: 2.9, def: 2.0, spd: 1.9 },
    skill: { name: 'Sóng Âm Chữa Lành', rageCost: 60, mult: 1.45, effect: { type: 'heal_max_hp', pct: 0.20 }, desc: 'Đánh 1.45× & hồi 20% maxHP' },
    fishingPassive: { luck: 11, aquariumBonus: 0.04, afkSpeedBonusMs: 2000 }
  },
  {
    id: 'pet_mantis_flame',
    name: 'Tôm Tít Hỏa Quyền',
    emoji: '🦞',
    zoneId: 'bo_bien',
    element: 'fire',
    rarity: 'epic',
    preferredWeather: 'sunny',
    base: { hp: 120, atk: 36, def: 18, spd: 23 },
    growth: { hp: 9, atk: 3.4, def: 1.7, spd: 1.7 },
    skill: { name: 'Quyền Xung Kích', rageCost: 60, mult: 1.70, effect: { type: 'bonus_crit', pct: 0.15 }, desc: 'Đánh 1.70×, cộng +15% chí mạng' },
    fishingPassive: { luck: 12, giantBonus: 0.015 }
  },
  {
    id: 'pet_octopus_shade',
    name: 'Bạch Tuộc Mực Đen',
    emoji: '🐙',
    zoneId: 'bo_bien',
    element: 'shadow',
    rarity: 'legendary',
    preferredWeather: 'blood_moon',
    base: { hp: 140, atk: 35, def: 22, spd: 24 },
    growth: { hp: 11, atk: 3.4, def: 2.1, spd: 1.8 },
    skill: { name: 'Màn Mực Hút Hồn', rageCost: 60, mult: 1.60, effect: { type: 'lifesteal', pct: 0.30 }, desc: 'Đánh 1.60× & hút máu 30% sát thương gây ra' },
    fishingPassive: { luck: 15, chestBonus: 0.06, sellBonus: 0.04 }
  },

  // 4. Rạn San Hô
  {
    id: 'pet_seahorse_volt',
    name: 'Hải Mã Sấm Sét',
    emoji: '🐴',
    zoneId: 'ran_san_ho',
    element: 'thunder',
    rarity: 'epic',
    preferredWeather: 'storm',
    base: { hp: 122, atk: 34, def: 19, spd: 28 },
    growth: { hp: 9, atk: 3.3, def: 1.8, spd: 2.1 },
    skill: { name: 'Lôi Thương', rageCost: 60, mult: 1.60, effect: { type: 'priority' }, desc: 'Đánh 1.60× & luôn ra đòn trước trong lượt kỹ năng' },
    fishingPassive: { luck: 13, cooldownReductionMs: 120 }
  },
  {
    id: 'pet_phoenix_coral',
    name: 'Phượng Hoàng San Hô',
    emoji: '🦚',
    zoneId: 'ran_san_ho',
    element: 'fire',
    rarity: 'legendary',
    preferredWeather: 'sunny',
    base: { hp: 138, atk: 38, def: 21, spd: 26 },
    growth: { hp: 11, atk: 3.6, def: 2.0, spd: 1.9 },
    skill: { name: 'Lửa Tái Sinh', rageCost: 60, mult: 1.65, effect: { type: 'heal_max_hp', pct: 0.18 }, desc: 'Đánh 1.65× & hồi 18% maxHP' },
    fishingPassive: { luck: 16, aquariumBonus: 0.05, afkSpeedBonusMs: 3000 }
  },
  {
    id: 'pet_unicorn_sea',
    name: 'Kỳ Lân Ngọc Bích',
    emoji: '🦄',
    zoneId: 'ran_san_ho',
    element: 'water',
    rarity: 'legendary',
    preferredWeather: 'rain',
    base: { hp: 155, atk: 35, def: 26, spd: 23 },
    growth: { hp: 12, atk: 3.3, def: 2.5, spd: 1.7 },
    skill: { name: 'Thánh Thủy Hộ Mệnh', rageCost: 60, mult: 1.55, effect: { type: 'self_def_up_cleanse', pct: 0.25, turns: 2 }, desc: 'Đánh 1.55×, +25% DEF 2 lượt & giải Thiêu Đốt' },
    fishingPassive: { luck: 17, giantBonus: 0.025 }
  },

  // 5. Vực Sâu
  {
    id: 'pet_eel_abyss',
    name: 'Giao Long Lôi Vực',
    emoji: '🐉',
    zoneId: 'vuc_sau',
    element: 'thunder',
    rarity: 'legendary',
    preferredWeather: 'storm',
    base: { hp: 142, atk: 40, def: 21, spd: 29 },
    growth: { hp: 11, atk: 3.8, def: 2.0, spd: 2.2 },
    skill: { name: 'Thiên Lôi Giáng', rageCost: 60, mult: 1.75, effect: { type: 'pierce_def', pct: 0.40 }, desc: 'Đánh 1.75×, xuyên 40% DEF' },
    fishingPassive: { luck: 19, cooldownReductionMs: 150, afkSpeedBonusMs: 4000 }
  },
  {
    id: 'pet_kraken_abyss',
    name: 'Kraken Bóng Tối',
    emoji: '🦑',
    zoneId: 'vuc_sau',
    element: 'shadow',
    rarity: 'mythic',
    preferredWeather: 'blood_moon',
    base: { hp: 175, atk: 42, def: 26, spd: 24 },
    growth: { hp: 13, atk: 4.0, def: 2.4, spd: 1.8 },
    skill: { name: 'Xúc Tu Hắc Ám', rageCost: 60, mult: 1.70, effect: { type: 'lifesteal_atk_down', lifestealPct: 0.35, atkDownPct: 0.15, turns: 2 }, desc: 'Đánh 1.70×, hút máu 35% & giảm 15% ATK đối thủ 2 lượt' },
    fishingPassive: { luck: 22, giantBonus: 0.035, chestBonus: 0.10 }
  },
  {
    id: 'pet_dragon_tide',
    name: 'Thủy Long Vực Thẳm',
    emoji: '🐲',
    zoneId: 'vuc_sau',
    element: 'water',
    rarity: 'mythic',
    preferredWeather: 'blood_moon',
    base: { hp: 168, atk: 44, def: 25, spd: 27 },
    growth: { hp: 13, atk: 4.1, def: 2.3, spd: 2.0 },
    skill: { name: 'Long Triều Hủy Diệt', rageCost: 60, mult: 1.80, effect: { type: 'heal_max_hp', pct: 0.15 }, desc: 'Đánh 1.80× & hồi 15% maxHP' },
    fishingPassive: { luck: 24, aquariumBonus: 0.06, sellBonus: 0.05 }
  }
];

export const PET_MAP = Object.fromEntries(PET_SPECIES.map((p) => [p.id, p]));
