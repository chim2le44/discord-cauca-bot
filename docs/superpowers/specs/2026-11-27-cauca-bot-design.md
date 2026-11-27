# Bản Thiết Kế: Bot Câu Cá Discord (`cauca`)

**Ngày lập:** 2026-11-27  
**Quy mô dự án:** Dự án hoàn chỉnh (1 server chính, 100% Tiếng Việt)  
**Đối tượng vận hành:** Người mới bắt đầu (không chuyên lập trình) — cần dễ cài thử trên Windows và dễ chuyển lên VPS/host treo 24/7.

---

## 1. Ý định & Mục tiêu (Intent & Why)

Xây dựng một con bot câu cá Discord bằng Node.js phục vụ **1 server chính** (bạn bè / cộng đồng nhỏ–vừa), giao diện **100% Tiếng Việt**, cân bằng giữa:
- **Đầy đủ tính năng cuốn hút lâu dài** (6 hệ thống tương tác chặt chẽ: Lõi câu cá, Khu vực & Thời tiết, Nhiệm vụ & Điểm danh, Giờ Vàng & Boss hợp lực, Bể cá sinh xu thụ động, Rương & Chế tạo).
- **Nhẹ vừa phải & dễ vận hành**: chỉ dùng thư viện tối thiểu, không cần cài phần mềm database hay công cụ biên dịch nặng, chạy ổn định ở mức ~45–60MB RAM và có thể chuyển nguyên thư mục sang VPS/host 24/7 không mất dữ liệu.

---

## 2. Mục tiêu, Không làm & Anti-goals

### Mục tiêu (Goals)
1. **Điều khiển linh hoạt**: Hỗ trợ lệnh `/` (lệnh ít dùng + `/fish` mở bảng nút bấm liên tục) kết hợp lệnh dấu chấm `.` (gõ nhanh cho lệnh dùng thường xuyên như `.f`, `.ban`, `.tui`).
2. **Nhịp câu mượt + có điểm nhấn**: Cá Thường/Khá/Hiếm kéo lên ngay sau 1 thao tác (hồi chiêu ngắn, không khóa thể lực); cá quý (`Sử Thi`, `Huyền Thoại`, `Thần Thoại`) kích hoạt mini-game bấm nút 10–12 giây đầy kịch tính.
3. **Đủ 6 trụ cột gameplay** với cân bằng kinh tế bền vững (không tặng/giao dịch giữa người chơi để chống cày nick phụ).
4. **Quản trị gọn gàng**: Admin khóa kênh câu chống spam, chỉ định kênh thông báo sự kiện, gọi Boss / bật Giờ Vàng thủ công, thưởng/trừ xu sự kiện, tải file sao lưu DB trực tiếp trên Discord.
5. **Thân thiện với người mới**: Có file hướng dẫn từng bước bằng Tiếng Việt (`HUONG-DAN-CAI-DAT.md`), file chạy 1 click trên Windows (`chay-bot.bat`), và cấu hình triển khai VPS (`Dockerfile`, `ecosystem.config.cjs`).

### Không làm (Non-goals)
- Không có tính năng tặng xu, trao đổi cá, hay sàn đấu giá giữa người chơi.
- Không vẽ ảnh đồ họa (Canvas/Sharp) — chỉ dùng Embed, Emoji, thanh tiến trình ký tự, Button và Select Menu.
- Không hỗ trợ đa ngôn ngữ (chỉ Tiếng Việt) và không tối ưu sharding cho hàng nghìn server.
- Không có thanh Thể lực hằng ngày hay cơ chế hỏng/sửa độ bền cần câu.

### Anti-goals (Tuyệt đối tránh)
- **Mất dữ liệu** khi tắt máy đột ngột hoặc khởi động lại VPS.
- **Lỗi nhân đôi tài sản (dupe / race condition)**: bấm nút liên tục gây câu chồng, bán trùng 1 con cá, mở trùng 1 rương, hoặc nhận thưởng điểm danh/bể cá 2 lần.
- **Lỡ bán mất cá quý**: cá đã `🔒 Khóa` hoặc đang ở trong `🐠 Bể cá` không bao giờ bị bán bởi bất kỳ lệnh bán nhanh nào.
- **Spam sai kênh**: khi Admin đã cấu hình kênh câu, bot không xả tin nhắn câu cá ở kênh chat chung.
- **Khó cài trên Windows**: không phụ thuộc C++ build tools (`node-gyp`) hay dịch vụ database bên thứ ba.

---

## 3. Ràng buộc kỹ thuật toàn cục (Global Constraints)

- **Runtime:** Node.js `>= 22.13.0` (máy hiện tại: `v26.13.1`), dùng ES Modules (`"type": "module"`).
- **Dependencies sản xuất:** Chỉ dùng `discord.js` (`^14.x`) và `dotenv` (`^16.x`). Không dùng ORM hay thư viện native C++.
- **Cơ sở dữ liệu:** `node:sqlite` (`DatabaseSync` + `backup`) tích hợp sẵn trong Node.js. Lưu tại `data/cauca.db` với `PRAGMA journal_mode = WAL`, `PRAGMA foreign_keys = ON`, `PRAGMA busy_timeout = 5000`.
- **Múi giờ chuẩn:** `Asia/Ho_Chi_Minh` (`UTC+7`) cho điểm danh hằng ngày và làm mới nhiệm vụ lúc `00:00`.
- **Discord Gateway Intents:** `Guilds`, `GuildMessages`, `MessageContent`.
- **Kiểm thử:** Dùng test runner tích hợp sẵn `node --test` (không cần cài Jest/Vitest).
- **Giới hạn bộ nhớ:** Không cache toàn bộ bảng người chơi trong RAM; mọi phiên tạm (mini-game, cooldown, boss) phải tự dọn dẹp sau khi kết thúc hoặc hết hạn.

---

## 4. Các hướng tiếp cận đã cân nhắc (Approaches)

| Hướng tiếp cận | Kiến trúc chính | Đánh đổi | Quyết định |
|---|---|---|---|
| **Cách 1 (Đã chọn)** | `discord.js` v14 + `node:sqlite` tích hợp sẵn, làm trọn bộ 6 hệ thống theo kiến trúc module, kèm `chay-bot.bat` + `Dockerfile` + PM2 | Siêu nhẹ (~45–60MB RAM), 0 tài khoản ngoài, không lỗi cài đặt Windows; yêu cầu VPS/host 24/7 hỗ trợ Node 22.13+ có ổ cứng lưu file | **Được người dùng chọn** |
| **Cách 2** | `discord.js` v14 + `@libsql/client` (SQLite local khi test, Turso Cloud khi deploy host miễn phí) | Chạy được cả trên host miễn phí không giữ ổ đĩa (Render/Koyeb), nhưng người mới phải đăng ký thêm tài khoản Turso và chịu độ trễ mạng 50–150ms | Loại — người dùng ưu tiên đơn giản và hướng tới VPS/host ổn định |
| **Cách 3** | Giống Cách 1 nhưng chia 2 đợt (Lõi trước → Mở rộng Boss/Bể cá/Rương sau) | Đợt 1 ra sớm hơn nhưng tốn 2 lần cập nhật | Loại — người dùng muốn trọn bộ 6 hệ thống trong 1 lần |

---

## 5. Thiết kế chi tiết hệ thống

### 5.1. Hệ thống lệnh (`/` và `.`) & Bảng điều khiển `/fish`

#### A. Lệnh dấu chấm `.` (tần suất cao, không phân biệt hoa/thường)
| Lệnh chính | Bí danh (Alias) | Chức năng |
|---|---|---|
| `.f` | `.cau` | Quăng cần câu cá ngay (hoặc bắt đầu mini-game nếu gặp cá quý) |
| `.ban` | `.sell` | Không tham số: mở bảng nút bán nhanh. `.ban all`: bán hết cá chưa khóa & ngoài bể. `.ban <thuong\|kha\|hiem\|suthi\|huyenthoai\|thanthoai>`: bán theo độ hiếm |
| `.tui` | `.inv` | Xem túi cá (phân trang 10 con/trang), kèm nút chọn khóa/mở khóa cá |
| `.shop` | `.cuahang` | Mở cửa hàng với menu chọn danh mục: Cần câu, Dây câu, Lưỡi câu, Mồi câu, Nâng cấp (Túi đồ & Bể cá) |
| `.daily` | `.diemdanh` | Nhận thưởng điểm danh hằng ngày theo chuỗi ngày |
| `.nv` | `.nhiemvu` | Xem tiến độ 3 nhiệm vụ ngày & nút `[🎁 Nhận thưởng]` |
| `.beca` | `.aq` | Xem Bể cá, thả/rút cá bằng menu chọn, nút `[💰 Thu hoạch xu]` |
| `.ruong` | `.chest` | Xem số lượng Rương Gỗ/Bạc/Vàng & bấm nút mở rương |
| `.chetao` | `.craft` | Xem 5 công thức chế tạo & bấm nút chế tạo từ nguyên liệu |
| `.khu` | `.zone` | Chuyển khu vực đã mở hoặc mở khóa khu vực mới |
| `.hoso` | `.profile` | Xem hồ sơ (cấp, xu, danh hiệu, thống kê, bể cá nổi bật) |
| `.top` | `.bxh` | Xem bảng xếp hạng 4 tab chuyển bằng nút: Xu / Cấp độ / Tổng cá / Cá nặng nhất |
| `.tu` | `.dex`, `.bachkhoa` | Xem Bách khoa cá theo khu vực & tỉ lệ hoàn thành |
| `.help` | `.hd` | Hướng dẫn nhanh các lệnh hay dùng |

- **Chống nhiễu chat thường:** Tin nhắn bắt đầu bằng `.` nhưng tên lệnh không thuộc danh sách trên (ví dụ `...`, `.`, `.haha`) bị **bỏ qua hoàn toàn trong im lặng**.

#### B. Lệnh `/` (Slash Commands — đăng ký theo `GUILD_ID` để cập nhật tức thì)
- `/fish`: Mở **Bảng Câu Cá Tương Tác** của người gọi.
- `/trangbi`: Mở menu thả xuống để đổi nhanh Cần câu, Dây câu, Lưỡi câu, và Mồi câu đang sở hữu.
- `/danhhieu`: Xem các danh hiệu đã mở khóa và chọn danh hiệu gắn lên hồ sơ.
- `/thoitiet`: Xem thời tiết hiện tại, hiệu ứng đang áp dụng, và đếm ngược lần đổi tiếp theo.
- `/hoso [nguoi_choi]`: Xem hồ sơ bản thân hoặc thành viên khác.
- `/bachkhoa [khu_vuc]`: Xem Bách khoa cá chi tiết theo từng khu vực.
- `/admin`: Nhóm lệnh con (yêu cầu quyền Discord `ManageGuild` hoặc `Administrator` — dùng `setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)` kèm kiểm tra runtime):
  - `/admin kenh-cau <them|xoa|danhsach|xoa-het> [kenh]`
  - `/admin kenh-sukien <kenh>`
  - `/admin goi-boss [loai]`
  - `/admin gio-vang [phut]` (mặc định 20 phút, giới hạn 5–120 phút)
  - `/admin thuong <nguoi_choi> <so_xu> [ly_do]` (cộng/trừ xu cho 1 người chơi; nếu trừ vượt quá số dư thì kẹp về `0`, luôn ghi `admin_logs`)
  - `/admin backup` (tạo bản sao lưu bằng `node:sqlite` `backup()` và gửi file `.db` dạng ephemeral attachment cho Admin).

#### C. Quy tắc giới hạn kênh & Quyền sở hữu nút bấm
- **Giới hạn kênh câu:** Khi mới chạy lần đầu (`allowed_channels` rỗng), bot hoạt động ở mọi kênh để test nhanh. Khi Admin đã thêm ít nhất 1 kênh qua `/admin kenh-cau them`, mọi lệnh chơi (cả `.` và `/` trừ `/admin`) ngoài kênh hợp lệ đều bị chặn:
  - Slash command: trả lời ephemeral hướng dẫn vào đúng kênh được phép.
  - Prefix command (`.`): gửi 1 tin nhắn nhắc nhở ngắn rồi tự xóa sau **5 giây**, có chống spam (tối đa 1 thông báo nhắc / 10 giây / mỗi kênh).
- **Quyền sở hữu nút bấm:** Mọi nút/menu tương tác trên bảng cá nhân đều mã hóa `ownerId` trong `customId` và kiểm tra `interaction.user.id === ownerId`. Nếu người khác bấm vào, bot trả lời ephemeral: *"Đây là bảng của người khác — bạn hãy gõ `/fish` hoặc `.f` để chơi nhé!"* (Riêng nút `[⚔️ Hợp Lực Kéo!]` của Boss Server cho phép mọi thành viên trong server cùng bấm).

#### D. Phác thảo giao diện `/fish`
```text
┌────────────────────────────────────────────────────────┐
│ 🎣 BẢNG CÂU CÁ — Minh                                  │
│ 📍 Khu vực: Sông Lớn  •  🌧️ Mưa Rào (+20 May Mắn)      │
│ ✨ Sự kiện: Giờ Vàng x2 May Mắn (còn 14 phút)           │
│ 🪵 Cần: Cần Carbon (Lv.3)  •  🪱 Mồi: Tôm Tươi (x12)   │
│ 🧵 Phụ kiện: Dây Dù Bền • Lưỡi Thép Sắc                │
│ 💰 4,250 xu  •  ⭐ Cấp 7 (340/500 XP)  •  🎒 42/150    │
└────────────────────────────────────────────────────────┘
[ 🎣 Quăng cần ] [ 💰 Bán nhanh ] [ 🎒 Túi đồ ] [ 🗺️ Đổi khu ]
[ 🐠 Bể cá ]     [ 📦 Rương (2) ] [ 📜 Nhiệm vụ ] [ 🏪 Cửa hàng ]
```

---

### 5.2. Cơ chế Câu Cá, Độ Hiếm & Mini-game Kéo Cá

#### A. Nhịp chơi & Cooldown
- Cooldown gốc: **4.0 giây** sau mỗi lượt câu hoàn tất.
- Giảm cooldown theo Cần câu: từ `0.0s` (Cần Tre) đến `-1.8s` (Cần Hải Thần).
- Buff `Lọ Tăng Tốc`: giảm thêm `1.0s`.
- Sàn tối thiểu: **1.5 giây**.
- Chống bấm đúp: mỗi `userId` có khóa `castingLock` trong bộ nhớ trong lúc đang xử lý lượt câu hoặc đang chơi mini-game kéo cá.

#### B. 6 Bậc Độ Hiếm & Công thức `totalLuck`
| Mã | Tên hiển thị | Biểu tượng | Màu Embed | Trọng số nền | Mini-game |
|---|---|---|---|---|---|
| `common` | Thường | ⚪ | `#95A5A6` | 55.0 | Không (lên ngay) |
| `uncommon` | Khá | 🟢 | `#2ECC71` | 25.0 | Không (lên ngay) |
| `rare` | Hiếm | 🔵 | `#3498DB` | 12.0 | Không (lên ngay) |
| `epic` | Sử Thi | 🟣 | `#9B59B6` | 5.5 | Có (3 nhịp) |
| `legendary` | Huyền Thoại | 🟡 | `#F1C40F` | 2.0 | Có (4 nhịp) |
| `mythic` | Thần Thoại | 🔴 | `#E74C3C` | 0.5 | Có (5 nhịp) |

- **Công thức May Mắn (`totalLuck`)**:
  - `baseLuck = rod.luck + bait.luck + weather.rarityBonus + (hasLuckCharm ? 30 : 0)`
  - `totalLuck = isGoldenHour ? Math.max(baseLuck * 2, baseLuck + 50) : baseLuck`
  - `eff = Math.min(totalLuck / 100, 4.0)` (giảm dần độ dốc, chặn trần tại 400 luck)
- **Công thức điều chỉnh trọng số 6 độ hiếm**:
  - `common = Math.max(18, 55 / (1 + eff * 0.45))`
  - `uncommon = 25`
  - `rare = 12 * (1 + eff * 0.45)`
  - `epic = 5.5 * (1 + eff * 0.75)`
  - `legendary = 2.0 * (1 + eff * 1.15)`
  - `mythic = 0.5 * (1 + eff * 1.50)`
  - Chuẩn hóa tổng 6 trọng số về 100% để quay ngẫu nhiên. Nếu khu vực hoặc điều kiện hiện tại không có loài nào thuộc bậc đã quay, hạ bậc gần nhất có loài hợp lệ.
- **Cân nặng & Giá bán**:
  - Mỗi loài cá định nghĩa `[minKg, maxKg]` và `basePrice`.
  - Hệ số cân nặng `r = Math.min(1, Math.max(0, Math.pow(Math.random(), 1.35) + weightBonus))` (với `weightBonus` từ Dây/Lưỡi/Mồi/Trăng Máu).
  - `weight = round2(minKg + r * (maxKg - minKg))`.
  - Cá đạt `r >= 0.90` được gắn cờ `isGiant = true` (`👑 Khổng Lồ`), giá bán `+35%`.
  - `price = Math.max(1, Math.round(basePrice * (0.7 + 0.6 * r) * (isGiant ? 1.35 : 1)))`. (Khi bán, nhân thêm bonus giá từ Thời tiết Nắng `+10%` và Giờ Vàng `+25%`, lấy tổng cộng dồn `1 + sunnyBonus + goldenHourBonus`).

#### C. Mini-game kéo cá quý (`Sử Thi`, `Huyền Thoại`, `Thần Thoại`)
- Hiển thị rõ nút cần bấm khớp biểu tượng hướng (`⬅️ Kéo Trái`, `⬆️ Giữ Cần`, `➡️ Kéo Phải`).
- Thông số mặc định:
  - `Sử Thi`: cần **3 nhịp đúng**, giới hạn tổng **10 giây**, tối đa **1 lần bấm nhầm** (lần nhầm thứ 2 đứt dây).
  - `Huyền Thoại`: cần **4 nhịp đúng**, giới hạn tổng **11 giây**, tối đa **1 lần bấm nhầm**.
  - `Thần Thoại`: cần **5 nhịp đúng**, giới hạn tổng **12 giây**, tối đa **1 lần bấm nhầm**.
  - Phụ kiện **Dây Câu** cộng thêm `+1s` đến `+3s` thời gian; **Lưỡi Câu** bậc cao cho phép thêm `+1` lần bấm nhầm.
- Kết quả:
  - Thắng: Nhận cá vào túi + `+20%` XP bonus.
  - Thua (hết giờ hoặc vượt số lần sai): Cá tuột mất, người chơi nhận `25%` XP an ủi và `1` `Gỗ Trôi Cổ` (`driftwood`).
- Mồi được trừ `1` ngay khi quăng cần; nếu hết mồi đang trang bị, tự chuyển về `bait_basic` (`Mồi Cám Cơ Bản`, miễn phí vô hạn).

---

### 5.3. Khu vực câu (5 Khu vực) & Thời tiết động (4 Trạng thái)

#### A. 5 Khu vực câu
| STT | Mã | Tên Khu Vực | Điều kiện mở | Số loài cá | Ghi chú |
|---|---|---|---|---|---|
| 1 | `ao_lang` | 🌿 Ao Làng | Mở sẵn (Cấp 1, 0 xu) | 11 loài | Thân thiện cho người mới |
| 2 | `song_lon` | 🏞️ Sông Lớn | Cấp 4 & 1,500 xu | 11 loài | Cá nước ngọt cỡ lớn |
| 3 | `bo_bien` | 🏖️ Bờ Biển | Cấp 9 & 6,000 xu | 11 loài | Hải sản & cá biển khơi |
| 4 | `ran_san_ho` | 🪸 Rạn San Hô | Cấp 15 & 18,000 xu | 11 loài | Cá đẹp giá cao, hợp thả bể cá |
| 5 | `vuc_sau` | 🌑 Vực Sâu | Cấp 22 & 45,000 xu | 11 loài | Cá cổ đại & Thần Thoại giá trị nhất |

- **Công thức lên cấp (XP)**: `xpToNextLevel(level) = Math.round(100 * Math.pow(level, 1.45))`. Lên cấp thưởng `level * 100` xu và thông báo trong kết quả câu.

#### B. 4 Trạng thái Thời tiết (tự xoay vòng mỗi 45 phút)
| Mã | Hiển thị | Xác suất xoay | Hiệu ứng |
|---|---|---|---|
| `sunny` | ☀️ Nắng Đẹp | 38% | +10% giá bán cá |
| `rain` | 🌧️ Mưa Rào | 32% | +20 May Mắn, +15% XP |
| `storm` | ⛈️ Bão Tố | 18% | +35 May Mắn, +50% tỉ lệ vớt Rương Kho Báu |
| `blood_moon` | 🩸 Đêm Trăng Máu | 12% | +60 May Mắn, +20% trọng lượng cá, mở khóa nhóm cá Trăng Máu hiếm |

- Trạng thái thời tiết hiện tại và mốc `weather_next_change_at` được lưu trong bảng `server_state`; khi khởi động lại bot phải khôi phục trạng thái đang lưu (nếu đã quá hạn đổi mới xoay sang trạng thái kế tiếp).

---

### 5.4. Trang bị, Cửa hàng, Túi đồ & Bách khoa

- **Cần câu (6 cấp)**: `rod_bamboo` Cần Tre (0 xu, miễn phí), `rod_fiberglass` Cần Sợi Thủy Tinh, `rod_carbon` Cần Carbon, `rod_titan` Cần Titan, `rod_coral` Cần San Hô, `rod_poseidon` Cần Hải Thần.
- **Dây câu (4 cấp)**: `line_basic` Dây Cước Thường (mặc định), `line_braid` Dây Dù Bền, `line_fluoro` Dây Fluorocarbon, `line_silk` Dây Lụa Hải Thần.
- **Lưỡi câu (4 cấp)**: `hook_iron` Lưỡi Sắt Thường (mặc định), `hook_steel` Lưỡi Thép Sắc, `hook_barb` Lưỡi Ngạnh Kép, `hook_gold` Lưỡi Hoàng Kim.
- **Mồi câu cửa hàng (4 loại)**: `bait_worm` Giun Đất, `bait_shrimp` Tôm Tươi, `bait_squid` Mực Cắt, `bait_glow` Mồi Phát Quang + `bait_basic` Mồi Cám Cơ Bản (miễn phí vô hạn) + 2 Mồi Chế Tạo (`bait_pearl`, `bait_mythic`).
- **Nâng cấp tài khoản**:
  - Túi đồ: mặc định `150` cá, mua nâng cấp từng bậc `+50` lên tối đa `500`. Khi túi đầy, lệnh câu báo rõ và hiện nút bán nhanh cá Thường/Khá.
  - Bể cá: mặc định `3` ô, nâng cấp từng ô lên tối đa `10` ô.
- **Quy tắc an toàn Túi đồ**:
  - Cá `Huyền Thoại` và `Thần Thoại` tự động `locked = 1` ngay khi bắt được.
  - Mọi lệnh `.ban` lọc `WHERE user_id = ? AND locked = 0 AND in_aquarium = 0` trong 1 SQLite transaction (xóa các dòng hợp lệ trước, cộng đúng tổng xu của các dòng bị xóa → chống dupe xu).
- **Bách khoa cá (`/bachkhoa` / `.dex`)**: Lưu vĩnh viễn từng loài đã câu, số lượng, kỷ lục cân nặng cá nhân và kỷ lục server.

---

### 5.5. Nhiệm vụ ngày, Điểm danh chuỗi & Danh hiệu

- **Điểm danh (`.daily`)**: Theo ngày lịch `YYYY-MM-DD` múi giờ `Asia/Ho_Chi_Minh`. Chu kỳ quà 7 ngày (hôm qua → `streak + 1`, bỏ lỡ → `streak = 1`, cùng ngày → báo thời gian tới 00:00 VN).
- **Nhiệm vụ ngày (`.nv`)**: Sinh cố định 3 nhiệm vụ không trùng loại mỗi ngày (số lượng câu / độ hiếm hoặc khu vực / kinh tế hoặc tính năng). Claim dùng transaction `UPDATE user_quests SET claimed = 1 WHERE id = ? AND user_id = ? AND claimed = 0 AND progress >= target`.
- **Thành tựu & Danh hiệu (`/danhhieu`)**: Tối thiểu 12 danh hiệu **chỉ trang trí** trên hồ sơ & bảng xếp hạng (không cộng chỉ số gameplay). Tự động kiểm tra và mở khóa sau các hành động tương ứng.

---

### 5.6. Sự kiện Giờ Vàng & Boss Server

- **Giờ Vàng**: Tự kích hoạt mỗi `3–4 giờ` (chỉ khi đã cài `event_channel_id` và có hoạt động câu cá trong `2 giờ` gần nhất), kéo dài `20 phút`, hoặc Admin bật qua `/admin gio-vang [phut]`.
- **Boss Server (Co-op)**: Tự xuất hiện mỗi `4–6 giờ` (cùng điều kiện đã cài `event_channel_id` và có hoạt động trong `2 giờ` gần nhất), hoặc Admin triệu hồi qua `/admin goi-boss [loai]`. Không chạy 2 Boss song song.
  - 3 Boss: `🦈 Megalodon Cổ Đại` (1,200 HP), `🐙 Kraken Đáy Sâu` (1,800 HP), `🐉 Hải Long Vương` (2,500 HP). Thời hạn **5 phút**.
  - Nút `[⚔️ Hợp Lực Kéo!]`: cooldown 4 giây/người, sát thương `25 + rod.tier * 12 + random(0..15)` (20% chí mạng x1.6), throttle sửa tin nhắn tối đa 1 lần / 1.5 giây.
  - Hạ gục: chia Xu + XP theo đóng góp + Rương Bạc/Vàng cho Top 1–3; hết giờ: thưởng an ủi `150 xu` cho người tham gia.

---

### 5.7. Bể cá cá nhân (Aquarium)

- Sức chứa: mặc định `3` ô, tối đa `10` ô.
- `coinsPerHour(fish) = Math.max(5, Math.round(fish.price * rateByRarity))` với `rateByRarity`: `common: 0.04`, `uncommon: 0.05`, `rare: 0.07`, `epic: 0.10`, `legendary: 0.12`, `mythic: 0.15`.
- Trần tích lũy **24 giờ**. Khi thả thêm hoặc rút cá khỏi bể, kết toán xu đang tích lũy dở vào `aquarium_banked_coins` trước khi đặt lại `aquarium_last_claim_at`. Khi rút cá khỏi bể, kiểm tra túi đồ còn chỗ (`currentBagCount < bag_capacity`) mới cho rút.

---

### 5.8. Rương kho báu & Chế tạo

- **Rương kho báu** (`wood_chest`, `silver_chest`, `gold_chest`): Tỉ lệ rơi thêm khi câu **5%** (`7.5%` khi Bão Tố; 65% Gỗ / 28% Bạc / 7% Vàng). Mở rương trả Xu + Mồi + 1–3 Nguyên liệu (`driftwood`, `glow_coral`, `pearl`, `sea_scale`).
- **Chế tạo (`.chetao`) — 5 công thức**:
  1. `Mồi Ngọc Trai (x5)` (`bait_pearl`): 2 `pearl` + 2 `driftwood` + 300 xu
  2. `Mồi Thần Thoại (x3)` (`bait_mythic`): 2 `sea_scale` + 2 `glow_coral` + 800 xu
  3. `Bùa May Mắn (30 phút)` (`buff_luck`): 1 `pearl` + 2 `glow_coral` + 500 xu — **kích hoạt ngay**, cộng dồn tối đa 3 giờ
  4. `Lọ Tăng Tốc (30 phút)` (`buff_speed`): 3 `driftwood` + 1 `glow_coral` + 400 xu — **kích hoạt ngay**, cộng dồn tối đa 3 giờ
  5. `Rương Vàng Tái Chế (x1)` (`gold_chest`): 3 `driftwood` + 2 `pearl` + 1 `sea_scale`

---

### 5.9. Lược đồ Cơ sở dữ liệu (SQLite — `data/cauca.db`)

9 bảng chuẩn:
1. `users`: `user_id (PK)`, `coins`, `xp`, `level`, `current_zone`, `unlocked_zones (JSON)`, `equipped_rod`, `equipped_line`, `equipped_hook`, `equipped_bait`, `bag_capacity`, `aquarium_capacity`, `aquarium_last_claim_at`, `aquarium_banked_coins`, `daily_streak`, `last_daily_date`, `active_title`, `total_caught`, `total_earned`, `heaviest_catch_kg`, `heaviest_catch_fish_id`, `boss_kills`, `created_at`.
2. `inventory_fish`: `id (PK AUTOINCREMENT)`, `user_id`, `fish_id`, `rarity`, `weight`, `price`, `is_giant`, `locked`, `in_aquarium`, `caught_at`.
3. `user_items`: `(user_id, item_id)` PK, `quantity`.
4. `user_buffs`: `(user_id, buff_id)` PK, `expires_at`.
5. `user_dex`: `(user_id, fish_id)` PK, `count`, `max_weight`, `first_caught_at`.
6. `user_titles`: `(user_id, title_id)` PK, `unlocked_at`.
7. `user_quests`: `id (PK)`, `user_id`, `quest_date`, `quest_type`, `target_meta`, `progress`, `target`, `reward_coins`, `reward_xp`, `claimed`.
8. `server_state`: `key (PK)`, `value`.
9. `admin_logs`: `id (PK)`, `admin_id`, `action`, `target_id`, `detail`, `created_at`.

- **Sao lưu tự động**: Mỗi ngày lúc `04:00` giờ VN (`Asia/Ho_Chi_Minh`) gọi `backup()` từ `node:sqlite` lưu vào `data/backups/cauca-YYYY-MM-DD.db`, xóa bản cũ quá 7 ngày.

---

### 5.10. Những phần để mở cho người triển khai (Left to the Builder)

- Danh sách cụ thể tên Tiếng Việt, emoji, khoảng cân nặng và giá gốc của từng loài cá (~55 loài chia đều 5 khu vực, đảm bảo đủ 6 độ hiếm và ít nhất 1 loài đặc hữu Trăng Máu/khu vực).
- Bảng giá và chỉ số chi tiết cho 6 cần câu, 4 dây câu, 4 lưỡi câu, 4 mồi shop sao cho nhịp tiến triển tự nhiên.
- Bảng thưởng chi tiết từng ngày trong chu kỳ điểm danh 7 ngày và ngưỡng mốc cụ thể cho 12+ danh hiệu.
- Copy văn bản câu thoại vui nhộn Tiếng Việt, ngắn gọn, không dùng từ chuyên môn kỹ thuật.
