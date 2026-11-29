# Bản Thiết Kế: Clean `.hd`, Pet Hợp Chiến Boss & Cộng Hưởng Thời Tiết 2 Chiều

**Ngày lập:** 2026-11-29  
**Phạm vi:** Tinh gọn bảng hướng dẫn `.hd` và bổ sung 2 cơ chế liên kết sâu giữa Câu Cá ↔ Thủy Thú / Đấu Trường, tối ưu cho Wispbyte Free (512 MB RAM, 0 thư viện ngoài, 0 bảng DB mới).

---

## 1. Mục tiêu, Không làm & Anti-goals

### Mục tiêu
1. **Clean bảng `.hd` (`buildHelpEmbed`):** Chia 2 cụm rõ ràng (`🎣 Câu Cá` và `🐾 Thủy Thú · Săn · Đấu Trường`), gộp `/` và `.` trên cùng một dòng cho gọn, chỉ hiển thị khối `/admin` cho quản trị viên hoặc chủ bot.
2. **Pet hợp lực đánh Boss Server (`boss.js`):** Pet xuất chiến tự động đánh phụ theo Lực chiến (không tốn Thể lực, có trần sát thương), nhận thêm EXP khi hạ Boss, và người đánh Boss nhận thêm nguyên liệu Pet theo top sát thương.
3. **Cộng hưởng Thời tiết 2 chiều (`preferredWeather`):** Khi thời tiết server trùng `preferredWeather` của Pet xuất chiến:
   - **Câu Cá / Kinh tế / AFK / Bể cá:** nội tại Pet được nhân **×1.25** (vẫn khóa trong trần tối đa).
   - **Đấu Trường PvP/PvE:** Pet vào trận có sẵn **+20 Nộ** và **+5% ATK/DEF**.

### Không làm (Non-goals)
- Không tạo thêm slash command `/hd` mới (giữ danh sách `/` gọn 6 lệnh).
- Không tạo bảng SQLite mới hay `ALTER TABLE` (dùng 100% schema hiện tại).
- Không tốn Thể lực Pet khi đánh Boss Server (tránh cản trở hoạt động chung của server).
- Không làm chuỗi Tháp PvE, Dung hợp Pet trùng hay Đấu 2v2 trong đợt này.

### Anti-goals
- **Không làm Boss Server chết quá nhanh bởi Pet cấp cao:** Trần sát thương phụ của Pet cố định tối đa `+45 ST` cơ bản mỗi lần đánh (4s cooldown) để người mới dùng cần thấp vẫn kịp tham gia chia thưởng.
- **Không làm gãy test cũ phụ thuộc `getActivePetBonuses(repo, userId)`:** Tham số `weatherId = null` là tùy chọn; khi không truyền thì giữ hành vi cố định như cũ, tránh phụ thuộc thời tiết ngẫu nhiên trong unit test.

---

## 2. Hướng tiếp cận đã cân nhắc (Approaches)

| Hướng tiếp cận | Kiến trúc | Đánh đổi | Quyết định |
|---|---|---|---|
| **Hướng A (Đã chọn)** | Cắm trực tiếp vào `embeds.js`, `boss.js`, `pet.js`, `arena.js`, `router.js`, `petEmbeds.js`, `guards.js` (`isAdminMember` / `isBotOwner`) và `getWeatherState` sẵn có | Ít file mới nhất, 0 migration DB, giữ RAM ~86 MB cho Wispbyte Free | **Được chọn** |
| **Hướng B** | Thêm slash command `/hd` + tách riêng module cấu hình Boss Raid drop | Tăng lại số lượng slash command và tách file thừa cho 1 tính năng nhỏ | Loại |

---

## 3. Thiết kế chi tiết

### 3.1. Bảng `.hd` mới (`src/ui/embeds.js`, `src/interactions/views.js`, `src/commands/prefix/index.js`)
- `buildHelpEmbed({ isAdmin = false } = {})` & `buildHelpView({ isAdmin = false } = {})`.
- Ở `src/commands/prefix/index.js` case `'help'`:
  ```js
  const isAdmin = isAdminMember(message.member) || isBotOwner(userId, ctx.ownerIds);
  await sendFn(buildHelpView({ isAdmin }));
  ```
- Bố cục hiển thị cho người chơi thường (2 fields):
  ```text
  📘 Hướng Dẫn Nhanh — Bot Câu Cá

  🎣 Câu Cá & Kinh Tế
  /fish · .f — Quăng cần câu cá
  /afk · .afk — Treo câu tự động (tối đa 8 giờ)
  /hoso · .hoso [@ai] — Túi cá, Bể cá, Cửa hàng, Nhiệm vụ, Top...
  .ban [all | bậc_cá] — Bán nhanh cá chưa khóa

  🐾 Thủy Thú, Săn & Đấu Trường
  /pet · .pet — Đội Pet, Cho ăn, Tiến hóa, Đấu PvE, Chế đồ
  .san — Chuẩn bị đi săn Thủy Thú
  /dau @ai [xu] · .dau — Thách đấu Pet 1v1 PvP (cược tối đa 50k)

  Mẹo: Mọi thao tác phụ đều nằm sẵn trên nút bấm trong /fish và /pet
  ```
- Nếu `isAdmin === true`, thêm field thứ 3 rút gọn:
  ```text
  🛠️ Quản Trị (/admin)
  kenh-cau · kenh-sukien · goi-boss · gio-vang · trang-thai (+ thuong · backup cho Chủ bot)
  ```

### 3.2. Pet hợp chiến Boss Server (`src/game/boss.js`, `src/interactions/router.js`, `src/ui/embeds.js`)
1. **Sát thương phụ của Pet trong `attackBoss`:**
   - Đọc `user.active_pet_id` -> `repo.getPetById(userId, user.active_pet_id)` -> `computePetStats(pet)`.
   - Nếu có Pet hợp lệ:
     - `petBonusDmg = Math.min(45, Math.max(8, Math.round(stats.power / 35)))`
     - Áp dụng chung hệ số `isCrit ? 1.6 : 1.0` vào tổng sát thương cộng dồn (`baseDmg + petBonusDmg`).
     - Trả thêm `petAssist: { petId, name: pet.nickname || stats.species.name, emoji: stats.species.emoji, bonusDamage: actualPetDmg }`.
   - Không trừ `stamina` của Pet.
   - Trong `src/interactions/router.js` (`boss:attack`): hiển thị thêm dòng `+ ${petAssist.emoji} **${petAssist.name}** phụ công **+${petAssist.bonusDamage} ST**!` trong phản hồi ephemeral.

2. **Thưởng EXP Pet & Nguyên liệu Pet trong `finishBoss(defeated === true)`:**
   - Chạy trong cùng `runInTransaction(db, ...)` khi hạ gục Boss:
     - **EXP cho Pet xuất chiến:** Nếu người chơi có `active_pet_id` hợp lệ, cộng `petExpGain = 25 + Math.round(snapshot.boss.xpReward * 0.15)` vào Pet qua helper dùng chung logic `petXpToNextLevel` (`MAX_PET_LEVEL`).
     - **Rơi nguyên liệu Pet theo Top sát thương:**
       - Hạng 1 (`i === 0`): `evo_stone x1`, `abyss_soul x2`, `beast_fang x3`
       - Hạng 2–3 (`i <= 2`): `abyss_soul x1`, `beast_fang x2`
       - Hạng 4+ (nếu `damage >= 50`): `beast_fang x2`
     - Lưu danh sách `petDrops` vào từng phần tử `payouts` để `buildBossEmbed` hiển thị gọn ngay dưới tên người thắng (`+ 💎x1 🔮x2 🦷x3`).

### 3.3. Cộng hưởng Thời tiết 2 chiều (`src/game/pet.js`, `fishing.js`, `economy.js`, `aquarium.js`, `afk.js`, `arena.js`, `petViews.js`, `petEmbeds.js`)
1. **Bên Câu Cá (`getActivePetBonuses(repo, userId, weatherId = null)`):**
   - Kiểm tra `const weatherMatched = Boolean(weatherId && species.preferredWeather === weatherId);`
   - `const weatherMult = weatherMatched ? 1.25 : 1;`
   - Nhân `weatherMult` vào toàn bộ các chỉ số nội tại Câu Cá (`luckBonus`, `giantBonus`, `cooldownReductionMs`, `sellBonus`, `aquariumBonus`, `afkSpeedBonusMs`, `chestBonus`) trước khi áp dụng trần tối đa (`Math.min(...)`).
   - Trả thêm `weatherMatched` (boolean) để UI `buildPetHubEmbed` hiển thị nhãn `✨ Hợp thời tiết (×1.25 nội tại)` khi đang khớp.
   - Truyền `weatherState.weather.id` tại các điểm gọi có sẵn `getWeatherState(repo)`:
     - `src/game/fishing.js` (`castRod`)
     - `src/game/economy.js` (`getSellEstimate`, `sellFish`)
     - `src/game/aquarium.js` (`getAquariumSummary`, `claimAquarium`, `addFishToAquarium`, `removeFishFromAquarium`)
     - `src/game/afk.js` (`getAfkSummary`, `startAfk`, `settleAfk`)
     - `src/interactions/petViews.js` (`buildPetHubView`)

2. **Bên Đấu Trường (`src/game/arena.js`, `src/ui/petEmbeds.js`):**
   - Tại `respondPvpInvite` (khi accept) và `startPveMatch`, đọc `weatherId = options.weatherId ?? getWeatherState(repo).weather.id` (cho phép test truyền `weatherId` tường minh).
   - Trong `buildFighterState(userId, displayName, pet, stats, isNpc, weatherId = null)`:
     - `const weatherMatched = Boolean(weatherId && stats.species.preferredWeather === weatherId);`
     - Nếu `weatherMatched`:
       - `atk = Math.round(stats.atk * 1.05)`
       - `def = Math.round(stats.def * 1.05)`
       - `rage = 20`
       - Gắn cờ `weatherMatched: true` lên fighter.
   - Trong `buildArenaBattleEmbed`: nếu fighter nào có `weatherMatched`, gắn badge `🌦️+20 Nộ` cạnh dòng thông số của Pet đó để người chơi thấy rõ hiệu ứng thời tiết đang kích hoạt.

---

## 4. Ràng buộc & Kiểm thử dự kiến
- **Chi phí tài nguyên:** Không thêm dependency, không thêm timer/cache mới, giữ nguyên RAM/disk.
- **Kiểm thử cần bổ sung/cập nhật:**
  1. `tests/ui-guards.test.js`: test `buildHelpEmbed({ isAdmin: false })` ẩn `/admin`, `buildHelpEmbed({ isAdmin: true })` hiện khối `/admin`, và độ dài embed nằm gọn trong giới hạn Discord.
  2. `tests/boss-scheduler.test.js`: test `attackBoss` có Pet xuất chiến cộng sát thương phụ (bị chặn trần 45), không trừ thể lực Pet, hạ Boss cộng EXP cho Pet & rơi `evo_stone` / `abyss_soul` / `beast_fang` theo hạng.
  3. `tests/pet.test.js` & `tests/arena.test.js`: test `getActivePetBonuses(..., matchedWeather)` nhân `×1.25` đúng trần, `getActivePetBonuses(..., null)` không đổi, và `arena` cộng `+20 Nộ` + `+5% ATK/DEF` khi khớp `preferredWeather`.
