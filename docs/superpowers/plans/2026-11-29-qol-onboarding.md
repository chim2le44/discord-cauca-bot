# QoL & Onboarding (`cauca` v1.2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nâng cấp trải nghiệm hàng ngày cho bot câu cá Discord (`cauca` v1.2) với dẫn dắt tân thủ & nhắc việc thông minh (`/fish`, `/hoso`), lọc/sắp xếp Giỏ cá không mất trạng thái khi restart, bán cá theo bậc tới Sử Thi trên UI, tự lấp ô trống Bể cá, mở tất cả rương, và hiển thị đủ xu/điều kiện ở Cửa hàng & Danh hiệu.

**Architecture:** Toàn bộ trạng thái bộ lọc/sắp xếp Giỏ cá (`filter`, `sort`, `page`) được mã hóa stateless vào `customId` kết thúc bằng `:<ownerId>`, logic gợi ý/nhắc việc tách riêng vào `src/game/hints.js` (chỉ đọc DB), và các thao tác lô (`autoFillAquarium`, `openAllChests`, `getSellEstimatesByTier`) nằm trong `src/game/` chạy nguyên tử qua `runInTransaction`. Không thay đổi schema SQLite và không thêm thư viện ngoài.

**Tech Stack:** Node.js `>= 22.13.0` (ESM), `discord.js` `^14.18.0` (Components V2), `node:sqlite`, `node:test`.

**Spec:** [2026-11-29-qol-onboarding-design.md](file:///d:/cauca/docs/superpowers/specs/2026-11-29-qol-onboarding-design.md)

## Global Constraints

- Runtime: Node.js `>= 22.13.0` (ESM), `discord.js` `^14.18.0`, `node:sqlite`, múi giờ `Asia/Ho_Chi_Minh`.
- 0 thư viện ngoài mới, 0 thay đổi schema SQLite, 0 lệnh slash (`/`) hay prefix (`.`) mới.
- Tối đa 1 dòng gợi ý trên `/fish`; không tự tạo dòng DB khi xem `/hoso` của người khác (`interactive: false`).
- Mọi `customId` cá nhân mới kết thúc bằng `:<ownerId>`, tổng độ dài `< 55` ký tự (dưới trần 100 của Discord).
- Mọi payload Components V2 thỏa `assertValidV2Payload` (`1..40` components, `<= 4000` ký tự, ActionRow `1..5` components, SelectMenu `1..25` options) và mọi emoji dùng phải `<= Unicode 12.0`.
- Lời gọi cũ `repo.listBagFish(userId, { limit, offset, inAquarium })` và `repo.countBagFish(userId, inAquarium)` khi không truyền `filter`/`sort` giữ nguyên hành vi mặc định.
- Mọi kiểm thử chạy bằng `npm test` (`node --test tests/*.test.js`).

## Review Focus

- **Input không hợp lệ / ngoài whitelist (`filter`, `sort`, `sell:tier`):** Giá trị `filter`/`sort` lạ phải fallback về `'all'`/`'new'`, và `handleSell` (`action === 'tier'`) chỉ chấp nhận `common | uncommon | rare | epic` (từ chối `legendary`/`mythic`/chuỗi lạ).
- **Tin nhắn Giỏ cá cũ trước khi nâng cấp (`bag:prev:<page>:<ownerId>`, `bag:lock:<page>:<ownerId>`):** `handleBag` phải nhận diện được cả định dạng cũ 4 phần lẫn định dạng mới 5–6 phần mà không sinh `NaN` hay lỗi `extractOwnerId`.
- **Biên của `autoFillAquarium`:** Bể đã đầy hoặc giỏ trống trả về `{ ok: false, reason }` sạch sẽ không làm hỏng `aquarium_last_claim_at`; khi bể đã có cá và còn ô trống thì chốt xu tích lũy trước đó vào `aquarium_banked_coins` trước khi thêm cá mới.
- **Biên của `openAllChests`:** Khi có 0 rương trả về `{ ok: false, reason: 'no_chests' }`; khi vượt ngưỡng an toàn `200` rương/lần bấm thì chỉ mở tối đa `200` rương, giữ nguyên phần còn lại trong `user_items` và cộng `open_chest` quest đúng bằng `totalOpened`.
- **Xem `/hoso @nguoi_khac` (`interactive: false`):** Không chèn dòng `user_quests` mới và không hiển thị bảng nhắc việc cá nhân của chủ bot hay người được xem.

---

### Task 1: Bag Filter/Sort Queries & Tiered Sell Estimates

**Files:**
- Modify: `src/db/repositories.js:46-60,190-201`
- Modify: `src/game/economy.js:22-92`
- Test: `tests/qol-onboarding.test.js`

**Interfaces:**
- Produces in `src/db/repositories.js`:
  - `BAG_FILTERS` (`all`, `unl`, `lck`, `gia`, `rar`) và `BAG_SORTS` (`new`, `pd`, `pa`, `wd`)
  - `repo.countBagFish(userId, inAquarium = 0, filter = 'all') -> number`
  - `repo.listBagFish(userId, { limit = 10, offset = 0, inAquarium = 0, filter = 'all', sort = 'new' } = {}) -> FishRow[]`
- Produces in `src/game/economy.js`:
  - `getSellEstimatesByTier({ db, repo, userId, guildId = '', nowMs = Date.now() }) -> { multiplier: number, totalCount: number, totalCoins: number, byRarity: Record<string, { count: number, estimatedCoins: number }> }`

- [ ] **Step 1: Write the failing test in `tests/qol-onboarding.test.js`**

```js
import test from 'node:test';
import assert from 'node:assert/strict';
import { initDatabase } from '../src/db/database.js';
import { createRepositories } from '../src/db/repositories.js';
import { getSellEstimatesByTier } from '../src/game/economy.js';

test('Task 1: repo bag filter/sort whitelist and getSellEstimatesByTier', () => {
  const db = initDatabase(':memory:');
  const repo = createRepositories(db);
  repo.getOrCreateUser('u1', 1000);

  const id1 = repo.addFish('u1', { fishId: 'ca_ro', rarity: 'common', weight: 0.4, price: 30, isGiant: false, locked: false, caughtAt: 100 });
  const id2 = repo.addFish('u1', { fishId: 'ca_chep', rarity: 'uncommon', weight: 2.5, price: 120, isGiant: true, locked: false, caughtAt: 200 });
  const id3 = repo.addFish('u1', { fishId: 'ca_ngu', rarity: 'rare', weight: 8.0, price: 400, isGiant: false, locked: true, caughtAt: 300 });
  const id4 = repo.addFish('u1', { fishId: 'ca_map', rarity: 'epic', weight: 15.0, price: 900, isGiant: false, locked: false, caughtAt: 400 });

  assert.equal(repo.countBagFish('u1', 0), 4);
  assert.equal(repo.countBagFish('u1', 0, 'unl'), 3);
  assert.equal(repo.countBagFish('u1', 0, 'lck'), 1);
  assert.equal(repo.countBagFish('u1', 0, 'gia'), 1);
  assert.equal(repo.countBagFish('u1', 0, 'rar'), 2);
  assert.equal(repo.countBagFish('u1', 0, 'invalid_filter'), 4);

  const byPriceDesc = repo.listBagFish('u1', { limit: 10, offset: 0, filter: 'unl', sort: 'pd' });
  assert.deepEqual(byPriceDesc.map((f) => f.id), [id4, id2, id1]);

  const byPriceAsc = repo.listBagFish('u1', { limit: 10, offset: 0, filter: 'all', sort: 'pa' });
  assert.deepEqual(byPriceAsc.map((f) => f.id), [id1, id2, id3, id4]);

  const byWeightDesc = repo.listBagFish('u1', { limit: 10, offset: 0, filter: 'rar', sort: 'wd' });
  assert.deepEqual(byWeightDesc.map((f) => f.id), [id4, id3]);

  const fallbackOrder = repo.listBagFish('u1', { limit: 10, offset: 0, filter: 'bad', sort: 'bad' });
  assert.deepEqual(fallbackOrder.map((f) => f.id), [id4, id3, id2, id1]);

  // Locked rare fish (id3) must be excluded from sell estimates
  const est = getSellEstimatesByTier({ db, repo, userId: 'u1', nowMs: 1000 });
  assert.equal(est.totalCount, 3);
  assert.equal(est.byRarity.common.count, 1);
  assert.equal(est.byRarity.uncommon.count, 1);
  assert.equal(est.byRarity.rare.count, 0);
  assert.equal(est.byRarity.epic.count, 1);
  assert.equal(est.totalCoins, Math.round((30 + 120 + 900) * est.multiplier));

  db.close();
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/qol-onboarding.test.js`
Expected: FAIL because `getSellEstimatesByTier` does not exist and `countBagFish`/`listBagFish` ignore `filter`/`sort`.

- [ ] **Step 3: Implement bag filter/sort whitelist in `src/db/repositories.js` and `getSellEstimatesByTier` in `src/game/economy.js`**

- In `src/db/repositories.js`:
  - Export `BAG_FILTERS` (`all`, `unl`, `lck`, `gia`, `rar`) and `BAG_SORTS` (`new`, `pd`, `pa`, `wd`).
  - Add pure helper `resolveBagQueryParts(filter, sort)` using constant maps (`FILTER_SQL_MAP`, `SORT_SQL_MAP`) with safe fallback to `'all'` / `'new'`.
  - Update `countBagFish(userId, inAquarium = 0, filter = 'all')` and `listBagFish(userId, { limit = 10, offset = 0, inAquarium = 0, filter = 'all', sort = 'new' } = {})` to use the whitelisted clauses while keeping fast prepared statements when `filter === 'all' && sort === 'new'`.
- In `src/game/economy.js`:
  - Extract shared internal helper `computeSellMultiplier(repo, userId, guildId, nowMs)` used by `getSellEstimate`, `sellFish`, and `getSellEstimatesByTier`.
  - Export `getSellEstimatesByTier({ db, repo, userId, guildId = '', nowMs = Date.now() })` querying `GROUP BY rarity` with `locked = 0 AND in_aquarium = 0` and returning `{ multiplier, totalCount, totalCoins, byRarity }` covering all `RARITY_KEYS`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/qol-onboarding.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/db/repositories.js src/game/economy.js tests/qol-onboarding.test.js
git commit -m "feat(qol): add bag filter/sort queries and tiered sell estimates"
```

---

### Task 2: Aquarium Auto-Fill & Open-All Chests

**Files:**
- Modify: `src/game/aquarium.js:110-133`
- Modify: `src/game/crafting.js:33-79`
- Test: `tests/qol-onboarding.test.js`

**Interfaces:**
- Produces in `src/game/aquarium.js`:
  - `autoFillAquarium({ db, repo, userId, guildId = '', nowMs = Date.now() }) -> { ok: boolean, reason?: 'aquarium_full' | 'no_candidates', addedCount?: number, addedFish?: FishRow[], totalRatePerHour?: number, bankedCoins?: number }`
- Produces in `src/game/crafting.js`:
  - `MAX_OPEN_ALL_CHESTS = 200`
  - `openAllChests({ db, repo, userId, rng = Math.random, maxCount = MAX_OPEN_ALL_CHESTS }) -> { ok: boolean, reason?: 'no_chests', totalOpened?: number, remainingTotal?: number, openedByType?: Record<string, number>, totalCoins?: number, itemsAwarded?: Array<{ itemId, item, quantity }>, newBalance?: number }`

- [ ] **Step 1: Write the failing tests in `tests/qol-onboarding.test.js`**

Add tests covering:
1. `autoFillAquarium`:
   - Existing 1 common fish in a 3-slot aquarium accrues coins (`nowMs + 3600_000`) -> `autoFillAquarium` banks those accrued coins, keeps the existing fish untouched, picks the top 2 highest `getCoinsPerHour` fish (e.g. an `epic` fish with lower price or higher rate beats a cheaper `common`), returns `addedCount: 2`, and subsequent call returns `{ ok: false, reason: 'aquarium_full' }`.
   - Empty bag with empty slot returns `{ ok: false, reason: 'no_candidates' }` without mutating `aquarium_last_claim_at`.
2. `openAllChests`:
   - 0 chests returns `{ ok: false, reason: 'no_chests' }`.
   - With `2 wood_chest`, `1 silver_chest`, `1 gold_chest`: opens all 4 atomically, merges awarded items by `itemId`, credits `totalCoins` once, zeroes chest inventory.
   - With `205 wood_chest` and `maxCount = 200`: opens `200`, leaves `5` remaining (`remainingTotal: 5`).

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/qol-onboarding.test.js`
Expected: FAIL because `autoFillAquarium` and `openAllChests` are not exported.

- [ ] **Step 3: Implement `autoFillAquarium` in `src/game/aquarium.js` and `openAllChests` in `src/game/crafting.js`**

- In `src/game/aquarium.js`:
  - Implement `autoFillAquarium({ db, repo, userId, guildId = '', nowMs = Date.now() })` inside `runInTransaction(db, ...)`: compute `emptySlots`, return early on `aquarium_full` or `no_candidates` before mutating `user`, settle `computeAccrued` into `aquarium_banked_coins`, rank bag candidates by `getCoinsPerHour(b) - getCoinsPerHour(a) || b.price - a.price || b.id - a.id`, mark top `emptySlots` rows `in_aquarium = 1`, update `aquarium_banked_coins` & `aquarium_last_claim_at = nowMs`, return `{ ok: true, addedCount, addedFish, totalRatePerHour, bankedCoins }`.
- In `src/game/crafting.js`:
  - Extract `rollChestReward(chest, rng)` helper shared by `openChest` and `openAllChests`.
  - Implement `openAllChests({ db, repo, userId, rng = Math.random, maxCount = MAX_OPEN_ALL_CHESTS })` inside `runInTransaction(db, ...)`: iterate `CHESTS`, deduct opened counts (capped at `maxCount`), merge rewards into `awardsMap`, apply 1 user update & 1 `repo.addItem` per awarded item, compute `remainingTotal`, return summary.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/qol-onboarding.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/game/aquarium.js src/game/crafting.js tests/qol-onboarding.test.js
git commit -m "feat(qol): add autoFillAquarium and openAllChests batch helpers"
```

---

### Task 3: Onboarding Hints & Profile Reminders (`src/game/hints.js`)

**Files:**
- Create: `src/game/hints.js`
- Test: `tests/qol-onboarding.test.js`

**Interfaces:**
- Consumes: `ZONES` (`src/data/zones.js`), `RODS`, `CHESTS` (`src/data/items.js`), `getVnDateString` (`src/game/weather.js`), `formatCoins` (`src/ui/theme.js`)
- Produces in `src/game/hints.js`:
  - `getDashboardHint({ db, repo, userId, user, bagCount, nowMs = Date.now() }) -> string | null`
  - `getProfileReminders({ db, repo, userId, user, aquariumSummary, nowMs = Date.now() }) -> { items: string[], pendingQuestOrDailyCount: number }`

- [ ] **Step 1: Write the failing test in `tests/qol-onboarding.test.js`**

Test all priority branches cleanly:
1. `total_caught === 0` -> returns starter gift hint.
2. Near-full bag (`bagCount = 146, bag_capacity = 150`) -> returns bag-nearly-full hint.
3. Unclaimed completed quest in `user_quests` -> returns quest-claim hint over zone/rod hints.
4. Eligible for next zone (`song_lon`: `level >= 4, coins >= 1500`) -> returns zone-unlock hint.
5. Eligible for next rod (`rod_fiberglass`: `coins >= 800`, `equipped_rod = 'rod_bamboo'`) -> returns rod-upgrade hint.
6. Newbie `level < 4` with nothing urgent -> returns `Sông Lớn` milestone hint; veteran `level = 12` with daily claimed, no pending quests, no affordable rod/zone -> returns `null`.
7. `getProfileReminders` on a user with no `user_quests` rows returns `items` including daily + chests + aquarium (`>= 50` xu) + zone unlock, `pendingQuestOrDailyCount === 1`, and creates **0 rows** in `user_quests`.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/qol-onboarding.test.js`
Expected: FAIL with module not found `src/game/hints.js`.

- [ ] **Step 3: Implement `src/game/hints.js`**

- Read-only queries only (`SELECT COUNT(*) AS cnt FROM user_quests WHERE user_id = ? AND quest_date = ? AND claimed = 0 AND progress >= target`).
- Implement `getNextUnlockableZone(user)` and `getNextAffordableRod(user, ownedSet)` helpers.
- Keep copy concise in Vietnamese using `<= Unicode 12.0` emojis (`👋`, `🎒`, `🎁`, `🗺️`, `🎣`, `🧭`, `📅`, `📦`, `🐠`).

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/qol-onboarding.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/game/hints.js tests/qol-onboarding.test.js
git commit -m "feat(onboarding): add pure read-only dashboard hints and profile reminders"
```

---

### Task 4: Components V2 UI Updates (`components.js`, `embeds.js`, `views.js`)

**Files:**
- Modify: `src/ui/components.js:29-167,168-245,378-402`
- Modify: `src/ui/embeds.js:146-182,266-383,433-501,604-640`
- Modify: `src/interactions/views.js:59-135,199-203`
- Test: `tests/qol-onboarding.test.js`
- Test: `tests/ui-guards.test.js`

**Interfaces:**
- Consumes: `BAG_FILTERS`, `BAG_SORTS`, `repo.countBagFish`, `repo.listBagFish` (Task 1), `getSellEstimatesByTier` (Task 1), `getDashboardHint`, `getProfileReminders` (Task 3)
- Produces:
  - `buildBagView(ctx, userId, username, page = 1, filter = 'all', sort = 'new')` in `src/interactions/views.js`
  - Updated `buildProfileHubComponents(ownerId, { pendingQuests = 0 } = {})`, `buildBagComponents(ownerId, page, totalPages, fishList, { filter = 'all', sort = 'new' } = {})`, `buildSellConfirmComponents(ownerId, tierEstimates = null)`, `buildShopComponents(ownerId, category, ownedSet, user)`, `buildAquariumComponents(ownerId, aqFish, bagFish, user)`, `buildChestNavComponents(ownerId, totalChests = 0)`, and updated payload builders in `src/ui/embeds.js`.

- [ ] **Step 1: Write the failing UI tests in `tests/qol-onboarding.test.js`**

Verify via `assertValidV2Payload` and `inspectV2Components` / `extractOwnerId`:
1. `buildDashboardView` shows 1 hint line for newbie and hides it for settled veteran.
2. `buildProfileHubView(..., { interactive: true })` includes reminder line + `Nhiệm vụ ●` button label when reminders exist; `buildProfileHubView(..., { interactive: false })` omits reminders and inserts 0 `user_quests` rows.
3. `buildBagView(ctx, 'u1', 'Minh', 1, 'unl', 'pd')` passes `assertValidV2Payload`, has `bag:filter:pd:u1`, `bag:sort:unl:u1`, `bag:prev:unl:pd:1:u1`, `bag:next:unl:pd:1:u1`, `fish:sellmenu:u1`, and `bag:lock:unl:pd:1:u1` (all `< 55` chars, `extractOwnerId === 'u1'`).
4. `buildSellPromptView` includes tier breakdown text and `sell:tier:u1` select menu with `common`, `uncommon`, `rare`, `epic`.
5. `buildAquariumView` includes `aq:autofill:u1` button; `buildChestView` includes `chest:openall:u1`; `buildShopView(..., 'bait')` has `<= 25` options including `x50`; `buildShopView(..., 'rod')` shows affordability status; `buildTitleView` lists all 17 titles with unlock requirements.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/qol-onboarding.test.js tests/ui-guards.test.js`
Expected: FAIL on missing new components/text.

- [ ] **Step 3: Implement UI components, embed payloads, and view builders**

- Update `src/ui/components.js`:
  - `buildProfileHubComponents(ownerId, { pendingQuests = 0 } = {})`
  - `buildBagComponents(ownerId, page, totalPages, fishList, { filter = 'all', sort = 'new' } = {})`
  - `buildSellConfirmComponents(ownerId, tierEstimates = null)`
  - `buildShopComponents`: affordability text on `rod/line/hook/upgrade`, `x5/x20/x50` on `bait`
  - `buildAquariumComponents`: add `aq:autofill:${ownerId}` (`Lấp ô trống`, disabled if full or `bagFish.length === 0`)
  - `buildChestNavComponents(ownerId, totalChests = 0)`: add `chest:openall:${ownerId}`
- Update `src/ui/embeds.js`:
  - `buildFishDashboardView` accepts `hint = null` (replaces hardcoded `total_caught === 0` line)
  - `buildProfileViewPayload` accepts `reminders = null`
  - `buildBagViewPayload` accepts `filter`, `sort`, `totalBagCount`, `filteredCount`
  - `buildSellPromptPayload` accepts `tierEstimates`
  - `buildShopViewPayload` shows `✅ Đủ xu` & next affordable gear suggestion
  - `buildTitleViewPayload` lists all 17 `TITLES` with `⭐` / `✅` / `🔒` + `requirementText`
  - `buildChestViewPayload` passes `totalChests` to `buildChestNavComponents`
- Update `src/interactions/views.js`:
  - `buildDashboardView`, `buildProfileHubView`, `buildBagView`, `buildShopView`, `buildSellPromptView`.

- [ ] **Step 4: Run tests to verify they pass**

Run: `node --test tests/qol-onboarding.test.js tests/ui-guards.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/ui/components.js src/ui/embeds.js src/interactions/views.js tests/qol-onboarding.test.js
git commit -m "feat(ui): wire QoL bag filters, tiered sell, autofill, open-all chests, shop/title hints"
```

---

### Task 5: Router Wiring & Backward Compatibility (`interactions/router.js`)

**Files:**
- Modify: `src/interactions/router.js:122-246`
- Test: `tests/qol-onboarding.test.js`

**Interfaces:**
- Consumes: `buildBagView`, `buildAquariumView`, `buildChestView`, `buildSellPromptView` (`src/interactions/views.js`), `autoFillAquarium` (`src/game/aquarium.js`), `openAllChests` (`src/game/crafting.js`), `sellFish` (`src/game/economy.js`)
- Handles:
  - `bag:prev`, `bag:next`, `bag:lock` (both legacy 4-part and new 6-part customIds), `bag:filter`, `bag:sort`
  - `sell:tier` (allows only `common | uncommon | rare | epic`)
  - `aq:autofill`
  - `chest:openall` (calls `advanceQuests(..., { type: 'chest', amount: res.totalOpened })` + `evaluateAndUnlockTitles`)

- [ ] **Step 1: Write the failing router E2E tests in `tests/qol-onboarding.test.js`**

Test through `handleComponentInteraction(ctx, interaction)`:
1. `bag:filter:pd:u1` with value `'unl'` updates bag filtered & sorted at page 1.
2. `bag:sort:unl:u1` with value `'pa'` updates bag sorted ascending at page 1.
3. `bag:lock:unl:pd:1:u1` toggles lock and stays on `filter='unl'`, `sort='pd'`, `page=1`.
4. Legacy `bag:prev:2:u1` and `bag:lock:1:u1` still work cleanly without `NaN` or crash.
5. `sell:tier:u1` with value `'rare'` sells only unlocked rare fish; `sell:tier:u1` with value `'mythic'` is rejected ephemerally without selling mythic fish.
6. `aq:autofill:u1` fills empty aquarium slots and replies ephemerally with added count and new xu/h.
7. `chest:openall:u1` opens all chests, updates `open_chest` daily quest progress by `totalOpened`, and replies ephemerally.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/qol-onboarding.test.js`
Expected: FAIL on unhandled router actions.

- [ ] **Step 3: Implement router handlers in `src/interactions/router.js`**

- Update `handleBag`: parse both legacy 4-part (`bag:<action>:<page>:<ownerId>`) and new 5/6-part (`bag:filter:<sort>:<ownerId>`, `bag:sort:<filter>:<ownerId>`, `bag:<prev|next|lock>:<filter>:<sort>:<page>:<ownerId>`).
- Update `handleSell`: support `action === 'tier'` with allowlist `new Set(['common', 'uncommon', 'rare', 'epic'])`.
- Update `handleAquarium`: support `action === 'autofill'`.
- Update `handleChest`: support `action === 'openall'`.

- [ ] **Step 4: Run full test suite**

Run: `npm test`
Expected: PASS (all existing 79 tests + all new QoL & Onboarding tests green, 0 failures, 0 skipped).

- [ ] **Step 5: Commit**

```bash
git add src/interactions/router.js tests/qol-onboarding.test.js
git commit -m "feat(router): handle bag filters, tiered sell, aquarium autofill, and open-all chests"
```
