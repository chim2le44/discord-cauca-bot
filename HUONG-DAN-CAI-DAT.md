# Hướng Dẫn Cài Đặt & Treo Bot Câu Cá (Dành Cho Người Mới)

Bạn không cần biết lập trình — chỉ cần làm đúng theo từng bước dưới đây là bot chạy ngay trên máy Windows, và khi cần treo 24/7 trên VPS/Host cũng cực kỳ gọn.

---

## Phần 1: Tạo Bot trên Discord (chỉ làm 1 lần, mất ~3 phút)

1. Truy cập **Discord Developer Portal**: https://discord.com/developers/applications
2. Bấm nút **New Application** (góc trên bên phải) → đặt tên (ví dụ `Bot Câu Cá`) → bấm **Create**.
3. Lấy **CLIENT_ID**:
   - Ở mục **General Information**, tìm dòng **Application ID** → bấm **Copy**. Đây chính là `CLIENT_ID`.
4. Lấy **DISCORD_TOKEN** & Bật quyền đọc lệnh `.f`:
   - Chuyển sang tab **Bot** ở menu bên trái.
   - Bấm **Reset Token** → xác nhận → bấm **Copy** để lưu lại `DISCORD_TOKEN` *(giữ bí mật tuyệt đối, không gửi cho ai)*.
   - Cuộn xuống mục **Privileged Gateway Intents** → **BẬT (gạt sang xanh)** công tắc **Message Content Intent** → bấm **Save Changes** ở cuối trang. *(Bắt buộc phải bật thì lệnh `.f`, `.ban`, `.tui` mới hoạt động!).*
5. Mời Bot vào Server của bạn:
   - Chuyển sang tab **OAuth2** → **URL Generator**.
   - Ở khung **Scopes**, tick chọn cả 2 ô: `bot` và `applications.commands`.
   - Ở khung **Bot Permissions**, tick các quyền:
     - `View Channels`
     - `Send Messages`
     - `Embed Links`
     - `Attach Files`
     - `Manage Messages` *(để tự xóa thông báo nhắc nhầm kênh sau 5 giây)*
     - `Read Message History`
   - Cuộn xuống cuối trang, bấm **Copy** đường link rồi dán lên trình duyệt để mời bot vào server của bạn.

---

## Phần 2: Lấy ID Server & Điền File `.env`

1. Mở ứng dụng Discord → vào **Cài đặt người dùng (biểu tượng bánh răng)** → **Nâng cao (Advanced)** → bật **Chế độ nhà phát triển (Developer Mode)**.
2. Ra ngoài, chuột phải vào **biểu tượng Server của bạn** → chọn **Sao chép ID máy chủ (Copy Server ID)**. Đây là `GUILD_ID`.
3. Mở thư mục `d:\cauca`, sao chép file `.env.example` thành `.env` (hoặc chạy thẳng `chay-bot.bat` ở Phần 3 để bot tự tạo giúp bạn).
4. Mở file `.env` bằng Notepad và điền đủ 3 dòng:
   ```env
   DISCORD_TOKEN=dan_token_bot_vao_day
   CLIENT_ID=dan_application_id_vao_day
   GUILD_ID=dan_server_id_vao_day
   DB_PATH=data/cauca.db
   ```

---

## Phần 3: Chạy Thử Trên Máy Tính Windows (1 Click)

1. Nháy đúp chuột vào file **`chay-bot.bat`** trong thư mục `d:\cauca`.
2. Lần đầu chạy, script sẽ tự cài thư viện, đăng ký toàn bộ lệnh `/` lên server của bạn và bật bot.
3. Khi màn hình hiện `🎣 Bot câu cá đã sẵn sàng...` là thành công!

---

## Phần 4: Thiết Lập Ban Đầu Trong Discord

Sau khi bot đã online trong server, Admin hãy gõ 2 lệnh sau:
1. **Khóa kênh câu cá** (tránh trôi tin nhắn kênh chat chung):
   - `/admin kenh-cau` → chọn `Thêm kênh` → chọn `#kênh-câu-cá`.
2. **Chọn kênh thông báo Sự Kiện (Giờ Vàng & Boss Server)**:
   - `/admin kenh-sukien` → chọn `#kênh-sự-kiện` (hoặc chung `#kênh-câu-cá`).

---

## Phần 5: Đưa Lên VPS / Host Treo 24/7 (Không Mất Dữ Liệu)

> **Lưu ý quan trọng:** Chọn VPS hoặc host Node.js **có ổ cứng lưu file** và hỗ trợ **Node.js 22.13 trở lên**. Toàn bộ cá, xu, bể cá của mọi người nằm trong file `data/cauca.db`.

### Cách A: Dùng PM2 trên VPS Linux/Windows
1. Copy toàn bộ thư mục dự án (bao gồm cả thư mục `data/` nếu muốn giữ dữ liệu đã test) và file `.env` lên VPS.
2. Chạy lần lượt:
   ```bash
   npm install --omit=dev
   npm run deploy
   npm install -g pm2
   pm2 start ecosystem.config.cjs
   pm2 save
   ```

### Cách B: Dùng Docker
```bash
docker build -t cauca-bot .
docker run -d --name cauca-bot --restart unless-stopped --env-file .env -v $(pwd)/data:/app/data cauca-bot
```
*(Nhớ chạy `npm run deploy` 1 lần trước hoặc sau khi cập nhật lệnh `/` mới).*

---

## Sao Lưu An Toàn
- Bot tự động tạo bản sao lưu mỗi ngày lúc **04:00 sáng (giờ Việt Nam)** vào thư mục `data/backups/` và giữ 7 ngày gần nhất.
- Admin có thể gõ `/admin backup` bất kỳ lúc nào trên Discord để tải ngay bản sao lưu về máy.
