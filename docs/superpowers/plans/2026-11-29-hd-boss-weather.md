# Clean `.hd`, Pet Hợp Chiến Boss & Cộng Hưởng Thời Tiết 2 Chiều — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tinh gọn bảng `.hd` theo quyền hạn (ẩn `/admin` với người chơi thường), đồng thời nối Pet xuất chiến vào Boss Server và bật cộng hưởng Thời tiết 2 chiều giữa Câu Cá & Đấu Trường.

**Architecture:** Mở rộng trực tiếp các module sẵn có (`embeds.js`, `boss.js`, `pet.js`, `arena.js`, `router.js`, `petEmbeds.js`) mà không thêm bảng SQLite hay slash command mới. Tận dụng `isAdminMember`/`isBotOwner` (`guards.js`) cho `.hd` và `getWeatherState` (`weather.js`) cho cộng hưởng thời tiết, giữ nguyên RAM/disk tối ưu cho Wispbyte Free.

**Tech Stack:** Node.js (`>=22.16.0`, ESM), `discord.js` v14, `better-sqlite3`, `node:test`.

**Spec:** [2026-11-29-hd-boss-weather-design.md](file:///d:/cauca/docs/superpowers/specs/2026-11-29-hd-boss-weather-design.md)

## Global Constraints
- Không tạo thêm slash command mới (giữ danh sách 6 lệnh `/`: `fish`, `hoso`, `afk`, `pet`, `dau`, `admin`).
- Không tạo bảng SQLite mới hay chạy `ALTER TABLE`.
- Không trừ `stamina` của Pet khi tham gia đánh Boss Server.
- `petBonusDmg` cơ bản trong `attackBoss` bị khóa trần trong `[8, 45]` trước hệ số chí mạng.
- `getActivePetBonuses(repo, userId, weatherId = null)` phải giữ nguyên kết quả cũ khi `weatherId` là `null`.
- Kiểm thử bằng `npm test` (`node --test tests/*.test.js`).

## Review Focus
- Người chơi thường gọi `.hd` (kể cả không có `ownerIds` hoặc thiếu `member`) không bao giờ thấy khối `/admin`; chỉ Admin (`ManageGuild`/`Administrator`) hoặc Bot Owner mới thấy.
- `attackBoss` không lỗi khi `active_pet_id === 0` hoặc Pet bị xóa, vẫn cho đánh khi `stamina === 0`, và giữ `petBonusDmg` trong `[8, 45]`.
- `finishBoss` khi Boss hết giờ (`defeated === false`) không phát `petDrops` hay EXP Pet; khi hạ Boss, người hạng 4+ có `damage < 50` không nhận `beast_fang`, Pet đã `MAX_PET_LEVEL` không tràn XP, và Pet đã biến mất không làm hỏng transaction.
- `getActivePetBonuses(..., weatherId)` nhân `×1.25` đúng cho Câu Cá/Kinh tế/AFK/Bể cá nhưng không vượt trần cứng (`45`, `0.06`, `400`, `0.10`, `0.18`, `10_000`, `0.25`).
- `arena` áp `+20 Nộ` (từ `20` lên `40`) và `+5% ATK/DEF` đúng lúc trận khởi tạo khi `species.preferredWeather === weatherId`, và giữ ổn định theo `weatherId` được truyền hoặc đọc từ guild.

---

### Task 1: Clean `.hd` Help Embed & Phân Quyền Hiển Thị Admin

**Files:**
- Modify: `src/ui/embeds.js:594-636`
- Modify: `src/interactions/views.js:255-257`
- Modify: `src/commands/prefix/index.js:154-156`
- Test: `tests/ui-guards.test.js`

**Interfaces:**
- Consumes: `isAdminMember`, `isBotOwner` from `src/interactions/guards.js:55-65`
- Produces: `buildHelpEmbed({ isAdmin = false } = {})` -> `EmbedBuilder`, `buildHelpView({ isAdmin = false } = {})` -> `{ embeds: [EmbedBuilder] }`

- [ ] **Step 1: Write failing tests in `tests/ui-guards.test.js`**

```js
test('.hd help embed groups commands cleanly and gates admin block by permission', async () => {
  const { buildHelpEmbed } = await import('../src/ui/embeds.js');
  const userEmbed = buildHelpEmbed({ isAdmin: false }).toJSON();
  assert.equal(userEmbed.fields.length, 2);
  assert.ok(!userEmbed.fields.some((f) => f.name.includes('Quản Trị') || f.value.includes('/admin')));
  assert.ok(userEmbed.fields.some((f) => f.value.includes('/fish') && f.value.includes('.f')));
  assert.ok(userEmbed.fields.some((f) => f.value.includes('/pet') && f.value.includes('/dau')));

  const adminEmbed = buildHelpEmbed({ isAdmin: true }).toJSON();
  assert.equal(adminEmbed.fields.length, 3);
  assert.ok(adminEmbed.fields[2].value.includes('kenh-cau'));
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/ui-guards.test.js`
Expected: FAIL because `buildHelpEmbed` currently returns 3 fields with `/admin` even when `isAdmin: false`.

- [ ] **Step 3: Implement cleaned `buildHelpEmbed`, `buildHelpView`, and permission check in `prefix/index.js`**

- In `src/ui/embeds.js`: update `buildHelpEmbed({ isAdmin = false } = {})` to match the 2-field spec layout (`🎣 Câu Cá & Kinh Tế` and `🐾 Thủy Thú, Săn & Đấu Trường`), and append the 1-line `🛠️ Quản Trị (/admin)` field only when `isAdmin === true`.
- In `src/interactions/views.js`: update `buildHelpView({ isAdmin = false } = {})` to pass `{ isAdmin }` into `buildHelpEmbed`.
- In `src/commands/prefix/index.js`: import `isAdminMember`, `isBotOwner` from `../../interactions/guards.js` and pass `{ isAdmin: isAdminMember(message.member) || isBotOwner(userId, ctx.ownerIds) }` in `case 'help'`. (Also add a test case in `tests/ui-guards.test.js` or `tests/pet-router.test.js` calling `handlePrefixMessage` with `.hd` for a normal user vs bot owner.)

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/ui-guards.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/ui/embeds.js src/interactions/views.js src/commands/prefix/index.js tests/ui-guards.test.js
git commit -m "feat(ui): clean .hd help panel and hide admin commands from regular players"
```

---

### Task 2: Pet Hợp Chiến Boss Server (Sát Thương Phụ, EXP Pet & Drop Nguyên Liệu)

**Files:**
- Modify: `src/game/boss.js:1-172`
- Modify: `src/interactions/router.js:337-386`
- Modify: `src/ui/embeds.js:565-592`
- Test: `tests/boss-scheduler.test.js`

**Interfaces:**
- Consumes: `applyPetXp`, `computePetStats` from `src/game/pet.js:46-133`; `PET_ITEM_MAP` from `src/data/petItems.js`
- Produces:
  - `attackBoss(...)` returns `{ ..., petAssist: { petId, name, emoji, bonusDamage } | null }`
  - `finishBoss(...)` returns `{ defeated, bossState, payouts }` where each payout entry includes `petDrops: Array<{ itemId: string, quantity: number }>` and `petExp: number`

- [ ] **Step 1: Write failing tests in `tests/boss-scheduler.test.js`**

Add a test covering:
- User with `active_pet_id` and `stamina = 0` attacks Boss: succeeds (`ok: true`), stamina remains `0`, `res.petAssist` is populated, `bonusDamage` stays within cap (`<= Math.round(45 * 1.6)` on crit and `<= 45` on non-crit).
- User without `active_pet_id` attacks Boss: `res.petAssist === null`.
- Timeout (`finishBoss(false)`) gives `petDrops: []` and `petExp: 0`.
- Defeating Boss (`finishBoss(true)`) with 4 attackers (rank 4 having `< 50` damage):
  - Rank 1 gets `evo_stone x1`, `abyss_soul x2`, `beast_fang x3`
  - Rank 2–3 get `abyss_soul x1`, `beast_fang x2`
  - Rank 4 (`damage < 50`) gets `petDrops: []` (while `damage >= 50` at rank 4+ gets `beast_fang x2`)
  - Attackers with a valid `active_pet_id` gain `25 + Math.round(boss.xpReward * 0.15)` Pet EXP; attackers at `MAX_PET_LEVEL` stay at level 30, `xp: 0`; missing `active_pet_id` row does not fail transaction.

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/boss-scheduler.test.js`
Expected: FAIL (`res.petAssist` undefined / `petDrops` missing).

- [ ] **Step 3: Implement Pet Boss assist & loot in `boss.js`, `router.js`, and `embeds.js`**

- In `src/game/boss.js`:
  - Helper `computePetBossBonusDamage(repo, userId)`: reads `user.active_pet_id` -> `repo.getPetById` -> `computePetStats`; if missing, returns `null`; otherwise computes `rawPetDmg = Math.min(45, Math.max(8, Math.round(stats.power / 35)))` and returns `{ petId: pet.id, name: pet.nickname || stats.species.name, emoji: stats.species.emoji, rawPetDmg }`.
  - In `attackBoss`: split `rodDmg` and `petAssist.rawPetDmg`, apply `isCrit ? 1.6 : 1` cleanly (`const rodDmg = ...; const totalDmg = isCrit ? Math.round((rodDmg + petRaw) * 1.6) : (rodDmg + petRaw); const actualPetDmg = petAssist ? (isCrit ? Math.round(petAssist.rawPetDmg * 1.6) : petAssist.rawPetDmg) : 0;`) so total equals `damage` without drift! Attach `petAssist: petAssist ? { petId: petAssist.petId, name: petAssist.name, emoji: petAssist.emoji, bonusDamage: actualPetDmg } : null` to return payloads (both `defeated: true` and `false`).
  - In `finishBoss(defeated)`: when `!defeated`, include `petDrops: [], petExp: 0`. When `defeated`, assign `petDrops` by rank (`i === 0` -> `evo_stone:1, abyss_soul:2, beast_fang:3`; `i <= 2` -> `abyss_soul:1, beast_fang:2`; `damage >= 50` -> `beast_fang:2`), call `repo.addItem` for each drop, and grant `petExpGain = 25 + Math.round(snapshot.boss.xpReward * 0.15)` to `repo.getPetById(userId, user.active_pet_id)` via `applyPetXp` + `repo.updatePet`.
- In `src/interactions/router.js` (`handleBoss`): include `\n🐾 ${res.petAssist.emoji} **${res.petAssist.name}** phụ công **+${res.petAssist.bonusDamage} ST**!` when `res.petAssist` is present (both killing blow followUp and non-defeated ephemeral reply).
- In `src/ui/embeds.js` (`buildBossEmbed`): render `p.petDrops` emojis (`PET_ITEM_MAP[d.itemId]?.emoji`) next to each top payout line when `ended && defeated`.

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/boss-scheduler.test.js tests/router.test.js`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/game/boss.js src/interactions/router.js src/ui/embeds.js tests/boss-scheduler.test.js
git commit -m "feat(boss): add active pet assist damage, pet EXP, and material drops"
```

---

### Task 3: Cộng Hưởng Thời Tiết 2 Chiều (Câu Cá ×1.25 & Đấu Trường +20 Nộ / +5% ATK·DEF)

**Files:**
- Modify: `src/game/pet.js:135-158`
- Modify: `src/game/fishing.js:138`
- Modify: `src/game/economy.js:34,66`
- Modify: `src/game/aquarium.js:1-125`
- Modify: `src/game/afk.js:100,185,226`
- Modify: `src/game/arena.js:1-79,249-339`
- Modify: `src/interactions/views.js:105,151`
- Modify: `src/interactions/router.js:193,217,226`
- Modify: `src/interactions/petViews.js:34-47`
- Modify: `src/interactions/petRouter.js:52`
- Modify: `src/commands/slash/pet.js:9-13`
- Modify: `src/commands/prefix/index.js:130`
- Modify: `src/ui/petEmbeds.js:61-78,353-370`
- Test: `tests/pet.test.js`, `tests/arena.test.js`

**Interfaces:**
- Consumes: `getWeatherState(repo, nowMs, guildId)` from `src/game/weather.js`
- Produces:
  - `getActivePetBonuses(repo, userId, weatherId = null)` -> `{ luckBonus, giantBonus, cooldownReductionMs, sellBonus, aquariumBonus, afkSpeedBonusMs, chestBonus, weatherMatched }`
  - `arenaManager.createPvpInvite` / `respondPvpInvite(..., { weatherId = null })` & `startPveMatch(..., { weatherId = null })` -> fighters include `weatherMatched: boolean`, and when `true`: `rage = 40`, `atk = Math.round(stats.atk * 1.05)`, `def = Math.round(stats.def * 1.05)`

- [ ] **Step 1: Write failing tests in `tests/pet.test.js` and `tests/arena.test.js`**

- In `tests/pet.test.js`:
  - `getActivePetBonuses(repo, userId)` (no `weatherId`) returns `weatherMatched: false` and unchanged numeric values.
  - `getActivePetBonuses(repo, userId, species.preferredWeather)` returns `weatherMatched: true`, scales passive bonuses by `1.25` before caps, and never exceeds caps (`luckBonus <= 45`, `giantBonus <= 0.06`, `cooldownReductionMs <= 400`, `sellBonus <= 0.10`, `aquariumBonus <= 0.18`, `afkSpeedBonusMs <= 10_000`, `chestBonus <= 0.25`).
- In `tests/arena.test.js`:
  - `startPveMatch` / `respondPvpInvite` with `weatherId: 'rain'` when `p1` uses `pet_turtle_moss` (`preferredWeather: 'rain'`): `m.p1.weatherMatched === true`, `m.p1.rage === 40`, `m.p1.atk === Math.round(baseStats.atk * 1.05)`, `m.p1.def === Math.round(baseStats.def * 1.05)`, while mismatched opponent stays `weatherMatched: false`, `rage === 20`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `node --test tests/pet.test.js tests/arena.test.js`
Expected: FAIL (`weatherMatched` undefined / `rage === 20`).

- [ ] **Step 3: Implement 2-way weather resonance across Pet, Fishing callers, Arena, and UI**

- `src/game/pet.js`: extend `ZERO_BONUSES` with `weatherMatched: false` and update `getActivePetBonuses(repo, userId, weatherId = null)` to multiply `p.*` (and gear? Spec says "nội tại Câu Cá của Pet" — keep gear flat and scale `p.* * petScale * weatherMult` OR scale total passive before `Math.min` cap; scaling `(p.* * petScale + gearFishingBonuses.*) * weatherMult` or `(p.* * petScale * weatherMult + gearFishingBonuses.*)` — let's match `spec 3.3`: multiply `weatherMult` into each fishing passive before clamping against `Math.min(...)` so Pet + gear stays cohesive and capped).
- Pass `weatherState.weather.id` in:
  - `fishing.js:138`, `economy.js:34,66`, `afk.js:100,185,226` (already compute `weatherState`)
  - `aquarium.js`: add optional `guildId = ''` to `getAquariumSummary`, `addFishToAquarium`, `removeFishFromAquarium`, `claimAquariumCoins`, read `getWeatherState(repo, nowMs, guildId).weather.id`, and forward `guildId` from `views.js` and `router.js`.
  - `petViews.js`: add `guildId = ''` to `buildPetHubView(ctx, userId, username, guildId = '')` (and pass `guildId` from `pet.js`, `prefix/index.js`, `router.js`, `petRouter.js`).
- `src/game/arena.js`: import `getWeatherState` from `./weather.js`; update `buildFighterState(..., weatherId = null)` to compute `weatherMatched = Boolean(weatherId && stats.species.preferredWeather === weatherId)`, apply `Math.round(stats.atk * 1.05)`, `Math.round(stats.def * 1.05)`, `rage: weatherMatched ? 40 : 20`. Resolve `effectiveWeatherId = weatherId ?? getWeatherState(repo, nowMs, invite.guildId || '').weather.id` in `respondPvpInvite` and `startPveMatch`.
- `src/ui/petEmbeds.js`: show `✨ Hợp thời tiết (×1.25 nội tại)` in `buildPetHubEmbed` when `bonuses.weatherMatched` is true, and append ` 🌦️` badge next to `f1`/`f2` stats in `buildArenaBattleEmbed` when `f1.weatherMatched` / `f2.weatherMatched` is true.

- [ ] **Step 4: Run full test suite to verify everything passes**

Run: `npm test`
Expected: All tests pass with 0 failures and 0 skipped.

- [ ] **Step 5: Commit**

```bash
git add src/ tests/
git commit -m "feat: add 2-way weather resonance for fishing passives and arena combat"
```
