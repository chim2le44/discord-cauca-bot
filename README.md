# Bot Câu Cá Discord (`cauca-bot`)

Bot câu cá Discord viết bằng **Node.js (ESM)**, sử dụng **`discord.js` v14** và **`node:sqlite`** tích hợp sẵn (không cần cài cơ sở dữ liệu ngoài), giao diện **100% Tiếng Việt** với hoạt ảnh pixel Kafka.

## Tính năng nổi bật

- **6 lệnh Slash (`/`) gọn nhẹ:**
  - `/fish` — Bến câu tối giản: quăng cần, mini-game kéo cá quý, giỏ cá & bán cá nhanh.
  - `/hoso` — Trung tâm chính (hoặc xem hồ sơ người chơi khác): Trang bị, Cửa hàng, Bể cá, Khu vực & Thời tiết, Treo câu AFK, Nhiệm vụ & Điểm danh, Rương & Chế tạo, Bách khoa cá, Danh hiệu, Bảng xếp hạng, Trung tâm Pet.
  - `/afk` — Treo câu tự động tối đa 8 giờ/phiên (bền vững qua SQLite, tự bán cá tràn giỏ, xem sản lượng dự kiến).
  - `/pet` — Trung tâm Pet & Đấu Trường: Quản lý Thủy Thú, cho ăn cá tươi, tiến hóa 1★→3★, trang bị 3 ô, Đi Săn 5 khu vực, Đấu PvE 3 hạng, chế tạo Lưới/Đồ Pet/Mồi săn.
  - `/dau` — Thách đấu Pet 1v1 PvP theo lượt đồng thời (đánh vui hoặc cược tối đa 50,000 xu, phí sàn 5%).
  - `/admin` — Quản trị độc lập theo từng server: khóa kênh câu, chọn kênh sự kiện, gọi Boss, bật Giờ Vàng, xem trạng thái, thưởng/trừ xu, backup SQLite, cấu hình kênh minigame (`kenh-game`), hủy bàn (`huy-ban`) & quản lý Quỹ Hũ Tài Xỉu (`hu-tx`).
- **Lệnh gõ nhanh dấu chấm (`.`):** `.f` (câu), `.afk` (treo máy), `.ban` (bán cá), `.hoso` (hồ sơ trung tâm), `.pet` (trung tâm Pet), `.san` (đi săn), `.dau` (thách đấu 1v1), `.tx` (Tài Xỉu), `.bc` (Bầu Cua), `.sc` (soi cầu Tài Xỉu 20 ván), `.mc` (xem số dư & tiền cược treo), `.hd` / `.help` (xem danh sách lệnh).
- **Hệ thống gameplay liên kết 2 chiều:** 5 khu vực câu, thời tiết xoay vòng & Giờ Vàng theo server, Boss Server co-op, Bể cá sinh xu thụ động 24h, rương kho báu & chế tạo buff/mồi, 15 Thủy Thú 4 hệ khắc chế, trang bị Pet & Đấu Trường ELO, cùng cụm minigame Tài Xỉu (`.tx`, cược Số/Tổng & Quỹ Hũ Bộ Ba) và Bầu Cua (`.bc`) kèm hoạt ảnh GIF/PNG thuần JS.
- **An toàn vận hành:** Giao dịch SQLite nguyên tử (`BEGIN IMMEDIATE`), khóa tiến trình `.cauca.lock` chống chạy trùng, phân quyền Chủ bot (`OWNER_IDS` + chủ ứng dụng Discord) cho lệnh `/admin thuong` & `/admin backup`, tự động sao lưu hằng ngày lúc 04:00 (giờ VN).

## Yêu cầu hệ thống

- **Node.js `>= 22.13.0`** (khuyến nghị `22.16+` hoặc `24`; dùng sẵn `node:sqlite` tích hợp, tự động fallback `VACUUM INTO` nếu thiếu `backup()`).
- Tài khoản Bot Discord đã bật **Message Content Intent** trong Discord Developer Portal (để dùng lệnh dấu chấm `.f`, `.afk`...).

## Cài đặt nhanh

Xem hướng dẫn từng bước cho người mới tại [HUONG-DAN-CAI-DAT.md](./HUONG-DAN-CAI-DAT.md).

```bash
# 1. Cài đặt thư viện
npm install

# 2. Tạo file cấu hình từ mẫu và điền DISCORD_TOKEN
cp .env.example .env

# 3. Chạy bot (tự khởi tạo SQLite và đồng bộ lệnh "/")
npm start
```

> Trên Windows, bạn có thể nháy đúp chuột vào `chay-bot.bat` để tự động tạo `.env`, cài thư viện và khởi động bot.

## Treo bot 24/7 (Wispbyte / VPS / Docker)

- **Wispbyte (GitHub Deploy):**
  1. Tạo server **Node.js**, ở mục **Startup → Docker Image** chọn **Node.js 22** hoặc **Node.js 24**.
  2. Kết nối repo GitHub này nhánh `main` (file khởi động mặc định `index.js` hoặc `src/index.js` đều chạy được).
  3. Tạo file `.env` ở thư mục gốc với `DISCORD_TOKEN=token_cua_ban` rồi bấm **Start**.
  - *(Lưu ý: Nếu log Wispbyte báo `EACCES: permission denied` ở `/home/container`, hãy thử **Reinstall Server** trong Settings hoặc nhắn hỗ trợ Wispbyte chạy `chown` cho container.)*
- **PM2:**
  ```bash
  npm ci --omit=dev
  pm2 start ecosystem.config.cjs
  pm2 save
  ```
- **Docker:**
  ```bash
  docker build -t cauca-bot .
  docker run -d --name cauca-bot --restart unless-stopped --env-file .env -v $(pwd)/data:/app/data cauca-bot
  ```

## Kiểm thử & Bảo mật

- Chạy toàn bộ bộ kiểm thử tích hợp sẵn (`node --test`):
  ```bash
  npm test
  ```
- File `.env` và thư mục `data/` (chứa `cauca.db`, bản sao lưu và `.cauca.lock`) đã được loại trừ khỏi Git qua `.gitignore` — **không bao giờ commit token hoặc dữ liệu người chơi**.
