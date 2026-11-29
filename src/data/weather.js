export const WEATHER_DURATION_MS = 45 * 60_000;

export const WEATHERS = [
  {
    id: 'sunny',
    name: 'Nắng Đẹp',
    emoji: '☀️',
    weight: 38,
    rarityBonus: 0,
    sellBonus: 0.10,
    xpBonus: 0,
    weightBonus: 0,
    chestMultiplier: 1,
    description: '+10% giá bán cá'
  },
  {
    id: 'rain',
    name: 'Mưa Rào',
    emoji: '🌧️',
    weight: 32,
    rarityBonus: 20,
    sellBonus: 0,
    xpBonus: 0.15,
    weightBonus: 0,
    chestMultiplier: 1,
    description: '+20 May Mắn, +15% XP'
  },
  {
    id: 'storm',
    name: 'Bão Tố',
    emoji: '⛈️',
    weight: 18,
    rarityBonus: 35,
    sellBonus: 0,
    xpBonus: 0,
    weightBonus: 0,
    chestMultiplier: 1.5,
    description: '+35 May Mắn, +50% tỉ lệ vớt Rương'
  },
  {
    id: 'blood_moon',
    name: 'Đêm Trăng Máu',
    emoji: '🌘',
    weight: 12,
    rarityBonus: 60,
    sellBonus: 0,
    xpBonus: 0,
    weightBonus: 0.20,
    chestMultiplier: 1,
    description: '+60 May Mắn, +20% trọng lượng cá, mở cá Trăng Máu'
  }
];

export const WEATHER_MAP = Object.fromEntries(WEATHERS.map((w) => [w.id, w]));
