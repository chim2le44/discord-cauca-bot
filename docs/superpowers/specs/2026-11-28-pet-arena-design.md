# Bản Thiết Kế: Hệ Thống Nuôi Pet, Đi Săn & Đấu Trường 1v1 (`cauca-bot`)

**Ngày lập:** 2026-11-28  
**Phạm vi:** Mở rộng lớn (Project) cho `cauca-bot`  
**Mục tiêu vận hành:** Chạy ổn định 24/7 trên **Wispbyte Free** (512 MB RAM, 35% CPU, 1 GB ổ cứng) và VPS/Docker, giữ 100% giao diện Tiếng Việt và tương thích hoàn toàn dữ liệu người chơi cũ.

---

## 1. Ý định & Mục tiêu (Intent & Why)

Mở rộng vòng lặp gameplay của `cauca-bot` từ câu cá đơn thuần sang hệ sinh thái **Câu Cá ↔ Săn & Nuôi Pet ↔ Đấu Trường 1v1** có tương tác 2 chiều chặt chẽ:
- **Câu Cá nuôi Pet & Săn:** Cá câu được (cá tươi chưa khóa/ngoài bể) trở thành **mồi nhử đi săn** và **thức ăn tăng EXP / hồi thể lực** cho Pet; 4 nguyên liệu câu (`driftwood`, `glow_coral`, `pearl`, `sea_scale`) kết hợp nguyên liệu săn rơi để chế tạo Bẫy Săn, Bánh Cá, Trang bị Pet 3 ô và Đá Tiến Hóa.
- **Pet & Đấu Trường trả lại giá trị cho Câu Cá:** 1 Pet đồng hành (`active_pet_id`) cộng trực tiếp nội tại vào Câu Cá (`+Luck`, `+tỉ lệ Khổng Lồ`, giảm hồi chiêu, `+xu Bể cá`, `+tốc độ AFK`, `+tỉ lệ rơi Rương`); Đi Săn & Đấu Trường rơi **Mồi Săn / Mồi Linh Thú** (mồi câu cấp cao không bán trong shop), Đá Cường Hóa và Rương Kho Báu.
- **Tạo tương tác PvP/PvE giữa người chơi:** Ngoài việc tự câu cá, người chơi có thể khoe Pet, thách đấu **1v1 chiến thuật theo lượt đồng thời** (đặt cược xu có trần hoặc đánh vui tính ELO) và cày hạng Đấu Trường.

---

## 2. Mục tiêu, Không làm & Anti-goals

### Mục tiêu (Goals)
1. **Đi Săn Thủy Thú riêng theo 5 khu vực câu:** Tiêu hao **1 con cá tươi + 1 Lưới/Bẫy săn** để dò tìm Thủy Thú theo khu vực đã mở khóa và thời tiết hiện tại, chơi mini-game thu phục 3 nhịp, nhận Pet + vật phẩm săn.
2. **Nuôi & Phát triển Pet có chiều sâu vừa đủ:** Chỉ số gốc + phẩm chất IV (`HP/ATK/DEF/SPD`), Thể lực hồi tự nhiên theo thời gian hoặc ăn cá, Tiến hóa 1★ → 3★, Trang bị 3 ô (`Vòng Cổ`, `Giáp Vảy`, `Ấn Nguyên Tố`), Khóa Pet, Đổi tên, Phóng thích nhận mảnh linh thú.
3. **4 nhóm Item xoay quanh Pet:** (1) Dụng cụ Săn, (2) Thức ăn & Thuốc Pet, (3) Trang bị Pet 3 ô, (4) Đá Tiến Hóa / Mảnh Linh Thú & Mồi Câu từ Săn/Đấu Trường.
4. **Đấu Trường 1v1 PvP & PvE:** Đánh lượt đồng thời 4 nút (`Đánh Thường`, `Kỹ Năng Riêng`, `Thủ & Phản`, `Tụ Lực / Phá Thủ`) với khắc chế 4 hệ (`💧 Thủy`, `🔥 Hỏa`, `⚡ Lôi`, `🌑 U Ám`).
5. **Chống lạm phát & chống farm acc phụ:** Phí sàn cược PvP `5%`, trần cược `50,000 xu`, giới hạn lượt thưởng ngày, cooldown theo cặp đối thủ PvP (`10 phút`), và **trần nội tại Câu Cá từ Pet** để không phá hỏng cân bằng shop cần câu hiện tại.

### Không làm (Non-goals)
- Không giao dịch, tặng hoặc bán Pet / vật phẩm giữa người chơi với nhau.
- Không mất Pet khi thua trận PvP/PvE (thua chỉ trừ Thể lực Pet).
- Không làm đấu đội 3v3 hay hoán đổi nhiều Pet trong 1 trận.
- Không vẽ ảnh động bằng Canvas/Sharp (chỉ dùng Embed, thanh tiến trình ASCII, Emoji, Button, Select Menu).
- Không ghi từng lượt đánh 1v1 xuống SQLite (trạng thái trận giữ trong RAM có TTL).

### Anti-goals (Tuyệt đối tránh)
- **Nhân đôi vật phẩm / tiền / Pet (dupe / race condition):** Mọi thao tác tiêu hao cá/vật phẩm, tiến hóa, phóng thích, thanh toán cược 1v1 phải nằm trong `runInTransaction(db, ...)` (`BEGIN IMMEDIATE`).
- **Mất xu kẹt trận khi host restart:** Chỉ trừ/cộng xu cược **1 lần duy nhất tại thời điểm kết thúc trận** (không giữ tiền cọc treo lơ lửng); nếu số dư 1 bên tụt dưới mức cược trong lúc đang đánh thì tự hủy phần cược xu (trận vẫn tính ELO).
- **Kẹt khóa người chơi (`busy`):** Phải giải phóng lock phiên Săn / Đấu Trường ngay khi xong trận, đầu hàng, timeout, hoặc gửi tin nhắn Discord thất bại.
- **Phình RAM / đụng Discord Rate Limit:** Trận đấu chỉ giữ 1 tin nhắn chung và chỉ sửa tin nhắn khi cả 2 bên đã chọn xong lượt (hoặc hết giờ lượt); các Map trong RAM phải tự dọn khi hết hạn.
- **Lỡ ăn mất cá quý:** Không cho dùng cá đang `locked = 1` hoặc `in_aquarium = 1` để cho Pet ăn hoặc làm mồi đi săn.

---

## 3. Ràng buộc kỹ thuật toàn cục (Global Constraints)

- **Runtime:** Node.js `>= 22.13.0` (ES Modules `"type": "module"`).
- **Dependencies sản xuất:** Chỉ giữ **`discord.js` (`^14.x`)** và **`dotenv` (`^16.x`)** — không thêm thư viện ngoài.
- **Cơ sở dữ liệu:** `node:sqlite` (`DatabaseSync`), chạy với `WAL`, `foreign_keys = ON`, `busy_timeout = 5000`, `journal_size_limit = 8388608`.
- **Múi giờ chuẩn:** `Asia/Ho_Chi_Minh` (`UTC+7`) cho reset giới hạn ngày (`daily_hunts`, `daily_pvp_rewards`, `daily_pve_rewards`).
- **Hạn mức Wispbyte Free:** 512 MB RAM, 35% CPU, 1 GB disk — không dùng Canvas/Sharp runtime, chỉ dùng bộ asset pixel tĩnh siêu nhẹ (`kafka_hunt_*.gif` + 15 `pet_*.png` trong `assets/`, phục vụ qua jsDelivr CDN, không giữ lịch sử trận đấu trong RAM sau khi kết thúc).
- **Tương thích ngược:** Toàn bộ 52 test hiện tại phải giữ nguyên hành vi đúng; chỉ cập nhật các test kiểm tra danh sách slash command (`SLASH_COMMANDS`) và lệnh `.hd` khi thêm `/pet`, `/dau`, `.pet`, `.san`, `.dau`.
- **Ngôn ngữ:** 100% Tiếng Việt tự nhiên, rõ ràng trên toàn bộ UI/embed/thông báo lỗi.

---

## 4. Các hướng tiếp cận kiến trúc (Approaches)

| Phương án | Kiến trúc chính | Đánh đổi | Quyết định |
|---|---|---|---|
| **Phương án A (Đã chọn)** | Mở rộng ngay trong `cauca.db` (thêm 2 bảng `user_pets`, `arena_stats` + 2 cột bảng `users`), **tái sử dụng `user_items`** cho 4 nhóm item mới, tách module `pet.js`/`hunt.js`/`arena.js`, trạng thái trận/săn trong RAM có TTL và chỉ 1 hook `getActivePetBonuses(repo, userId)` sang câu cá. | Nhẹ nhất cho Wispbyte (+~2 MB RAM), mọi giao dịch giữa cá/nguyên liệu/item Pet dùng chung 1 transaction SQLite; nếu host restart giữa trận 1v1 đang đánh dở thì trận bị hủy an toàn (không mất xu/không mất Pet). | **Được người dùng chọn** |
| **Phương án B** | Giống A nhưng lưu trạng thái từng hiệp của trận 1v1 xuống bảng `arena_matches` trong SQLite. | Phục hồi được trận đang đánh dở khi restart, nhưng ghi WAL liên tục mỗi lượt bấm và phức tạp hóa timer/tin nhắn cho trận chỉ kéo dài 1–2 phút. | Loại |
| **Phương án C** | Tách riêng bảng `pet_items` và kho dữ liệu độc lập khỏi `user_items`. | Phải nhân đôi toàn bộ logic cộng/trừ/kiểm tra kho đồ khi công thức chế tạo dùng chung nguyên liệu câu cá và săn thú. | Loại |

---

## 5. Schema SQLite & Migrations (`src/db/database.js`, `src/db/repositories.js`)

### 5.1. Migration bảng `users` (tự động `ALTER TABLE` nếu thiếu cột trong `initDatabase`)
- `active_pet_id INTEGER NOT NULL DEFAULT 0` — ID của Pet trong `user_pets` đang được chọn làm đồng hành (0 = chưa chọn).
- `pet_capacity INTEGER NOT NULL DEFAULT 6` — Số ô chứa Pet tối đa (mặc định 6, nâng cấp +2 mỗi lần, tối đa **12 ô**; chi phí `3000 + stepIndex * 3000` xu, với `stepIndex = Math.floor((pet_capacity - 6) / 2)` → các bậc: 3,000 / 6,000 / 9,000 xu).

### 5.2. Bảng `user_pets`
```sql
CREATE TABLE IF NOT EXISTS user_pets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  species_id TEXT NOT NULL,
  nickname TEXT NOT NULL DEFAULT '',
  level INTEGER NOT NULL DEFAULT 1,
  xp INTEGER NOT NULL DEFAULT 0,
  stars INTEGER NOT NULL DEFAULT 1,
  iv_hp INTEGER NOT NULL DEFAULT 0,
  iv_atk INTEGER NOT NULL DEFAULT 0,
  iv_def INTEGER NOT NULL DEFAULT 0,
  iv_spd INTEGER NOT NULL DEFAULT 0,
  stamina INTEGER NOT NULL DEFAULT 100,
  stamina_updated_at INTEGER NOT NULL,
  locked INTEGER NOT NULL DEFAULT 0,
  equip_collar TEXT NOT NULL DEFAULT '',
  equip_armor TEXT NOT NULL DEFAULT '',
  equip_crest TEXT NOT NULL DEFAULT '',
  caught_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_user_pets_user ON user_pets(user_id);
```
- **Hồi thể lực lười (Lazy Stamina Regen):** Không cần cron mỗi phút. Khi đọc hoặc thao tác Pet tại `nowMs`:
  - `regenTicks = Math.floor(Math.max(0, nowMs - pet.stamina_updated_at) / 1_800_000)` (mỗi **30 phút** hồi **+10 Thể lực**, tối đa **100**).
  - Nếu `regenTicks > 0` và `pet.stamina < 100`: `effectiveStamina = Math.min(100, pet.stamina + regenTicks * 10)`. Khi ghi lại stamina mới vào DB, cập nhật `stamina_updated_at = effectiveStamina >= 100 ? nowMs : pet.stamina_updated_at + regenTicks * 1_800_000`.

### 5.3. Bảng `arena_stats`
```sql
CREATE TABLE IF NOT EXISTS arena_stats (
  user_id TEXT PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
  elo INTEGER NOT NULL DEFAULT 1000,
  pvp_wins INTEGER NOT NULL DEFAULT 0,
  pvp_losses INTEGER NOT NULL DEFAULT 0,
  pve_wins INTEGER NOT NULL DEFAULT 0,
  win_streak INTEGER NOT NULL DEFAULT 0,
  best_streak INTEGER NOT NULL DEFAULT 0,
  daily_date TEXT NOT NULL DEFAULT '',
  daily_pvp_rewards INTEGER NOT NULL DEFAULT 0,
  daily_pve_rewards INTEGER NOT NULL DEFAULT 0,
  daily_hunts INTEGER NOT NULL DEFAULT 0
);
```
- Reset theo ngày VN (`getVnDateString(now)`): nếu `stats.daily_date !== todayVn`, coi `daily_pvp_rewards = 0`, `daily_pve_rewards = 0`, `daily_hunts = 0` và reset `daily_date = todayVn` khi cập nhật.
- **Anti-clone PvP pair cooldown (Builder/Design Call):** Giữ `Map<pairKey, expiresAt>` trong RAM với `pairKey = [idA, idB].sort().join(':')`, TTL **10 phút** (`600_000 ms`), tự dọn các key hết hạn khi map vượt 200 phần tử. Trong thời gian cooldown, cặp người chơi vẫn đấu PvP được (cả cược xu và ELO đều có trần/chậm lại nếu cần, hoặc vẫn tính trận nhưng **không cộng `daily_pvp_rewards` / phần thưởng item/xu bonus** để tránh 2 acc spam nhau lấy thưởng ngày).

### 5.4. Kho vật phẩm thống nhất (`user_items`)
- Toàn bộ item mới của Pet & Đi Săn lưu chung trong bảng `user_items(user_id, item_id, quantity)`.
- Tách danh mục tĩnh ở `src/data/petItems.js` (riêng với `MATERIALS`/`RECIPES` cũ để giữ nguyên contract cũ của các test `MATERIALS.length === 4`, `RECIPES.length === 5`), còn `src/data/items.js` bổ sung 2 loại mồi mới (`bait_beast`, `bait_spirit`) vào `BAITS` và export map tra cứu thống nhất khi cần.

---

## 6. Hệ thống Thủy Thú (`src/data/pets.js`, `src/game/pet.js`)

### 6.1. Vòng khắc chế 4 Hệ
- `water (💧 Thủy)` > `fire (🔥 Hỏa)` > `thunder (⚡ Lôi)` > `shadow (🌑 U Ám)` > `water (💧 Thủy)`
- Hệ khắc chế: **`×1.20` sát thương**; bị khắc chế: **`×0.85` sát thương**; cùng hệ hoặc không liên quan: **`×1.00`**.

### 6.2. Danh sách 15 loài Thủy Thú (3 loài/khu vực, gắn 5 khu vực câu)

| Khu vực | ID | Tên Thủy Thú | Hệ | Độ hiếm | Thời tiết ưu tiên (+35% trọng số) | Base HP/ATK/DEF/SPD | Tăng/Cấp (HP/ATK/DEF/SPD) | Kỹ năng riêng (60 Nộ) | Nội tại Câu Cá (tại Lv.1 / 1★) |
|---|---|---|---|---|---|---|---|---|---|
| `ao_lang` | `pet_turtle_moss` | 🐢 Rùa Rêu Cổ | `water` | `rare` | `rain` | 135 / 22 / 24 / 14 | 10 / 2.2 / 2.4 / 1.0 | **Mai Thạch Giáp**: Đánh `1.45×` + tự tăng `+30% DEF` trong 2 lượt | `+4 Luck`, `+2%` xu Bể cá |
| `ao_lang` | `pet_crab_ember` | 🦀 Cua Lửa Đồng | `fire` | `rare` | `sunny` | 110 / 28 / 18 / 18 | 8 / 2.8 / 1.7 / 1.4 | **Kẹp Nung Đỏ**: Đánh `1.55×` + gây **Thiêu Đốt** (`8% maxHP`/lượt trong 2 lượt) | `+5 Luck`, `+2%` xu bán cá |
| `ao_lang` | `pet_eel_spark` | ⚡ Lươn Tia Chớp | `thunder` | `epic` | `storm` | 105 / 30 / 15 / 26 | 8 / 3.0 / 1.5 / 2.0 | **Xung Điện Xoáy**: Đánh `1.50×`, xuyên `35% DEF` | `+8 Luck`, `-60ms` hồi chiêu câu |
| `song_lon` | `pet_croc_mud` | 🐊 Cá Sấu Phù Sa | `water` | `rare` | `rain` | 145 / 26 / 23 / 15 | 11 / 2.6 / 2.2 / 1.1 | **Hàm Nghiền**: Đánh `1.55×` + giảm `20% ATK` đối thủ 2 lượt | `+6 Luck`, `+1%` tỉ lệ cá Khổng Lồ |
| `song_lon` | `pet_fox_river` | 🦊 Hồ Ly Lửa Sông | `fire` | `epic` | `sunny` | 115 / 33 / 16 / 24 | 9 / 3.2 / 1.6 / 1.8 | **Hỏa Ảnh Bộc**: Đánh `1.65×` (nếu ra trước cộng thêm `+15%` sát thương) | `+10 Luck`, `+3%` xu bán cá |
| `song_lon` | `pet_catfish_storm` | 🐡 Ngư Lôi Sông Cái | `thunder` | `epic` | `storm` | 125 / 31 / 19 / 22 | 10 / 3.0 / 1.8 / 1.6 | **Sấm Ngầm**: Đánh `1.55×` + hồi `15% maxHP` bản thân | `+9 Luck`, `-80ms` hồi chiêu câu, `+3%` rơi Rương |
| `bo_bien` | `pet_dolphin_tide` | 🐬 Cá Heo Triều Cường | `water` | `epic` | `rain` | 130 / 29 / 21 / 25 | 10 / 2.9 / 2.0 / 1.9 | **Sóng Âm Chữa Lành**: Đánh `1.45×` + hồi `20% maxHP` | `+11 Luck`, `+4%` xu Bể cá, `-2s` chu kỳ AFK |
| `bo_bien` | `pet_mantis_flame` | 🦞 Tôm Tít Hỏa Quyền | `fire` | `epic` | `sunny` | 120 / 36 / 18 / 23 | 9 / 3.4 / 1.7 / 1.7 | **Quyền Xung Kích**: Đánh `1.70×`, cộng `+15%` chí mạng | `+12 Luck`, `+1.5%` tỉ lệ cá Khổng Lồ |
| `bo_bien` | `pet_octopus_shade` | 🐙 Bạch Tuộc Mực Đen | `shadow` | `legendary` | `blood_moon` | 140 / 35 / 22 / 24 | 11 / 3.4 / 2.1 / 1.8 | **Màn Mực Hút Hồn**: Đánh `1.60×` + hút máu `30%` sát thương gây ra | `+15 Luck`, `+6%` rơi Rương, `+4%` xu bán cá |
| `ran_san_ho` | `pet_seahorse_volt` | 🐴 Hải Mã Sấm Sét | `thunder` | `epic` | `storm` | 122 / 34 / 19 / 28 | 9 / 3.3 / 1.8 / 2.1 | **Lôi Thương**: Đánh `1.60×` (đánh trước đối thủ trong lượt kỹ năng) | `+13 Luck`, `-120ms` hồi chiêu câu |
| `ran_san_ho` | `pet_phoenix_coral` | 🦚 Phượng Hoàng San Hô | `fire` | `legendary` | `sunny` | 138 / 38 / 21 / 26 | 11 / 3.6 / 2.0 / 1.9 | **Lửa Tái Sinh**: Đánh `1.65×` + hồi `18% maxHP` | `+16 Luck`, `+5%` xu Bể cá, `-3s` chu kỳ AFK |
| `ran_san_ho` | `pet_unicorn_sea` | 🦄 Kỳ Lân Ngọc Bích | `water` | `legendary` | `rain` | 155 / 35 / 26 / 23 | 12 / 3.3 / 2.5 / 1.7 | **Thánh Thủy Hộ Mệnh**: Đánh `1.55×` + tăng `25% DEF` 2 lượt + giải Thiêu Đốt | `+17 Luck`, `+2.5%` tỉ lệ cá Khổng Lồ |
| `vuc_sau` | `pet_eel_abyss` | ⚡ Giao Long Lôi Vực | `thunder` | `legendary` | `storm` | 142 / 40 / 21 / 29 | 11 / 3.8 / 2.0 / 2.2 | **Thiên Lôi Giáng**: Đánh `1.75×`, xuyên `40% DEF` | `+19 Luck`, `-150ms` hồi chiêu câu, `-4s` chu kỳ AFK |
| `vuc_sau` | `pet_kraken_abyss` | 🦑 Kraken Bóng Tối | `shadow` | `mythic` | `blood_moon` | 175 / 42 / 26 / 24 | 13 / 4.0 / 2.4 / 1.8 | **Xúc Tu Hắc Ám**: Đánh `1.70×` + hút máu `35%` + giảm `15% ATK` đối thủ 2 lượt | `+22 Luck`, `+3.5%` cá Khổng Lồ, `+10%` rơi Rương |
| `vuc_sau` | `pet_dragon_tide` | 🐉 Thủy Long Vực Thẳm | `water` | `mythic` | `blood_moon` | 168 / 44 / 25 / 27 | 13 / 4.1 / 2.3 / 2.0 | **Long Triều Hủy Diệt**: Đánh `1.80×` + hồi `15% maxHP` | `+24 Luck`, `+6%` xu Bể cá, `+5%` xu bán cá |

### 6.3. Công thức chỉ số, Cấp độ, Phẩm chất IV & Tiến hóa
- **Phẩm chất IV:** Khi bắt Pet, roll ngẫu nhiên `iv_hp`, `iv_atk`, `iv_def`, `iv_spd` trong `[0..15]`.
  - Xếp hạng IV dựa trên `ivSum = iv_hp + iv_atk + iv_def + iv_spd` (`0..60`):
    - `C`: `0..23` | `B`: `24..35` | `A`: `36..47` | `S`: `48..55` | `SS`: `56..60`
- **Hệ số Sao (`stars` ∈ `1..3`):** `starMult = 1 + (stars - 1) * 0.18` (`1★ = 1.00`, `2★ = 1.18`, `3★ = 1.36`).
- **Chỉ số chiến đấu thực tế:**
  - `maxHp = Math.round((baseHp + iv_hp * 4 + (level - 1) * hpGrowth) * starMult) + gearHp`
  - `atk = Math.round((baseAtk + iv_atk * 2 + (level - 1) * atkGrowth) * starMult) + gearAtk`
  - `def = Math.round((baseDef + iv_def * 2 + (level - 1) * spdOrDefPlaceholder)` -> chính xác là:
    - `def = Math.round((baseDef + iv_def * 2 + (level - 1) * defGrowth) * starMult) + gearDef`
    - `spd = Math.round((baseSpd + iv_spd * 1.5 + (level - 1) * spdGrowth) * starMult) + gearSpd`
  - **Lực chiến hiển thị (Power Score):** `Math.round(maxHp * 0.45 + atk * 4.2 + def * 3.5 + spd * 3.0)` (dùng để hiển thị và chọn độ khó PvE tham chiếu).
- **Đường cong EXP Pet (Tối đa Cấp `30`):**
  - `petXpToNextLevel(level) = Math.round(120 * Math.pow(level, 1.4))`
  - Đạt Lv.30: giữ nguyên level 30, EXP dư đặt về `0`.
- **Tiến hóa (Nâng Sao):**
  - `1★ → 2★`: Cần `level >= 10` + `1` `evo_stone` + `3,000 xu`
  - `2★ → 3★`: Cần `level >= 20` + `2` `evo_stone` + `10,000 xu`
  - Mỗi lần tiến hóa cộng thêm hệ số sao (`+18%` toàn bộ chỉ số gốc) và tăng **+20% hiệu lực nội tại câu cá** của Pet.
- **Phóng thích Pet (Release):**
  - Từ chối nếu Pet đang `locked = 1` hoặc đang là `active_pet_id`.
  - Xóa bản ghi `user_pets` (trang bị đang gắn tự động về lại kho chung `user_items` vì trang bị vốn lưu theo sở hữu ở `user_items`), hoàn lại **`spirit_shard`**: `rare = 1`, `epic = 2`, `legendary = 4`, `mythic = 8`.

---

## 7. Hệ thống 4 Nhóm Item & Chế Tạo Liên Kết (`src/data/petItems.js`)

### 7.0. Nguyên liệu Săn mới (lưu trong `user_items`)
- `beast_fang` — 🦷 Nanh Thủy Thú (rơi khi Đi Săn / Đấu PvE)
- `abyss_soul` — 🔮 Hồn Thủy Quái (rơi ở vùng Biển/San Hô/Vực Sâu & PvP/PvE thắng)
- `spirit_shard` — ✨ Mảnh Linh Thú (rơi khi Săn, Đấu trường, hoặc Phóng thích Pet)

### 7.1. Nhóm 1: Dụng Cụ Đi Săn (4 bậc Lưới/Bẫy)
| ID | Tên | Giá Shop | Công thức chế tạo | Cộng tỉ lệ bắt | Bonus độ hiếm Săn |
|---|---|---:|---|---:|---:|
| `trap_rope` | 🪢 Lưới Dây Gai | 350 xu | `2 driftwood` + `150 xu` | +0% | +0 |
| `trap_steel` | ⛓️ Bẫy Thép Biển | 1,200 xu | `2 driftwood` + `1 beast_fang` + `400 xu` | +10% | +15 |
| `trap_coral` | 🪸 Lưới San Hô Cổ | 3,800 xu | `2 glow_coral` + `2 beast_fang` + `1,200 xu` | +20% | +35 |
| `trap_spirit` | 🕸️ Lưới Linh Hồn | *Chỉ chế tạo* | `1 sea_scale` + `1 abyss_soul` + `2 spirit_shard` + `2,500 xu` | +30% | +65 |

### 7.2. Nhóm 2: Thức Ăn & Thuốc Pet
- **Cho ăn trực tiếp bằng Cá câu được** (`inventory_fish` có `locked = 0 AND in_aquarium = 0`):
  - `expGain = Math.max(15, Math.round(fish.price * 0.45 * (fish.is_giant ? 1.3 : 1)))`
  - `staminaGain` theo độ hiếm cá: `common = +15`, `uncommon = +20`, `rare = +25`, `epic = +30`, `legendary = +35`, `mythic = +40`.
  - Hỗ trợ cho ăn nhanh **1 con** (chọn trong menu) hoặc **ăn nhanh 5 con Thường/Khá rẻ nhất** (1 nút bấm gọn).
- **3 vật phẩm chế tạo/shop chuyên dụng:**
  - `pet_cake` (🍰 Bánh Cá Thượng Hạng): Giá shop `900 xu` hoặc chế từ `2 pearl` + `2 beast_fang` + `300 xu` → **+220 EXP** & **+45 Thể lực**.
  - `stamina_potion` (🧪 Bình Hồi Thể Lực): Giá shop `450 xu` hoặc chế từ `2 glow_coral` + `150 xu` → **+60 Thể lực** (không vượt 100).
  - `iv_tonic` (🧬 Thuốc Tẩy Phẩm Chất): *Chỉ chế tạo* từ `2 sea_scale` + `2 abyss_soul` + `3 spirit_shard` + `2,500 xu` → Roll lại cả 4 IV của Pet (bảo đảm tổng 4 IV **`>= 30`**, nâng tối thiểu hạng `B+/A` trở lên).

### 7.3. Nhóm 3: Trang Bị Pet (3 ô: `collar`, `armor`, `crest`)
Mỗi món trang bị nằm trong `user_items` (đếm số lượng tổng). Khi gắn cho 1 Pet, hệ thống kiểm tra trong transaction: `ownedQty > countPetsEquipping(userId, itemId)` (không tính chính Pet đang gắn lại). Nhờ vậy người chơi sở hữu 2 cái có thể gắn cho 2 Pet, sở hữu 1 cái thì chỉ gắn cho 1 Pet tại một thời điểm.

| Slot | ID | Tên | Công thức chế tạo (kết hợp nguyên liệu Câu + Săn) | Chỉ số Đấu Trường | Chỉ số Câu Cá (khi Pet xuất chiến) |
|---|---|---|---|---|---|
| `collar` | `collar_fang` | 🦷 Vòng Cổ Nanh Thú | `3 beast_fang` + `2 driftwood` + `600 xu` | `+8 ATK, +3 SPD` | `+3 Luck` |
| `collar` | `collar_coral` | 🪸 Vòng Cổ San Hô | `3 glow_coral` + `2 beast_fang` + `1 abyss_soul` + `2,200 xu` | `+16 ATK, +6 SPD` | `+6 Luck, +1% Khổng Lồ` |
| `collar` | `collar_abyss` | 🌑 Vòng Cổ Vực Sâu | `2 sea_scale` + `3 abyss_soul` + `3 spirit_shard` + `6,000 xu` | `+28 ATK, +10 SPD` | `+10 Luck, -80ms hồi chiêu` |
| `armor` | `armor_driftwood` | 🛡️ Giáp Gỗ Trôi | `4 driftwood` + `2 beast_fang` + `600 xu` | `+40 HP, +8 DEF` | `+2% xu Bể cá` |
| `armor` | `armor_pearl` | 🦪 Giáp Ngọc Trai | `3 pearl` + `2 beast_fang` + `1 abyss_soul` + `2,400 xu` | `+80 HP, +16 DEF` | `+4% xu Bể cá, +2% giá bán` |
| `armor` | `armor_dragon` | 💠 Giáp Vảy Rồng | `3 sea_scale` + `3 abyss_soul` + `3 spirit_shard` + `6,500 xu` | `+140 HP, +28 DEF` | `+6% xu Bể cá, +3% giá bán` |
| `crest` | `crest_tide` | 💧 Ấn Thủy Triều | `2 pearl` + `2 glow_coral` + `2 spirit_shard` + `1,000 xu` | `+25 HP, +6 ATK, +6 DEF` | `+4 Luck, +5% rơi Rương` |
| `crest` | `crest_storm` | ⚡ Ấn Bão Tố | `2 sea_scale` + `2 abyss_soul` + `3 spirit_shard` + `3,200 xu` | `+45 HP, +12 ATK, +8 SPD` | `+8 Luck, -2s AFK, +10% Rương` |
| `crest` | `crest_mythic` | 🌟 Ấn Thần Thú | `3 sea_scale` + `4 abyss_soul` + `5 spirit_shard` + `8,500 xu` | `+75 HP, +18 ATK, +15 DEF, +10 SPD` | `+12 Luck, +1.5% Khổng Lồ, +12% Rương` |

### 7.4. Nhóm 4: Đá Tiến Hóa & Mồi Câu Chế Từ Pet/Săn
- `evo_stone` (💎 Đá Tiến Hóa): Không bán trong shop; nhận từ **chế tạo (`3 spirit_shard + 2 abyss_soul + 1 pearl + 1,500 xu`)**, hoặc rơi tỉ lệ hiếm từ **Đấu PvP/PvE** & **Săn Vực Sâu/San Hô**.
- **2 Mồi Câu mới (bổ sung vào `BAITS` trong `src/data/items.js`, `price: 0` — chỉ có qua Chế tạo hoặc rơi Săn/Đấu Trường):**
  - `bait_beast` (🥩 Mồi Dụ Thú Biển): `+55 Luck`, `+14%` hệ số cân nặng. Chế tạo `x5`: `2 beast_fang` + `1 driftwood` + `350 xu`.
  - `bait_spirit` (✨ Mồi Linh Thú): `+110 Luck`, `+24%` hệ số cân nặng. Chế tạo `x3`: `2 spirit_shard` + `1 abyss_soul` + `1 glow_coral` + `900 xu`.

---

## 8. Liên kết 2 chiều vào Câu Cá (`getActivePetBonuses`)

Hàm `getActivePetBonuses(repo, userId)` đọc `users.active_pet_id` → nạp 1 dòng Pet + 3 món trang bị gắn trên Pet (0 hoặc 1 query nhẹ, trả object toàn `0` nếu chưa có Pet).

### 8.1. Công thức quy đổi & Trần chống phá cân bằng
- Hệ số tăng theo Cấp & Sao của Pet:
  `petScale = (1 + (pet.level - 1) * 0.025) * (1 + (pet.stars - 1) * 0.20)` *(Lv.1 / 1★ = `1.00`, Lv.30 / 3★ = `2.415`)*
- Cộng nội tại gốc của loài Pet (`× petScale`) + chỉ số Câu Cá của 3 món trang bị Pet, rồi **kẹp trần cứng**:
  - `luckBonus`: `Math.min(45, ...)`
  - `giantBonus`: `Math.min(0.06, ...)`
  - `cooldownReductionMs`: `Math.min(400, ...)` *(sàn hồi chiêu câu tay vẫn giữ `>= 1500 ms`)*
  - `sellBonus`: `Math.min(0.10, ...)`
  - `aquariumBonus`: `Math.min(0.18, ...)`
  - `afkSpeedBonusMs`: `Math.min(10_000, ...)` *(sàn chu kỳ AFK giảm xuống tối đa `80_000 ms`)*
  - `chestBonus`: `Math.min(0.25, ...)` *(tỉ lệ cộng thêm tương đối vào `rollBonusChest`, vd `+25%` của `5%` thành `6.25%`)*

### 8.2. Các điểm móc vào code câu cá hiện có
1. **`src/game/fishing.js`:**
   - `computeTotalLuck` cộng thêm `petLuckBonus`.
   - `getCastCooldownMs` trừ thêm `petCooldownReductionMs` (giữ sàn `1500`).
   - `isGiant`: `r >= Math.max(0.84, 0.90 - petGiantBonus)`.
   - `rollBonusChest`: `chance = 0.05 * (chestMultiplier || 1) * (1 + petChestBonus)`.
2. **`src/game/economy.js`:** `sellFish` và `getSellEstimate` cộng `petSellBonus` vào `multiplier` (làm tròn 2 chữ số thập phân).
3. **`src/game/aquarium.js`:** `computeAccrued` nhân `ratePerHour` thêm `(1 + petAquariumBonus)` nếu người chơi đang kích hoạt Pet.
4. **`src/game/afk.js`:** `getAfkIntervalMs` trừ thêm `petAfkSpeedBonusMs` (sàn `80_000`), và `computeTotalLuck` của AFK cũng nhận `petLuckBonus`.
5. **Nhiệm vụ ngày (`src/game/quests.js`) & Danh hiệu (`src/game/titles.js`):**
   - Bổ sung 2 loại nhiệm vụ thứ 3 có thể xuất hiện trong `THIRD_QUEST_POOL`: `hunt_pet` (Đi săn Thủy Thú 2 lần → `500 xu, 110 XP`) và `win_arena` (Thắng 1 trận Đấu Trường → `550 xu, 120 XP`).
   - Bổ sung 4 danh hiệu mới: **Thợ Săn Thủy Thú** (bắt 5 Pet), **Kẻ Thuần Hóa Huyền Thoại** (sở hữu Pet Huyền Thoại/Thần Thoại), **Bậc Thầy Tiến Hóa** (sở hữu Pet `3★`), **Đấu Sĩ Đại Dương** (đạt `1,200 ELO`).

---

## 9. Chuyến Đi Săn Thủy Thú (`src/game/hunt.js`)

### 9.1. Điều kiện & Chi phí
- Khu vực săn lấy theo `user.current_zone` (hoặc chọn trong 5 khu vực đã mở khóa ở màn hình Đi Săn).
- Cần: **1 con cá tươi làm mồi nhử** (`locked = 0 AND in_aquarium = 0`, tự chọn cá có bậc phù hợp hoặc cho user chọn cá Thường/Khá/Hiếm/Sử Thi trong menu — không cho vô tình tiêu cá Khóa/Bể cá) + **1 Lưới/Bẫy săn** (`trap_*`).
- Giới hạn: tối đa **`12` chuyến/ngày** (`daily_hunts < 12`, reset `00:00 UTC+7`), hồi chiêu **`20 giây`/chuyến** (`huntCooldowns` Map trong RAM), không cho bắt đầu khi đang kéo mini-game câu cá hoặc đang ở trong trận Săn/Đấu Trường khác.

### 9.2. Tỉ lệ gặp Thủy Thú & Mini-game Thu Phục 3 Nhịp
1. **Bonus từ Cá Mồi:**
   - `common`: `+0` rarity bonus, `+0%` catch rate
   - `uncommon`: `+10` rarity bonus, `+4%` catch rate
   - `rare`: `+25` rarity bonus, `+8%` catch rate
   - `epic`: `+45` rarity bonus, `+14%` catch rate
   - `legendary` / `mythic`: `+75` rarity bonus, `+22%` catch rate
2. **Chọn Thủy Thú xuất hiện:** Lấy 3 loài thuộc khu vực đang săn. Trọng số theo độ hiếm (`rare: 60`, `epic: 28`, `legendary: 9`, `mythic: 3` được tăng bởi `trap.rarityBonus + fishBait.rarityBonus`); loài có `preferredWeather === weatherState.weather.id` được nhân `×1.35` trọng số.
3. **Mini-game Thu Phục (lưu trong RAM, TTL `20 giây`):**
   - Sinh chuỗi **3 nhịp** từ 3 nút: `🥅 Tung Lưới` (`net`), `🍖 Nhử Mồi` (`bait`), `🎯 Khóa Góc` (`lock`), hiển thị mũi hiệu ứng từng bước (`Bước 1/3: Thủy Thú đang lao tới → Hãy chọn...`).
   - Chọn đúng mỗi bước cộng **`+12%` tỉ lệ bắt** (tối đa `+36%`).
   - Tỉ lệ bắt cơ bản theo độ hiếm: `rare = 55%`, `epic = 40%`, `legendary = 25%`, `mythic = 14%` (+ bonus Lưới + bonus Cá Mồi + bonus Mini-game, kẹp tối đa `95%`).
4. **Kết quả sau 3 nhịp (hoặc hết giờ 20s tự kết toán 0 bước đúng):**
   - **Bắt thành công:**
     - Nếu `petCount < pet_capacity`: tạo Pet mới (Lv.1, 1★, roll 4 IV `[0..15]`, Stamina 100), thưởng `1–2 beast_fang` + `1–2 spirit_shard` + có tỉ lệ rơi `1 bait_beast` (20%) / `1 wood_chest` (15%).
     - Nếu **kho Pet đã đầy** (`petCount >= pet_capacity`): tự quy đổi thành **`spirit_shard` gấp đôi mức phóng thích + `2 beast_fang`** kèm thông báo rõ để người chơi không mất trắng chuyến săn.
   - **Chạy thoát:** vẫn nhặt được quà an ủi (`1 beast_fang` + `50%` ra `1 spirit_shard`, ở Rạn San Hô/Vực Sâu có `20%` rơi `1 abyss_soul`).
   - Cá mồi & Lưới săn bị tiêu hao **1 lần duy nhất trong transaction bắt đầu chuyến săn** (để không có lỗi bấm lại/rút cá nếu thấy ra thú thường).

---

## 10. Đấu Trường 1v1 PvP & PvE (`src/game/arena.js`)

### 10.1. Luật ghép trận & Khởi tạo
- **PvP (`/dau @người_chơi [xu]` hoặc `.dau @người_chơi [xu]`):**
  - Chặn: tự đấu chính mình, đấu bot, hoặc `bet < 0` hoặc `bet > 50_000`.
  - Kiểm tra cả 2 người chơi đều có **Active Pet** với `stamina >= 20`, không bận trong trận Săn/Đấu Trường/Mini-game câu cá nào, và có `coins >= bet`.
  - Gửi lời mời thách đấu trong kênh (hiệu lực **60 giây**) kèm 2 nút: `⚔️ Chấp nhận` / `✖️ Từ chối` (chỉ `@người_chơi` được thách đấu mới bấm được).
- **PvE (mở từ `/pet` → `⚔️ Đấu PvE`):**
  - Chọn 3 hạng Đấu Sĩ AI:
    - **Tập Sự** (`scale 0.85×` theo Lv Pet người chơi, cần `15 stamina`) → thưởng `250 xu` + `1–2 beast_fang` + `15%` ra `bait_beast`
    - **Kỳ Cựu** (`scale 1.00×`, cần `15 stamina`) → thưởng `550 xu` + `1 abyss_soul` + `1 spirit_shard` + `20%` ra `bait_beast`
    - **Vực Sâu** (`scale 1.15×`, cần `15 stamina`) → thưởng `950 xu` + `2 abyss_soul` + `1–2 spirit_shard` + `15%` ra `evo_stone` + `20%` ra `bait_spirit`

### 10.2. Chiến đấu lượt đồng thời (4 nút, tối đa 12 hiệp, 25s/lượt)
- Cả 2 Pet bắt đầu với `hp = maxHp`, `rage = 20` (tối đa `100`), danh sách buff/debuff ngắn (`burnTurns`, `defUpTurns`, `atkDownTurns`, `charged`).
- Trong mỗi hiệp:
  - 4 nút hành động:
    1. `⚔️ Đánh Thường` (`basic`): Hệ số `1.00×`, nhận `+25 Nộ`.
    2. `✨ Kỹ Năng` (`skill`): Cần `>= 60 Nộ` (nếu thiếu thì tự báo ephemeral và giữ lượt cho bấm nút khác). Tiêu `60 Nộ`, dùng kỹ năng riêng của loài Pet.
    3. `🛡️ Thủ & Phản` (`guard`): Giảm **`55%`** sát thương nhận trong hiệp này (khi gặp `basic` hoặc `skill`), đồng thời **phản lại `35%`** sát thương thô trước giảm giáp và nhận `+20 Nộ`.
    4. `⚡ Tụ Lực / Phá Thủ` (`charge`): Nếu đối thủ dùng `guard` → **Phá Thủ** gây **`1.35×` sát thương xuyên `50% DEF`**; ngược lại gây `0.75×` sát thương, nhận `+35 Nộ` và tăng **`+30%` sát thương** cho đòn tiếp theo.
  - Khi người chơi đầu tiên bấm nút: bot lưu lựa chọn ẩn trong RAM và trả **thông báo Ephemeral** (`✅ Đã khóa chiêu! Đang chờ đối thủ...`), **KHÔNG sửa tin nhắn bàn đấu** (tiết kiệm rate limit).
  - Khi cả 2 đã chọn (hoặc hết `25 giây` → bên chưa chọn tự dùng `basic`; nếu quá giờ 2 hiệp liên tiếp → tự xử thua bỏ cuộc):
    - Áp dụng hiệu ứng **Thiêu Đốt** đầu hiệp (nếu có).
    - Thứ tự ra đòn theo **`spd`** thực tế (bên nhanh hơn đánh trước; nếu bằng nhau thì random 50/50). Nếu bên đánh trước hạ gục đối thủ (`hp <= 0`), hiệp kết thúc ngay.
    - Công thức sát thương:
      `dmg = Math.max(8, Math.round(atk * moveMult * elemMult * critMult * chargeMult * (100 / (100 + effDef)) * variance))`
      với `critChance = 0.10` (+0.15 nếu skill có crit), `critMult = 1.45`, `variance ∈ [0.95..1.05]`.
    - Sửa lại **1 tin nhắn bàn đấu duy nhất** với nhật ký hiệp vừa diễn ra + thanh máu/nộ mới + nút hiệp kế.
  - Nếu hết 12 hiệp chưa ai gục: bên có tỉ lệ `% HP` còn lại cao hơn thắng; bằng `% HP` thì xét tổng sát thương gây ra; vẫn bằng thì hòa (hoàn cược, trừ nửa thể lực).

### 10.3. Kết toán cuối trận (1 `runInTransaction` nguyên tử)
- Trừ Thể lực Pet tham chiến (`20` cho PvP, `15` cho PvE; nếu thắng nhận thêm **`+80 EXP`** cho Pet PvP hoặc **`+50/+90/+140 EXP`** cho Pet PvE, thua nhận `25 EXP` an ủi).
- **Cược PvP (`bet > 0`):**
  - Kiểm tra lại `winner.coins` & `loser.coins >= bet` ngay trong transaction. Nếu 1 bên không còn đủ tiền (ví dụ vừa tiêu trong `/fish`/`/hoso` lúc đang đánh), hủy phần chuyển xu và thông báo rõ thay vì để âm tiền.
  - Nếu đủ tiền: `fee = Math.floor(bet * 2 * 0.05)` (thuế sàn 5% tổng pot), `loser` bị trừ `bet`, `winner` nhận `bet - fee`.
- **ELO & Giới hạn thưởng ngày:**
  - PvP tính ELO theo chuẩn `K = 24`: `delta = Math.round(24 * (1 - expected))`, tối thiểu `±6`, tối đa `±36`.
  - Nếu `daily_pvp_rewards < 5` và **không nằm trong pair cooldown 10 phút**: người thắng PvP nhận thưởng thêm `250 xu + 1 spirit_shard` (+ `35%` cơ hội `1 abyss_soul`), người thua nhận `1 beast_fang` an ủi (tối đa 5 lần/ngày), và ghi pair cooldown 10 phút.
  - PvE: nếu `daily_pve_rewards < 8`, cấp thưởng xu + vật phẩm theo hạng Đấu Sĩ.

---

## 11. Cấu trúc Lệnh, UI & Ranh giới Module

### 11.1. Lệnh Slash & Lệnh Dấu Chấm
- **Thêm 2 lệnh Slash mới** (tổng bot từ 4 lên **6** lệnh Slash, tất cả đều chịu sự kiểm soát kênh của `/admin kenh-cau`):
  1. `/pet` — Mở Hub thứ 3: **Trung Tâm Pet & Đấu Trường** (xem Pet xuất chiến, đổi/nuôi/trang bị/tiến hóa/phóng thích Pet, mở Đi Săn, mở Đấu PvE, mở Kho & Chế Đồ Pet, BXH ELO).
  2. `/dau nguoi_choi:<User> [cuoc:<Integer 0..50000>]` — Thách đấu PvP 1v1 ngay tại kênh.
- **Thêm 3 lệnh dấu chấm `.`** (và cập nhật `.hd` / `README.md`):
  - `.pet` — Mở Trung tâm Pet (`/pet`)
  - `.san` — Mở thẳng màn hình Đi Săn Thủy Thú tại khu vực hiện tại
  - `.dau @người_chơi [xu]` — Thách đấu PvP nhanh

### 11.2. Phác thảo UI (Text Wireframes)
```text
[/pet — Màn hình chính]
┌─ 🐾 Trung Tâm Pet · Thủy Long Vực Thẳm ★★ (Lv.14) · 💧 Thủy ──────────────┐
│ ❤️ Thể lực: 80/100 • ⚡ Lực chiến: 1,420 • 🧬 Phẩm chất: A (42/60)         │
│ 🎣 Nội tại câu cá: +29 Luck • +4.2% Khổng Lồ • +7% xu Bể cá • +5% giá bán │
│ 🧰 Trang bị: 🦷 Vòng Cổ Nanh • 🛡️ Giáp Ngọc Trai • 💧 Ấn Thủy Triều       │
│ 📊 PvP ELO: 1,185 (7W-2L) • Săn hôm nay: 4/12 • PvE: 3/8 • PvP: 2/5       │
│ [🐾 Đội Pet (4/6)] [🍖 Cho Ăn / Tiến Hóa] [🏹 Đi Săn] [⚔️ Đấu PvE]         │
│ [🛠️ Kho & Chế Đồ Pet] [🏆 BXH Đấu Trường] [🪪 Về Hồ Sơ]                   │
└──────────────────────────────────────────────────────────────────────────┘

[🏹 Đi Săn — Chuẩn bị / Mini-game]
┌─ 🏹 Chuyến Săn · 🪸 Rạn San Hô (⛈️ Bão Tố) ───────────────────────────────┐
│ Gặp phải: 🐴 Hải Mã Sấm Sét (⚡ Lôi • 🟣 Sử Thi)!                         │
│ Tỉ lệ bắt hiện tại: 62% (Cơ bản 40% + Lưới San Hô 20% + Cá Hiếm 8%...)   │
│ Bước 2/3: Hải Mã đang phóng tia điện! Bấm đúng: 🎯 Khóa Góc              │
│ [🥅 Tung Lưới] [🍖 Nhử Mồi] [🎯 Khóa Góc]                                 │
└──────────────────────────────────────────────────────────────────────────┘
```

### 11.3. Phân tách file mới & file sửa
Để tránh làm phình to `src/ui/embeds.js` (643 dòng), `src/ui/components.js` (411 dòng) và `src/interactions/router.js` (506 dòng):
- **Tạo mới:**
  - `src/data/pets.js` — 15 loài Thủy Thú, ma trận 4 hệ, chỉ số & nội tại.
  - `src/data/petItems.js` — 3 nguyên liệu săn, 4 Lưới/Bẫy, 3 Thức ăn/Thuốc, 9 Trang bị Pet, Đá Tiến Hóa, công thức chế tạo Pet & Mồi Săn.
  - `src/game/pet.js` — Tính chỉ số, IV, XP/Lv, hồi thể lực lười, cho ăn cá/bánh, trang bị, tiến hóa, phóng thích, `getActivePetBonuses`.
  - `src/game/hunt.js` — Điều kiện săn, chọn cá mồi, mini-game thu phục 3 bước trong RAM (TTL 20s), kết toán nguyên tử.
  - `src/game/arena.js` — Quản lý phiên thách đấu + trận đấu 1v1 PvP/PvE trong RAM (TTL 60s lời mời, 25s/lượt), công thức chiến đấu 4 nút, ELO & pair cooldown.
  - `src/ui/petEmbeds.js`, `src/ui/petComponents.js` — Embed và Component cho toàn bộ màn hình `/pet`, Đi Săn, Đấu Trường (gắn ảnh từ `src/ui/assets.js`: `HUNT_PREP_GIF` cho chuẩn bị săn, `HUNT_ENCOUNTER_GIF` + `getPetAssetName(speciesId)` cho mini-game săn, `getHuntResultGifName(result)` + `getPetAssetName(speciesId)` cho kết quả săn, và `getPetAssetName(pet.species_id)` làm thumbnail trên `/pet`).
  - `src/interactions/petViews.js`, `src/interactions/petRouter.js` — View builder và router namespace `pet:*`, `hunt:*`, `arena:*`.
  - `src/commands/slash/pet.js`, `src/commands/slash/dau.js` — 2 lệnh Slash mới.
- **Sửa có kiểm soát:**
  - `src/data/items.js` — Thêm `bait_beast`, `bait_spirit` vào `BAITS` và ghép tra cứu `PET_ALL_ITEMS` khi cần hiển thị tên/emoji.
  - `src/db/database.js`, `src/db/repositories.js` — Thêm bảng `user_pets`, `arena_stats`, migration cột `users` và các query CRUD chuẩn hóa.
  - `src/game/fishing.js`, `src/game/economy.js`, `src/game/aquarium.js`, `src/game/afk.js`, `src/game/quests.js`, `src/game/titles.js`, `src/game/leaderboard.js` — Nối `getActivePetBonuses` và tab BXH ELO.
  - `src/commands/slash/index.js`, `src/commands/prefix/index.js`, `src/interactions/router.js`, `src/ui/embeds.js`, `src/ui/components.js` — Đăng ký `/pet`, `/dau`, `.pet`, `.san`, `.dau`, nút qua lại giữa Hồ sơ ↔ Pet và cập nhật `.hd`.

---

## 12. Các quyết định để lại cho người triển khai (What's Left to the Builder)

Các chi tiết sau được giữ mở (hoặc đặt mặc định hợp lý ở trên để người lập kế hoạch/triển khai tinh chỉnh nhẹ nếu cần):
- **Màu sắc Embed & văn phong câu thoại chiêu thức:** Có thể chọn mã màu theo 4 hệ (`water`, `fire`, `thunder`, `shadow`) và câu mô tả ngắn trong nhật ký hiệp đấu cho sinh động.
- **Tỉ lệ phần trăm chi tiết của các món trang bị / nội tại Pet trong khoảng đã chốt:** Giữ nguyên các trần cứng ở Mục 8.1; chỉ tinh chỉnh trọng số rơi nguyên liệu phụ nếu cân bằng test cần điều chỉnh nhẹ.
- **Cách chọn cá làm mồi khi gõ `.san` hoặc bấm Đi Săn:** Mặc định ưu tiên chọn nhanh 1 con cá chưa khóa bậc thấp nhất (`common` → `uncommon` → ...) hoặc cho Select Menu chọn bậc cá mồi trong màn hình Chuẩn Bị Săn (giữ tối đa 25 options theo giới hạn Discord).
- **Quản lý bộ đếm thời gian (`setTimeout`) trong `hunt.js` & `arena.js`:** Dùng `.unref?.()` giống `minigame.js` để không giữ process khi tắt bot, và cleanup khi test đóng DB.
- **Quyết định mặc định đã chốt trong spec (để bạn kiểm tra lại):** Pair cooldown chống farm PvP là **10 phút** trong RAM; giới hạn ngày gồm **12 chuyến Săn / 8 PvE / 5 PvP có thưởng**; và dùng `PET_MATERIALS`/`PET_RECIPES` ở file riêng để không phá 2 test cũ đang kiểm tra `MATERIALS.length === 4` và `RECIPES.length === 5`.
