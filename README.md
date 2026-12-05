# MangaFlow Reader (PWA Mobile & Desktop)

Web App đọc truyện tranh từ **TruyenQQ** **không quảng cáo**, giao diện **cuộn dọc** tối ưu cho **Chrome & Safari trên điện thoại** lẫn **Desktop**, sẵn sàng deploy trọn gói lên **Vercel** (tự động build khi push GitHub).

## Tính năng chính

- **Khám phá & Thể loại**: Tab **Mới cập nhật**, **Top Tuần**, **Top Tháng**, **Manhwa**, **Manhua**, **Romance** lấy trực tiếp từ `truyenqqko.com` (hoặc domain tùy chỉnh), hỗ trợ hủy request cũ khi chuyển tab nhanh.
- **Tìm kiếm & Đọc cuộn dọc**: Tìm truyện theo tên, xem chi tiết truyện kèm **ngày cập nhật từng chap**, đọc cuộn dọc toàn màn hình (tự động bỏ ảnh quảng cáo trang đầu & trang cuối) và lưu chính xác `%` vị trí cuộn dở.
- **Tủ truyện cá nhân (`IndexedDB`)**: Theo dõi truyện, hiển thị **chap đọc gần nhất** và tự động báo **Có chap mới** khi có chương mới hơn. Hỗ trợ **Export / Import JSON** để sao lưu.
- **Đăng nhập Google & Đồng bộ đám mây**: Đăng nhập bằng tài khoản Google để tự động đồng bộ tủ truyện, lịch sử đọc và tiến độ chương giữa các thiết bị thông qua Google Drive (`appDataFolder` riêng tư).
- **Đổi domain linh hoạt**: Khi TruyenQQ đổi tên miền mới, cập nhật ngay trong tab **Cài đặt → Domain TruyenQQ** mà vẫn giữ nguyên tủ truyện và lịch sử đọc.
- **PWA Mobile-first**: Cài đặt **Add to Home Screen** trên Safari iOS / Chrome Android.

## Kiến trúc dự án

- `apps/web`: Frontend PWA (React + TypeScript + Tailwind CSS + `vite-plugin-pwa` + `Dexie.js`).
- `api/`: Vercel Serverless Functions (`/api/health`, `/api/fetch`, `/api/image`) dùng chung logic bảo mật & proxy với `apps/proxy`, chạy chung 1 domain với Frontend khi deploy trên Vercel.
- `apps/proxy`: Logic proxy chuẩn Web Standard (dùng chung cho cả `api/` trên Vercel lẫn Cloudflare Workers nếu muốn tách băng thông ảnh sau này).
- `.github/workflows/ci.yml`: GitHub Actions tự kiểm tra `typecheck`, `test` và `build` khi push hoặc mở PR lên nhánh `main`.

---

## Chạy thử trên máy & đọc ngay trên Điện thoại (Wi-Fi nội bộ)

1. Khởi chạy cả proxy local (`:8787`) và Frontend (`:5173`):
   ```bash
   npm run dev
   ```
2. **Trên máy tính**: Mở `http://localhost:5173`.
3. **Trên điện thoại (Chrome Android / Safari iOS cùng Wi-Fi)**:
   - Mở `http://<IP-WiFi-của-máy>:5173` trên trình duyệt điện thoại.
   - Bấm **Share → Add to Home Screen** (Safari iOS) hoặc **Menu → Install app** (Chrome Android).

---

## Đưa lên GitHub & Tự động Build/Deploy lên Vercel

### Bước 1: Tạo repo trên GitHub và đẩy code lên
1. Tạo một repository mới (Public hoặc Private) trên GitHub (ví dụ `manga-pwa`), **không** chọn tạo sẵn README/.gitignore.
2. Push code từ máy lên GitHub:
   ```bash
   cd /Users/vungocminh/Code/manga-pwa
   git branch -M main
   git remote add origin https://github.com/<username>/<repo-name>.git
   git push -u origin main
   ```

### Bước 2: Kết nối GitHub với Vercel để tự động deploy
1. Truy cập [vercel.com/new](https://vercel.com/new) và chọn **Import** repository GitHub vừa tạo.
2. **Quan trọng**: Giữ nguyên **Root Directory** ở gốc repo (`./` hoặc để trống, **không** chọn `apps/web`) và giữ **Build & Development Settings** ở mặc định (không bật Override) để Vercel đọc trực tiếp [vercel.json](file:///Users/vungocminh/Code/manga-pwa/vercel.json) (`buildCommand: npm --prefix apps/web run build`, `outputDirectory: apps/web/dist`, `regions: ["sin1"]`, `/api/*` functions). Bạn **không cần điền biến môi trường** nào cả.
3. Bấm **Deploy**.
4. Từ sau trở đi, mỗi khi bạn `git push` thay đổi mới lên nhánh `main` trên GitHub, Vercel sẽ tự động build lại và cập nhật bản web mới.

> *(Tùy chọn mở rộng)* Nếu dùng vượt ngưỡng 10 GB/tháng Fast Origin Transfer trên Vercel Hobby, bạn có thể deploy riêng `apps/proxy` lên Cloudflare Workers (`npm run deploy -w apps/proxy`), rồi nhập URL Worker vào mục **Cài đặt → Micro-Proxy** trên app.

---

## Cấu hình Đăng nhập Google để Đồng bộ truyện (Google Drive AppData)

Tính năng đồng bộ lưu dữ liệu trực tiếp vào thư mục ẩn `appDataFolder` trên Google Drive của chính người dùng (không cần server/database riêng):

1. Truy cập [Google Cloud Console](https://console.cloud.google.com/) → Tạo hoặc chọn Project.
2. Vào **APIs & Services → Library**, bật **Google Drive API**.
3. Vào **APIs & Services → OAuth consent screen**:
   - Chọn **External**, điền tên app (vd: `MangaFlow Reader`), thêm scope `.../auth/drive.appdata`, `userinfo.email`, `userinfo.profile`.
   - Nếu app đang ở chế độ **Testing**, thêm email Google của bạn vào mục **Test users** (hoặc bấm **Publish App**).
4. Vào **APIs & Services → Credentials → Create Credentials → OAuth client ID** → Chọn **Web application**:
   - **Authorized JavaScript origins**: thêm `http://localhost:5173` (khi chạy local) và domain Vercel của bạn (vd: `https://your-app.vercel.app`).
   - Sao chép **Client ID** (`...apps.googleusercontent.com`).
5. Khai báo biến môi trường `VITE_GOOGLE_CLIENT_ID=<Client ID>` trong phần **Environment Variables** trên Vercel (và trong file `apps/web/.env.local` khi chạy local).

---

## Kiểm tra chất lượng

```bash
npm run typecheck
npm test
npm run build
```
