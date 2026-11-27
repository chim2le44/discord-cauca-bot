export const RECIPES = [
  {
    id: 'craft_bait_pearl',
    name: 'Mồi Ngọc Trai (x5)',
    emoji: '🫧',
    description: 'Chế tạo 5 Mồi Ngọc Trai (+40 May Mắn).',
    ingredients: [
      { itemId: 'pearl', quantity: 2 },
      { itemId: 'driftwood', quantity: 2 }
    ],
    coinCost: 300,
    output: { kind: 'item', itemId: 'bait_pearl', quantity: 5 }
  },
  {
    id: 'craft_bait_mythic',
    name: 'Mồi Thần Thoại (x3)',
    emoji: '🔥',
    description: 'Chế tạo 3 Mồi Thần Thoại (+80 May Mắn).',
    ingredients: [
      { itemId: 'sea_scale', quantity: 2 },
      { itemId: 'glow_coral', quantity: 2 }
    ],
    coinCost: 800,
    output: { kind: 'item', itemId: 'bait_mythic', quantity: 3 }
  },
  {
    id: 'craft_buff_luck',
    name: 'Bùa May Mắn (30 phút)',
    emoji: '🍀',
    description: 'Kích hoạt ngay +30 May Mắn trong 30 phút (cộng dồn tối đa 3 giờ).',
    ingredients: [
      { itemId: 'pearl', quantity: 1 },
      { itemId: 'glow_coral', quantity: 2 }
    ],
    coinCost: 500,
    output: { kind: 'buff', buffId: 'buff_luck', durationMs: 30 * 60_000 }
  },
  {
    id: 'craft_buff_speed',
    name: 'Lọ Tăng Tốc (30 phút)',
    emoji: '⚡',
    description: 'Kích hoạt ngay giảm 1.0s hồi chiêu trong 30 phút (cộng dồn tối đa 3 giờ).',
    ingredients: [
      { itemId: 'driftwood', quantity: 3 },
      { itemId: 'glow_coral', quantity: 1 }
    ],
    coinCost: 400,
    output: { kind: 'buff', buffId: 'buff_speed', durationMs: 30 * 60_000 }
  },
  {
    id: 'craft_gold_chest',
    name: 'Rương Vàng Tái Chế (x1)',
    emoji: '👑',
    description: 'Ghép nguyên liệu thành 1 Rương Vàng.',
    ingredients: [
      { itemId: 'driftwood', quantity: 3 },
      { itemId: 'pearl', quantity: 2 },
      { itemId: 'sea_scale', quantity: 1 }
    ],
    coinCost: 0,
    output: { kind: 'item', itemId: 'gold_chest', quantity: 1 }
  }
];

export const RECIPE_MAP = Object.fromEntries(RECIPES.map((r) => [r.id, r]));
