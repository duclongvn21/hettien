# Bot Discord thông báo giờ mint NFT cho Winner

Bot tự động thông báo **thời gian mint, giá, link mint** cho winner và **tag đích danh từng người**:
- Winner nhập trực tiếp (@tag, username hoặc ID) và/hoặc lấy từ một role (WL/OG...).
- Đăng thông báo vào kênh, tag từng winner (danh sách dài tự chia thành nhiều tin).
- Nhắn riêng (DM) cho từng winner, gọi tên họ (có thể tắt).
- Tự nhắc lại trước **1 ngày, 1 giờ, 15 phút** và **đúng giờ mint** (có thể chỉnh).
- Giờ hiển thị theo **múi giờ máy của từng người xem**, kèm đếm ngược.
- Winner gõ `/lichmint` để xem mình được mint đợt nào.

## 1. Tạo bot trên Discord
1. Vào https://discord.com/developers/applications → **New Application**.
2. Mục **Bot** → **Reset Token** → copy token.
3. Cùng trang **Bot**, bật **SERVER MEMBERS INTENT** (bắt buộc để gửi DM cho winner).
4. Mục **OAuth2 → URL Generator**: chọn `bot` + `applications.commands`;
   quyền: *Send Messages, Embed Links, Mention Everyone, View Channels*.
   Mở link được tạo để mời bot vào server.
5. Trong server: **Cài đặt role → bật “Allow anyone to @mention this role”** cho role winner,
   hoặc cho bot quyền *Mention @everyone, @here and All Roles*.

## 2. Cài đặt và chạy (cần Node.js 18+)
```bash
cd discord-mint-bot
npm install
cp .env.example .env      # rồi mở .env điền DISCORD_TOKEN, CLIENT_ID, GUILD_ID
npm run deploy            # đăng ký lệnh slash (chạy 1 lần)
npm start
```
Bot phải chạy liên tục để nhắc đúng giờ: dùng VPS, Railway, Render... hoặc `pm2 start src/index.js --name mint-bot`.

## 3. Cách dùng
| Lệnh | Ai dùng | Tác dụng |
|---|---|---|
| `/mint tao` | Admin (quyền Manage Server) | Tạo lịch: tên, giờ, **giá**, **link**, kênh, `winner` (danh sách người) và/hoặc `role_winner`, số lượng/ví, chain, ghi chú, có gửi DM không |
| `/mint themwinner id winner` | Admin | Thêm winner vào lịch |
| `/mint xoawinner id winner` | Admin | Bỏ winner khỏi lịch |
| `/mint xemwinner id` | Admin | Xem danh sách winner |
| `/mint danhsach` | Admin | Xem các lịch đang có (kèm ID) |
| `/mint doigio id thoi_gian` | Admin | Đổi giờ mint, tự báo lại cho winner |
| `/mint thongbao id` | Admin | Gửi lại thông báo ngay |
| `/mint xoa id` | Admin | Xoá lịch |
| `/lichmint` | Mọi người | Xem các đợt mình là winner |

Định dạng giờ: `2026-12-20 20:00` hoặc `20/12/2026 20:00`. Mặc định là giờ Việt Nam (`TZ_OFFSET=+07:00`);
có thể ghi rõ múi giờ: `2026-12-20 20:00 +09:00` hoặc `2026-12-20 13:00 UTC`.

Ví dụ:
```
/mint tao ten:Hettien Genesis thoi_gian:2026-12-20 20:00 gia:0.02 ETH link:https://... kenh:#mint-info winner:@an @binh chi123 987654321098765432 so_luong:2 chain:Base
```
Ô `winner` nhận `@tag`, username (tên đăng nhập hoặc tên hiển thị) hoặc ID, cách nhau bằng dấu cách hoặc dấu phẩy.
Tên nào bot không tìm thấy trong server sẽ được báo lại cho admin. Danh sách dài hơn giới hạn của ô nhập thì dùng thêm `/mint themwinner`.

## 4. Tuỳ chỉnh
- `REMINDERS=1440,60,15,0` trong `.env`: các mốc nhắc trước (phút). `0` = lúc bắt đầu mint.
- Dữ liệu lưu ở `data/mints.json`. Lịch tự xoá sau khi mint xong 1 ngày.
- Nếu bot tắt quá 10 phút và lỡ một mốc nhắc, mốc đó được bỏ qua (không gửi trễ gây nhầm lẫn).
