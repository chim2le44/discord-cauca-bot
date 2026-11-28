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
   - Cuộn xuống mục **Privileged Gateway Intents** → **BẬT (gạt sang xanh)** công tắc **Message Content Intent** → bấm **Save Changes** ở cuối trang. *(Bắt buộc phải bật thì lệnh `.f`, `.afk`, `.ban`, `.tui` mới hoạt động!).*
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

## Phần 2: Điền File `.env` (Chỉ cần đúng Token!)

1. Mở thư mục dự án, sao chép file `.env.example` thành `.env` (hoặc chạy thẳng `chay-bot.bat` ở Phần 3 để bot tự tạo giúp bạn).
   - *Mẹo Windows:* File `.env` hiện biểu tượng Notepad/Sổ tay là **hoàn toàn bình thường**, máy vẫn đọc bình thường!
2. Mở file `.env` bằng Notepad và dán `DISCORD_TOKEN` vào *(các dòng `CLIENT_ID`, `GUILD_ID` có thể bỏ qua hoặc để trống — bot sẽ tự đồng bộ lệnh `/` ngay khi bật)*:
   ```env
   DISCORD_TOKEN=dan_token_bot_vao_day
   DB_PATH=data/cauca.db
   ```

---

## Phần 3: Chạy Thử Trên Máy Tính Windows (1 Click)

1. Nháy đúp chuột vào file **`chay-bot.bat`** trong thư mục dự án.
2. Lần đầu chạy, script sẽ tự cài thư viện, bật bot và **tự đồng bộ toàn bộ lệnh `/`** lên server của bạn.
3. Khi màn hình hiện `🎣 Bot câu cá đã sẵn sàng...` và `✅ Đã tự động đồng bộ...` là thành công! (Dùng `/fish` để câu tay, `/hoso` làm trung tâm quản lý, hoặc `/afk` / `.afk` để treo câu tự động tối đa 8 giờ).

---

## Phần 4: Thiết Lập Ban Đầu Trong Discord

Sau khi bot đã online trong server, Admin hãy gõ các lệnh sau (mỗi server thiết lập riêng biệt, độc lập với nhau):
1. **Khóa kênh câu cá** (tránh trôi tin nhắn kênh chat chung):
   - `/admin kenh-cau` → chọn `Thêm kênh` → chọn `#kênh-câu-cá`.
2. **Chọn kênh thông báo Sự Kiện (Giờ Vàng & Boss Server)**:
   - `/admin kenh-sukien` → chọn `#kênh-sự-kiện` (hoặc chung `#kênh-câu-cá`).
3. **Kiểm tra tình trạng bot bất kỳ lúc nào**:
   - `/admin trang-thai` → xem uptime, RAM, số server, người chơi, thời tiết và ngày sao lưu gần nhất.

> **Bảo mật & Chống chạy trùng:**
> - Hai lệnh nhạy cảm `/admin thuong` và `/admin backup` được tự động khóa chỉ cho **Chủ bot** (tài khoản tạo app trên Discord Developer Portal, hoặc khai báo thêm qua `OWNER_IDS=` trong `.env`).
> - Bot tự tạo khóa tiến trình `data/.cauca.lock` để chặn mở nhầm 2 cửa sổ cùng lúc (tránh lỗi bot trả lời 2 lần).

---

## Phần 5: Đưa Lên Wispbyte / VPS / Host Treo 24/7 (Không Mất Dữ Liệu)

> **Lưu ý quan trọng:** Chọn Wispbyte, VPS hoặc host Node.js **có ổ cứng lưu file** và hỗ trợ **Node.js 22.13 trở lên** *(khuyến nghị Node.js 22.16+ hoặc 24)*. Toàn bộ cá, xu, bể cá của mọi người nằm trong file `data/cauca.db`.

### Cách A: Treo trên Wispbyte (qua GitHub)
1. Tạo máy chủ **Node.js**, vào tab **Startup** chọn Docker Image **Node.js 22** hoặc **Node.js 24** (giữ file chạy mặc định `index.js` hoặc `src/index.js`).
2. Vào tab **GitHub** kết nối repo nhánh `main` và bấm triển khai.
3. Tạo file `.env` trong tab **Files** chỉ cần 1 dòng `DISCORD_TOKEN=token_cua_ban`, tắt bot ở máy Windows rồi bấm **Start**.
   - *Lưu ý:* Nếu gặp lỗi `EACCES: permission denied` tại `/home/container`, hãy thử **Reinstall Server** trong Settings (nhớ giữ lại token `.env`) hoặc nhờ hỗ trợ Wispbyte chạy `chown` cấp lại quyền ghi.

### Cách B: Dùng PM2 trên VPS Linux/Windows
1. Copy toàn bộ thư mục dự án (bao gồm cả thư mục `data/` nếu muốn giữ dữ liệu đã test) và file `.env` lên VPS.
2. Chạy lần lượt:
   ```bash
   npm install --omit=dev
   npm install -g pm2
   pm2 start ecosystem.config.cjs
   pm2 save
   ```

### Cách C: Dùng Docker
```bash
docker build -t cauca-bot .
docker run -d --name cauca-bot --restart unless-stopped --env-file .env -v $(pwd)/data:/app/data cauca-bot
```
*(Bot sẽ tự động đồng bộ lại toàn bộ lệnh `/` ngay khi khởi động).*

---

## Sao Lưu An Toàn
- Bot tự động tạo bản sao lưu mỗi ngày lúc **04:00 sáng (giờ Việt Nam)** vào thư mục `data/backups/` và giữ 7 ngày gần nhất.
- Admin có thể gõ `/admin backup` bất kỳ lúc nào trên Discord để tải ngay bản sao lưu về máy.
