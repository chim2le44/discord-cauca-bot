# Bản Thiết Kế: Quán Ăn Hải Sản (`cauca` v2)

**Ngày lập:** 2026-11-28  
**Quy mô dự án:** Tính năng mở rộng hoàn chỉnh (Mini-game thứ 2 liên kết 2 chiều với Câu Cá, 100% Tiếng Việt)  
**Đối tượng vận hành:** Giữ nguyên sự gọn nhẹ của `cauca` v1.1 (chạy mượt trên Windows và VPS/Docker, không cần cài thêm phần mềm hay thư viện ngoài).

---

## 1. Ý định & Mục tiêu (Intent & Why)

Bổ sung mini-game thứ 2 **🍳 Quán Ăn Hải Sản** liên kết hai chiều chặt chẽ với hệ thống Câu Cá hiện tại, giải quyết đồng thời 4 khoảng trống lớn của dự án:
1. **Tạo đầu ra ý nghĩa cho 86 loài cá:** Thay vì bấm `.ban all` cho hầu hết cá câu được, cá Thường → Thần Thoại đều có thể biến thành món ăn bán lời hơn, giao Đơn Khách VIP, hoặc nấu thành Món Ăn Buff.
2. **Mở thêm đầu ra Xu giai đoạn giữa–cuối game:** Bổ sung hệ thống **Dụng cụ Bếp** (5 bậc, tới `300,000 xu`) và **Gia vị** song song với bộ Cần/Dây/Lưỡi bậc 7–9.
3. **Tăng tương tác bạn bè trong server:** Thêm **Món Tiệc Mời Cả Kênh** (`[🍽️ Ăn ké!]`) để người chơi chiêu đãi cả kênh cùng nhận buff 30–45 phút.
4. **Khai thác sâu Thời tiết & Nguyên liệu rương sẵn có:** 4 trạng thái thời tiết (*Nắng, Mưa, Bão, Trăng Máu*) ảnh hưởng trực tiếp tới khẩu vị Đơn Khách và phần thưởng giao đơn; 4 nguyên liệu rương (*Gỗ Trôi, San Hô, Ngọc Trai, Vảy Rồng*) được dùng thêm cho các món Hoàng Gia & Tiệc Server.

---

## 2. Mục tiêu, Không làm & Anti-goals

### Mục tiêu (Goals)
1. **Cấu trúc 3 cột trụ rõ ràng:** `/fish` (Đi câu) — `/bep` (Quán ăn) — `/hoso` (Hồ sơ & quản lý), kèm lệnh dấu chấm `.bep` / `.nau` / `.don` / `.mon` và nút `[🍳 Quán ăn]` ngay hàng nút chính của `/hoso`.
2. **Nhịp chơi kép cuốn hút:**
   - **Đơn Khách VIP hằng ngày** (4 đơn/ngày + Đơn Bí Ẩn khi Trăng Máu): giao món đúng yêu cầu để nhận xu thưởng cao, **XP Bếp**, và thưởng phụ theo Thời tiết.
   - **Bếp Tự Do & Kho Món Ăn:** Tự chọn món nấu để **Ăn buff**, **Cất kho** dùng lúc Boss/AFK, **Bán**, hoặc **Mời Cả Kênh**.
3. **Nguyên liệu linh hoạt, dễ thao tác:** Công thức lọc theo **Khu vực / Độ hiếm** + **Gia vị Shop** & **Nguyên liệu Rương**, bấm 1 nút tự chọn cá hợp lệ rẻ nhất; dùng **Cá Khổng Lồ (`👑`)** hoặc **Cá Đặc Sản của món** sẽ tăng giá bán & chất lượng món.
4. **Mini-game Canh Lửa vừa tay, không ức chế:** Món bình dân nấu 1-click; món cao cấp chơi mini-game Canh Lửa 3–4 nhịp. Thắng đạt `🌟 Thượng Hạng`; trượt chỉ hạ xuống `🍽️ Bình Thường` / `💨 Hơi Khét`, **tuyệt đối không làm mất trắng cá quý**.
5. **Slot Ẩm Thực riêng & liên kết 2 chiều:** Buff từ món ăn dùng slot riêng, **cộng dồn độc lập** với `Bùa May Mắn` và `Lọ Tăng Tốc` của Chế Tạo, đồng thời buff cho cả **Câu Cá, Boss Server, AFK và Thu hoạch Bể Cá**.
6. **Hòa nhập trọn bộ hệ thống cũ:** Thêm Sổ Món Ăn, Nhiệm vụ ngày Bếp, Danh hiệu Đầu Bếp, và tab thứ 5 `👨‍🍳 Đầu Bếp` trên Bảng Xếp Hạng.

### Không làm (Non-goals)
- **Không** mở rộng thêm Khu vực câu mới hoặc Boss Server mới trong đợt này (tách sang đợt sau cho gọn và dễ cân bằng).
- **Không** cho trao đổi, tặng, hoặc đấu giá món ăn / gia vị giữa người chơi (giữ nguyên triết lý chống cày nick phụ).
- **Không** vẽ ảnh đồ họa (Canvas/Sharp) — chỉ dùng Embed, Emoji, thanh tiến trình ký tự, Button và Select Menu.
- **Không** áp hạn sử dụng cho món ăn đã cất trong Kho Món Ăn.
- **Không** thêm thanh Thể lực nấu ăn hằng ngày.

### Anti-goals (Tuyệt đối tránh)
- **Tuyệt đối không nấu nhầm cá quý đã giữ:** Mọi truy vấn chọn cá nguyên liệu đều lọc cứng `WHERE user_id = ? AND in_aquarium = 0 AND locked = 0`. Cá đã `🔒 Khóa` hoặc đang trong `🐠 Bể cá` không bao giờ bị đưa vào nồi.
- **Không mất trắng cá khi trượt Canh Lửa hoặc bot khởi động lại:** Phiên Canh Lửa chỉ kiểm tra đủ nguyên liệu và khóa trong bộ nhớ (`cookingLocks`) ở lúc bắt đầu; việc trừ cá/gia vị và tạo món chỉ diễn ra nguyên tử trong `runInTransaction` khi `finalizeCook()` kết thúc (thắng, thua, hoặc hết giờ).
- **Chống dupe & xung đột thao tác:**
  - Mọi thao tác tiêu hao cá/gia vị, tạo món, bán món, giao đơn, ăn món, nâng cấp Bếp đều chạy trong `runInTransaction`.
  - Không cho vừa kéo mini-game cá (`isCastingLocked`) vừa mở mini-game Canh Lửa (`isCookingLocked`) cùng lúc.
  - Khi đang mở phiên Canh Lửa, tạm chặn `sellFish`, thả cá vào bể (`addFishToAquarium`), hoặc mở thêm phiên nấu khác cho tới khi phiên Canh Lửa hoàn tất (tránh chọn trùng cùng 1 con cá để vừa bán vừa nấu).
  - *Lưu ý tương thích `/afk`:* Người chơi **được phép** vào `/bep` nấu ăn, giao đơn, ăn món buff ngay cả khi đang treo `/afk`, vì Bếp chỉ dùng cá đã có sẵn trong giỏ và không đụng tới lượt quăng cần.
- **Không làm hỏng DB cũ:** Toàn bộ schema mới nằm trong 4 bảng `kitchen_*` độc lập, **0 lệnh `ALTER TABLE`** lên bảng `users` hay các bảng hiện tại, tương thích 100% với `data/cauca.db` và các bản backup cũ.

---

## 3. Ràng buộc kỹ thuật toàn cục (Global Constraints)

- **Runtime & Dependencies:** Giữ nguyên Node.js `>= 22.16.0` (ES Modules), chỉ dùng `discord.js` (`^14.18.0`), `dotenv` (`^16.4.7`), và `node:sqlite` tích hợp sẵn. **0 thư viện ngoài mới.**
- **Múi giờ chuẩn:** `Asia/Ho_Chi_Minh` (`UTC+7`) cho làm mới Đơn Khách lúc `00:00` và dọn dữ liệu cũ lúc `04:00`.
- **Giao diện Discord:** Dùng `flags: MessageFlags.Ephemeral` cho thông báo riêng tư; mọi nút/menu cá nhân gắn `ownerId` ở cuối `customId` để `extractOwnerId()` trong [guards.js](file:///d:/cauca/src/interactions/guards.js#L25-L31) tự động bảo vệ quyền sở hữu (ngoại trừ nút Tiệc Server `feast:eat:<feastId>:global`).
- **Kiểm thử:** Dùng `node --test` (`npm test`).

---

## 4. Các hướng tiếp cận đã cân nhắc (Approaches)

| Hướng tiếp cận | Kiến trúc chính | Đánh đổi | Quyết định |
|---|---|---|---|
| **Cách A (Đã chọn)** | Tách mô-đun độc lập (`src/data/kitchen.js`, `src/game/kitchen.js`, `src/game/cookMinigame.js`, `src/game/feast.js`, `src/commands/slash/bep.js`) + 4 bảng SQLite mới (`kitchen_profiles`, `kitchen_dishes`, `kitchen_orders`, `kitchen_dex`), dùng chung `user_items` và cắm hook mỏng sang các file câu cá | Thêm ~5 file mới nhưng tách biệt rành mạch, **0 rủi ro migration DB cũ**, dễ viết unit test độc lập và bảo trì dài hạn | **Được người dùng chọn** |
| **Cách B** | `ALTER TABLE users` để thêm cột bếp và gộp logic vào `items.js`, `crafting.js`, `minigame.js` | Ít file mới hơn nhưng phải viết migration cho `data/cauca.db` / bản backup cũ và làm phình to `router.js`, `views.js` | Loại |

---

## 5. Thiết kế chi tiết hệ thống

### 5.1. Lệnh điều khiển, Quyền kênh & Phác thảo giao diện

#### A. Bố trí 3 cột trụ lệnh `/` và lệnh dấu chấm `.`
- **Slash Commands (5 lệnh):**
  - `/fish`: Bảng câu cá tương tác.
  - `/bep`: Mở **Bảng Quán Ăn Hải Sản** (tương tác toàn phần tại chỗ).
  - `/hoso [nguoi_choi]`: Trung tâm Hồ sơ & Quản lý — **hàng nút đầu tiên (Row 1)** nâng lên 5 nút: `[🎣 Đi câu]` `[🍳 Quán ăn]` `[🧰 Trang bị]` `[🏪 Cửa hàng]` `[🐠 Bể cá]` (Discord cho phép tối đa 5 nút / 1 ActionRow).
  - `/afk`: Treo câu tự động.
  - `/admin`: Quản trị server.
- **Lệnh dấu chấm `.` bổ sung vào [prefix/index.js](file:///d:/cauca/src/commands/prefix/index.js):**
  - `.bep` (aliases `.nau`, `.quan`, `.cook`): Mở bảng `/bep`.
  - `.don` (alias `.order`): Mở thẳng màn hình **Đơn Khách VIP**.
  - `.mon` (alias `.bepkho`): Mở thẳng **Kho Món Ăn**.
- **Giới hạn kênh & Chống bấm nhầm:**
  - Mọi lệnh `/bep`, `.bep`, `.don`, `.mon` và mọi component namespace `bep`, `cook`, `kshop`, `order`, `dish`, `feast` tuân theo `isChannelAllowed(repo, channelId, guildId)` y hệt câu cá.
  - Mọi nút/menu cá nhân mã hóa `ownerId` ở cuối `customId`; riêng nút `[🍽️ Ăn ké!]` của Món Tiệc có `customId` dạng `feast:eat:<feastId>:global` để toàn bộ thành viên trong server đều bấm được.

#### B. Phác thảo giao diện `/bep` & màn hình sau khi nấu
```text
┌────────────────────────────────────────────────────────┐
│ 🍳 QUÁN ĂN HẢI SẢN — Minh   •   👨‍🍳 Bếp Cấp 4 (210/360) │
│ 🔥 Dụng cụ: Bếp Từ Công Nghiệp  •  🌧️ Mưa (+20% Lẩu)   │
│ 🍽️ Buff đang ăn: Lẩu Cá Lăng (+25% DMG Boss • còn 24p) │
│ 🧾 Đơn hôm nay: 2/4 xong  •  🍲 Kho món: 5  •  💰 12,400 │
└────────────────────────────────────────────────────────┘
[ 🍳 Nấu ăn ] [ 🧾 Đơn khách ] [ 🍲 Kho món ] [ 🏪 Cửa hàng Bếp ] [ 🪪 Hồ sơ ]
[ 📂 Sổ Món Ăn • Tiệc Server • BXH Đầu Bếp • Ưu tiên Cá Khổng Lồ... ▼ ]
```

Khi nấu xong 1 món, tin nhắn cập nhật ngay **Màn hình Kết Quả Nấu** với 4 nút hành động nhanh (nếu là Món Tiệc thì nút đầu đổi thành `[🎉 Mời Cả Kênh]`):
```text
[ 🍽️ Ăn ngay ] [ 🧾 Giao đơn (nếu khớp) ] [ 💰 Bán món ] [ 🍳 Nấu tiếp ]
```
*(Nếu không khớp đơn nào đang chờ, nút `[🧾 Giao đơn]` tự chuyển thành `[🍲 Về Kho món]` hoặc bị disable ghi rõ `Chưa có đơn khớp`.)*

---

### 5.2. Gia vị, Dụng cụ Bếp, 14 Công thức & Công thức tính giá

#### A. Gia vị (4 loại — lưu trong `user_items`, mua ở Cửa hàng Bếp)
| Mã | Tên hiển thị | Emoji | Giá Shop (1 gói) | Gói mua nhanh | Nhóm món chính |
|---|---|---|---|---|---|
| `spice_salt` | Muối Tiêu Biển | 🧂 | 15 xu | x5 / x20 | Món Bình Dân |
| `spice_herb` | Sả Ớt Thơm | 🌿 | 40 xu | x5 / x20 | Bình Dân / Tinh Hoa |
| `spice_soy` | Nước Tương Cổ | 🍶 | 110 xu | x5 / x20 | Tinh Hoa / Hoàng Gia |
| `spice_abyss` | Thảo Mộc Vực Sâu | 🪷 | 300 xu | x5 / x20 | Hoàng Gia / Tiệc Server |

#### B. Dụng cụ Bếp (5 cấp — lưu trong `user_items`, trang bị tại `kitchen_profiles.equipped_stove`)
| Mã | Tên hiển thị | Emoji | Giá | Bonus giá bán | +Giây Canh Lửa | +Tỉ lệ Thượng Hạng | +Lần sai |
|---|---|---|---|---|---|---|---|
| `stove_clay` | Bếp Than Tổ Ong | 🪵 | 0 xu | +0% | +0s | +0% | 0 |
| `stove_iron` | Chảo Gang Dày | 🍳 | 3,500 xu | +8% | +1s | +8% | 0 |
| `stove_induction` | Bếp Từ Công Nghiệp | 🔥 | 18,000 xu | +16% | +2s | +16% | +1 |
| `stove_dragon` | Lò Rồng Lửa | 🐉 | 85,000 xu | +25% | +3s | +24% | +1 |
| `stove_celestial` | Bếp Tinh Tú | 🌌 | 300,000 xu | +35% | +4s | +35% | +2 |

#### C. 14 Công thức Món Ăn (`src/data/kitchen.js`)
Mỗi công thức định nghĩa: `id`, `name`, `emoji`, `tier` (`casual` | `fine` | `royal` | `feast`), `minKitchenLevel`, `weatherTag` (`hot` | `cold` | `feast` | `mystic`), `fishReq` (`{ count, minRarity, zoneId? }`), `signatureFishIds` (cá đặc sản tăng chất lượng/giá), `ingredients` (Gia vị + Nguyên liệu rương), `minigame` (`null` hoặc `{ steps, baseSec }`), và `buff` (`{ kind, value, durationMs, label }`).

| Bậc | STT | Món ăn | Yêu cầu Bếp | Cá yêu cầu (chưa khóa) | Gia vị / Nguyên liệu | Tag Thời tiết | Hiệu ứng Buff (Slot Ẩm Thực) |
|---|---|---|---|---|---|---|---|
| **Bình Dân** *(1-click)* | 1 | 🍲 Cháo Cá Đồng | Lv.1 | 2 cá `ao_lang` (`common`+) | `spice_salt` x1 | `hot` | `+12% XP` câu cá (25 phút) |
| | 2 | 🍢 Cá Nướng Muối Ớt | Lv.1 | 1 cá bất kỳ (`common`+) | `spice_salt` x1 + `spice_herb` x1 | `hot` | `+15 May Mắn` (25 phút) |
| | 3 | 🥗 Gỏi Tép & Cua Đồng | Lv.2 | 1 cá `ao_lang` (`uncommon`+) | `spice_herb` x1 | `cold` | `+10% Trọng Lượng` cá (25 phút) |
| | 4 | 🍜 Bún Cá Sông Lớn | Lv.2 | 2 cá `song_lon` (`common`+) | `spice_salt` x1 + `spice_herb` x1 | `hot` | `+15% Tốc độ AFK` (35 phút) |
| **Tinh Hoa** *(3 nhịp)* | 5 | 🥘 Lẩu Cá Lăng Măng Chua | Lv.3 | 1 cá `song_lon` (`rare`+) + 1 cá (`uncommon`+) | `spice_herb` x2 + `spice_soy` x1 | `hot` | `+25% Sát thương Boss` (30 phút) |
| | 6 | 🍣 Sashimi Bờ Biển | Lv.3 | 1 cá `bo_bien` (`rare`+) | `spice_soy` x2 | `cold` | `+28 May Mắn` (30 phút) |
| | 7 | 🦑 Mực Nhồi Thảo Mộc | Lv.4 | 2 cá `bo_bien` (`uncommon`+) | `spice_herb` x2 + `spice_soy` x1 | `hot` | `+35% Tỉ lệ Rương` (30 phút) |
| | 8 | 🦞 Tôm Hùm Nướng Bơ Tỏi | Lv.5 | 1 cá `ran_san_ho` (`rare`+) | `spice_soy` x2 + `glow_coral` x1 | `hot` | `+25% Xu thu hoạch Bể cá` (20 phút) |
| | 9 | 🥣 Súp Vi Cá San Hô | Lv.5 | 1 cá (`epic`+) + 1 cá (`uncommon`+) | `spice_soy` x2 + `pearl` x1 | `cold` | `+35 May Mắn` & `+12% Trọng Lượng` (30 phút) |
| **Hoàng Gia** *(4 nhịp)* | 10 | 👑 Cá Vực Sâu Hấp Xì Dầu | Lv.6 | 1 cá `vuc_sau` (`rare`+) + 1 cá (`epic`+) | `spice_soy` x2 + `spice_abyss` x1 | `mystic` | `+45 May Mắn` & `+30% XP` (35 phút) |
| | 11 | 🔱 Khúc Nhạc Thủy Thần | Lv.7 | 1 cá (`legendary`+) | `spice_abyss` x2 + `pearl` x1 + `sea_scale` x1 | `cold` | `+25% Trọng Lượng` & `+50% Tỉ lệ Rương` (40 phút) |
| | 12 | 🩸 Huyết Yến Trăng Máu | Lv.8 | 1 cá (`mythic` hoặc `blood_moon`) + 1 cá (`epic`+) | `spice_abyss` x2 + `sea_scale` x2 | `mystic` | `+65 May Mắn` & `+35% Sát thương Boss` (45 phút) |
| **Tiệc Server** *(4 nhịp)* | 13 | 🍲 Lẩu Đại Dương *(Mời Kênh)* | Lv.4 | 2 cá (`rare`+) + 2 cá (`uncommon`+) | `spice_herb` x2 + `spice_soy` x2 + `glow_coral` x1 | `feast` | **Cả kênh `[🍽️ Ăn ké!]`:** `+25 May Mắn` & `+15% XP` (30 phút) |
| | 14 | 🐉 Yến Tiệc Hải Long *(Mời Kênh)* | Lv.7 | 1 cá (`epic`+) + 2 cá (`rare`+) | `spice_soy` x2 + `spice_abyss` x2 + `sea_scale` x1 | `feast` | **Cả kênh `[🍽️ Ăn ké!]`:** `+40 May Mắn` & `+25% Sát thương Boss` (45 phút) |

*(Ghi chú: Bất kỳ loài cá nào có độ hiếm lớn hơn hoặc bằng `minRarity` — theo thứ tự `common < uncommon < rare < epic < legendary < mythic` — đều hợp lệ cho yêu cầu đó. Trong `kitchen.js`, tên và `signatureFishIds` chi tiết từng món lấy theo ID trong [fish.js](file:///d:/cauca/src/data/fish.js).)*

#### D. Cơ chế chọn cá tự động & ưu tiên Cá Khổng Lồ
- Khi người chơi chọn 1 công thức, hàm `previewCookSelection()` lọc `inventory_fish` với điều kiện cứng:
  `WHERE user_id = ? AND in_aquarium = 0 AND locked = 0`
- Thứ tự ghép từng slot cá của công thức:
  1. Lọc cá hợp lệ theo `zoneId` (nếu có) và `rarity >= minRarity`.
  2. Nếu người chơi bật `prefer_giant = 1` (`[👑 Ưu tiên Cá Khổng Lồ]`): ưu tiên chọn `is_giant = 1` trước, trong đó chọn **bậc độ hiếm thấp nhất rồi giá rẻ nhất** để tránh đốt nhầm cá Huyền Thoại vào slot Thường.
  3. Nếu tắt `prefer_giant = 0` (mặc định): ưu tiên bậc độ hiếm thấp nhất hợp lệ (`rarityRank ASC`), rồi `price ASC, id ASC` (tiết kiệm cá quý nhất có thể).
  4. Một con cá không bao giờ được chọn cho 2 slot trong cùng 1 lần nấu.
- Bảng xác nhận trước khi nấu luôn hiển thị **tên từng con cá sẽ dùng** (kèm cân nặng, giá gốc, icon `👑` nếu Khổng Lồ) để người chơi biết chắc trước khi bấm `[🔥 Bắt đầu nấu]` — nếu muốn giữ con nào, chỉ cần khóa trong `.tui`.

#### E. Chất lượng món & Công thức tính giá bán
4 bậc chất lượng món:
| Mã | Tên hiển thị | Emoji | Hệ số giá bán | Hệ số hiệu lực Buff | Hệ số thời lượng Buff |
|---|---|---|---|---|---|
| `burnt` | Hơi Khét | 💨 | `x0.80` | `x0.75` | `x0.75` |
| `normal` | Bình Thường | 🍽️ | `x1.00` | `x1.00` | `x1.00` |
| `tasty` | Ngon | ⭐ | `x1.15` | `x1.10` | `x1.05` |
| `masterwork` | Thượng Hạng | 🌟 | `x1.35` | `x1.25` | `x1.25` |

- **Giá vốn nguyên liệu & giá món:**
  - `fishValue = sum(selectedFish.price)`
  - `matValue = sum(spicePrice * qty) + sum(chestMaterialRefValue * qty)` (quy ước tham chiếu: `driftwood: 80`, `glow_coral: 180`, `pearl: 260`, `sea_scale: 420`).
  - `giantBonus = anyGiant ? 0.20 : 0`
  - `signatureBonus = anySignature ? 0.15 : 0`
  - `kitchenLevelBonus = Math.min(0.40, (kitchenLevel - 1) * 0.02)` (tối đa +40% ở Bếp Lv.21)
  - `stoveBonus = stove.sellBonus` (`0` tới `0.35`)
  - `rawPrice = Math.round(fishValue * 1.45 + matValue * 1.25)`
  - `finalPrice = Math.max(10, Math.round(rawPrice * (1 + giantBonus + signatureBonus + kitchenLevelBonus + stoveBonus) * qualityMeta.priceMult))`

---

### 5.3. Mini-game Canh Lửa (`src/game/cookMinigame.js`)

Thiết kế tách riêng `createCookMinigameManager()` theo đúng mẫu [minigame.js](file:///d:/cauca/src/game/minigame.js) (quản lý phiên trong RAM, tự dọn timer khi hết hạn):
- **3 nút thao tác:** `🔥 Tăng Lửa` (`fire`), `🥘 Đảo Chảo` (`stir`), `🧂 Nêm Gia Vị` (`season`).
- **Thông số theo bậc món:**
  - **Bình Dân (`casual`):** Không có mini-game, nấu 1-click. Tỉ lệ chất lượng mặc định: `60% normal`, `32% tasty`, `8% masterwork` (cộng thêm `stove.masterworkBonus` + `15%` nếu có Cá Khổng Lồ/Đặc Sản, lấy phần dư từ `normal`).
  - **Tinh Hoa (`fine`):** **3 nhịp**, thời gian cơ bản **12 giây** + `stove.bonusSec`.
  - **Hoàng Gia (`royal`) & Tiệc (`feast`):** **4 nhịp**, thời gian cơ bản **14 giây** + `stove.bonusSec`.
  - **Số lần bấm nhầm tối đa:** `1 + stove.extraMistakes`.
- **Quy tắc ra chất lượng cho món có mini-game:**
  - **Thắng với `0` lỗi:** Chắc chắn `masterwork` (`🌟 Thượng Hạng`).
  - **Thắng nhưng có lỗi (`mistakes >= 1`):** Mặc định `tasty` (`⭐ Ngon`); có tỉ lệ `(stove.masterworkBonus + (anyGiant ? 0.15 : 0))` nâng lên `masterwork`.
  - **Hết giờ nhưng đã đi được `>= 50%` chuỗi nhịp:** Ra `normal` (`🍽️ Bình Thường`).
  - **Sai quá giới hạn hoặc hết giờ khi `< 50%`:** Ra `burnt` (`💨 Hơi Khét`).
  - **Không bao giờ mất trắng cá quý.** Khi nấu xong vẫn nhận XP Bếp (`100%` nếu thắng, `60%` nếu thua/hơi khét).

---

### 5.4. Đơn Khách VIP & Tương tác Thời Tiết

- **Sinh đơn hằng ngày (`kitchen_orders`):**
  - Mỗi ngày theo ngày VN `YYYY-MM-DD`, khi người chơi mở Đơn Khách lần đầu, hệ thống sinh **4 đơn**: **3 Đơn Thường** (`is_vip = 0`) + **1 Đơn VIP** (`is_vip = 1`).
  - Công thức của mỗi đơn được chọn ngẫu nhiên (không trùng món trong ngày) từ các món có `minKitchenLevel <= kitchen_level` (nếu Cấp Bếp còn thấp chưa đủ 4 món thì cho phép trùng hoặc lấy bậc gần nhất).
- **Phần thưởng giao đơn:**
  - Khi bấm `[🧾 Giao đơn]`, ưu tiên giao món trong `kitchen_dishes` có **chất lượng cao nhất** khớp `recipe_id` của đơn (xóa 1 dòng món trong `kitchen_dishes`).
  - Hệ số thưởng: Đơn Thường nhận `dish.price * 1.35`; Đơn VIP nhận `dish.price * 1.55`.
  - Cộng thêm **XP Bếp**: `35 + tierBonus` (VIP `+25 XP` thêm).
- **Ảnh hưởng của 4 Thời Tiết hiện tại (đọc từ `getWeatherState(repo, nowMs, guildId)`):**
  - `☀️ Nắng Đẹp`: Các đơn có món tag `cold` được cộng thêm **`+20%` xu**.
  - `🌧️ Mưa Rào`: Các đơn có món tag `hot` được cộng thêm **`+20%` xu**.
  - `⛈️ Bão Tố`: Mọi đơn giao thành công có **35% cơ hội** thưởng thêm `1` `wood_chest` hoặc `1` nguyên liệu biển (`glow_coral` / `pearl`).
  - `🩸 Đêm Trăng Máu`: Nếu trong ngày chưa sinh Đơn Bí Ẩn (`is_mystery = 1`) và người chơi mở tab Đơn Khách đúng lúc đang Trăng Máu, tự mở thêm **1 Đơn Khách Bí Ẩn** thứ 5 (ưu tiên món tag `mystic` hoặc bậc cao nhất đang mở): giao thành công thưởng **`x2.0` giá món** + **1 `silver_chest`**.
- **Đổi đơn (`reroll`):** Mỗi ngày được **1 lần** đổi miễn phí 1 đơn chưa hoàn thành (`reroll_used_date` trong `kitchen_profiles`).

---

### 5.5. Slot Ẩm Thực, Tiệc Mời Cả Kênh & Hook 2 chiều về Câu Cá

#### A. Slot Ẩm Thực cá nhân (`kitchen_profiles`)
- Lưu trực tiếp trên `kitchen_profiles`: `active_food_id`, `active_food_quality`, `active_food_expires_at`.
- Tối đa 1 buff ẩm thực tại 1 thời điểm: ăn món mới sẽ hỏi/ghi đè món cũ; **cộng dồn hoàn toàn độc lập** với `user_buffs` (`buff_luck`, `buff_speed`).
- Helper dùng chung `getActiveFoodModifiers(repo, userId, nowMs)` trả về object chuẩn hóa:
  `{ luckBonus, weightBonus, xpBonus, chestMultiplier, bossDamageBonus, bossCritBonus, afkSpeedBonus, aquariumBonus, activeDish }`
  - Các file hook đọc `getActiveFoodModifiers`:
    - [fishing.js](file:///d:/cauca/src/game/fishing.js): cộng `luckBonus` vào `computeTotalLuck()`, cộng `weightBonus` vào hệ số cân nặng, cộng `xpBonus` vào `xpGained`, nhân `chestMultiplier` vào `rollBonusChest()`.
    - [boss.js](file:///d:/cauca/src/game/boss.js): nhân `(1 + bossDamageBonus)` vào sát thương đánh Boss và cộng `bossCritBonus` vào tỉ lệ chí mạng (`0.20 + bossCritBonus`).
    - [afk.js](file:///d:/cauca/src/game/afk.js): giảm chu kỳ AFK theo `afkSpeedBonus` (`Math.max(70_000, Math.round(baseIntervalMs * (1 - Math.min(0.25, afkSpeedBonus))))`), đồng thời áp dụng `luckBonus`, `weightBonus`, `xpBonus` trong cả `getAfkSummary` lẫn `settleAfk`.
    - [aquarium.js](file:///d:/cauca/src/game/aquarium.js): trong `claimAquariumCoins` (và hiển thị dự kiến ở `getAquariumSummary`), nếu có `aquariumBonus > 0` lúc thu hoạch thì cộng thêm `Math.round(totalClaimable * aquariumBonus)` xu thưởng.

#### B. Món Tiệc Mời Cả Kênh (`src/game/feast.js`)
- Khi người chơi chọn `[🎉 Mời Cả Kênh]` cho món `tier === 'feast'` (`dish_feast_ocean` hoặc `dish_feast_dragon`):
  - Kiểm tra trong kênh hiện tại chưa có Tiệc đang mở (tối đa **1 tiệc / kênh** tại 1 thời điểm để chống spam).
  - Tiêu hao món tiệc khỏi `kitchen_dishes` trong transaction, đăng 1 Embed công khai trong kênh kèm nút `[🍽️ Ăn ké!]` (`feast:eat:<feastId>:global`), tồn tại **3 phút** (`180_000 ms`).
  - Mỗi người chơi trong server (bao gồm cả chủ tiệc) bấm được **1 lần**: ghi đè Slot Ẩm Thực của người đó bằng buff của Món Tiệc (theo đúng chất lượng món tiệc đã nấu) và cập nhật số lượng khách đã tham gia trên Embed (throttle edit tối đa 1.5s/lần giống Boss Server).
  - Hết 3 phút: khóa nút `[🍽️ Ăn ké!]`, tổng kết số người ăn ké, và thưởng thêm **XP Bếp** cho chủ tiệc (`min(guestCount, 10) * 12 XP`, giới hạn tối đa 10 khách để chống farm).

---

### 5.6. Cấp Bếp, Sổ Món Ăn, Nhiệm Vụ, Danh Hiệu & BXH

- **Cấp Bếp (`kitchen_level`):**
  - Công thức XP lên cấp Bếp: `kitchenXpToNextLevel(lv) = Math.round(80 * Math.pow(lv, 1.4))`.
  - Lên cấp Bếp mở khóa công thức bậc cao, tăng `+2%/cấp` giá bán món ăn (trần `+40%`), và thưởng `kitchen_level * 150 xu`.
- **Sổ Món Ăn (`kitchen_dex`):** Lưu số lần nấu mỗi món và chất lượng cao nhất từng đạt (`burnt < normal < tasty < masterwork`).
- **Nhiệm Vụ ngày ([quests.js](file:///d:/cauca/src/game/quests.js)):**
  - Bổ sung 2 loại nhiệm vụ mới vào `THIRD_QUEST_POOL`:
    - `cook_dishes`: *"Nấu 3 món ăn tại Quán Ăn"* (thưởng 450 xu, 100 XP).
    - `complete_order`: *"Giao 1 Đơn Khách tại Quán Ăn"* (thưởng 550 xu, 120 XP).
  - Thêm nhãn vào `QUEST_LABELS` và cập nhật `advanceQuests()` hỗ trợ `event.type === 'cook'` và `'kitchen_order'`.
- **Danh hiệu ([titles.js](file:///d:/cauca/src/data/titles.js) & [titles.js](file:///d:/cauca/src/game/titles.js)):**
  - Mở rộng `meetsTitleRule()` thêm `kitchen_gte` và `kitchen_dex_complete`, bổ sung 4 danh hiệu trang trí:
    - `🍳 Phụ Bếp Chăm Chỉ` (Nấu 10 món ăn)
    - `👨‍🍳 Bếp Trưởng Tài Hoa` (Đạt Bếp Cấp 5)
    - `🌟 Nghệ Nhân Thượng Hạng` (Nấu 15 món đạt chất lượng Thượng Hạng hoặc hoàn thành 10 Đơn Khách)
    - `📖 Vua Ẩm Thực Biển` (Mở khóa đủ 14/14 món trong Sổ Món Ăn)
- **Bảng xếp hạng ([leaderboard.js](file:///d:/cauca/src/game/leaderboard.js) & [components.js](file:///d:/cauca/src/ui/components.js)):**
  - Thêm nút tab thứ 5 `👨‍🍳 Đầu Bếp` (`top:chef:${ownerId}`) ngay trên hàng nút BXH (Discord cho tối đa 5 nút / hàng).
  - Xếp hạng theo `kitchen_level DESC, kitchen_xp DESC, total_cooked DESC`.

---

### 5.7. Lược đồ Cơ sở dữ liệu (4 bảng mới trong `src/db/database.js`)

```sql
CREATE TABLE IF NOT EXISTS kitchen_profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(user_id) ON DELETE CASCADE,
  kitchen_level INTEGER NOT NULL DEFAULT 1,
  kitchen_xp INTEGER NOT NULL DEFAULT 0,
  equipped_stove TEXT NOT NULL DEFAULT 'stove_clay',
  prefer_giant INTEGER NOT NULL DEFAULT 0,
  active_food_id TEXT NOT NULL DEFAULT '',
  active_food_quality TEXT NOT NULL DEFAULT 'normal',
  active_food_expires_at INTEGER NOT NULL DEFAULT 0,
  reroll_used_date TEXT NOT NULL DEFAULT '',
  total_cooked INTEGER NOT NULL DEFAULT 0,
  total_orders_done INTEGER NOT NULL DEFAULT 0,
  total_kitchen_earned INTEGER NOT NULL DEFAULT 0,
  masterwork_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS kitchen_dishes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  recipe_id TEXT NOT NULL,
  quality TEXT NOT NULL,
  price INTEGER NOT NULL,
  has_giant INTEGER NOT NULL DEFAULT 0,
  has_signature INTEGER NOT NULL DEFAULT 0,
  cooked_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_kitchen_dishes_user_recipe
  ON kitchen_dishes(user_id, recipe_id);

CREATE TABLE IF NOT EXISTS kitchen_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  order_date TEXT NOT NULL,
  slot_index INTEGER NOT NULL,
  recipe_id TEXT NOT NULL,
  is_vip INTEGER NOT NULL DEFAULT 0,
  is_mystery INTEGER NOT NULL DEFAULT 0,
  completed INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_kitchen_orders_user_date
  ON kitchen_orders(user_id, order_date);

CREATE TABLE IF NOT EXISTS kitchen_dex (
  user_id TEXT NOT NULL REFERENCES users(user_id) ON DELETE CASCADE,
  recipe_id TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  best_quality TEXT NOT NULL DEFAULT 'normal',
  first_cooked_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, recipe_id)
);
```

- **Bảo trì định kỳ:** Bổ sung `pruneOldKitchenOrders(db, 30, nowDate)` cùng lúc chạy `pruneOldQuests` lúc `04:00` sáng giờ VN trong [loops.js](file:///d:/cauca/src/schedulers/loops.js#L78-L83).
- **Khởi tạo mặc định:** `getOrCreateKitchenProfile(userId, nowMs)` tự tạo dòng `kitchen_profiles` và tặng sẵn `stove_clay` (`x1`) trong `user_items` nếu chưa có.

---

### 5.8. Danh sách file dự kiến chạm tới (khi chuyển sang bước Lập kế hoạch)
- **Tạo mới:** `src/data/kitchen.js`, `src/game/kitchen.js`, `src/game/cookMinigame.js`, `src/game/feast.js`, `src/commands/slash/bep.js`, `tests/kitchen.test.js`.
- **Cập nhật:** `src/db/database.js`, `src/db/repositories.js`, `src/commands/slash/index.js`, `src/commands/prefix/index.js`, `src/interactions/router.js`, `src/interactions/views.js`, `src/ui/components.js`, `src/ui/embeds.js`, `src/game/fishing.js`, `src/game/boss.js`, `src/game/afk.js`, `src/game/aquarium.js`, `src/game/quests.js`, `src/game/titles.js`, `src/data/titles.js`, `src/game/leaderboard.js`, `src/game/economy.js`, `src/schedulers/loops.js`, `src/index.js`.

---

### 5.9. Những phần để mở cho người triển khai (Left to the Builder)
- Danh sách `signatureFishIds` cụ thể cho từng món trong 14 công thức (khớp ID từ `src/data/fish.js`).
- Câu thoại Tiếng Việt vui nhộn cho Khách VIP, Khách Bí Ẩn Trăng Máu, và thông báo Tiệc Server.
- Tinh chỉnh nhỏ cân bằng XP Bếp từng bậc món và ngưỡng giá trị hiển thị trên Embed / Select Menu (giới hạn tối đa 25 options của Discord).
