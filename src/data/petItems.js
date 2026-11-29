export const PET_MATERIALS = [
  { id: 'beast_fang', type: 'pet_material', name: 'Nanh Thủy Thú', emoji: '🦷', description: 'Vật phẩm rơi khi đi săn Thủy Thú hoặc đấu PvE.' },
  { id: 'abyss_soul', type: 'pet_material', name: 'Hồn Thủy Quái', emoji: '🔮', description: 'Rơi ở Bờ Biển, Rạn San Hô, Vực Sâu & Đấu Trường thắng.' },
  { id: 'spirit_shard', type: 'pet_material', name: 'Mảnh Linh Thú', emoji: '✨', description: 'Rơi khi Săn, Đấu Trường hoặc Phóng thích Pet.' }
];

export const PET_TRAPS = [
  { id: 'trap_rope', type: 'trap', name: 'Lưới Dây Gai', emoji: '🥅', price: 350, catchBonus: 0, rarityBonus: 0, description: 'Lưới săn cơ bản để bắt Thủy Thú.' },
  { id: 'trap_steel', type: 'trap', name: 'Bẫy Thép Biển', emoji: '⛓️', price: 1200, catchBonus: 0.10, rarityBonus: 15, description: '+10% tỉ lệ bắt, +15 độ hiếm khi săn.' },
  { id: 'trap_coral', type: 'trap', name: 'Lưới San Hô Cổ', emoji: '🌺', price: 3800, catchBonus: 0.20, rarityBonus: 35, description: '+20% tỉ lệ bắt, +35 độ hiếm khi săn.' },
  { id: 'trap_spirit', type: 'trap', name: 'Lưới Linh Hồn', emoji: '🕸️', price: 0, catchBonus: 0.30, rarityBonus: 65, description: 'Lưới chế tạo: +30% tỉ lệ bắt, +65 độ hiếm.' }
];

export const PET_FOODS = [
  { id: 'pet_cake', type: 'pet_food', name: 'Bánh Cá Thượng Hạng', emoji: '🍰', price: 900, expGain: 220, staminaGain: 45, description: '+220 EXP & +45 Thể lực cho Pet.' },
  { id: 'stamina_potion', type: 'pet_food', name: 'Bình Hồi Thể Lực', emoji: '🧪', price: 450, expGain: 0, staminaGain: 60, description: '+60 Thể lực cho Pet (tối đa 100).' },
  { id: 'iv_tonic', type: 'pet_food', name: 'Thuốc Tẩy Phẩm Chất', emoji: '🧬', price: 0, minIvSum: 30, description: 'Chế tạo: Roll lại 4 chỉ số IV (tổng tối thiểu 30/60).' }
];

export const PET_GEAR = [
  // Collar
  { id: 'collar_fang', type: 'pet_gear', slot: 'collar', name: 'Vòng Cổ Nanh Thú', emoji: '🦷', price: 0, combat: { atk: 8, spd: 3 }, fishing: { luck: 3 }, description: '+8 ATK, +3 SPD | +3 Luck câu cá' },
  { id: 'collar_coral', type: 'pet_gear', slot: 'collar', name: 'Vòng Cổ San Hô', emoji: '🌺', price: 0, combat: { atk: 16, spd: 6 }, fishing: { luck: 6, giantBonus: 0.01 }, description: '+16 ATK, +6 SPD | +6 Luck, +1% Khổng Lồ' },
  { id: 'collar_abyss', type: 'pet_gear', slot: 'collar', name: 'Vòng Cổ Vực Sâu', emoji: '🌑', price: 0, combat: { atk: 28, spd: 10 }, fishing: { luck: 10, cooldownReductionMs: 80 }, description: '+28 ATK, +10 SPD | +10 Luck, -80ms hồi chiêu' },

  // Armor
  { id: 'armor_driftwood', type: 'pet_gear', slot: 'armor', name: 'Giáp Gỗ Trôi', emoji: '🛡️', price: 0, combat: { hp: 40, def: 8 }, fishing: { aquariumBonus: 0.02 }, description: '+40 HP, +8 DEF | +2% xu Bể cá' },
  { id: 'armor_pearl', type: 'pet_gear', slot: 'armor', name: 'Giáp Ngọc Trai', emoji: '🦪', price: 0, combat: { hp: 80, def: 16 }, fishing: { aquariumBonus: 0.04, sellBonus: 0.02 }, description: '+80 HP, +16 DEF | +4% Bể cá, +2% giá bán' },
  { id: 'armor_dragon', type: 'pet_gear', slot: 'armor', name: 'Giáp Vảy Rồng', emoji: '💠', price: 0, combat: { hp: 140, def: 28 }, fishing: { aquariumBonus: 0.06, sellBonus: 0.03 }, description: '+140 HP, +28 DEF | +6% Bể cá, +3% giá bán' },

  // Crest
  { id: 'crest_tide', type: 'pet_gear', slot: 'crest', name: 'Ấn Thủy Triều', emoji: '💧', price: 0, combat: { hp: 25, atk: 6, def: 6 }, fishing: { luck: 4, chestBonus: 0.05 }, description: '+25 HP, +6 ATK, +6 DEF | +4 Luck, +5% Rương' },
  { id: 'crest_storm', type: 'pet_gear', slot: 'crest', name: 'Ấn Bão Tố', emoji: '⚡', price: 0, combat: { hp: 45, atk: 12, spd: 8 }, fishing: { luck: 8, afkSpeedBonusMs: 2000, chestBonus: 0.10 }, description: '+45 HP, +12 ATK, +8 SPD | +8 Luck, -2s AFK, +10% Rương' },
  { id: 'crest_mythic', type: 'pet_gear', slot: 'crest', name: 'Ấn Thần Thú', emoji: '🌟', price: 0, combat: { hp: 75, atk: 18, def: 15, spd: 10 }, fishing: { luck: 12, giantBonus: 0.015, chestBonus: 0.12 }, description: '+75 HP, +18 ATK, +15 DEF, +10 SPD | +12 Luck, +1.5% Khổng Lồ, +12% Rương' }
];

export const PET_STONES = [
  { id: 'evo_stone', type: 'evo_stone', name: 'Đá Tiến Hóa', emoji: '💎', price: 0, description: 'Dùng nâng sao Tiến Hóa Pet (1★ → 3★).' }
];

export const PET_SHOP_ITEMS = [...PET_TRAPS, ...PET_FOODS].filter((it) => it.price > 0);

export const PET_ALL_ITEMS = [...PET_MATERIALS, ...PET_TRAPS, ...PET_FOODS, ...PET_GEAR, ...PET_STONES];
export const PET_ITEM_MAP = Object.fromEntries(PET_ALL_ITEMS.map((item) => [item.id, item]));

export const PET_RECIPES = [
  // Traps
  { id: 'craft_trap_rope', category: 'trap', name: 'Lưới Dây Gai (x1)', emoji: '🥅', coinCost: 150, ingredients: [{ itemId: 'driftwood', quantity: 2 }], output: { itemId: 'trap_rope', quantity: 1 } },
  { id: 'craft_trap_steel', category: 'trap', name: 'Bẫy Thép Biển (x1)', emoji: '⛓️', coinCost: 400, ingredients: [{ itemId: 'driftwood', quantity: 2 }, { itemId: 'beast_fang', quantity: 1 }], output: { itemId: 'trap_steel', quantity: 1 } },
  { id: 'craft_trap_coral', category: 'trap', name: 'Lưới San Hô Cổ (x1)', emoji: '🌺', coinCost: 1200, ingredients: [{ itemId: 'glow_coral', quantity: 2 }, { itemId: 'beast_fang', quantity: 2 }], output: { itemId: 'trap_coral', quantity: 1 } },
  { id: 'craft_trap_spirit', category: 'trap', name: 'Lưới Linh Hồn (x1)', emoji: '🕸️', coinCost: 2500, ingredients: [{ itemId: 'sea_scale', quantity: 1 }, { itemId: 'abyss_soul', quantity: 1 }, { itemId: 'spirit_shard', quantity: 2 }], output: { itemId: 'trap_spirit', quantity: 1 } },

  // Food & Stone & Baits
  { id: 'craft_pet_cake', category: 'food', name: 'Bánh Cá Thượng Hạng (x1)', emoji: '🍰', coinCost: 300, ingredients: [{ itemId: 'pearl', quantity: 2 }, { itemId: 'beast_fang', quantity: 2 }], output: { itemId: 'pet_cake', quantity: 1 } },
  { id: 'craft_stamina_potion', category: 'food', name: 'Bình Hồi Thể Lực (x1)', emoji: '🧪', coinCost: 150, ingredients: [{ itemId: 'glow_coral', quantity: 2 }], output: { itemId: 'stamina_potion', quantity: 1 } },
  { id: 'craft_iv_tonic', category: 'food', name: 'Thuốc Tẩy Phẩm Chất (x1)', emoji: '🧬', coinCost: 2500, ingredients: [{ itemId: 'sea_scale', quantity: 2 }, { itemId: 'abyss_soul', quantity: 2 }, { itemId: 'spirit_shard', quantity: 3 }], output: { itemId: 'iv_tonic', quantity: 1 } },
  { id: 'craft_evo_stone', category: 'food', name: 'Đá Tiến Hóa (x1)', emoji: '💎', coinCost: 1500, ingredients: [{ itemId: 'spirit_shard', quantity: 3 }, { itemId: 'abyss_soul', quantity: 2 }, { itemId: 'pearl', quantity: 1 }], output: { itemId: 'evo_stone', quantity: 1 } },
  { id: 'craft_bait_beast', category: 'bait', name: 'Mồi Dụ Thú Biển (x5)', emoji: '🥩', coinCost: 350, ingredients: [{ itemId: 'beast_fang', quantity: 2 }, { itemId: 'driftwood', quantity: 1 }], output: { itemId: 'bait_beast', quantity: 5 } },
  { id: 'craft_bait_spirit', category: 'bait', name: 'Mồi Linh Thú (x3)', emoji: '✨', coinCost: 900, ingredients: [{ itemId: 'spirit_shard', quantity: 2 }, { itemId: 'abyss_soul', quantity: 1 }, { itemId: 'glow_coral', quantity: 1 }], output: { itemId: 'bait_spirit', quantity: 3 } },

  // Gear (3 slots)
  { id: 'craft_collar_fang', category: 'gear', name: 'Vòng Cổ Nanh Thú', emoji: '🦷', coinCost: 600, ingredients: [{ itemId: 'beast_fang', quantity: 3 }, { itemId: 'driftwood', quantity: 2 }], output: { itemId: 'collar_fang', quantity: 1 } },
  { id: 'craft_collar_coral', category: 'gear', name: 'Vòng Cổ San Hô', emoji: '🌺', coinCost: 2200, ingredients: [{ itemId: 'glow_coral', quantity: 3 }, { itemId: 'beast_fang', quantity: 2 }, { itemId: 'abyss_soul', quantity: 1 }], output: { itemId: 'collar_coral', quantity: 1 } },
  { id: 'craft_collar_abyss', category: 'gear', name: 'Vòng Cổ Vực Sâu', emoji: '🌑', coinCost: 6000, ingredients: [{ itemId: 'sea_scale', quantity: 2 }, { itemId: 'abyss_soul', quantity: 3 }, { itemId: 'spirit_shard', quantity: 3 }], output: { itemId: 'collar_abyss', quantity: 1 } },
  { id: 'craft_armor_driftwood', category: 'gear', name: 'Giáp Gỗ Trôi', emoji: '🛡️', coinCost: 600, ingredients: [{ itemId: 'driftwood', quantity: 4 }, { itemId: 'beast_fang', quantity: 2 }], output: { itemId: 'armor_driftwood', quantity: 1 } },
  { id: 'craft_armor_pearl', category: 'gear', name: 'Giáp Ngọc Trai', emoji: '🦪', coinCost: 2400, ingredients: [{ itemId: 'pearl', quantity: 3 }, { itemId: 'beast_fang', quantity: 2 }, { itemId: 'abyss_soul', quantity: 1 }], output: { itemId: 'armor_pearl', quantity: 1 } },
  { id: 'craft_armor_dragon', category: 'gear', name: 'Giáp Vảy Rồng', emoji: '💠', coinCost: 6500, ingredients: [{ itemId: 'sea_scale', quantity: 3 }, { itemId: 'abyss_soul', quantity: 3 }, { itemId: 'spirit_shard', quantity: 3 }], output: { itemId: 'armor_dragon', quantity: 1 } },
  { id: 'craft_crest_tide', category: 'gear', name: 'Ấn Thủy Triều', emoji: '💧', coinCost: 1000, ingredients: [{ itemId: 'pearl', quantity: 2 }, { itemId: 'glow_coral', quantity: 2 }, { itemId: 'spirit_shard', quantity: 2 }], output: { itemId: 'crest_tide', quantity: 1 } },
  { id: 'craft_crest_storm', category: 'gear', name: 'Ấn Bão Tố', emoji: '⚡', coinCost: 3200, ingredients: [{ itemId: 'sea_scale', quantity: 2 }, { itemId: 'abyss_soul', quantity: 2 }, { itemId: 'spirit_shard', quantity: 3 }], output: { itemId: 'crest_storm', quantity: 1 } },
  { id: 'craft_crest_mythic', category: 'gear', name: 'Ấn Thần Thú', emoji: '🌟', coinCost: 8500, ingredients: [{ itemId: 'sea_scale', quantity: 3 }, { itemId: 'abyss_soul', quantity: 4 }, { itemId: 'spirit_shard', quantity: 5 }], output: { itemId: 'crest_mythic', quantity: 1 } }
];

export const PET_RECIPE_MAP = Object.fromEntries(PET_RECIPES.map((r) => [r.id, r]));
