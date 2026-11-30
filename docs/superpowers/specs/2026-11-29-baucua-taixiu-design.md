> **Ghi chú đồng bộ (2026-11-30):** Bản thiết kế dưới đây đã được cập nhật phản ánh đúng thông số đang chạy trong [casino.js](file:///d:/cauca/src/game/casino.js), [casinoRouter.js](file:///d:/cauca/src/interactions/casinoRouter.js), [casinoMedia.js](file:///d:/cauca/src/ui/casinoMedia.js) và [admin.js](file:///d:/cauca/src/commands/slash/admin.js).

# Bản Thiết Kế: Cụm Minigame Tài Xỉu & Bầu Cua (`.tx` / `.bc` / `.sc` / `.mc`)

**Ngày lập:** 2026-11-29  
**Quy mô dự án:** Cụm minigame giải trí độc lập chạy chung 1 bot `cauca`, chung 1 host, dùng chung tiền tệ `users.coins`, có cấu hình kênh riêng từng trò.  
**Đối tượng vận hành:** Giữ nguyên kiến trúc 1 tiến trình `node src/index.js` + `data/cauca.db` (`node:sqlite`), **0 thư viện ngoài mới**, chạy mượt trên Windows, Docker và Wispbyte.

---

## 1. Ý định & Mục tiêu (Intent & Why)

Người chơi trong server muốn có thêm cụm minigame giải trí cộng đồng (**Tài Xỉu `.tx`** và **Bầu Cua `.bc`**) chạy ngay trên **cùng một con bot, cùng một host và dùng chung đồng `xu`** kiếm được từ Câu Cá — nhưng tách bạch về luồng chơi, kênh hoạt động và hệ thống tiến trình Câu Cá.

Thiết kế này giải quyết 4 bài toán cốt lõi:
1. **Chạy chung 1 tiến trình an toàn:** Không chạy 2 bot đụng `.cauca.lock` hay nhân đôi RAM container; mọi thao tác trừ/cộng `users.coins` đi qua `runInTransaction` nguyên tử trên cùng `cauca.db`.
2. **Tách kênh linh hoạt theo từng minigame:** Admin có thể gán kênh riêng cho `tx` và `bc` bằng `/admin kenh-game`, hủy bàn khẩn cấp bằng `/admin huy-ban`, xem/bơm/đặt lại Quỹ Hũ bằng `/admin hu-tx`; nếu chưa đặt kênh riêng thì tự fallback về kênh chung của server.
3. **Bàn chung cả kênh (30 giây đặt cược + ~6.55 giây khui bát GIF):** Mỗi phiên đếm ngược cố định **30 giây** (`ROUND_DURATION_MS = 30_000`), sau đó chuyển sang trạng thái `revealing` (~6.55 giây phát `reveal.gif` 3 góc liên tiếp bằng bộ render thuần JS `casinoMedia.js`) rồi chốt thưởng (`settled`) kèm ảnh PNG / `celebration.gif`.
4. **Bảo toàn xu tuyệt đối khi restart/sự cố:** Tiền cược trừ ngay lúc đặt vào `casino_bets` (SQLite); khi bot khởi động lại (`reconcileOpenRounds`), các bàn `revealing` được chốt thưởng ngay và các bàn `open` quá hạn được hoàn 100% xu tự động.

---

## 2. Ràng buộc & Thông số vận hành thực tế (`src/game/casino.js`)

- **Thời gian:** `ROUND_DURATION_MS = 30_000` (30 giây/ván), `REVEAL_DURATION_MS = 6_550` (khui bát GIF).
- **Giới hạn cược:** `MIN_BET = 100`, `MAX_BET_PER_ROUND = 50_000` xu/người/ván (hỗ trợ `1.000`, `1,5k`, `all`).
- **Tài Xỉu (`tx`):**
  - **Cửa chính (`main`):** `tai` (11–17) / `xiu` (4–10) — ăn **1.90x** (`1.9` lần tổng cược khi không ra Bộ Ba). Mỗi người chỉ được chọn 1 bên Tài hoặc Xỉu.
  - **Cửa phụ (`num` / `sum`):** tối đa `TX_MAX_SIDE_BETS = 3` cửa phụ/người/ván — đoán Số mặt (`1–6`, 1/2/3 mặt ăn x2/x3/x4) hoặc Tổng 3 viên (`4–17`, trả theo bảng `TX_SUM_PAYOUTS` từ x7 đến x61).
  - **Quỹ Hũ Bộ Ba (`tx_jackpot_pool`):** trích `TX_JACKPOT_RATE = 5%` tổng pot mỗi ván vào hũ (trần `TX_JACKPOT_CAP = 500_000`). Khi ra Bộ Ba Đồng Nhất, chia thưởng hũ tỷ lệ theo cược thắng (tối đa `TX_JACKPOT_WIN_CAP_MULT = 15x` tiền cược thắng, cập nhật nguyên tử ngay tại `beginRevealRound`).
- **Bầu Cua (`bc`):** 6 linh vật (`bau`, `cua`, `tom`, `ca`, `ga`, `nai`), tối đa `BC_MAX_CHOICES = 3` linh vật/người/ván; trúng 1/2/3 mặt ăn x2/x3/x4.
- **Tiện ích đi kèm:** `.sc` / `.soicau` (xem 20 ván Tài Xỉu đã chốt gần nhất), `.mc` / `.mycoins` (xem số dư & xu đang treo), và dọn lịch sử `casino_rounds` quá **30 ngày** (`pruneOldCasinoRounds(db, 30)`).
- **Lược đồ & Index:** `casino_rounds` (`id`, `guild_id`, `channel_id`, `message_id`, `game_type`, `status`, `opened_by`, `opened_at`, `closes_at`, `settled_at`, `result_json`, `total_pot`, `jackpot_added`, `jackpot_burst`) và `casino_bets`, với các index `idx_casino_rounds_open_unique`, `idx_casino_rounds_status`, `idx_casino_rounds_guild_game_status`, `idx_casino_rounds_guild_status`, `idx_casino_bets_round`, `idx_casino_bets_user`.
- **Render hình ảnh:** `src/ui/casinoMedia.js` + `src/ui/casinoMediaWorker.js` chạy trong Worker thread với `timeoutMs = 8000` và giới hạn hàng đợi `maxQueue = 3` (tự degrade về text thuần nếu thiếu asset hoặc quá tải).
