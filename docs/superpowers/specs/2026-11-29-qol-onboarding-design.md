# Bản Thiết Kế: Tinh chỉnh QoL & Onboarding (`cauca` v1.2)

**Ngày lập:** 2026-11-29  
**Quy mô dự án:** Cải thiện trải nghiệm người dùng (QoL + Onboarding) trên hệ thống Câu Cá hiện có, làm bước đệm trước khi triển khai *Quán Ăn Hải Sản*.  
**Đối tượng vận hành:** Giữ nguyên kiến trúc gọn nhẹ của `cauca` (Node.js `>= 22.13.0`, `discord.js` v14 Components V2, `node:sqlite` tích hợp, **0 thư viện mới, 0 thay đổi schema DB**).

---

## 1. Ý định & Mục tiêu (Intent & Why)

Hệ thống gameplay cốt lõi của `cauca` đã đầy đủ (86 loài cá, 5 khu vực, AFK 8h, Boss Server, 15 Pet + Đấu Trường), nhưng người chơi mới dễ bị "lạc" sau con cá đầu tiên và người chơi thường xuyên bị khựng bởi các thao tác lặp lại trong kho đồ. Bản thiết kế này giải quyết 6 điểm ma sát thực tế:

1. **Dẫn dắt tân thủ & Nhắc việc thông minh:** Giữ `/fish` tối giản (tối đa 1 dòng gợi ý ưu tiên cao nhất), đồng thời biến `/hoso` thành trung tâm nhắc việc rõ ràng (chưa điểm danh, nhiệm vụ xong chưa nhận, rương chờ mở, xu Bể cá chờ thu, đủ điều kiện mở khu mới).
2. **Giỏ cá dễ quản lý:** Bổ sung Lọc & Sắp xếp giữ trạng thái ngay trên `customId` (`stateless`), kèm nút chuyển nhanh sang Bán cá.
3. **Bán cá minh bạch & linh hoạt:** Hiển thị ước tính xu theo từng bậc hiếm và cho phép bán theo bậc tới **Sử Thi** ngay trên UI (không phải gõ `.ban hiem` thủ công).
4. **Bể cá 1-click:** Thêm nút tự động lấp các ô trống trong Bể cá bằng những con cá sinh xu/giờ cao nhất trong giỏ, không làm xáo trộn cá người chơi đã tự đặt trưng bày.
5. **Kho rương hết mỏi tay:** Thêm nút **Mở tất cả rương** gộp phần thưởng trong 1 giao dịch và cộng dồn tiến độ nhiệm vụ.
6. **Cửa hàng & Danh hiệu rõ ràng:** Cửa hàng báo trạng thái đủ xu mua và thêm gói mồi `x50`; Danh hiệu hiển thị đầy đủ danh sách 17 danh hiệu kèm điều kiện mở khóa.

---

## 2. Mục tiêu, Không làm & Anti-goals

### Mục tiêu (Goals)
1. **Không làm phình giao diện `/fish`:** Tối đa 1 dòng gợi ý ngữ cảnh ưu tiên cao nhất; khi người chơi đã quen nhịp (hoặc không có mốc gấp), không chèn thông báo thừa.
2. **Mọi thao tác kho mới đều an toàn & nguyên tử:** Chạy trong `runInTransaction`, giữ nguyên bảo vệ cá `locked = 1` và `in_aquarium = 1`.
3. **Tương thích hoàn toàn với Components V2 & `guards.js`:**
   - Mọi `customId` mới vẫn kết thúc bằng `:<ownerId>` để `extractOwnerId()` hoạt động chuẩn xác.
   - Mọi payload mới/sửa đều thỏa `assertValidV2Payload()` (`<= 40` components, `<= 4000` ký tự, ActionRow `<= 5` nút, SelectMenu `1..25` options, emoji `<= Unicode 12.0`).
4. **0 migration DB & 0 mất trạng thái khi restart:** Không thêm bảng/cột SQLite, không lưu trạng thái lọc giỏ cá trong RAM dễ mất khi deploy/restart.

### Không làm (Non-goals)
- **Không** triển khai *Quán Ăn Hải Sản* (`/bep`) trong đợt này (làm ở đợt kế tiếp theo spec [2026-11-28-quan-an-hai-san-design.md](file:///d:/cauca/docs/superpowers/specs/2026-11-28-quan-an-hai-san-design.md)).
- **Không** thêm lệnh slash (`/`) hay lệnh prefix (`.`) mới — giữ gọn 6 slash commands hiện tại.
- **Không** thêm bộ lọc/cho ăn hàng loạt cho Pet trong đợt này (chỉ tập trung bộ Câu cá + Kho đồ + Onboarding chung).
- **Không** tự rút hoặc thay thế cá đang nằm sẵn trong Bể cá khi bấm lấp ô trống.

### Anti-goals (Tuyệt đối tránh)
- **Không đổi hành vi mặc định của API hiện có:** Các lời gọi cũ `repo.listBagFish(userId, { limit, offset, inAquarium })` và `repo.countBagFish(userId, inAquarium)` khi không truyền `filter`/`sort` vẫn phải trả kết quả y hệt trước đây.
- **Không bán nhầm cá khóa hoặc cá bể:** Bộ lọc giỏ cá có thể hiển thị cá khóa (`locked = 1`) để xem/mở khóa, nhưng luồng bán cá (`sellFish`, `getSellEstimatesByTier`) luôn giữ nguyên `locked = 0 AND in_aquarium = 0`.
- **Không vượt giới hạn `customId` 100 ký tự của Discord:** `bag:<action>:<filter>:<sort>:<page>:<ownerId>` phải dùng mã ngắn (`all`, `unl`, `lck`, `gia`, `rar`; `new`, `pd`, `pa`, `wd`) để tổng độ dài luôn `< 55` ký tự kể cả Snowflake 20 số.

---

## 3. Ràng buộc kỹ thuật toàn cục (Global Constraints)

- **Runtime:** Node.js `>= 22.13.0` (ESM), `discord.js` `^14.18.0`, `node:sqlite`, múi giờ `Asia/Ho_Chi_Minh`.
- **Kiểm thử:** `node --test tests/*.test.js` (`npm test`), mọi view Components V2 phải pass `assertValidV2Payload` và Unicode `<= 12.0` emoji guard trong [ui-guards.test.js](file:///d:/cauca/tests/ui-guards.test.js).
- **Kênh & Quyền sở hữu:** Toàn bộ thao tác mới đi qua [router.js](file:///d:/cauca/src/interactions/router.js) và được `extractOwnerId` + `isChannelAllowed` bảo vệ tự động.

---

## 4. Các hướng tiếp cận đã cân nhắc (Approaches)

| Hướng tiếp cận | Kiến trúc chính | Đánh đổi | Quyết định |
|---|---|---|---|
| **Hướng A (Đã chọn)** | **Stateless trên `customId` + tách `src/game/hints.js` & hàm xử lý lô trong `aquarium.js`, `crafting.js`, `economy.js`** | `customId` giỏ cá dài hơn (~40 ký tự, vẫn dưới trần 100) nhưng **0 bảng/cột DB mới, 0 mất trạng thái khi restart, dễ unit test thuần** | **Được người dùng chọn** |
| **Hướng B** | Lưu bộ lọc Giỏ cá trong `Map` RAM và viết thẳng logic nhắc việc trong `views.js` | `customId` ngắn nhưng mất bộ lọc mỗi lần restart bot/Wispbyte, dễ lệch trang nếu bấm tin cũ, làm `views.js` phình to | Loại |
| **Hướng C** | Mở thêm các lệnh dấu chấm mới (`.tui`, `.ruong`, `.be`) | Tăng số lệnh người chơi phải nhớ, trái triết lý điều hướng qua nút bấm của bản V2 | Loại |

---

## 5. Thiết kế chi tiết hệ thống

### 5.1. Onboarding & Nhắc việc thông minh (`src/game/hints.js`)

Tạo mô-đun thuần đọc `src/game/hints.js` (không ghi DB, không dùng side-effect):

#### A. `getDashboardHint({ db, repo, userId, bagCount, nowMs = Date.now() })` — tối đa 1 dòng cho `/fish`
Kiểm tra theo thứ tự ưu tiên từ trên xuống, trả về chuỗi gợi ý đầu tiên khớp (hoặc `null` nếu không có mục cần nhắc):
1. **Chưa câu con nào (`user.total_caught === 0`):**  
   `"👋 Tân thủ: tặng sẵn 200 xu & 5 🐛 Giun Đất — bấm Quăng cần để bắt đầu!"` *(giữ nguyên hành vi quen thuộc)*.
2. **Giỏ gần đầy (`bagCount >= user.bag_capacity` hoặc `user.bag_capacity - bagCount <= 5`):**  
   Nhắc bán cá hoặc mở rộng giỏ (`🎒 Giỏ cá sắp đầy (x/y) — bấm Bán cá hoặc nâng giỏ trong Cửa hàng!`).
3. **Có nhiệm vụ ngày đã xong chưa nhận (`claimed === 0 && progress >= target`) hoặc người mới (`user.level <= 3`) chưa điểm danh hôm nay (`last_daily_date !== todayVn`):**  
   Nhắc vào **Hồ sơ → Nhiệm vụ** để nhận thưởng / điểm danh.
4. **Đủ điều kiện mở Khu vực kế tiếp (`nextZone = ZONES.find(z => !unlocked.includes(z.id))` với `user.level >= nextZone.minLevel && user.coins >= nextZone.unlockCost`):**  
   Nhắc vào **Hồ sơ → Khu vực** để mở khóa ngay `nextZone.name`.
5. **Đủ xu mua Cần câu bậc cao hơn kế tiếp (khi đang dùng cần thấp hơn bậc tối đa và cần kế tiếp có giá `<= user.coins`, ưu tiên khi `user.level <= 10` hoặc đang dùng `rod_bamboo`):**  
   Nhắc vào **Hồ sơ → Cửa hàng** nâng cấp lên cần kế tiếp.
6. **Gợi ý lộ trình tân thủ (`user.level < 4` và chưa mở `song_lon`):**  
   Hiển thị ngắn gọn mốc tiếp theo: `"🧭 Mục tiêu tiếp: Đạt Cấp 4 & 1,500 xu để mở khóa 🏞️ Sông Lớn"`.
- Nếu không rơi vào 6 trường hợp trên → trả về `null` (giữ Bến câu sạch cho người chơi lâu năm).

#### B. `getProfileReminders({ db, repo, userId, aquariumSummary, nowMs = Date.now() })` — cho `/hoso`
Trả về `{ items: string[], pendingQuestOrDailyCount: number }`:
- **Chưa điểm danh hôm nay** (`user.last_daily_date !== todayVn`): `📅 Chưa điểm danh hôm nay` (+1 vào `pendingQuestOrDailyCount`).
- **Nhiệm vụ đã xong chờ nhận** (gọi `getOrGenerateDailyQuests` hoặc đọc `user_quests` ngày `todayVn`? *Lưu ý anti-goal đọc thuần*: truy vấn `SELECT COUNT(*) FROM user_quests WHERE user_id = ? AND quest_date = ? AND claimed = 0 AND progress >= target` — nếu chưa từng mở tab Nhiệm vụ hôm nay thì `0`, không tự ghi DB khi người khác xem `/hoso @ai`): `🎁 <n> nhiệm vụ sẵn sàng nhận` (+n vào `pendingQuestOrDailyCount`).
- **Có rương chưa mở** (tổng `wood_chest + silver_chest + gold_chest > 0`): `📦 <n> rương chờ mở`.
- **Bể cá có xu chờ thu** (`aquariumSummary.totalClaimable >= 50`): `🐠 +<xu> xu Bể cá chờ thu`.
- **Đủ điều kiện mở Khu vực mới** (`user.level >= nextZone.minLevel && user.coins >= nextZone.unlockCost`): `🗺️ Mở được <Zone>`.
- **Hiển thị trên `/hoso` (chỉ khi `interactive === true`):**
  - Trong Card 1 ([embeds.js](file:///d:/cauca/src/ui/embeds.js)), nếu `items.length > 0`, thêm 1 dòng `subtext('🔔 ' + items.slice(0, 4).join(' · '))` ngay trên hàng nút Row 1.
  - Nút `Nhiệm vụ` trên Row 1 ([components.js](file:///d:/cauca/src/ui/components.js)) đổi nhãn thành `Nhiệm vụ ●` khi `pendingQuestOrDailyCount > 0`.

---

### 5.2. Giỏ cá Lọc/Sắp xếp & Bán cá đa bậc

#### A. Truy vấn Giỏ cá (`src/db/repositories.js`)
Chuẩn hóa 2 bảng ánh xạ an toàn (whitelist SQL — tuyệt đối không nối chuỗi input người dùng):
- **Filter codes (`BAG_FILTERS`):**
  - `all`: Tất cả cá trong giỏ (`in_aquarium = 0`)
  - `unl`: Chưa khóa (`locked = 0`)
  - `lck`: Đang khóa (`locked = 1`)
  - `gia`: Cá Khổng Lồ (`is_giant = 1`)
  - `rar`: Hiếm trở lên (`rarity IN ('rare', 'epic', 'legendary', 'mythic')`)
- **Sort codes (`BAG_SORTS`):**
  - `new`: Mới nhất (`id DESC`)
  - `pd`: Giá cao → thấp (`price DESC, id DESC`)
  - `pa`: Giá thấp → cao (`price ASC, id ASC`)
  - `wd`: Nặng nhất (`weight DESC, id DESC`)

Cập nhật `countBagFish(userId, inAquarium = 0, filter = 'all')` và `listBagFish(userId, { limit = 50, offset = 0, inAquarium = 0, filter = 'all', sort = 'new' } = {})`:
- Nếu `filter` hoặc `sort` không nằm trong whitelist → fallback về `'all'` / `'new'`.
- Vì SQLite `node:sqlite` chạy chuẩn trên 2 tham số động, viết hàm helper `buildBagWhereAndOrder(inAquarium, filter, sort)` trả về `{ whereSql, orderSql }` chỉ lấy từ hằng số whitelist.

#### B. Điều hướng & `customId` Giỏ cá (`src/ui/components.js`, `src/interactions/router.js`)
Định dạng `customId` mới (luôn kết thúc bằng `:${ownerId}`):
- Row 1 (5 nút):
  - `bag:prev:${filter}:${sort}:${page}:${ownerId}` (`◀ Trước`)
  - `bag:next:${filter}:${sort}:${page}:${ownerId}` (`Sau ▶`)
  - `fish:sellmenu:${ownerId}` (`Bán cá`, emoji `💰`, `Success`)
  - `fish:home:${ownerId}` (`Đi câu`, emoji `🎣`, `Primary`)
  - `hub:home:${ownerId}` (`Hồ sơ`, emoji `👤`, `Secondary`)
- Row 2 (SelectMenu Lọc): `bag:filter:${sort}:${ownerId}` — 5 options (`all`, `unl`, `lck`, `gia`, `rar`), đánh dấu `default` theo `filter`. Chọn lọc mới đưa về `page = 1`.
- Row 3 (SelectMenu Sắp xếp): `bag:sort:${filter}:${ownerId}` — 4 options (`new`, `pd`, `pa`, `wd`), đánh dấu `default` theo `sort`. Chọn sắp xếp mới đưa về `page = 1`.
- Row 4 (chỉ khi `fishList.length > 0`): `bag:lock:${filter}:${sort}:${page}:${ownerId}` — SelectMenu khóa/mở khóa từng con trong trang hiện tại (giữ nguyên `filter`, `sort`, `page` sau khi toggle).
- **Tương thích ngược `router.js`:** Nếu bấm tin nhắn Giỏ cá cũ có dạng `bag:prev:<page>:<ownerId>` (4 phần) hoặc `bag:lock:<page>:<ownerId>`, `handleBag` tự nhận diện theo `parts.length` (`4` phần = cũ, `5–6` phần = mới) để không bị lỗi khi người chơi bấm vào tin nhắn cũ trước lúc cập nhật.
- **Hiển thị trong `buildBagViewPayload`:** Dòng `subtext` ghi rõ bộ lọc & sắp xếp đang dùng (vd: `Trang 1/3 · Hiển thị 24/150 (Chưa khóa · Giá cao → thấp)`).

#### C. Bán cá theo bậc tới Sử Thi (`src/game/economy.js`, `src/ui/embeds.js`, `src/ui/components.js`, `src/interactions/router.js`)
- Thêm `getSellEstimatesByTier({ db, repo, userId, guildId = '', nowMs = Date.now() })` vào [economy.js](file:///d:/cauca/src/game/economy.js):
  - Chạy 1 câu SQL `SELECT rarity, COUNT(*) AS cnt, COALESCE(SUM(price), 0) AS total FROM inventory_fish WHERE user_id = ? AND locked = 0 AND in_aquarium = 0 GROUP BY rarity`.
  - Dùng chung helper tính `multiplier` thời tiết + Giờ Vàng + Pet giống `getSellEstimate()`.
  - Trả về `{ multiplier, totalCount, totalCoins, byRarity: { common: { count, estimatedCoins }, uncommon, rare, epic, legendary, mythic } }`.
- `buildSellPromptPayload`: hiển thị tổng ước tính và tóm tắt nhanh từng bậc có cá (`⚪ Thường`, `🟢 Khá`, `🔵 Hiếm`, `🟣 Sử Thi`).
- `buildSellConfirmComponents`:
  - Giữ Row 1 (5 nút): `Bán hết` (`sell:all:${ownerId}`), `Bán Thường` (`sell:common:${ownerId}`), `Bán Khá` (`sell:uncommon:${ownerId}`), `Đi câu` (`fish:home:${ownerId}`), `Hồ sơ` (`hub:home:${ownerId}`).
  - Thêm Row 2 SelectMenu `sell:tier:${ownerId}` gồm 4 options: `common`, `uncommon`, `rare`, `epic` — mỗi option ghi rõ số lượng và xu ước tính (`Thường — 12 con (~340 xu)`).
- `handleSell` trong [router.js](file:///d:/cauca/src/interactions/router.js): nếu `action === 'tier'`, đọc `scope = interaction.values[0]` (chỉ cho phép `common | uncommon | rare | epic`), gọi `sellFish(...)` như cũ.

---

### 5.3. Bể Cá Tự Động Lấp Ô Trống (`src/game/aquarium.js`, `src/ui/components.js`, `src/interactions/router.js`)

- Thêm `autoFillAquarium({ db, repo, userId, guildId = '', nowMs = Date.now() })` vào [aquarium.js](file:///d:/cauca/src/game/aquarium.js):
  - Thực thi bên trong `runInTransaction(db, ...)`:
    1. Đọc `user` và `aqFish` (`in_aquarium = 1`). Tính `emptySlots = Math.max(0, user.aquarium_capacity - aqFish.length)`.
    2. Nếu `emptySlots === 0` → trả về `{ ok: false, reason: 'aquarium_full', capacity: user.aquarium_capacity }`.
    3. Lấy toàn bộ cá trong giỏ `SELECT * FROM inventory_fish WHERE user_id = ? AND in_aquarium = 0`, sắp xếp bằng JS theo `getCoinsPerHour(b) - getCoinsPerHour(a) || b.price - a.price || b.id - a.id`, lấy tối đa `emptySlots` con đầu tiên.
    4. Nếu danh sách rỗng → trả về `{ ok: false, reason: 'no_candidates' }`.
    5. Chốt xu tích lũy hiện tại vào `aquarium_banked_coins` (`computeAccrued`), cập nhật `in_aquarium = 1` cho các `id` được chọn, cập nhật `aquarium_banked_coins` và `aquarium_last_claim_at = nowMs`.
    6. Trả về `{ ok: true, addedCount, addedFish, totalRatePerHour }`.
- UI ([components.js](file:///d:/cauca/src/ui/components.js)): Row 1 của `buildAquariumComponents` có 4 nút:
  - `aq:claim:${ownerId}` (`Thu hoạch xu`)
  - `aq:autofill:${ownerId}` (`Lấp ô trống`, emoji `✨`, `Primary`, disable nếu bể đầy hoặc không có cá trong giỏ)
  - `aq:upgrade:${ownerId}` (`Mở thêm ô bể`)
  - `hub:home:${ownerId}` (`Hồ sơ`)
- Router ([router.js](file:///d:/cauca/src/interactions/router.js)): `handleAquarium` xử lý `action === 'autofill'`, cập nhật view và phản hồi ephemeral số cá đã thêm + sản lượng xu/giờ mới.

---

### 5.4. Kho Rương Mở Tất Cả (`src/game/crafting.js`, `src/ui/components.js`, `src/interactions/router.js`)

- Thêm `openAllChests({ db, repo, userId, rng = Math.random })` vào [crafting.js](file:///d:/cauca/src/game/crafting.js):
  - Thực thi trọn vẹn trong `runInTransaction(db, ...)`:
    1. Duyệt qua `CHESTS` (`wood_chest`, `silver_chest`, `gold_chest`), lấy số lượng hiện có của từng loại.
    2. Nếu tổng bằng `0` → trả về `{ ok: false, reason: 'no_chests' }`.
    3. Với mỗi rương, trừ số lượng trong `user_items`, quay thưởng theo đúng bảng tỷ lệ `rollChestRewards(chest, rng)` tách dùng chung với `openChest()`.
    4. Cộng gộp `totalCoins`, `mergedItems` (theo `itemId`), `openedByType`, cập nhật `coins` & `total_earned` một lần cuối cho `users` và cộng từng `itemId` một lần vào `user_items`.
    5. Trả về `{ ok: true, totalOpened, openedByType, totalCoins, itemsAwarded, newBalance }`.
- UI ([components.js](file:///d:/cauca/src/ui/components.js)): `buildChestNavComponents(ownerId, totalChests)` thêm nút `chest:openall:${ownerId}` (`Mở tất cả (${totalChests})`, emoji `🎁`, `Success`, disable khi `totalChests <= 0`) vào hàng điều hướng cùng `Bàn Chế Tạo` và `Hồ sơ`.
- Router ([router.js](file:///d:/cauca/src/interactions/router.js)): `handleChest` xử lý `action === 'openall'`, gọi `advanceQuests(ctx.db, userId, { type: 'chest', amount: res.totalOpened }, new Date(), ctx.repo)` và `evaluateAndUnlockTitles(...)`, cập nhật bảng rương và gửi bảng tổng kết ephemeral gọn (tổng rương, tổng xu, danh sách mồi + nguyên liệu gom nhóm).

---

### 5.5. Cửa Hàng & Danh Hiệu (`src/ui/embeds.js`, `src/ui/components.js`)

- **Cửa Hàng:**
  - Trong `buildShopComponents`:
    - Với danh mục `rod`, `line`, `hook`: những món chưa sở hữu hiển thị ở `description`: `✅ Đủ xu mua` nếu `user.coins >= item.price`, ngược lại `Thiếu ${formatCoins(item.price - user.coins)} xu`.
    - Với danh mục `bait`: mỗi loại mồi (7 loại có giá > 0) có 3 mức gói: `x5`, `x20`, `x50` (`7 * 3 = 21 <= 25` options).
    - Với danh mục `upgrade`: option hiển thị giá nâng cấp thực tế ngay trên label/description (`✅ Đủ xu` / `Thiếu ... xu`).
  - Trong `buildShopViewPayload`:
    - Với danh mục `rod` / `line` / `hook`, hiển thị thêm tag `✅ Đủ xu` cạnh món chưa sở hữu mà người chơi đủ tiền mua, và 1 dòng gợi ý món nâng cấp kế tiếp phù hợp nhất ngay phần đầu (nếu có).
- **Danh Hiệu (`buildTitleViewPayload`):**
  - Liệt kê đầy đủ 17 danh hiệu từ `TITLES`:
    - Đang gắn: `⭐ **<Name>** — *<requirementText>*`
    - Đã mở (chưa gắn): `✅ **<Name>** — *<requirementText>*`
    - Chưa mở: `🔒 <Name> — *<requirementText>*`
  - Tổng độ dài ~1,100–1,400 ký tự, nằm gọn trong 1 card V2 (`<= 4,000` ký tự).

---

## 6. Danh sách file dự kiến chạm tới (khi chuyển sang bước Lập kế hoạch)

- **Tạo mới:** `src/game/hints.js`, `tests/qol-onboarding.test.js`.
- **Cập nhật:** `src/db/repositories.js`, `src/game/economy.js`, `src/game/aquarium.js`, `src/game/crafting.js`, `src/interactions/views.js`, `src/interactions/router.js`, `src/ui/embeds.js`, `src/ui/components.js`, `tests/ui-guards.test.js`, `tests/router.test.js`.

---

## 7. Phần để mở cho người triển khai (Left to the Builder)

- Câu chữ tiếng Việt chi tiết trên nhãn nút/option và dòng thông báo ephemeral (đảm bảo ngắn gọn và chỉ dùng emoji `<= Unicode 12.0`).
- Chia nhỏ helper nội bộ trong `crafting.js` (`rollSingleChest`) để `openChest` và `openAllChests` dùng chung logic quay thưởng không trùng lặp.
- Nếu cần đặt giới hạn an toàn cho `openAllChests` (ví dụ tối đa `200` rương mỗi lần bấm nếu có người tích cực nhiều), chọn ngưỡng hợp lý và thông báo rõ số rương còn lại.
