export const BOSS_DURATION_MS = 5 * 60_000;
export const BOSS_ATTACK_COOLDOWN_MS = 4000;
export const BOSS_CONSOLATION_COINS = 150;

export const BOSSES = [
  {
    id: 'boss_megalodon',
    name: 'Megalodon Cổ Đại',
    emoji: '🦈',
    maxHp: 1200,
    baseCoins: 600,
    poolCoins: 1800,
    xpReward: 220,
    description: 'Cá mập tiền sử khổng lồ lao lên từ dòng hải lưu ngầm!'
  },
  {
    id: 'boss_kraken',
    name: 'Kraken Đáy Sâu',
    emoji: '🐙',
    maxHp: 1800,
    baseCoins: 850,
    poolCoins: 2600,
    xpReward: 320,
    description: 'Quái vật trăm xúc tu đang khuấy đảo mặt biển!'
  },
  {
    id: 'boss_dragon',
    name: 'Hải Long Vương',
    emoji: '🐉',
    maxHp: 2500,
    baseCoins: 1100,
    poolCoins: 3600,
    xpReward: 450,
    description: 'Chúa tể đại dương giáng lâm với vảy rồng lấp lánh!'
  }
];

export const BOSS_MAP = Object.fromEntries(BOSSES.map((b) => [b.id, b]));
