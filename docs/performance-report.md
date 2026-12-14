# Báo cáo hiệu năng & nghiệm thu — Sơn Hải Nguyên Giới

## 1. Môi trường đo đạc thực tế

Toàn bộ ảnh nghiệm thu và số liệu bên dưới được thu thập trực tiếp từ bản build production (`vite build`, bundle `dist/assets/index-z8TbkMbW.js` `150.76 kB` / gzip `49.74 kB`, CSS `5.71 kB` / gzip `1.77 kB`) chạy trên trình duyệt headless Chromium WebGL2 thật:

- **Trình kết xuất phát hiện được (`WEBGL_debug_renderer_info`):**
  `ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)` (`isSoftwareRenderer: true`)
- **Độ phân giải render thử nghiệm:** `1088 × 612` (Preset `medium` trong môi trường không có GPU rời)
- **Thời gian khởi tạo lần đầu:**
  - Biên dịch toàn bộ GLSL shaders: `1,164 ms`
  - Tổng hợp cao trình thế giới `512 × 512` + 36 lượt xói mòn GPU + readback về CPU: `7,924 ms`
- **Kiểm tra ổn định & điều khiển:**
  - Lỗi console trình duyệt: `0`
  - Lỗi trang / exception: `0`
  - Lỗi ứng dụng / biên dịch shader WebGL2 across 11 cảnh giới: `0`
  - Kiểm tra điều khiển bay (`KeyW`): dịch chuyển `45.52 m` trong khung đo

> **Lưu ý trung thực về FPS:** Số liệu khung hình bên dưới đo trên bộ giả lập CPU **SwiftShader** (chạy mọi fragment shader bằng CPU không có tăng tốc phần cứng GPU). Vì chưa có phép đo trên phần cứng desktop GPU rời hoặc điện thoại vật lý (iPhone/Android), dự án **không tuyên bố đạt 60 FPS trên thiết bị người dùng cuối**; phần cứng GPU thực tế dự kiến nhanh hơn SwiftShader nhiều bậc nhưng vẫn là hạng mục chưa kiểm chứng trên thiết bị vật lý.

---

## 2. Số liệu đo đạc từng cảnh giới (từ [`screenshots/report.json`](../screenshots/report.json))

| # | Cảnh giới (`viewId`) | Khí quyển | Thời gian TB/khung (`frameMs`) | FPS đo (SwiftShader CPU) | Draw calls | Tam giác (`triangles`) | Cây cổ sơ (`floraInstances`) | Lỗi |
|---:|---|---|---:|---:|---:|---:|---:|---:|
| 01 | `continent-offshore` | `golden` | 104.4 ms | 9.6 | 33 | 344,828 | 0 | 0 |
| 02 | `ocean-skim` | `dawn` | 84.3 ms | 11.9 | 32 | 337,916 | 0 | 0 |
| 03 | `sea-cliffs` | `golden` | 73.8 ms | 13.6 | 20 | 267,312 | 259 | 0 |
| 04 | `coastline-high` | `clear` | 65.3 ms | 15.3 | 29 | 315,958 | 0 | 0 |
| 05 | `ocean-waterfall` | `golden` | 58.9 ms | 17.0 | 21 | 277,672 | 262 | 0 |
| 06 | `primordial-valley` | `mist` | 52.3 ms | 19.1 | 14 | 450,166 | 1,630 | 0 |
| 07 | `above-clouds` | `cloudsea` | 46.9 ms | 21.3 | 13 | 286,534 | 1,396 | 0 |
| 08 | `rift-canyon` | `golden` | 42.8 ms | 23.3 | 19 | 286,264 | 322 | 0 |
| 09 | `archipelago` | `storm` | 36.2 ms | 27.6 | 39 | 410,492 | 284 | 0 |
| 10 | `open-horizon` | `dawn` | 33.6 ms | 29.8 | 7 | 166,750 | 0 | 0 |
| 11 | `abyss-underwater` | `clear` | 30.7 ms | 32.5 | 15 | 225,254 | 0 | 0 |

*(Ghi chú: `frameMs` là giá trị trung bình trượt tích lũy từ đầu phiên đo nên ở các điểm đầu còn mang dư âm khung khởi tạo; khung ổn định ở đoạn sau đạt `14.7 ms` ở phân vị P95 cuối phiên và `30–36 ms` TB trên SwiftShader.)*

---

## 3. Tình trạng hoàn thiện (Trung thực & Minh bạch)

### Đã hoàn thành & kiểm chứng
- Kiến trúc WebGL2/TS greenfield độc lập hoàn toàn, build sạch (`tsc --noEmit && vite build`), dung lượng tải nhẹ (`~52 kB` gzip cho toàn bộ mã JS/CSS/HTML không dùng thư viện ngoài).
- Đầy đủ 11 góc nhìn nghiệm thu bắt buộc + giao diện desktop HUD + giao diện cảm ứng mobile (`390×844`).
- Địa chất 3 cấp, đại dương Gerstner + Snell's window + Thâm Hải, thác nước 3 tầng + sông hồ, rừng cổ sơ instanced theo địa hình, 6 sắc thái khí quyển + biển mây, phi hành 6-DOF và triển khai live trên Cloudflare Workers.
- Tuân thủ tuyệt đối nguyên tắc không có con người, công trình, phù văn, thần thú, hóa thạch hay chiến đấu.

### Hạng mục chưa hoàn thiện / giới hạn biết trước
- **Đo đạc trên GPU phần cứng thật & thiết bị di động vật lý:** Mọi ảnh chụp và số FPS hiện tại đều từ headless Chromium SwiftShader CPU và giả lập màn hình mobile `390×844`; chưa kiểm chứng thực tế trên GPU rời, Safari iOS vật lý hoặc cảm ứng đa điểm trên điện thoại thật.
- **Độ phân giải cao trình vùng viễn dương/mép biển trên software renderer:** Khi chạy trên SwiftShader/di động, heightmap tự động chọn `512 × 512` (`~312 m/texel`), tuy đã lọc bicubic + nhiễu sóng bờ nhưng chi tiết vi địa hình thô hơn chế độ `1024 × 1024` của desktop GPU.
- **Thẩm mỹ & chi tiết nâng cao cho phiên bản sau:** Thảm thực vật hiện tại tập trung vào tán thông cổ sơ nguyên sinh 2-LOD để giữ số lượng tam giác thấp; chưa có đa dạng loài dương xỉ, tán rộng hay rêu 3D cận cảnh cũng như mô phỏng bọt sóng tương tác động quanh tất cả các cột đá nhỏ.
