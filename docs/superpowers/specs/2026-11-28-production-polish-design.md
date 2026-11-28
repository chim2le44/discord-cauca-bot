# Thiết Kế Hoàn Thiện Bot Câu Cá (`v1.1` Production Polish)

**Ngày lập:** 2026-11-28  
**Mô hình vận hành:** 1–3 server riêng của chủ bot & bạn bè (dùng chung hồ sơ người chơi, cấu hình/sự kiện tách theo server).

## Quyết định kiến trúc (Hướng A — 0 thư viện ngoài)
- Giữ stack `discord.js` v14 + `dotenv` + `node:sqlite` tích hợp sẵn để giữ mức RAM ~45–60 MB và chạy mượt trên cả Windows lẫn VPS/Docker.
- **Bảo mật & Vận hành:**
  - Tự nhận diện chủ bot qua `client.application.fetch()` (cộng tùy chọn `OWNER_IDS` trong `.env`); khóa `/admin thuong` và `/admin backup` chỉ dành cho chủ bot.
  - Khóa tiến trình bằng file PID (`<dbDir>/.cauca.lock`) để chặn chạy trùng 2 bot cùng DB.
  - Chuyển toàn bộ `ephemeral: true` sang `flags: MessageFlags.Ephemeral` để hết cảnh báo deprecated.
  - Thêm Presence, bắt lỗi `ClientEvents.Error` / `unhandledRejection`, và `/admin trang-thai` (uptime, RAM, số server, số người chơi/cá, thời tiết, lần backup cuối).
- **Trải nghiệm người chơi & Bảo trì:**
  - Quà tân thủ: người chơi mới nhận sẵn **200 xu + 5 🪱 Giun Đất** kèm lời chào trên `/fish`.
  - Cửa hàng thông minh: hiển thị `⭐ Đang dùng` / `✅ Đã sở hữu` cho Cần, Dây, Lưỡi.
  - Bảng Bán cá báo trước số con hợp lệ và tổng xu ước tính (kèm hệ số thời tiết/Giờ Vàng).
  - Tự động dọn `user_quests` cũ hơn 30 ngày cùng lịch bảo trì 04:00 sáng.
  - `Dockerfile` chạy bằng user `node` không dùng quyền `root`.
