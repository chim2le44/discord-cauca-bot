export const RODS = [
  { id: 'rod_bamboo', slot: 'rod', tier: 1, name: 'Cần Tre', emoji: '🎋', price: 0, luck: 0, cooldownReductionMs: 0, description: 'Cần câu mộc mạc cho người mới.' },
  { id: 'rod_fiberglass', slot: 'rod', tier: 2, name: 'Cần Sợi Thủy Tinh', emoji: '🎣', price: 800, luck: 12, cooldownReductionMs: 300, description: '+12 May Mắn, giảm 0.3s hồi chiêu.' },
  { id: 'rod_carbon', slot: 'rod', tier: 3, name: 'Cần Carbon', emoji: '🖤', price: 3200, luck: 26, cooldownReductionMs: 650, description: '+26 May Mắn, giảm 0.65s hồi chiêu.' },
  { id: 'rod_titan', slot: 'rod', tier: 4, name: 'Cần Titan', emoji: '⚙️', price: 11000, luck: 45, cooldownReductionMs: 1000, description: '+45 May Mắn, giảm 1.0s hồi chiêu.' },
  { id: 'rod_coral', slot: 'rod', tier: 5, name: 'Cần San Hô', emoji: '🪸', price: 30000, luck: 70, cooldownReductionMs: 1400, description: '+70 May Mắn, giảm 1.4s hồi chiêu.' },
  { id: 'rod_poseidon', slot: 'rod', tier: 6, name: 'Cần Hải Thần', emoji: '🔱', price: 75000, luck: 100, cooldownReductionMs: 1800, description: '+100 May Mắn, giảm 1.8s hồi chiêu.' }
];

export const LINES = [
  { id: 'line_basic', slot: 'line', tier: 1, name: 'Dây Cước Thường', emoji: '🧵', price: 0, bonusSec: 0, weightBonus: 0, description: 'Dây câu tiêu chuẩn.' },
  { id: 'line_braid', slot: 'line', tier: 2, name: 'Dây Dù Bền', emoji: '🪢', price: 1200, bonusSec: 1, weightBonus: 0.03, description: '+1s kéo mini-game, +3% hệ số cân nặng.' },
  { id: 'line_fluoro', slot: 'line', tier: 3, name: 'Dây Fluorocarbon', emoji: '💠', price: 6500, bonusSec: 2, weightBonus: 0.07, description: '+2s kéo mini-game, +7% hệ số cân nặng.' },
  { id: 'line_silk', slot: 'line', tier: 4, name: 'Dây Lụa Hải Thần', emoji: '✨', price: 24000, bonusSec: 3, weightBonus: 0.12, description: '+3s kéo mini-game, +12% hệ số cân nặng.' }
];

export const HOOKS = [
  { id: 'hook_iron', slot: 'hook', tier: 1, name: 'Lưỡi Sắt Thường', emoji: '🪝', price: 0, weightBonus: 0, extraMistakes: 0, description: 'Lưỡi câu cơ bản.' },
  { id: 'hook_steel', slot: 'hook', tier: 2, name: 'Lưỡi Thép Sắc', emoji: '⚔️', price: 1500, weightBonus: 0.04, extraMistakes: 0, description: '+4% hệ số cân nặng.' },
  { id: 'hook_barb', slot: 'hook', tier: 3, name: 'Lưỡi Ngạnh Kép', emoji: '🔱', price: 8000, weightBonus: 0.08, extraMistakes: 1, description: '+8% hệ số cân nặng, +1 lần sai mini-game.' },
  { id: 'hook_gold', slot: 'hook', tier: 4, name: 'Lưỡi Hoàng Kim', emoji: '👑', price: 28000, weightBonus: 0.14, extraMistakes: 1, description: '+14% hệ số cân nặng, +1 lần sai mini-game.' }
];

export const BAITS = [
  { id: 'bait_basic', slot: 'bait', name: 'Mồi Cám Cơ Bản', emoji: '🌾', price: 0, shopBuyQty: 0, luck: 0, weightBonus: 0, isInfinite: true, description: 'Miễn phí vô hạn cho mọi cần thủ.' },
  { id: 'bait_worm', slot: 'bait', name: 'Giun Đất', emoji: '🪱', price: 25, shopBuyQty: 1, luck: 10, weightBonus: 0.02, isInfinite: false, description: '+10 May Mắn mỗi lần quăng cần.' },
  { id: 'bait_shrimp', slot: 'bait', name: 'Tôm Tươi', emoji: '🦐', price: 75, shopBuyQty: 1, luck: 22, weightBonus: 0.05, isInfinite: false, description: '+22 May Mắn, +5% hệ số cân nặng.' },
  { id: 'bait_squid', slot: 'bait', name: 'Mực Cắt', emoji: '🦑', price: 180, shopBuyQty: 1, luck: 38, weightBonus: 0.08, isInfinite: false, description: '+38 May Mắn, +8% hệ số cân nặng.' },
  { id: 'bait_glow', slot: 'bait', name: 'Mồi Phát Quang', emoji: '🌟', price: 420, shopBuyQty: 1, luck: 60, weightBonus: 0.12, isInfinite: false, description: '+60 May Mắn, +12% hệ số cân nặng.' },
  { id: 'bait_pearl', slot: 'bait', name: 'Mồi Ngọc Trai', emoji: '🫧', price: 0, shopBuyQty: 0, luck: 40, weightBonus: 0.10, isInfinite: false, description: 'Mồi chế tạo: +40 May Mắn, +10% cân nặng.' },
  { id: 'bait_mythic', slot: 'bait', name: 'Mồi Thần Thoại', emoji: '🔥', price: 0, shopBuyQty: 0, luck: 80, weightBonus: 0.18, isInfinite: false, description: 'Mồi chế tạo cực phẩm: +80 May Mắn, +18% cân nặng.' }
];

export const CHESTS = [
  { id: 'wood_chest', type: 'chest', name: 'Rương Gỗ', emoji: '📦', minCoins: 150, maxCoins: 350, baitPool: ['bait_worm', 'bait_shrimp'], baitMin: 2, baitMax: 5, matCount: [1, 2] },
  { id: 'silver_chest', type: 'chest', name: 'Rương Bạc', emoji: '🧰', minCoins: 450, maxCoins: 950, baitPool: ['bait_shrimp', 'bait_squid'], baitMin: 3, baitMax: 6, matCount: [2, 3] },
  { id: 'gold_chest', type: 'chest', name: 'Rương Vàng', emoji: '👑', minCoins: 1200, maxCoins: 2600, baitPool: ['bait_squid', 'bait_glow'], baitMin: 4, baitMax: 8, matCount: [2, 4] }
];

export const MATERIALS = [
  { id: 'driftwood', type: 'material', name: 'Gỗ Trôi Cổ', emoji: '🪵' },
  { id: 'glow_coral', type: 'material', name: 'San Hô Phát Sáng', emoji: '🪸' },
  { id: 'pearl', type: 'material', name: 'Ngọc Trai', emoji: '🦪' },
  { id: 'sea_scale', type: 'material', name: 'Vảy Rồng Biển', emoji: '💠' }
];

export const ALL_ITEMS = [...RODS, ...LINES, ...HOOKS, ...BAITS, ...CHESTS, ...MATERIALS];
export const ITEM_MAP = Object.fromEntries(ALL_ITEMS.map((item) => [item.id, item]));
