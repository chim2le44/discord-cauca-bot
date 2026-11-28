export const RARITIES = {
  common: { id: 'common', name: 'Thường', emoji: '⚪', color: 0x95a5a6, minigame: false },
  uncommon: { id: 'uncommon', name: 'Khá', emoji: '🟢', color: 0x2ecc71, minigame: false },
  rare: { id: 'rare', name: 'Hiếm', emoji: '🔵', color: 0x3498db, minigame: false },
  epic: { id: 'epic', name: 'Sử Thi', emoji: '🟣', color: 0x9b59b6, minigame: true },
  legendary: { id: 'legendary', name: 'Huyền Thoại', emoji: '🟡', color: 0xf1c40f, minigame: true },
  mythic: { id: 'mythic', name: 'Thần Thoại', emoji: '🔴', color: 0xe74c3c, minigame: true }
};

export const RARITY_KEYS = Object.keys(RARITIES);

// [id, name, emoji, zoneId, rarity, minKg, maxKg, basePrice, xp, weatherOnly?]
const RAW_FISH = [
  // 1. Ao Làng (17 loài)
  ['ca_ro', 'Cá Rô Đồng', '🐟', 'ao_lang', 'common', 0.15, 0.65, 22, 10],
  ['ca_diec', 'Cá Diếc', '🐟', 'ao_lang', 'common', 0.1, 0.5, 20, 9],
  ['tep_dong', 'Tép Đồng', '🦐', 'ao_lang', 'common', 0.05, 0.2, 18, 8],
  ['oc_buou_vang', 'Ốc Bươu Vàng', '🐌', 'ao_lang', 'common', 0.08, 0.35, 21, 9],
  ['ca_sac_ran', 'Cá Sặc Rằn', '🐟', 'ao_lang', 'common', 0.12, 0.45, 24, 10],
  ['ca_loc_nho', 'Cá Lóc Cỏ', '🐠', 'ao_lang', 'uncommon', 0.4, 1.5, 42, 15],
  ['ca_tre', 'Cá Trê Vàng', '🐡', 'ao_lang', 'uncommon', 0.5, 2.2, 48, 17],
  ['luon_dong', 'Lươn Đồng', '🐍', 'ao_lang', 'uncommon', 0.3, 1.2, 45, 16],
  ['cua_dong', 'Cua Đồng', '🦀', 'ao_lang', 'uncommon', 0.15, 0.55, 46, 16],
  ['ca_chep_vang', 'Cá Chép Vàng', '🎏', 'ao_lang', 'rare', 1.2, 4.5, 95, 28],
  ['ca_tai_tuong', 'Cá Tai Tượng', '🐠', 'ao_lang', 'rare', 1.5, 5.0, 110, 32],
  ['ech_dong', 'Ếch Đồng Mưa Rào', '🐸', 'ao_lang', 'rare', 0.35, 1.1, 105, 30, 'rain'],
  ['rua_ho_guom', 'Rùa Mai Vàng', '🐢', 'ao_lang', 'epic', 3.0, 12.0, 260, 58],
  ['ca_chep_hoa_long', 'Cá Chép Hóa Long', '🐲', 'ao_lang', 'epic', 4.5, 14.0, 290, 64],
  ['ca_koi_hoang_kim', 'Cá Koi Hoàng Kim', '🐉', 'ao_lang', 'legendary', 4.0, 10.0, 620, 115],
  ['than_rua_co_tich', 'Thần Rùa Cổ Tích', '🐢', 'ao_lang', 'legendary', 8.0, 22.0, 680, 125],
  ['linh_ngu_ao_tien', 'Linh Ngư Ao Tiên', '✨', 'ao_lang', 'mythic', 2.5, 8.0, 1500, 230, 'blood_moon'],

  // 2. Sông Lớn (17 loài)
  ['ca_linh', 'Cá Linh', '🐟', 'song_lon', 'common', 0.15, 0.6, 38, 14],
  ['ca_me', 'Cá Mè Trắng', '🐟', 'song_lon', 'common', 0.8, 3.0, 44, 16],
  ['ca_tram_co', 'Cá Trắm Cỏ', '🐟', 'song_lon', 'common', 1.0, 4.2, 48, 17],
  ['ca_chot_song', 'Cá Chốt Sông', '🐟', 'song_lon', 'common', 0.25, 0.9, 42, 15],
  ['ca_basa', 'Cá Basa', '🐠', 'song_lon', 'uncommon', 1.5, 5.5, 85, 25],
  ['ca_he', 'Cá Hè Sông', '🐠', 'song_lon', 'uncommon', 0.6, 2.4, 78, 24],
  ['tom_cang_xanh', 'Tôm Càng Xanh', '🦞', 'song_lon', 'uncommon', 0.2, 0.9, 92, 27],
  ['ca_bop_song', 'Cá Bớp Sông', '🐡', 'song_lon', 'uncommon', 1.2, 4.0, 88, 26],
  ['ca_dieu_hong', 'Cá Diêu Hồng', '🐠', 'song_lon', 'uncommon', 0.8, 2.8, 84, 25],
  ['ca_lang_duoi_do', 'Cá Lăng Đuôi Đỏ', '🐡', 'song_lon', 'rare', 3.0, 12.0, 185, 44],
  ['ca_chinh_song', 'Cá Chình Sông', '🐍', 'song_lon', 'rare', 2.0, 8.5, 195, 46],
  ['ca_nham_song', 'Cá Nhám Sông', '🦈', 'song_lon', 'rare', 4.0, 14.0, 210, 48, 'rain'],
  ['ca_ho_khong_lo', 'Cá Hô Khổng Lồ', '🐋', 'song_lon', 'epic', 18.0, 65.0, 460, 88],
  ['ca_tam_song', 'Cá Tầm Sông Cổ', '🐟', 'song_lon', 'epic', 12.0, 42.0, 490, 92],
  ['ca_tra_dau', 'Cá Tra Dầu Cổ', '🦈', 'song_lon', 'legendary', 45.0, 140.0, 1150, 170],
  ['ca_sau_bach_kim', 'Cá Sấu Bạch Kim', '🐊', 'song_lon', 'legendary', 55.0, 160.0, 1280, 185, 'storm'],
  ['than_ha_ba', 'Thần Cá Hà Bá', '🐲', 'song_lon', 'mythic', 30.0, 95.0, 2700, 320, 'blood_moon'],

  // 3. Bờ Biển (17 loài)
  ['ca_nuc', 'Cá Nục Biển', '🐟', 'bo_bien', 'common', 0.2, 0.8, 65, 22],
  ['ca_trich', 'Cá Trích', '🐟', 'bo_bien', 'common', 0.15, 0.6, 62, 21],
  ['cua_bien', 'Cua Biển', '🦀', 'bo_bien', 'common', 0.4, 1.8, 72, 24],
  ['so_diep_bien', 'Sò Điệp Biển', '🐚', 'bo_bien', 'common', 0.1, 0.4, 68, 22],
  ['ca_moi_bac', 'Cá Mòi Bạc', '🐟', 'bo_bien', 'common', 0.15, 0.5, 64, 21],
  ['muc_ong', 'Mực Ống Tươi', '🦑', 'bo_bien', 'uncommon', 0.5, 2.5, 140, 36],
  ['ca_thu', 'Cá Thu Khơi', '🐠', 'bo_bien', 'uncommon', 2.0, 7.5, 155, 40],
  ['ghe_xanh', 'Ghẹ Xanh', '🦀', 'bo_bien', 'uncommon', 0.3, 1.3, 148, 38],
  ['ca_chim_trang', 'Cá Chim Trắng', '🐠', 'bo_bien', 'uncommon', 0.9, 3.6, 152, 39],
  ['ca_ngu_vay_vang', 'Cá Ngừ Vây Vàng', '🐟', 'bo_bien', 'rare', 10.0, 42.0, 340, 68],
  ['bach_tuoc_khoi', 'Bạch Tuộc Khơi', '🐙', 'bo_bien', 'rare', 2.5, 11.0, 360, 72],
  ['ca_mu_do', 'Cá Mú Đỏ', '🐠', 'bo_bien', 'rare', 4.0, 16.0, 380, 75],
  ['ca_kiem_bac', 'Cá Kiếm Bạc', '⚔️', 'bo_bien', 'epic', 25.0, 85.0, 820, 130],
  ['ca_duoi_dieu_hau', 'Cá Đuối Diều Hâu', '🛸', 'bo_bien', 'epic', 18.0, 60.0, 860, 136, 'storm'],
  ['ca_map_trang', 'Cá Mập Trắng', '🦈', 'bo_bien', 'legendary', 90.0, 260.0, 1950, 250],
  ['ca_heo_anh_trang', 'Cá Heo Ánh Trăng', '🐬', 'bo_bien', 'legendary', 65.0, 190.0, 2100, 265],
  ['tien_ngu_huyet_nguyet', 'Tiên Ngư Huyết Nguyệt', '🧜', 'bo_bien', 'mythic', 12.0, 36.0, 4400, 450, 'blood_moon'],

  // 4. Rạn San Hô (17 loài)
  ['ca_he_nemo', 'Cá Hề San Hô', '🐠', 'ran_san_ho', 'common', 0.1, 0.35, 115, 34],
  ['ca_buom_vang', 'Cá Bướm Vàng', '🐡', 'ran_san_ho', 'common', 0.15, 0.5, 120, 36],
  ['sao_bien_ngoc', 'Sao Biển Ngọc', '⭐', 'ran_san_ho', 'common', 0.2, 0.8, 125, 37],
  ['ca_xanh_ngoc', 'Cá Xanh Ngọc', '🐠', 'ran_san_ho', 'common', 0.12, 0.45, 122, 36],
  ['ca_duoi_bi', 'Cá Đuối Đốm Xanh', '🛸', 'ran_san_ho', 'uncommon', 3.0, 14.0, 250, 58],
  ['ca_su_tu', 'Cá Sư Tử Đỏ', '🦁', 'ran_san_ho', 'uncommon', 0.5, 2.0, 265, 62],
  ['tom_hum_bong', 'Tôm Hùm Bông', '🦞', 'ran_san_ho', 'uncommon', 1.2, 4.5, 285, 66],
  ['hai_sam_vang', 'Hải Sâm Vàng', '🥒', 'ran_san_ho', 'uncommon', 0.6, 2.2, 260, 60],
  ['ca_thien_than', 'Cá Thiên Thần Biển', '👼', 'ran_san_ho', 'uncommon', 0.4, 1.5, 275, 64],
  ['ca_map_san_ho', 'Cá Mập San Hô', '🦈', 'ran_san_ho', 'rare', 15.0, 48.0, 620, 110],
  ['ca_ngua_hoang_gia', 'Cá Ngựa Hoàng Gia', '🐴', 'ran_san_ho', 'rare', 0.2, 0.9, 650, 115],
  ['ca_nhim_gai_vang', 'Cá Nhím Gai Vàng', '🐡', 'ran_san_ho', 'rare', 1.5, 5.5, 635, 112],
  ['ca_voi_sat_thu', 'Cá Voi Sát Thủ', '🐳', 'ran_san_ho', 'epic', 120.0, 350.0, 1450, 210],
  ['rua_bien_ngoc_luc', 'Rùa Biển Ngọc Lục', '🐢', 'ran_san_ho', 'epic', 40.0, 130.0, 1520, 220],
  ['phung_ngu_ngu_sac', 'Phụng Ngư Ngũ Sắc', '🦚', 'ran_san_ho', 'legendary', 4.0, 15.0, 3400, 380],
  ['ky_lan_san_ho', 'Kỳ Lân San Hô', '🦄', 'ran_san_ho', 'legendary', 12.0, 38.0, 3650, 400, 'rain'],
  ['thuy_than_san_ho', 'Thủy Thần San Hô', '🔱', 'ran_san_ho', 'mythic', 18.0, 55.0, 7400, 650],

  // 5. Vực Sâu (18 loài)
  ['ca_den_long', 'Cá Đèn Lồng', '🏮', 'vuc_sau', 'common', 0.8, 3.2, 190, 50],
  ['tom_quai_vuc', 'Tôm Quái Vực Sâu', '🦐', 'vuc_sau', 'common', 0.5, 2.0, 198, 52],
  ['sua_phat_sang', 'Sứa Phát Sáng', '🎐', 'vuc_sau', 'common', 1.0, 4.0, 205, 54],
  ['ca_pha_le_vuc', 'Cá Pha Lê Đáy Vực', '💎', 'vuc_sau', 'common', 0.6, 2.4, 212, 55],
  ['ca_rang_nanh', 'Cá Răng Nanh Đen', '🦷', 'vuc_sau', 'uncommon', 2.0, 8.5, 420, 86],
  ['ca_giap_co', 'Cá Giáp Cổ Đại', '🛡️', 'vuc_sau', 'uncommon', 6.0, 22.0, 450, 92],
  ['cua_nhen_khong_lo', 'Cua Nhện Khổng Lồ', '🦀', 'vuc_sau', 'uncommon', 5.0, 18.0, 470, 96],
  ['luon_dien_vuc', 'Lươn Điện Vực Sâu', '⚡', 'vuc_sau', 'uncommon', 4.0, 15.0, 460, 94, 'storm'],
  ['ca_mat_quy', 'Cá Mặt Quỷ Đáy Sâu', '👹', 'vuc_sau', 'uncommon', 3.0, 11.0, 440, 90],
  ['ca_voi_xanh_co', 'Cá Voi Xanh Cổ', '🐋', 'vuc_sau', 'rare', 180.0, 480.0, 1050, 165],
  ['muc_khong_lo_vuc', 'Mực Khổng Lồ Đáy Sâu', '🦑', 'vuc_sau', 'rare', 45.0, 150.0, 1120, 175],
  ['ca_mai_cheo', 'Cá Mái Chèo Khổng Lồ', '🎗️', 'vuc_sau', 'rare', 25.0, 90.0, 1180, 182],
  ['ca_co_dai_coelacanth', 'Cá Vây Tay Cổ Đại', '🦴', 'vuc_sau', 'epic', 35.0, 110.0, 2400, 300],
  ['ca_map_yeu_tinh', 'Cá Mập Yêu Tinh', '🦈', 'vuc_sau', 'epic', 50.0, 160.0, 2550, 320],
  ['leviathan_bong_toi', 'Leviathan Bóng Tối', '🐍', 'vuc_sau', 'legendary', 120.0, 360.0, 5600, 540],
  ['thuy_quai_kraken_con', 'Kraken Hắc Ám', '🐙', 'vuc_sau', 'legendary', 95.0, 280.0, 6100, 580, 'storm'],
  ['hai_long_than_thoai', 'Hải Long Thần Thoại', '🐉', 'vuc_sau', 'mythic', 150.0, 420.0, 12000, 980],
  ['huyet_long_trang_mau', 'Huyết Long Trăng Máu', '🩸', 'vuc_sau', 'mythic', 180.0, 500.0, 15000, 1200, 'blood_moon']
];

export const FISH_LIST = RAW_FISH.map(([id, name, emoji, zoneId, rarity, minKg, maxKg, basePrice, xp, weatherOnly = null]) => ({
  id, name, emoji, zoneId, rarity, minKg, maxKg, basePrice, xp, weatherOnly
}));

export const FISH_MAP = Object.fromEntries(FISH_LIST.map((f) => [f.id, f]));
