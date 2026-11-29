# Nâng Cấp Toàn Diện Giao Diện Sang Discord Components V2 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Chuyển đổi toàn bộ ~30 màn hình tương tác, 3 thẻ Spotlight công khai và thông báo chặn của `cauca-bot` từ Embed v1 sang Discord Components V2 với Design System Ocean RPG, chuẩn hóa 10 emoji Unicode ≤ 12.0 và cập nhật trọn bộ test kiểm chứng.

**Architecture:** Tách 2 module nền tảng dùng chung tại `src/ui/theme.js` (token màu Ocean RPG, `renderProgressBar`, `RARITIES` đồng bộ) và `src/ui/v2.js` (primitive bọc `ContainerBuilder`, `SectionBuilder`, `TextDisplayBuilder`, `SeparatorBuilder`, `MediaGalleryBuilder`, `ThumbnailBuilder`, quản lý `IsComponentsV2` bitmask flags và đếm component/ký tự). Giữ nguyên toàn bộ `customId`, logic game (`src/game/`) và schema SQLite (`src/db/`), thay thế payload tại `src/ui/` và các điểm gửi/cập nhật trong `src/interactions/`, `src/commands/`, `src/index.js`.

**Tech Stack:** Node.js `>= 22.13.0` (ESM), `discord.js@^14.18.0` (`14.28.1` / `@discordjs/builders@1.15.0` Components V2), `node:sqlite`, `node:test`.

**Spec:** [2026-11-29-ui-v2-redesign-design.md](file:///d:/cauca/docs/superpowers/specs/2026-11-29-ui-v2-redesign-design.md)

## Global Constraints
- Giữ `0` dependency mới trong `package.json`; chỉ dùng `discord.js` và `dotenv`.
- Không thay đổi tên slash command (`/fish`, `/hoso`, `/afk`, `/pet`, `/dau`, `/admin`), prefix command (`.f`, `.afk`, `.ban`, `.hoso`, `.pet`, `.san`, `.dau`, `.hd`), hay cấu trúc `customId` (`<ns>:<action>:...:<ownerId|global>`).
- Không sửa logic gameplay, công thức kinh tế/chiến đấu, hay schema/query SQLite trong `src/game/` và `src/db/` (ngoại trừ thay ký tự emoji `🩸` trong log chiến đấu `src/game/arena.js`).
- Không thay đổi 25 file ảnh/GIF trong `assets/`; giữ nguyên tương thích cả CDN lẫn `ASSET_BASE_URL=local`.
- Mọi payload Components V2 phải bật `MessageFlags.IsComponentsV2`, không có trường `content` hay `embeds`, tổng component (đệ quy) `<= 40`, tổng độ dài `TextDisplay` `<= 4,000` ký tự, không trùng `customId` trong cùng 1 tin nhắn, và mỗi `StringSelectMenu` có `1..25` option.
- Không còn codepoint emoji `>= 0x1FA70` (`🪪`, `🪵`, `🪱`, `🪝`, `🪸`, `🪨`, `🪢`, `🫧`, `🩸`, `🩺`) trong `src/`.
- Kiểm thử bằng `npm test` (`node --test tests/*.test.js`).

## Review Focus
- **Prefix command làm rơi cờ `IsComponentsV2`:** `sendFn` trong `src/commands/prefix/index.js:77` trước đây gán `flags: undefined`; phải dùng `stripEphemeralFlag` giữ nguyên `MessageFlags.IsComponentsV2` cho `.f`, `.afk`, `.ban`, `.hoso`, `.pet`, `.san`, `.dau`, `.hd`. (Kiểm chứng tại Task 3)
- **Payload `IsComponentsV2` còn sót `content`/`embeds` hoặc bị `flags: Ephemeral` ghi đè:** `toUpdatePayload`, `withEphemeral`, `handleSell`, `afkBlocked`, `bagFullBlocked`, `arena:accept`/`decline` (expired/declined), và `/admin trang-thai` phải không chứa `content`/`embeds` và vẫn giữ bit `IsComponentsV2`. (Kiểm chứng tại Task 1, Task 2, Task 3, Task 5)
- **Vượt ngưỡng 40 component / 4,000 ký tự hoặc trùng `customId` trên màn hình dày:** `profileHub` (Multi-Card + `Section + Button` + `hub:more`), `petTeam` (25 Pet + 25 trang bị), `shop` (tối đa đồ) và `dex` (`vuc_sau`) phải luôn đạt chuẩn qua `assertValidV2Payload`. (Kiểm chứng tại Task 1, Task 2, Task 3, Task 5)
- **Trùng file đính kèm ở `ASSET_BASE_URL=local`:** Đấu Trường 1v1 có 2 Pet cùng loài hoặc Hunt có GIF + PNG cùng lúc phải lọc trùng qua `getUniqueAssetFiles` trước khi gửi. (Kiểm chứng tại Task 1 & Task 5)
- **Sót emoji `>= 0x1FA70` hoặc sai độ dài `renderProgressBar`:** Quét toàn bộ `src/**/*.js` để đảm bảo không sót emoji đời mới và `renderProgressBar(50, 100, 10).length === 10`. (Kiểm chứng tại Task 1)

---

### Task 1: Design System (`theme.js`), V2 Primitives (`v2.js`), Asset Deduplication (`assets.js`) & Chuẩn Hóa 10 Emoji

**Files:**
- Create: `src/ui/theme.js`
- Create: `src/ui/v2.js`
- Modify: `src/ui/assets.js:84-87`
- Modify: `src/data/fish.js:1-8,108`, `src/data/items.js:6-58`, `src/data/petItems.js:8-63`, `src/data/recipes.js:5`, `src/data/weather.js:43`, `src/data/zones.js:5`, `src/game/arena.js:454`
- Test: `tests/ui-guards.test.js`, `tests/data-and-repo.test.js`, `tests/pet-data-db.test.js`

**Interfaces:**
- Produces in `src/ui/theme.js`:
  - `THEME`: `{ ocean: 0x0ea5e9, teal: 0x06b6d4, gold: 0xf59e0b, goldenHour: 0xfbbf24, emerald: 0x10b981, chest: 0xe67e22, craft: 0x8b5cf6, danger: 0xef4444, muted: 0x64748b }`
  - `WEATHER_ACCENTS`: `{ sunny: 0xf59e0b, rain: 0x0ea5e9, storm: 0x6366f1, blood_moon: 0xdc2626 }`
  - `formatCoins(n) -> string`
  - `renderProgressBar(current, max, width = 10) -> string` (dùng `'▰'` và `'▱'`, luôn dài đúng `width` ký tự UTF-16)
  - `formatRemaining(ms) -> string`, `formatDurationHm(ms) -> string`
- Produces in `src/ui/v2.js`:
  - `text(content) -> TextDisplayBuilder`
  - `subtext(content) -> TextDisplayBuilder` (thêm prefix `-# ` cho từng dòng không rỗng)
  - `sep(large = false) -> SeparatorBuilder`
  - `sectionThumb(lines, imageUrl, description = '') -> SectionBuilder`
  - `sectionBtn(lines, buttonBuilder) -> SectionBuilder`
  - `gallery(items) -> MediaGalleryBuilder` (`items: Array<string | { url: string, description?: string }>`)
  - `card(accentColor, items) -> ContainerBuilder` (lọc bỏ `null`/`undefined`/`false`)
  - `v2Payload({ components, files = [], ephemeral = false }) -> { components, files, flags }`
  - `withEphemeral(payload) -> object` (bảo toàn `IsComponentsV2` nếu có)
  - `stripEphemeralFlag(flags) -> number | undefined` (dùng cho prefix command)
  - `toV2UpdatePayload(view) -> { components, files, attachments: [], flags: MessageFlags.IsComponentsV2 }`
  - `inspectV2Components(components) -> { componentCount: number, textLength: number, textContents: string[], customIds: string[], duplicateCustomIds: string[], mediaUrls: string[], actionRows: object[] }`
- Produces in `src/ui/assets.js`:
  - `getUniqueAssetFiles(...names) -> AttachmentBuilder[]`

- [ ] **Step 1: Write failing tests in `tests/ui-guards.test.js`**

Add tests verifying:
1. `THEME`, `renderProgressBar(50, 100, 10)` (returns `'▰▰▰▰▰▱▱▱▱▱'`, length `10`), `v2Payload` (sets `MessageFlags.IsComponentsV2`, has no `content` or `embeds`), `withEphemeral` (preserves `IsComponentsV2` + adds `Ephemeral`), `stripEphemeralFlag` (keeps `IsComponentsV2`, strips `Ephemeral`), `toV2UpdatePayload` (omits `content` and `embeds`, sets `attachments: []`), and `inspectV2Components` (counts nested components, text length, and detects duplicate `customId`).
2. `getUniqueAssetFiles('pet_dragon_tide.png', 'pet_dragon_tide.png')` returns `[]` in CDN mode and exactly `1` attachment in `ASSET_BASE_URL=local` mode.
3. Scanning every `.js` file in `src/` finds `0` codepoints `>= 0x1FA70`.

- [ ] **Step 2: Run `node --test tests/ui-guards.test.js` to verify failure**

Expected: FAIL because `src/ui/theme.js` / `src/ui/v2.js` do not exist yet and `src/` still contains Unicode 13+ emojis.

- [ ] **Step 3: Implement `src/ui/theme.js`, `src/ui/v2.js`, `getUniqueAssetFiles` in `src/ui/assets.js`, and replace the 10 high-codepoint emojis**

- Create `src/ui/theme.js` with `THEME`, `WEATHER_ACCENTS`, `formatCoins`, `renderProgressBar` (`'▰'`/`'▱'`), `formatRemaining`, `formatDurationHm`.
- Create `src/ui/v2.js` implementing the primitive builders (`text`, `subtext`, `sep`, `sectionThumb`, `sectionBtn`, `gallery`, `card`), flag helpers (`v2Payload`, `withEphemeral`, `stripEphemeralFlag`, `toV2UpdatePayload`), and `inspectV2Components` (supporting both builders with `.toJSON()` and raw component objects).
- Update `src/ui/assets.js` adding `getUniqueAssetFiles(...names)` (deduplicating non-empty names via `new Set(names.filter(Boolean))` before calling `getAssetFiles`).
- Update `RARITIES` in `src/data/fish.js` (`common: 0x94a3b8`, `uncommon: 0x10b981`, `rare: 0x38bdf8`, `epic: 0xa855f7`, `legendary: 0xf59e0b`, `mythic: 0xef4444`) and replace `🩸` on line 108 with `🌘`.
- Replace `🪵`→`🌲`, `🪱`→`🐛`, `🪝`→`⚓`, `🪸`→`🌺`, `🪨`→`🗿`, `🪢`→`🔗` (in `items.js`) / `🥅` (traps in `petItems.js`), `🫧`→`🐚` (in `items.js` & `recipes.js`), `🩸`→`🌘` (in `weather.js`) / `💥` (lifesteal in `src/game/arena.js:454`).

- [ ] **Step 4: Run `node --test tests/ui-guards.test.js tests/data-and-repo.test.js tests/pet-data-db.test.js tests/arena.test.js`**

Expected: PASS (no missing modules, 0 emojis `>= 0x1FA70` in `src/`, data/arena tests green).

- [ ] **Step 5: Commit**

```bash
git add src/ui/theme.js src/ui/v2.js src/ui/assets.js src/data/fish.js src/data/items.js src/data/petItems.js src/data/recipes.js src/data/weather.js src/data/zones.js src/game/arena.js tests/ui-guards.test.js
git commit -m "feat(ui): add Ocean RPG theme, Components V2 primitives, and normalize emojis"
```

---

### Task 2: Nhóm Thao Tác Lặp (`/fish`, Minigame, Kết Quả Câu, Giỏ Cá, Bán Cá, Spotlight Cá Hiếm & Thông Báo Chặn)

**Files:**
- Modify: `src/ui/embeds.js` (replace `buildFishDashboardEmbed`, `buildMinigameEmbed`, `buildCatchResultEmbed`, `buildBagEmbed`, `buildSellPromptEmbed`, add `buildSellReceiptView`, `buildRareCatchSpotlightView`, `buildAfkBlockedView`, `buildBagFullView` returning V2 component arrays/payloads)
- Modify: `src/ui/components.js` (update emojis `🪪`→`👤`, `🪝`→`⚓`, `🪱`→`🐛`; keep `buildDashboardComponents`, `buildMinigameComponents`, `buildBagComponents`, `buildSellConfirmComponents`, `buildAfkBlockedComponents` compatible inside `ContainerBuilder`)
- Modify: `src/interactions/views.js:59-91,127-138,246-253,282-391`
- Modify: `src/interactions/router.js:38-62,88-150`
- Test: `tests/ui-guards.test.js`, `tests/router.test.js`, `tests/review-fixes.test.js`

**Interfaces:**
- Consumes: `src/ui/theme.js`, `src/ui/v2.js`, `getUniqueAssetFiles` from `src/ui/assets.js`
- Produces:
  - `buildDashboardView(ctx, userId, username, guildId)` → V2 payload (`1 Container`, `THEME.ocean`, `MediaGallery` `kafka_idle.gif`, 4-button row)
  - `buildMinigameView(...)` / `buildMinigameComponents` → V2 payload (`1 Container`, `rarity.color`, `MediaGallery` `kafka_bite.gif`, 3-button row)
  - `buildCatchResultView(...)` → V2 payload (`1 Container`, `rarity.color` or `THEME.muted`; `MediaGallery` for `epic`/`legendary`/`mythic`/`is_giant`, `sectionThumb` for `common`/`uncommon`/`rare` non-giant and missed catch)
  - `buildBagView(ctx, userId, username, page)` → V2 payload (`1 Container`, `THEME.ocean`, pagination + optional lock select)
  - `buildSellPromptView(ctx, userId, guildId)` & `buildSellReceiptView({ res, userId })` → V2 payload (`1 Container`, `THEME.emerald`)
  - `buildRareCatchSpotlightView({ username, outcome, zoneName })` → V2 payload (`Container`, `rarity.color`, `sectionThumb`)
  - `buildAfkBlockedView(ownerId)` & `buildBagFullView({ bagCount, bagCapacity, ownerId })` → Ephemeral V2 payloads (`withEphemeral`)
  - `toUpdatePayload(view)` → delegates to `toV2UpdatePayload(view)`

- [ ] **Step 1: Write/update failing tests for Task 2 screens in `tests/ui-guards.test.js`, `tests/router.test.js`, `tests/review-fixes.test.js`**

Include:
- Shared `assertValidV2Payload(payload)` helper checking `Boolean(payload.flags & MessageFlags.IsComponentsV2)`, `payload.content === undefined`, `payload.embeds === undefined`, `componentCount <= 40`, `textLength <= 4000`, `duplicateCustomIds.length === 0`, and every select menu has `1..25` options.
- Assert `buildCatchResultView` uses `MediaGallery` for `legendary` / `is_giant` and `Section + Thumbnail` (no `MediaGallery`) for non-giant `common` / missed catch.
- Assert `handleSell` returns an `IsComponentsV2` receipt card (no `content` string, no `embeds`), and `broadcastRareCatchIfNeeded` sends a `Container` spotlight payload for `legendary`/`mythic` (and sends nothing for `common`/`rare`).
- Assert `executeCastFlow` returns `IsComponentsV2 | Ephemeral` cards for `afk_active` and `bag_full`.
- Assert `buildSellPromptView` in `tests/review-fixes.test.js` shows `'135 xu'` in V2 text displays.

- [ ] **Step 2: Run `node --test tests/ui-guards.test.js tests/router.test.js tests/review-fixes.test.js` to verify failure**

Expected: FAIL because views still return `embeds` and old `content`.

- [ ] **Step 3: Implement Task 2 views, components, and router handlers**

- Update `src/ui/embeds.js` & `src/ui/components.js` for `fishDashboard`, `minigame`, `catchResult`, `bag`, `sellPrompt`, `sellReceipt`, `rareCatchSpotlight`, `afkBlocked`, `bagFull` using `src/ui/v2.js` and `THEME` (re-exporting `formatCoins`, `renderProgressBar` from `./theme.js` so existing callers keep working).
- Update `src/interactions/views.js` (`toUpdatePayload`: giữ nhánh chuyển tiếp `if (view?.embeds?.length)` tạm thời cho các màn chưa migrate ở Task 3–5 và gọi `toV2UpdatePayload(view)` cho mọi V2 view; cập nhật `buildDashboardView`, `buildBagView`, `buildSellPromptView`, `broadcastRareCatchIfNeeded`, `executeCastFlow`) và `src/interactions/router.js` (`handleFish`, `handleMinigame`, `handleBag`, `handleSell`, thay `🪵` ở dòng 266 thành `🌲`).
- Kiểm tra `src/commands/slash/fish.js`: `deferReply()` truyền tiếp `editReply(view)` kèm `flags: MessageFlags.IsComponentsV2` (đã xác minh trong `InteractionResponses.js`), nên chỉ cần `view` mang `flags: MessageFlags.IsComponentsV2` là hoạt động cho cả hai nhánh CDN và local.

- [ ] **Step 4: Run `node --test tests/ui-guards.test.js tests/router.test.js tests/review-fixes.test.js`**

Expected: PASS (toàn bộ test Task 2 xanh, các màn ở Task 3–5 vẫn chạy mượt nhờ nhánh chuyển tiếp của `toUpdatePayload`).

- [ ] **Step 5: Commit**

```bash
git add src/ui/embeds.js src/ui/components.js src/interactions/views.js src/interactions/router.js tests/ui-guards.test.js tests/router.test.js tests/review-fixes.test.js
git commit -m "feat(ui): migrate fishing dashboard, minigame, bag, sell, and rare spotlight to Components V2"
```

---

### Task 3: Cụm `/hoso` (Multi-Card + `Section + Button`), Kinh Tế, AFK, Help, Admin Status & Prefix Flags

**Files:**
- Modify: `src/ui/embeds.js` (`profile`, `chest`, `quest`, `aquarium`, `shop`, `craft`, `zoneWeather`, `equip`, `dex`, `title`, `leaderboard`, `afk`, `help`, `status`)
- Modify: `src/ui/components.js` (update `buildProfileHubComponents` & inline `Section + Button` support for `profileHub`, `chest`, `quest`, and standardized emojis `👤`, `⚓`, `🐛`)
- Modify: `src/interactions/views.js` (`buildProfileHubView`, `buildShopView`, `buildAquariumView`, `buildChestView`, `buildCraftView`, `buildQuestView`, `buildZoneView`, `buildLeaderboardView`, `buildDexView`, `buildEquipView`, `buildTitleView`, `buildHelpView`, `buildAfkView`)
- Modify: `src/interactions/router.js:64-86` (add `if (action === 'quest')` in `handleHub`)
- Modify: `src/commands/prefix/index.js:77` (preserve `IsComponentsV2`, strip only `MessageFlags.Ephemeral`)
- Modify: `src/commands/slash/admin.js:210-213` (`/admin trang-thai` uses `withEphemeral(v2StatusView)`)
- Test: `tests/ui-guards.test.js`, `tests/economy.test.js`, `tests/afk.test.js`, `tests/router.test.js`, `tests/review-fixes.test.js`

**Interfaces:**
- Consumes: `src/ui/theme.js`, `src/ui/v2.js`, `getUniqueAssetFiles`
- Produces:
  - `buildProfileHubView` → Multi-Card V2 payload: Card 1 (`THEME.ocean`, `sectionThumb` `kafka_idle.png`, Row 1 `['fish:home', 'pet:home', 'afk:home', 'hub:quest']`), Card 2 when `interactive === true` (`THEME.teal`, 3 `sectionBtn` rows: `hub:equip`, `hub:aquarium`, `hub:shop`), plus `hub:more` Select Menu outside Card 2 (unique `customId`s across all components).
  - `buildChestView` → 1 `Container` (`THEME.chest`) with 3 `sectionBtn` rows (`chest:open:wood_chest`, `silver_chest`, `gold_chest`) + nav row (`hub:craft`, `hub:home`).
  - `buildQuestView` → 1 `Container` (`THEME.emerald`) with header `sectionBtn` (`quest:daily`), 3 progress bars `▰▱`, and action row (`quest:claim`, `fish:home`, `hub:home`).
  - `buildAfkView`, `buildAquariumView`, `buildShopView`, `buildCraftView`, `buildZoneView`, `buildEquipView`, `buildDexView`, `buildTitleView`, `buildLeaderboardView`, `buildHelpView`, `buildStatusView` → all V2 payloads.

- [ ] **Step 1: Write/update failing tests across `tests/ui-guards.test.js`, `tests/economy.test.js`, `tests/afk.test.js`, `tests/router.test.js`, `tests/review-fixes.test.js`**

Cover:
- `buildProfileHubView` interactive (2 Containers + Select Row, `Section + Button` for `hub:equip`, `hub:aquarium`, `hub:shop`, primary buttons `fish:home`, `pet:home`, `afk:home`, `hub:quest`, `<= 40` components, no duplicate `customId`) and non-interactive (`1 Container`, `0` buttons/menus).
- Clicking `hub:quest:<id>` in `router.js` opens Quest V2 view.
- `handlePrefixMessage` for `.f`, `.afk`, `.hoso`, `.hd` preserves `MessageFlags.IsComponentsV2` (and strips `MessageFlags.Ephemeral`).
- `buildHelpView({ isAdmin: false })` vs `{ isAdmin: true }` gates the admin section in V2 text displays (matching `.hd` permission tests).
- `buildAfkView` (idle, active with live `<t:...:R>`, `lastReport`), `buildShopView` (smart `Đang dùng` / `Đã sở hữu`, `<= 25` options), `buildEquipView`, `buildDexView` (`vuc_sau`), `buildTitleView`, `buildChestView` (3 inline `sectionBtn` open buttons), and `/admin trang-thai` (`IsComponentsV2 | Ephemeral`).

- [ ] **Step 2: Run targeted tests to verify failures**

Run: `node --test tests/ui-guards.test.js tests/economy.test.js tests/afk.test.js tests/router.test.js tests/review-fixes.test.js`
Expected: FAIL on unmigrated V2 assertions.

- [ ] **Step 3: Implement Task 3 views, `handleHub` `quest` route, prefix `stripEphemeralFlag`, and `/admin trang-thai` V2**

- Migrate all 14 views above in `src/ui/embeds.js`, `src/ui/components.js`, `src/interactions/views.js`.
- Add `if (action === 'quest') return updateInPlace(interaction, buildQuestView(ctx, userId, username));` in `src/interactions/router.js`.
- Update `src/commands/prefix/index.js:77` to:
  ```js
  const sendFn = (payload) => message.reply({
    ...payload,
    ephemeral: undefined,
    flags: stripEphemeralFlag(payload?.flags)
  });
  ```
- Update `/admin trang-thai` in `src/commands/slash/admin.js` to send `withEphemeral(buildStatusView(...))`.

- [ ] **Step 4: Run `node --test tests/ui-guards.test.js tests/economy.test.js tests/afk.test.js tests/router.test.js tests/review-fixes.test.js`**

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/ui/embeds.js src/ui/components.js src/interactions/views.js src/interactions/router.js src/commands/prefix/index.js src/commands/slash/admin.js tests/ui-guards.test.js tests/economy.test.js tests/afk.test.js tests/router.test.js tests/review-fixes.test.js
git commit -m "feat(ui): migrate profile hub, economy, AFK, help, and admin status to Components V2"
```

---

### Task 4: Boss Server & Spotlight Giờ Vàng + Scheduler Integration

**Files:**
- Modify: `src/ui/embeds.js` (`buildBossView` / `buildGoldenHourSpotlightView`)
- Modify: `src/ui/components.js` (`buildBossComponents`)
- Modify: `src/interactions/router.js:348-383` (`handleBoss` edits/updates V2 Boss card)
- Modify: `src/commands/slash/admin.js:42-48,195-198` (`spawnBossAndSend`, `/admin gio-vang`)
- Modify: `src/index.js:89-123` (`onGoldenHourStart`, `onBossSpawn`, `onBossTimeout`)
- Test: `tests/boss-scheduler.test.js`, `tests/router.test.js`

**Interfaces:**
- Produces:
  - `buildBossView({ bossState, ended = false, defeated = false, payouts = [] })` → V2 payload (`THEME.danger` active, `THEME.emerald` defeated, `THEME.muted` escaped, disabled button when ended)
  - `buildGoldenHourSpotlightView({ minutes, isAuto = false })` → V2 payload (`THEME.goldenHour`)

- [ ] **Step 1: Write/update failing tests in `tests/boss-scheduler.test.js` and `tests/router.test.js`**

Verify:
- `buildBossView` active/defeated/escaped returns `IsComponentsV2`, `<= 40` components, includes `'💎x1'` in defeated payout text, disables `boss:attack:global` when `ended === true`.
- `buildGoldenHourSpotlightView` returns `IsComponentsV2` with `THEME.goldenHour` accent and duration minutes.
- `spawnBossAndSend` and `handleBoss` (throttled edit, killing blow update, expired timeout update) pass valid V2 payloads.

- [ ] **Step 2: Run `node --test tests/boss-scheduler.test.js tests/router.test.js`**

Expected: FAIL.

- [ ] **Step 3: Implement `buildBossView`, `buildGoldenHourSpotlightView` and update `admin.js`, `index.js`, `router.js`**

- Add `buildBossView` & `buildGoldenHourSpotlightView` in `src/ui/embeds.js` (and expose cleanly for `admin.js`, `index.js`, `router.js`).
- Update `spawnBossAndSend` & `/admin gio-vang` in `src/commands/slash/admin.js`, `onGoldenHourStart` / `onBossSpawn` / `onBossTimeout` in `src/index.js`, and `handleBoss` in `src/interactions/router.js` (`await interaction.update(toUpdatePayload(buildBossView(...)))`).

- [ ] **Step 4: Run `node --test tests/boss-scheduler.test.js tests/router.test.js`**

Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/ui/embeds.js src/ui/components.js src/interactions/router.js src/commands/slash/admin.js src/index.js tests/boss-scheduler.test.js tests/router.test.js
git commit -m "feat(ui): migrate Boss Server and Golden Hour spotlights to Components V2"
```

---

### Task 5: Cụm Pet, Đi Săn & Đấu Trường 1v1 (`/pet`, `.san`, `/dau`) + Kiểm Chứng Toàn Bộ Dự Án

**Files:**
- Modify: `src/ui/petEmbeds.js` (migrate all 10 screens to V2 views/containers)
- Modify: `src/ui/petComponents.js` (update `🪪`→`👤` on `hub:home` button and align rows/selects)
- Modify: `src/interactions/petViews.js` (use `toUpdatePayload`, `getUniqueAssetFiles`, `withEphemeral` error cards or clean V2 invite with `<@opponentId>` + `statusNotice` inside `Container`)
- Modify: `src/interactions/petRouter.js` (update `hunt:step`, `arena:accept`/`decline`/`act`, replace `🪵`→`🌲` on line 222)
- Modify: `src/interactions/views.js:59-66` (remove the transitional `if (view?.embeds?.length)` fallback in `toUpdatePayload` so it delegates unconditionally to `toV2UpdatePayload`)
- Test: `tests/pet-ui.test.js`, `tests/pet-router.test.js`, `tests/review-fixes.test.js`

**Interfaces:**
- Produces:
  - `buildPetHubView`, `buildPetTeamView`, `buildPetFeedView`, `buildPetCraftView`, `buildHuntPrepView`, `buildHuntSessionView`, `buildHuntResultView`, `buildArenaPveView`, `buildArenaInviteView(invite, { disabled = false, statusNotice = '' } = {})`, `buildArenaBattleView({ match, settlement = null })` — all returning full V2 payloads (`IsComponentsV2`, deduplicated `files`).

- [ ] **Step 1: Write/update failing tests in `tests/pet-ui.test.js`, `tests/pet-router.test.js`, `tests/review-fixes.test.js`**

Cover:
- Every one of the 10 Pet/Hunt/Arena views passes `assertValidV2Payload` (checking `IsComponentsV2`, no `content`/`embeds`, `<= 40` components, `<= 4000` chars, unique `customId`s).
- `buildArenaBattleView` uses dual `sectionThumb` cards (both P1 & P2 portraits), deduplicates `files` in `ASSET_BASE_URL=local` mode when `p1.species.id === p2.species.id`, and shows weather resonance `🌦️` + `ELEMENT_MAP` color.
- `buildArenaInviteView` embeds `<@opponentId>` inside `TextDisplayBuilder` (no top-level `content` field!) and renders `statusNotice` inside the muted `Container` on decline/expire.
- `pet-router.test.js` checks `/pet`, `.pet`, `/dau`, `.dau`, `hunt`, `arena` round resolution & win/timeout updates under V2 payloads.

- [ ] **Step 2: Run `node --test tests/pet-ui.test.js tests/pet-router.test.js tests/review-fixes.test.js`**

Expected: FAIL.

- [ ] **Step 3: Implement all 10 Pet/Hunt/Arena V2 views in `src/ui/petEmbeds.js`, `src/ui/petComponents.js`, `src/interactions/petViews.js`, `src/interactions/petRouter.js`**

- Migrate all 10 builders using `src/ui/v2.js` and `THEME` / `ELEMENT_MAP` / `RARITIES`.
- Ensure `huntSession` & `huntResult` deduplicate `files` via `getUniqueAssetFiles(...)` and keep both `ThumbnailBuilder` (`pet_*.png`) and `MediaGalleryBuilder` (`kafka_hunt_*.gif`).
- Ensure `arenaBattle` (ongoing) uses 1–2 Containers with 2 `sectionThumb` blocks (`p1` and `p2`), battle log, turn countdown `<t:turnUnix:R>`, and 5 combat buttons; on `finished`, switches accent to `THEME.emerald` (or `THEME.muted` on draw), shows winning pet thumbnail and disabled buttons.
- Update `petRouter.js` `arena:accept`/`decline` expired/declined updates to pass `statusNotice` into `buildArenaInviteView` without `content`.
- Simplify `toUpdatePayload(view)` in `src/interactions/views.js` to return `toV2UpdatePayload(view)` directly (no transitional `embeds` fallback).

- [ ] **Step 4: Run full project test suite**

Run: `npm test`
Expected: ALL tests pass (`0` failed, `0` skipped), plus verify 0 occurrences of `>= 0x1FA70` emojis in `src/`.

- [ ] **Step 5: Commit**

```bash
git add src/ui/petEmbeds.js src/ui/petComponents.js src/interactions/petViews.js src/interactions/petRouter.js src/interactions/views.js tests/pet-ui.test.js tests/pet-router.test.js tests/review-fixes.test.js
git commit -m "feat(ui): migrate Pet, Hunt, and Arena 1v1 views to Components V2"
```
