# Bản Thiết Kế: Nâng Cấp Toàn Diện Giao Diện Bot Sang Discord Components V2 (`cauca-bot`)

**Ngày lập:** 2026-11-29  
**Quy mô dự án:** Dự án hoàn chỉnh (đồng bộ toàn bộ ~30 màn hình + 3 thẻ Spotlight công khai + chuẩn hóa bộ Emoji)  
**Đối tượng vận hành:** Giữ nguyên kiến trúc siêu nhẹ (`0` thư viện ngoài mới, chạy mượt trên Wispbyte Free / Windows / Docker với `discord.js@^14.18.0` — bản cài đặt thực tế `14.28.1` và `node:sqlite`).

---

## 1. Ý định & Mục tiêu (Intent & Why)

Nâng cấp giao diện hiện tại của `cauca-bot` (đang dùng `EmbedBuilder` v1 truyền thống) sang **Discord Components V2** kết hợp hệ thống **Design System Ocean RPG** và bộ **25 pixel art sẵn có** (`assets/kafka_*.gif`, `kafka_idle.png`, `pet_*.png`), nhằm đạt đồng thời 2 mục tiêu:
1. **Dễ nhìn & thao tác nhanh hơn:** Loại bỏ cảm giác dồn chữ dài trong Embed, phân tách tầng thông tin bằng `ContainerBuilder` + `SeparatorBuilder`, dùng Markdown `##`/`###`/`-#` để tạo nhịp thị giác rõ ràng trên cả PC lẫn Mobile, và đưa nút thao tác lên sát từng dòng (`SectionBuilder + ButtonBuilder`) ở các màn hình như Kho Rương, Hồ Sơ, Nhiệm Vụ.
2. **Gây ấn tượng & có bản sắc game rõ nét:** Đổi màu viền (`setAccentColor`) động theo độ hiếm cá, 4 hệ Thủy Thú, thời tiết, Giờ Vàng và trạng thái Boss; trình chiếu GIF pixel art khổ rộng (`MediaGalleryBuilder`) đúng vào các khoảnh khắc kịch tính; nâng cấp thông báo công khai (cá Huyền Thoại/Thần Thoại, Giờ Vàng, Boss Server) thành thẻ Spotlight nổi bật.

---

## 2. Mục tiêu, Không làm & Anti-goals

### Mục tiêu (Goals)
1. **Đồng bộ 100% màn hình tương tác sang Discord Components V2 (`MessageFlags.IsComponentsV2`):** Không trộn lẫn Embed v1 và Components V2 trên cùng chuỗi điều hướng nút bấm (`interaction.update`), đảm bảo chuyển màn hình mượt mà tại chỗ.
2. **Xây dựng Design System tập trung (`src/ui/theme.js` + `src/ui/v2.js`):** Định nghĩa bảng token màu **Đại Dương RPG Sống Động**, helper thanh tiến trình `▰▱`, helper typography (`##`, `###`, `-#`) và primitive dựng Card/Section dùng chung cho cả 2 cụm (`src/ui/embeds.js` + `src/ui/petEmbeds.js`).
3. **Bố cục thích ứng theo ngữ cảnh:**
   - **1 Card gọn** cho thao tác lặp tần suất cao (`/fish`, Giỏ cá, Minigame kéo cá, Kết quả câu, Bán cá).
   - **Multi-Card phân tầng** cho màn hình trung tâm & cao trào (`/hoso`, `/pet`, Đấu Trường PvP/PvE, Boss Server).
4. **Trưng bày Pixel Art thông minh:** Dùng `MediaGalleryBuilder` (GIF `640×360`) cho Bến câu `/fish`, Minigame, Cá quý (`Sử Thi+`), AFK và Đi Săn; dùng `SectionBuilder + ThumbnailBuilder` cho `/hoso`, `/pet`, Đấu Trường và cá Thường/Khá/Hụt để tiết kiệm chiều cao chat.
5. **Nâng cấp điều hướng & nút gắn cạnh nội dung:** Giữ 3 cổng chính (`/fish`, `/hoso`, `/pet`), đưa `🐾 Pet`, `🌙 AFK`, `📜 Nhiệm vụ` ra hàng nút chính trên `/hoso`, và gắn nút trực tiếp cạnh từng mục ở Kho Rương, Hồ Sơ, Điểm danh.
6. **Chuẩn hóa Emoji phổ biến (Unicode ≤ 12.0):** Thay toàn bộ 10 emoji đời mới (`🪪`, `🪵`, `🪱`, `🪝`, `🪸`, `🪨`, `🪢`, `🫧`, `🩸`, `🩺`) trong dữ liệu và giao diện sang emoji hiển thị ổn định trên mọi máy Windows/Mobile/Trình duyệt.
7. **Thẻ Spotlight công khai:** Nâng cấp thông báo Cá Huyền Thoại/Thần Thoại, Giờ Vàng và Boss Server thành thẻ Components V2 nổi bật.

### Không làm (Non-goals)
- **Không** thêm thư viện render ảnh (`canvas`, `sharp`, `skia`) hay dependency mới vào `package.json`.
- **Không** vẽ thêm ảnh pixel art mới hoặc thay đổi kích thước/tên file trong `assets/` (giữ nguyên 25 file hiện tại và `tests/ui-guards.test.js` kiểm tra kích thước `640×360` và `256×256`).
- **Không** thay đổi logic gameplay, công thức cân bằng kinh tế/chiến đấu, schema SQLite hay chữ ký các hàm tầng `src/game/` và `src/db/`.
- **Không** đổi tên lệnh Slash (`/fish`, `/hoso`, `/afk`, `/pet`, `/dau`, `/admin`) hay lệnh dấu chấm (`.f`, `.afk`, `.ban`, `.hoso`, `.pet`, `.san`, `.dau`, `.hd`).
- **Không** cài đặt tính năng Quán Ăn Hải Sản trong spec nháp `2026-11-28-quan-an-hai-san-design.md` trong đợt này.

### Anti-goals (Tuyệt đối tránh)
- **Không phá vỡ `customId` & quyền sở hữu (`extractOwnerId`):** Toàn bộ chuỗi `customId` hiện tại (`fish:*`, `hub:*`, `pet:*`, `hunt:*`, `arena:*`, `boss:attack:global`, ...) giữ nguyên định dạng `<ns>:<action>:...:<ownerId|global>`.
- **Không gửi `content` hoặc `embeds` kèm `MessageFlags.IsComponentsV2`:** Discord REST API từ chối (400 Bad Request) nếu payload bật `IsComponentsV2` mà có trường `content` (kể cả `""`) hoặc `embeds` không rỗng. Mọi payload V2 phải bỏ hoàn toàn `content` và `embeds`.
- **Không vượt giới hạn Discord Components V2:** Mỗi tin nhắn tối đa **40 component** (tính cả component lồng trong Container/Section/ActionRow), tổng chữ trong các `TextDisplay` tối đa **4,000 ký tự**, mỗi `ActionRow` tối đa 5 nút hoặc 1 Select Menu, mỗi Select Menu tối đa 25 mục.
- **Không làm mất `IsComponentsV2` ở lệnh dấu chấm `.` hoặc thông báo Ephemeral:** Mọi nơi thêm/gỡ bit `MessageFlags.Ephemeral` phải thao tác theo bitmask chứ không ghi đè `flags = undefined` hoặc `flags = MessageFlags.Ephemeral`.

---

## 3. Ràng buộc kỹ thuật toàn cục (Constraints)

- **Runtime & Thư viện:** Node.js `>= 22.13.0` (ESM), `discord.js@^14.18.0` (đã xác minh bản cài đặt `14.28.1` / `@discordjs/builders@1.15.0` xuất đủ `ContainerBuilder`, `SectionBuilder`, `TextDisplayBuilder`, `SeparatorBuilder`, `MediaGalleryBuilder`, `MediaGalleryItemBuilder`, `ThumbnailBuilder`, `SeparatorSpacingSize`, `MessageFlags.IsComponentsV2`).
- **Tương thích CDN & Local Attachments:** Giữ nguyên cơ chế `getAssetUrl(name)` + `getAssetFiles(name)` trong `src/ui/assets.js`:
  - Khi dùng CDN (mặc định): URL `https://cdn.jsdelivr.net/.../<name>`, `files = []`, slash command trả lời trực tiếp không cần `deferReply()`.
  - Khi `ASSET_BASE_URL=local`: URL `attachment://<name>`, `files = [AttachmentBuilder]`, giữ nguyên `deferReply()` / `deferUpdate()` trước khi đính kèm file.
- **Quy tắc `toUpdatePayload()` và `flags`:**
  - `toUpdatePayload(view)` trả về `{ components: view.components, files: view.files || [], attachments: [], flags: MessageFlags.IsComponentsV2 }` (không kèm `content` hay `embeds`).
  - Helper `withEphemeral(payload)` trả về `{ ...payload, flags: (payload.flags || 0) | MessageFlags.Ephemeral }`.
  - Trong `src/commands/prefix/index.js`: `sendFn` phải giữ `IsComponentsV2` và chỉ xóa bit `Ephemeral` bằng `(payload.flags & ~MessageFlags.Ephemeral) || undefined`.
- **Chuyển đổi các lỗi có nút bấm kèm theo:** Hiện có 2 thông báo chặn trong `executeCastFlow` (`afk_active`, `bag_full`) và các luồng cập nhật trạng thái trong `handleSell`, `arena:accept`/`decline` (hết hạn/từ chối), `executePvpChallengeFlow` (`<@opponentId>` ping + invite card). Tất cả đều được gói thành Components V2 để không bao giờ trộn `content` với `IsComponentsV2`.
- **Kiểm thử:** `npm test` (`node --test tests/*.test.js`). Toàn bộ test nghiệp vụ giữ nguyên logic; các test kiểm tra cấu trúc UI (`ui-guards.test.js`, `pet-ui.test.js`, `router.test.js`, `pet-router.test.js`, `boss-scheduler.test.js`, `afk.test.js`, `review-fixes.test.js`) cập nhật để xác thực Components V2 + giới hạn `<= 40` component và `<= 4000` ký tự.

---

## 4. Các phương án kiến trúc đã cân nhắc (Approaches)

| Phương án | Kiến trúc chính | Đánh đổi | Quyết định |
|---|---|---|---|
| **Phương án 1 (Đã chọn)** | Tạo lớp **Design System (`src/ui/theme.js`) + Primitive V2 (`src/ui/v2.js`)**, viết lại trực tiếp 30 màn hình trong `embeds.js`/`components.js`/`petEmbeds.js`/`petComponents.js` xuất payload `IsComponentsV2`, giữ nguyên 100% `customId`, chuẩn hóa 10 emoji và nâng cấp test UI. | Cần cập nhật các assertion kiểm tra `embeds` trong 6–7 file test UI/router; đổi lại code sạch nhất, không giữ lớp vỏ cũ, tận dụng tối đa `Section + Button` và đảm bảo tuân thủ giới hạn 40 component qua helper chung. | **Được người dùng chọn** |
| **Phương án 2** | Lớp Adapter chạy song song Embed v1 và Components V2 qua cờ cấu hình. | Ít đụng test cũ lúc đầu nhưng phải bảo trì 2 hệ giao diện song song và không thể biến màn hình cũ thành `Section + Button` tự nhiên. | Loại |
| **Phương án 3** | Xuất JSON thô (`type: 17`, `type: 9`...) không qua Builder của `discord.js`. | Mất kiểm tra schema của `@discordjs/builders`, dễ lỗi Discord API 400 khi nội dung động biến thiên. | Loại |

---

## 5. Hệ thống Design System & Bảng Chuẩn Hóa (Design Tokens & Primitives)

### 5.1. Bảng màu Ocean RPG (`src/ui/theme.js`)

Mọi màu viền `setAccentColor` đọc từ `THEME` trong `src/ui/theme.js`, không hardcode rải rác:
- **Màu cốt lõi (Core Ocean RPG):**
  - `ocean: 0x0ea5e9` — Bến câu `/fish`, Hồ sơ `/hoso` (thẻ chính), Khu vực & Thời tiết, AFK nghỉ, Trạng thái bot.
  - `teal: 0x06b6d4` — Thẻ phụ Hồ sơ (Trang bị, Bể cá), Trang bị.
  - `gold: 0xf59e0b` — Kinh tế, Cửa hàng, Bảng xếp hạng, Giờ Vàng (`0xfbbf24`), Cá Huyền Thoại, Lời mời PvP.
  - `emerald: 0x10b981` — Thành công, Bán cá, Nhiệm vụ & Điểm danh, Bách khoa, Cho ăn Pet, Thu phục thành công.
  - `chest: 0xe67e22` — Kho rương.
  - `craft: 0x8b5cf6` — Bàn chế tạo, AFK đang treo máy, Danh hiệu, Kho & Chế đồ Pet.
  - `danger: 0xef4444` — Boss Server đang chiến, Đấu Trường đang giao tranh, Cá Thần Thoại.
  - `muted: 0x64748b` — Câu hụt, Thú chạy thoát, Kết thúc hòa/hết giờ, Kho rương trống.
- **Màu động theo ngữ cảnh:**
  - Độ hiếm cá: dùng trực tiếp `RARITIES[rarity].color` (cập nhật đồng bộ `epic: 0xa855f7`, `legendary: 0xf59e0b`, `mythic: 0xef4444`, `rare: 0x38bdf8`, `uncommon: 0x10b981`, `common: 0x94a3b8` cho sắc nét trên Discord Dark Mode).
  - 4 Hệ Thủy Thú: dùng `ELEMENT_MAP[element].color` (`water: 0x0ea5e9`, `fire: 0xef4444`, `thunder: 0xf59e0b`, `shadow: 0x8b5cf6`).
  - Thời tiết đặc biệt: Nắng `0xf59e0b`, Mưa `0x0ea5e9`, Bão `0x6366f1`, Trăng Máu `0xdc2626`.

### 5.2. Typography, Thanh tiến trình & Mật độ hiển thị
- **Tiêu đề chính:** `## <emoji> <Tiêu đề>` (trong `TextDisplayBuilder`).
- **Tiêu đề khối nhỏ / Section:** `### <emoji> <Tên khối>`.
- **Thông tin phụ / Footer / Meta:** `-# <nội dung phụ mờ>` (Markdown subtext của Discord, render chữ nhỏ màu xám nhạt tự nhiên, không tốn component footer riêng).
- **Thanh tiến trình chuẩn (`renderBar(current, max, width = 10)`):** Dùng ký tự liền mạch `'▰'.repeat(filled) + '▱'.repeat(width - filled)` (thay thế `█░` dễ hở nét trên một số font). Giữ nguyên export `renderProgressBar` (hoặc alias về cùng helper) nếu có test gọi trực tiếp — lưu ý `tests/ui-guards.test.js` kiểm tra `renderProgressBar(50, 100, 10).length === 10`, cả `'▰'` và `'▱'` đều dài đúng 1 ký tự UTF-16!
- **Tránh rớt chữ lẻ:** Số lượng túi viết gọn `` `42/150` `` hoặc `🎒 **42/150**` (không để đơn vị `ô` / `con` lẻ dễ rớt xuống dòng).

### 5.3. Bảng chuẩn hóa 10 Emoji (Unicode ≤ 12.0)

Cập nhật đồng bộ trong `src/data/` (`items.js`, `petItems.js`, `recipes.js`, `weather.js`, `zones.js`, `fish.js`), `src/game/arena.js`, `src/interactions/`, `src/ui/` và đối chiếu lại các test liên quan (`tests/data-and-repo.test.js`, `tests/pet-data-db.test.js`, v.v. để đảm bảo không test nào hardcode emoji cũ):

| Emoji cũ (Unicode 13+) | Ngữ cảnh sử dụng | Emoji mới (Unicode ≤ 11) |
|---|---|---|
| `🪪` | Nút & tiêu đề Hồ sơ | `👤` |
| `🪵` | `Gỗ Trôi Cổ` (`driftwood`) & text log | `🌲` *(và `🎋` cho Cần câu ở UI)* |
| `🪱` | `Giun Đất` (`bait_worm`) & label Mồi câu | `🐛` |
| `🪝` | `Lưỡi Sắt Thường` (`hook_iron`) & label Lưỡi câu | `⚓` |
| `🪸` | `San Hô Phát Sáng`, `Rạn San Hô`, `Lưới San Hô`, `Vòng Cổ San Hô` | `🌺` |
| `🪨` | `Cần Hắc Diện Thạch` (`rod_obsidian`) | `🗿` |
| `🪢` | `Dây Dù Bền` (`line_braid`) / `Lưới Dây Gai` (`trap_rope`) | `🔗` *(Dây)* / `🥅` *(Lưới)* |
| `🫧` | `Mồi Ngọc Trai` (`bait_pearl`, `craft_bait_pearl`) | `🐚` |
| `🩸` | `Đêm Trăng Máu` (`blood_moon`) | `🌘` |
| `🩺` | `/admin trang-thai` | `📊` |

*(Ghi chú: Các emoji Unicode 9–11 như `🧰`, `🧬`, `🦷`, `🥈`, `🦐` đã được kiểm chứng hiển thị bình thường; riêng `🦪` `U+1F9AA` trong `items.js` sẽ kiểm tra trong bước test hoặc giữ `🐚` nếu cần đồng bộ an toàn thêm — giữ `🦪` vì không gây hộp chữ nhật trong bảng chuẩn Unicode 12 trên Win10 1903+, nhưng vẫn ưu tiên `🐚` cho `Mồi Ngọc Trai`.)*

### 5.4. Bộ Primitive V2 (`src/ui/v2.js`)

Cung cấp các hàm nhỏ, thuần túy (pure functions) dùng lại ở mọi view:
- `text(content)` → `new TextDisplayBuilder().setContent(content)`
- `subtext(content)` → `text('-# ' + content)` (tự động xử lý nhiều dòng thành các dòng `-# ...` hoặc `-#` đầu đoạn)
- `sep(large = false)` → `new SeparatorBuilder().setDivider(true).setSpacing(large ? SeparatorSpacingSize.Large : SeparatorSpacingSize.Small)`
- `sectionThumb(lines, imageUrl, description?)` → `SectionBuilder` với `TextDisplayBuilder` bên trái và `ThumbnailBuilder` bên phải
- `sectionBtn(lines, buttonBuilder)` → `SectionBuilder` với `TextDisplayBuilder` bên trái và `ButtonBuilder` bên phải
- `gallery(items)` → `MediaGalleryBuilder` chứa `MediaGalleryItemBuilder` (`{ url, description? }`)
- `card(accentColor, items)` → `ContainerBuilder` với `.setAccentColor(accentColor)` và tuần tự append `TextDisplay` / `Section` / `Separator` / `MediaGallery` / `ActionRow` (lọc bỏ phần tử `null`/`undefined`).
- `v2Payload({ components, files = [], ephemeral = false })` → `{ components, files, flags: ephemeral ? (MessageFlags.IsComponentsV2 | MessageFlags.Ephemeral) : MessageFlags.IsComponentsV2 }`
- `countComponents(components)` → đếm đệ quy tổng số component trong payload (dùng ngay trong unit test tự động để đảm bảo **mọi màn hình luôn ≤ 40 component** và tổng độ dài `TextDisplay` **≤ 4,000 ký tự**!).

---

## 6. Kiến trúc từng nhóm màn hình (30 Màn hình + 3 Spotlight + Alerts)

### 6.1. Nhóm Thao tác lặp — 1 Card Gọn (`/fish` & Kinh tế nhanh)
1. **Bến câu (`fishDashboard`):** 1 `Container` (`ocean`): Header `## 🎣 Bến Câu · <zone>` + `-# <thời tiết> · <Giờ Vàng/Buff>` → `sep` → 1 dòng tóm tắt `🎋 Cần · 🐛/🦐 Mồi · 🎒 Giỏ` → `MediaGallery` (`kafka_idle.gif`) → `-# <username> · 💰 xu · ⭐ Cấp <bar> XP` → `sep` → `ActionRow` 4 nút (`Quăng cần`, `Giỏ cá`, `Bán cá`, `Hồ sơ`).
2. **Minigame kéo cá (`minigame`):** 1 `Container` (`rarity.color`): Header `## ⚡ Cá Quý Cắn Câu!` + mô tả chuỗi hướng bấm `✅ 👉 ⬆️ ⬜` + `⏱️ ~s · ❌ sai` → `MediaGallery` (`kafka_bite.gif`) → `ActionRow` 3 nút hướng (`⬅️`, `⬆️`, `➡️`).
3. **Kết quả câu (`catchResult`):**
   - *Cá quý (`epic`, `legendary`, `mythic`, hoặc `is_giant`):* 1 `Container` (`rarity.color`), `MediaGallery` (`kafka_rare.gif` / `kafka_catch.gif`), badges cân nặng/giá/XP/kỷ lục/rương/danh hiệu + `ActionRow` 4 nút.
   - *Cá Thường / Khá / Hiếm (không giant):* 1 `Container` (`rarity.color`) dùng **`sectionThumb`** (`kafka_catch.gif` hoặc `kafka_idle.png`) — nhỏ gọn, không làm trôi chat + `ActionRow` 4 nút.
   - *Hụt cá:* 1 `Container` (`muted`) dùng **`sectionThumb`** (`kafka_idle.png`) + `ActionRow` 4 nút.
4. **Giỏ cá (`bag`):** 1 `Container` (`ocean`): Danh sách tối đa 10 con gọn 1 dòng/con + `-# Trang X/Y · 🎒 N/Cap` + `ActionRow` 4 nút (`◀ Trước`, `Sau ▶`, `🎣 Đi câu`, `👤 Hồ sơ`) + `ActionRow` Select Menu Khóa/Mở khóa (nếu có cá).
5. **Bán cá (`sellPrompt` & `sellResult`):** 1 `Container` (`emerald`): Thống kê số con hợp lệ, ước tính xu, hệ số thời tiết/Pet + `ActionRow` 5 nút (`Bán hết`, `Bán Thường`, `Bán Khá`, `Đi câu`, `Hồ sơ`). Sau khi bán ở `handleSell`, hiển thị Card biên lai màu `emerald` kèm nút quay lại câu cá ngay.

### 6.2. Nhóm Trung tâm & Quản lý — Multi-Card & `Section + Button` (`/hoso`)
6. **Hồ Sơ Trung Tâm (`profileHub`):**
   - *Card 1 (`ocean`):* `sectionThumb` (`kafka_idle.png`) hiển thị `## 👤 <username> · <Danh hiệu>`, cấp + thanh `▰▱`, số dư + Bách khoa, `-# Thời tiết · Tổng cá · Kỷ lục` → `sep` → `ActionRow` 4 nút chính: `[🎣 Đi câu]` `[🐾 Pet]` `[🌙 AFK]` `[📜 Nhiệm vụ]` *(đưa các tính năng hay dùng nhất ra ngoài thay vì giấu trong menu!)*.
   - *Card 2 (`teal`):* Chỉ hiển thị khi `interactive = true` (xem hồ sơ bản thân):
     - `sectionBtn`: **🛠️ Trang bị & Bến câu** (Khu vực + Cần + Mồi) ↔ nút `[Đổi đồ]` (`hub:equip:<id>`)
     - `sep`
     - `sectionBtn`: **🐠 Bể cá thụ động** (`x/cap ô · +xu/h · Chờ thu`) ↔ nút `[Mở bể]` (`hub:aquarium:<id>`)
     - `sep`
     - `sectionBtn`: **🏪 Cửa hàng & Kho báu** ↔ nút `[Cửa hàng]` (`hub:shop:<id>`)
   - *Ngoài Card (ActionRow):* Select Menu `📂 Mở thêm tính năng...` (8 mục giữ nguyên `hub:more:<id>` để tương thích 100% lệnh/test cũ, hoặc đầy đủ để nhảy nhanh từ menu). *(Tổng ~25 component ≤ 40).*
7. **Kho Rương (`chest`):** 1 `Container` (`chest`): Header + 3 **`sectionBtn`** riêng cho từng loại rương (`📦 Rương Gỗ`, `🥈 Rương Bạc`, `👑 Rương Vàng`) với nút `[Mở (N)]` nằm ngay bên phải từng hàng + `ActionRow` (`🛠️ Bàn chế tạo`, `👤 Hồ sơ`).
8. **Nhiệm vụ & Điểm danh (`quest`):** 1 `Container` (`emerald`): Header dùng **`sectionBtn`** gắn nút `[📅 Điểm danh]` ngay cạnh tiêu đề & chuỗi ngày → `sep` → 3 nhiệm vụ kèm thanh `▰▱` & phần thưởng → `sep` → `ActionRow` (`🎁 Nhận thưởng`, `🎣 Đi câu`, `👤 Hồ sơ`).
9. **Bể cá (`aquarium`):** 1 `Container` (`teal`): Header + tóm tắt sản lượng/chờ thu/ô trống + danh sách cá trong bể + `ActionRow` (`💰 Thu hoạch xu`, `⬆️ Mở thêm ô bể`, `👤 Hồ sơ`) + tối đa 2 Select Menu (`Thả cá vào bể` / `Rút cá về giỏ`).
10. **Cửa hàng (`shop`):** 1 `Container` (`gold`): Header + số dư + danh sách vật phẩm theo danh mục (`rod`/`line`/`hook`/`bait`/`upgrade`) với badge `⭐ Đang dùng` / `✅ Đã có` + 2 Select Menu (`Chọn danh mục`, `Chọn món mua`) + nút `👤 Hồ sơ`.
11. **Bàn Chế Tạo (`craft`):** 1 `Container` (`craft`): Tóm tắt nguyên liệu + buff đang chạy + 5 công thức gọn + 2 `ActionRow` nút chế tạo + hàng điều hướng (`📦 Kho rương`, `👤 Hồ sơ`).
12. **Khu Vực & Thời Tiết (`zoneWeather`):** 1 `Container` (`ocean` hoặc màu theo thời tiết): Khu hiện tại + Thời tiết & đếm ngược + Select Menu `🗺️ Chọn hoặc mở khóa khu vực` + nút (`🎣 Đi câu`, `👤 Hồ sơ`).
13. **Trang bị (`equip`):** 1 `Container` (`teal`): Tóm tắt 4 món đang mặc gọn 4 dòng + 4 Select Menu (`rod`, `line`, `hook`, `bait`) + nút `👤 Hồ sơ`.
14. **Bách khoa cá (`dex`):** 1 `Container` (`emerald`): Header + thanh tiến độ loài `▰▱` + danh sách loài (ẩn `???` với loài chưa bắt) + Select Menu chọn khu vực + nút `👤 Hồ sơ`.
15. **Danh hiệu (`title`):** 1 `Container` (`craft`): Danh hiệu đang gắn + thanh tiến độ `▰▱` + Select Menu chọn/gỡ + nút `👤 Hồ sơ`.
16. **Bảng xếp hạng (`leaderboard`):** 1 `Container` (`gold`): Top 10 với huy chương `🥇🥈🥉` + 5 nút chuyển tab (`Xu`, `Cấp độ`, `Tổng cá`, `Cá nặng`, `Đấu Trường`) + nút `👤 Hồ sơ`.
17. **Treo câu AFK (`afk`):** 1 `Container` (`craft` khi đang treo / `ocean` khi nghỉ): Báo cáo thu hoạch gần nhất (nếu có) + Thanh tiến độ `8h` + `<t:unix:R>` + 6 chỉ số gom thành 2 khối gọn + `MediaGallery` (`kafka_idle.gif`) + nút điều khiển (`Bắt đầu` hoặc `Làm mới / Thu hoạch / Dừng`).
18. **Hướng dẫn (`.hd`) & Trạng thái Admin (`/admin trang-thai`):**
    - `help`: 1 `Container` (`ocean`): Tách 2 khối (`🎣 Câu Cá & Kinh Tế`, `🐾 Thủy Thú & Đấu Trường`), và chỉ thêm khối thứ 3 (`🛠️ Quản Trị /admin`) khi `isAdmin = true`.
    - `status`: 1 `Container` (`ocean`): Chỉ số vận hành & server gom gọn thành 3 dòng rõ ràng.

### 6.3. Nhóm Pet, Đi Săn & Đấu Trường (`petEmbeds` + `petComponents`)
19. **Trung Tâm Pet (`petHub`):** Multi-Card hoặc 1 Card 2 tầng (`ELEMENT_MAP[el].color` hoặc `ocean` nếu chưa có Pet):
    - *Card 1:* `sectionThumb` (`pet_*.png` hoặc `kafka_idle.png`) hiển thị tên, sao, cấp, hệ, hợp thời tiết `×1.25`, IV grade, thanh Thể lực `▰▱`, 4 chỉ số chiến đấu (`HP · ATK · DEF · SPD · LC`) → `sep` → Chiêu riêng + Nội tại Câu Cá + Trang bị 3 ô → `sep` → `ActionRow` 1 (`Đội Pet`, `Cho Ăn`, `Đi Săn`, `Đấu PvE`) + `ActionRow` 2 (`Kho & Chế Đồ`, `BXH Đấu Trường`, `Về Hồ Sơ`).
20. **Đội Pet (`petTeam`):** 1 `Container` (`ELEMENT_MAP[el].color` / `muted`): `sectionThumb` (`pet_*.png`) hiển thị chi tiết Pet đang chọn (trạng thái, EXP, IV chi tiết, chỉ số, điều kiện tiến hóa) + danh sách rút gọn kho Pet + Select chọn Pet + hàng nút thao tác (`Xuất chiến`, `Cho Ăn`, `Tiến Hóa`, `Khóa`, `Phóng thích`) + Select gắn/tháo trang bị + hàng điều hướng (`Mở rộng kho`, `Đổi tên`, `Trung tâm Pet`).
21. **Cho Ăn & Tẩy Phẩm Chất (`petFeed`):** 1 `Container` (`emerald`): `sectionThumb` (`pet_*.png`) + tồn kho bánh/thuốc + số cá chưa khóa + nút (`Ăn nhanh 5 cá rẻ`, `Bánh Cá`, `Bình Thể Lực`, `Thuốc Tẩy`) + Select chọn cá + nút quay lại.
22. **Kho & Chế Đồ Pet (`petCraft`):** 1 `Container` (`craft`): Nguyên liệu đang có + Công thức theo nhóm + Hàng mua nhanh bằng Xu + 3 Select Menu (`Nhóm`, `Chế tạo`, `Mua nhanh`) + nút `Trung tâm Pet`.
23. **Chuẩn Bị Đi Săn (`huntPrep`):** 1 `Container` (`ocean`): Thời tiết + Lượt săn + Lưới đang chọn + Danh sách Thủy Thú trong khu vực (highlight `✨ Hợp thời tiết +35%`) + `MediaGallery` (`kafka_hunt_prep.gif`) + 3 Select (`Khu vực`, `Lưới`, `Chọn cá mồi bắt đầu`) + nút (`Mua/Chế Lưới`, `Trung tâm Pet`).
24. **Đang Đi Săn (`huntSession`):** 1 `Container` (`rarity.color`): `sectionThumb` (`pet_*.png`) hiển thị Thủy Thú đang đụng độ + tỉ lệ bắt `%` + nhịp hiện tại + tín hiệu chuẩn → `MediaGallery` (`kafka_hunt_encounter.gif`) → `ActionRow` 3 nút thao tác săn.
25. **Kết Quả Đi Săn (`huntResult`):** 1 `Container` (`emerald` / `gold` / `muted`): `sectionThumb` (`pet_*.png`) + kết quả bắt / quy đổi mảnh / chạy thoát + chiến lợi phẩm + `MediaGallery` (`kafka_hunt_catch.gif` / `kafka_hunt_rare.gif` / `kafka_hunt_escape.gif`) + 3 nút (`Săn Tiếp`, `Đội Pet`, `Trung tâm Pet`).
26. **Chọn Đấu PvE (`arenaPveSelect`):** 1 `Container` (`danger`): `sectionThumb` (`pet_*.png`) + thông tin Pet xuất chiến & lượt thưởng ngày + 3 hạng độ khó + nút chọn độ khó & quay lại.
27. **Lời Mời Thách Đấu 1v1 (`arenaInvite`):** 1 `Container` (`gold` hoặc `muted` khi hết hạn/từ chối): `<@opponentId>` (chỉ ở lời mời mới để ping đối thủ), mức cược, 2 phe so kè + `Thumbnail` Pet người thách đấu + thông báo trạng thái (nếu hết hạn/từ chối/hủy) + 2 nút (`Chấp nhận`, `Từ chối`).
28. **Sàn Đấu Trường 1v1 (`arenaBattle`):**
    - *Đang đấu (Multi-Card):* **Card 1 (`danger`):** Tiêu đề Hiệp + Cược → `sectionThumb` Phe 1 (`pet_*.png`, HP `▰▱`, Nộ, trạng thái `✅/⏳`) → `sep` → `sectionThumb` Phe 2 (`pet_*.png`, HP `▰▱`, Nộ, trạng thái `✅/⏳/🤖`) → `sep` → Log hiệp gần nhất + `<t:turnUnix:R>` + 5 nút chiến đấu (`Đánh`, `Thủ`, `Tụ Lực`, `Kỹ Năng`, `Đầu Hàng`).
    - *Kết thúc trận:* `Container` (`emerald` hoặc `muted` nếu hòa) + `sectionThumb` ảnh Pet thắng + log cuối + tổng kết thưởng/ELO/cược + hàng nút bị vô hiệu hóa.

### 6.4. Nhóm Spotlight Công Khai & Thông Báo Chặn
29. **Boss Server (`boss`):**
    - *Đang chiến:* 1 `Container` (`danger`): `## 🚨 Boss Server · <Boss>` + `-# <Mô tả>` → `sep` → Thanh máu Boss `▰▱` + HP + thời gian còn + số người tham chiến → `ActionRow` (`⚔️ Hợp Lực Kéo!`).
    - *Kết thúc (Hạ gục / Trốn thoát):* `Container` (`emerald` / `muted`), Top 5 sát thương & phần thưởng, nút bị vô hiệu hóa.
30. **Spotlight Cá Huyền Thoại / Thần Thoại (`rareCatchSpotlight`):** `Container` (`rarity.color`) dùng `sectionThumb` (`getCatchGifName` / `kafka_rare.gif`) báo người câu, tên loài, cân nặng, khu vực và giá gốc.
31. **Spotlight Giờ Vàng (`goldenHourSpotlight`):** `Container` (`0xfbbf24`) thông báo bật Giờ Vàng (thủ công từ `/admin gio-vang` lẫn tự động từ scheduler), thời lượng và hiệu ứng `×2 May Mắn & +25% giá bán`.
32. **Thông báo chặn có nút (`afkBlocked`, `bagFullBlocked`):** `Container` cảnh báo Ephemeral gắn nút `[🌙 Mở bảng AFK]` hoặc các nút Bán cá nhanh.

---

## 7. Kế hoạch thay đổi theo tệp & Kiểm chứng

### 7.1. Các tệp sẽ tạo / sửa
- **Tạo mới:** `src/ui/theme.js`, `src/ui/v2.js`
- **Cập nhật Emoji (Unicode ≤ 12.0):** `src/data/items.js`, `src/data/petItems.js`, `src/data/recipes.js`, `src/data/weather.js`, `src/data/zones.js`, `src/data/fish.js` *(kiểm tra hết không sót `>= U+1FA70`)*
- **Viết lại UI Builders:** `src/ui/embeds.js`, `src/ui/components.js`, `src/ui/petEmbeds.js`, `src/ui/petComponents.js` *(xuất cả các view/component V2 sạch sẽ và helper tương thích nếu cần)*
- **Cập nhật Điều phối & Lệnh:** `src/interactions/views.js`, `src/interactions/petViews.js`, `src/interactions/router.js`, `src/interactions/petRouter.js`, `src/commands/prefix/index.js`, `src/commands/slash/admin.js`, `src/index.js`
- **Cập nhật & Bổ sung Test:** `tests/ui-guards.test.js`, `tests/pet-ui.test.js`, `tests/router.test.js`, `tests/pet-router.test.js`, `tests/boss-scheduler.test.js`, `tests/afk.test.js`, `tests/review-fixes.test.js` — kiểm tra mọi màn hình trả `IsComponentsV2`, không có `content`/`embeds` rỗng trái luật Discord, tổng component `<= 40`, tổng ký tự `<= 4000`, và không còn codepoint `>= 0x1FA70` trong `src/`.

### 7.2. Điểm để lại cho người triển khai quyết định (Left to the builder)
- Cách chia hàm nội bộ trong `src/ui/embeds.js` và `src/ui/petEmbeds.js` (miễn tái sử dụng `src/ui/v2.js` và không trùng lặp logic giữa các màn hình).
- Tên biến và cách rút gọn câu chữ phụ (`-#`) miễn vẫn giữ đủ thông tin gameplay cốt lõi và nằm gọn trong giới hạn `<= 40` component / `<= 4,000` ký tự của Discord.
- Cách chọn biểu diễn thanh HP/XP chi tiết ở các màn ít gặp (như `status`, `bag`) miễn thống nhất theo `THEME` và `renderProgressBar` trong `src/ui/theme.js`.

### 7.3. Quyết định kỹ thuật tự chốt (Builder Calls)
1. **Bổ sung `hub:quest` trong `handleHub` (`src/interactions/router.js`):** Hiện tại `handleHub` chỉ xử lý trực tiếp `home`, `equip`, `shop`, `aquarium`, `chest`, `craft`, còn `quest` mới nằm trong `hub:more`. Sẽ bổ sung `if (action === 'quest')` để nút `[📜 Nhiệm vụ]` ở hàng nút chính `/hoso` mở thẳng màn hình Nhiệm Vụ mà không bị trùng `customId` với menu `hub:more`.
2. **Chống đính kèm trùng file ở chế độ `ASSET_BASE_URL=local`:** Khi Đấu Trường 1v1 có 2 Pet cùng loài hoặc kết hợp ảnh/GIF ở chế độ local, dùng helper `getUniqueAssetFiles(...names)` trong `src/ui/assets.js` để lọc trùng theo tên file trước khi gửi lên Discord.
3. **Kiểm tra trùng `customId` & giới hạn V2 tự động trong test:** Helper `assertValidV2Message()` trong `tests/ui-guards.test.js` & `tests/pet-ui.test.js` kiểm tra đệ quy toàn bộ component lồng nhau (`<= 40` component, `<= 4,000` ký tự, không trùng `customId` trong cùng 1 tin nhắn, có cờ `IsComponentsV2`, không có `content`/`embeds`).
