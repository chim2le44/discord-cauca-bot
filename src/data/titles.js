export const TITLES = [
  { id: 'title_newbie', name: 'Tân Thủ Ao Làng', emoji: '🌱', requirementText: 'Câu được con cá đầu tiên', rule: { type: 'user_gte', field: 'total_caught', value: 1 } },
  { id: 'title_catcher_100', name: 'Thợ Câu Chăm Chỉ', emoji: '🎣', requirementText: 'Câu tổng cộng 100 con cá', rule: { type: 'user_gte', field: 'total_caught', value: 100 } },
  { id: 'title_catcher_500', name: 'Bậc Thầy Quăng Cần', emoji: '🏅', requirementText: 'Câu tổng cộng 500 con cá', rule: { type: 'user_gte', field: 'total_caught', value: 500 } },
  { id: 'title_rich_10k', name: 'Thương Nhân Thủy Sản', emoji: '💰', requirementText: 'Kiếm tích lũy 10,000 xu', rule: { type: 'user_gte', field: 'total_earned', value: 10000 } },
  { id: 'title_rich_100k', name: 'Tài Phiệt Đại Dương', emoji: '💎', requirementText: 'Kiếm tích lũy 100,000 xu', rule: { type: 'user_gte', field: 'total_earned', value: 100000 } },
  { id: 'title_giant_hunter', name: 'Thợ Săn Khổng Lồ', emoji: '🐋', requirementText: 'Câu được cá nặng từ 50 kg trở lên', rule: { type: 'user_gte', field: 'heaviest_catch_kg', value: 50 } },
  { id: 'title_mythic_tamer', name: 'Kẻ Chinh Phục Thần Thoại', emoji: '🔴', requirementText: 'Câu được ít nhất 1 loài cá Thần Thoại', rule: { type: 'caught_rarity', rarity: 'mythic' } },
  { id: 'title_streak_7', name: 'Cần Thủ Bền Bỉ', emoji: '📅', requirementText: 'Đạt chuỗi điểm danh 7 ngày liên tiếp', rule: { type: 'user_gte', field: 'daily_streak', value: 7 } },
  { id: 'title_boss_slayer', name: 'Dũng Sĩ Diệt Boss', emoji: '⚔️', requirementText: 'Hạ gục 1 Boss Server', rule: { type: 'user_gte', field: 'boss_kills', value: 1 } },
  { id: 'title_boss_legend', name: 'Hộ Vệ Biển Khơi', emoji: '🛡️', requirementText: 'Hạ gục 5 Boss Server', rule: { type: 'user_gte', field: 'boss_kills', value: 5 } },
  { id: 'title_poseidon', name: 'Truyền Nhân Hải Thần', emoji: '🔱', requirementText: 'Sở hữu Cần Hải Thần', rule: { type: 'owns_item', itemId: 'rod_poseidon' } },
  { id: 'title_ao_lang_master', name: 'Thổ Địa Ao Làng', emoji: '🌿', requirementText: 'Hoàn thành 100% Bách khoa Ao Làng', rule: { type: 'zone_dex_complete', zoneId: 'ao_lang' } },
  { id: 'title_vuc_sau_master', name: 'Chúa Tể Vực Sâu', emoji: '🌑', requirementText: 'Hoàn thành 100% Bách khoa Vực Sâu', rule: { type: 'zone_dex_complete', zoneId: 'vuc_sau' } },
  { id: 'title_pet_hunter_5', name: 'Thợ Săn Thủy Thú', emoji: '🏹', requirementText: 'Sở hữu cùng lúc 5 Thủy Thú trở lên', rule: { type: 'pet_count_gte', value: 5 } },
  { id: 'title_pet_legend', name: 'Kẻ Thuần Hóa Huyền Thoại', emoji: '🐲', requirementText: 'Sở hữu Thủy Thú bậc Huyền Thoại hoặc Thần Thoại', rule: { type: 'pet_rarity', rarities: ['legendary', 'mythic'] } },
  { id: 'title_pet_evo_3', name: 'Bậc Thầy Tiến Hóa', emoji: '🌟', requirementText: 'Tiến hóa 1 Thủy Thú đạt 3 Sao', rule: { type: 'pet_stars_gte', value: 3 } },
  { id: 'title_arena_elo_1200', name: 'Đấu Sĩ Đại Dương', emoji: '⚔️', requirementText: 'Đạt từ 1,200 ELO tại Đấu Trường', rule: { type: 'arena_elo_gte', value: 1200 } }
];

export const TITLE_MAP = Object.fromEntries(TITLES.map((t) => [t.id, t]));
