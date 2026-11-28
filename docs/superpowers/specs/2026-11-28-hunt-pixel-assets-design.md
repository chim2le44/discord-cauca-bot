# Bản Thiết Kế Ngắn: Bộ 20 Ảnh & GIF Pixel Cơ Chế Đi Săn Thủy Thú (`cauca-bot`)

**Ngày lập:** 2026-11-28  
**Phạm vi:** Tạo 20 asset pixel art (`5` GIF hành động Đi Săn + `15` PNG chân dung Thủy Thú) và tích hợp vào `src/ui/assets.js`  
**Mục tiêu vận hành:** Giữ nguyên kiến trúc nhẹ cho Wispbyte Free (0 dependency mới trong `package.json`, dung lượng nhẹ, tương thích cả jsDelivr CDN lẫn `attachment://` local).

---

## 1. Ý định & Mục tiêu (Intent & Why)
Mở rộng bộ đồ họa **Kafka chibi pixel art** hiện có (`assets/kafka_*.gif`) sang cơ chế **Đi Săn Thủy Thú** (và tái sử dụng chân dung thú cho Trung tâm `/pet` & Đấu Trường 1v1 `/dau`):
- **5 GIF hành động Đi Săn (`640×360`, lưới gốc `320×180 × 2` khớp `kafka_idle.png`, 8–12 frame, `<= 350 KB`/file):**
  1. `kafka_hunt_prep.gif` — Màn hình chuẩn bị săn: Kafka đứng trên bến gỗ cầm lưới tơ tím cuộn tròn bên xô cá mồi, mặt biển gợn sóng chờ bóng thú.
  2. `kafka_hunt_encounter.gif` — Mini-game thu phục 3 nhịp: Dấu `!` cam nhấp nháy, bóng Thủy Thú có sừng lao lên từ bọt sóng trắng, Kafka tung dây tơ tím thu phục.
  3. `kafka_hunt_catch.gif` — Bắt thành công (`rare` / `epic`): Kafka nháy mắt vui kéo lưới tơ tím chứa sinh vật biển phát sáng lấp lánh.
  4. `kafka_hunt_rare.gif` — Bắt thành công (`legendary` / `mythic`): Bùng nổ mạng nhện tím neon, tia sét và hào quang vàng rực cùng bóng Thủy Long huyền thoại.
  5. `kafka_hunt_escape.gif` — Thú chạy thoát: Kafka bối rối giữ lưới tơ rách rũ xuống nước, đuôi thú quẫy bọt lặn mất.
- **15 PNG chân dung Thủy Thú (`256×256`, pixel art sắc nét, nền màu & hào quang theo 4 hệ, `<= 150 KB`/file):**
  - `💧 Thủy` (`water`): `pet_turtle_moss.png`, `pet_croc_mud.png`, `pet_dolphin_tide.png`, `pet_unicorn_sea.png`, `pet_dragon_tide.png`
  - `🔥 Hỏa` (`fire`): `pet_crab_ember.png`, `pet_fox_river.png`, `pet_mantis_flame.png`, `pet_phoenix_coral.png`
  - `⚡ Lôi` (`thunder`): `pet_eel_spark.png`, `pet_catfish_storm.png`, `pet_seahorse_volt.png`, `pet_eel_abyss.png`
  - `🌑 U Ám` (`shadow`): `pet_octopus_shade.png`, `pet_kraken_abyss.png`

---

## 2. Không làm & Anti-goals
- **Không** thêm npm dependency vào `package.json` (bot runtime chỉ dùng `discord.js` và `dotenv`).
- **Không** đặt ảnh vào thư mục con trong `assets/` vì `AttachmentBuilder` dùng tên phẳng `attachment://${name}` trong `src/ui/assets.js`.
- **Không** giữ script tạo/chuyển đổi asset hoặc ảnh tạm trong thư mục dự án `d:\cauca\`.
- **Không** viết code tính năng `/pet`, `/dau`, `.san` trong đợt này.

---

## 3. Các phương án kỹ thuật (Approaches)

| Phương án | Cách thực hiện | Đánh đổi | Quyết định |
|---|---|---|---|
| **Phương án A (Đã chọn)** | 15 PNG Thủy Thú tạo bằng `image-generator` theo từng nhóm hệ rồi chuẩn hóa lưới pixel `256×256` bằng script; 5 GIF Đi Săn dựng trực tiếp trên baseplate giải mã từ `assets/kafka_idle.png` (`320×180 × 2`) + vẽ lớp pixel động và đóng gói GIF89a bằng Node.js thuần. | 5 GIF khớp 100% từng pixel với bộ câu cá cũ (không rung khung/lệch mặt Kafka, dung lượng nhẹ ~90–200 KB), còn 15 Thủy Thú vẫn có độ chi tiết cao từ AI. | **Đã chọn** |
| **Phương án B** | Dùng `image-generator` tạo sprite sheet cho cả 5 GIF rồi cắt ghép. | Dễ rung khung, sai lệch gương mặt Kafka chibi giữa các frame và tốn nhiều lượt thử lại. | Loại |
| **Phương án C** | Vẽ toàn bộ 20 file bằng code Node.js. | Nhẹ nhưng 15 loài Thủy Thú phức tạp (Phượng Hoàng, Kỳ Lân, Kraken, Thủy Long) kém sống động hơn AI. | Loại |

---

## 4. Tích hợp & Kiểm chứng
- Cập nhật `src/ui/assets.js`: bổ sung 5 khóa săn thú vào `ASSET_NAMES`, thêm `PET_ASSET_NAMES` (15 loài), `getPetAssetName(speciesId)` và `getHuntResultGifName(outcome)`.
- Cập nhật `docs/superpowers/specs/2026-11-28-pet-arena-design.md` và `docs/superpowers/plans/2026-11-28-pet-arena.md` để trỏ đúng các asset mới.
- Mở rộng `tests/ui-guards.test.js` kiểm tra đủ 25 asset tồn tại cục bộ, đúng định dạng PNG/GIF89a, đúng kích thước (`640×360` và `256×256`), dưới ngưỡng dung lượng và chạy `npm test` xanh hoàn toàn.
- Lưu ý triển khai: URL jsDelivr CDN chỉ phục vụ 20 file mới sau khi push lên nhánh `main` của GitHub; khi chạy thử local trước khi push cần đặt `ASSET_BASE_URL=local` trong `.env`.
