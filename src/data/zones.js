export const ZONES = [
  { id: 'ao_lang', order: 1, name: 'Ao Làng', emoji: '🌿', minLevel: 1, unlockCost: 0, description: 'Mặt nước yên ả sau lũy tre, nơi khởi đầu của mọi cần thủ.' },
  { id: 'song_lon', order: 2, name: 'Sông Lớn', emoji: '🏞️', minLevel: 4, unlockCost: 1500, description: 'Dòng sông phù sa cuồn cuộn với nhiều loài cá nước ngọt cỡ lớn.' },
  { id: 'bo_bien', order: 3, name: 'Bờ Biển', emoji: '🏖️', minLevel: 9, unlockCost: 6000, description: 'Sóng bạc đầu vỗ bờ mang theo hải sản và cá biển khơi.' },
  { id: 'ran_san_ho', order: 4, name: 'Rạn San Hô', emoji: '🪸', minLevel: 15, unlockCost: 18000, description: 'Vùng biển sắc màu với nhiều loài cá quý cực đẹp để thả bể.' },
  { id: 'vuc_sau', order: 5, name: 'Vực Sâu', emoji: '🌑', minLevel: 22, unlockCost: 45000, description: 'Đáy biển tăm tối ẩn chứa những thủy quái cổ đại và Thần Thoại.' }
];

export const ZONE_MAP = Object.fromEntries(ZONES.map((z) => [z.id, z]));
