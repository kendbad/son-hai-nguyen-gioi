# Sơn Hải Nguyên Giới — Primordial World Before Civilization

Một đại thế giới 3D thời gian thực dựng thuần trên **WebGL2 / TypeScript / GLSL ES 3.00** (không sử dụng framework/renderer 3D bên thứ ba và không tái sử dụng kiến trúc hay tài nguyên từ bất kỳ dự án cũ nào), lấy cảm hứng từ thiên nhiên khai thiên lập địa trong *Sơn Hải Kinh* trước khi nền văn minh xuất hiện.

- **Bản triển khai trực tuyến (Cloudflare Workers):** `https://son-hai-nguyen-gioi.kendbad.workers.dev`
- **Triết lý thẩm mỹ:** *Primordial Geology* — 100% thiên nhiên nguyên sơ (đại lục, dãy núi uốn lượn, đại vách đá, hẻm vực, mái vòm đá, cột đá xói mòn, đại dương đa cấp, thác đổ xuống biển, sông hồ cao nguyên, biển mây, rừng nguyên sinh, thâm hải). Không có con người, di tích, công trình, phù văn, thần thú hay yếu tố chiến đấu.

---

## Tính năng cốt lõi

1. **Đại địa chất 3 cấp độ (Macro · Meso · Micro):**
   - Miền địa hình `160 km × 160 km` với độ cong hành tinh (`R = 4.800 km`).
   - Tổng hợp cao trình kiến tạo + xói mòn thủy lực/nhiệt trên GPU ([`terrainSynthesis.ts`](src/world/terrainSynthesis.ts), [`terrainSynth.glsl`](src/render/shaders/terrainSynth.glsl)): Đại Lục Côn Luân, Cao Nguyên Thiên Trụ, Dãy Long Tích Sơn Mạch (sống núi sóng đá), Thung Lũng Thương Lâm, Miệng Núi Cổ Viêm Cốc, Hẻm Vực Huyền Uyên dài 26 km, Vực Sâu Thâm Hải Vô Đáy và Quần Đảo Cổ Hải.
   - Địa hình clipmap 12 vòng đồng tâm không vết nứt ([`clipmap.ts`](src/render/clipmap.ts), [`terrain.vert.glsl`](src/render/shaders/terrain.vert.glsl)), kết hợp phân kỳ bình nguyên/đá trầm tích/bazan/khoáng vật triplanar PBR ([`common.glsl`](src/render/shaders/common.glsl), [`terrain.frag.glsl`](src/render/shaders/terrain.frag.glsl)).
   - 20 thực thể địa chất 3D Surface-Nets trích xuất từ SDF ([`meshBuilder.ts`](src/world/geology/meshBuilder.ts), [`landmarks.ts`](src/world/geology/landmarks.ts)): vòm đá ven biển, cột đá biển xói mòn, mái vòm treo quanh thác, chóp sóng đá hóa thạch, phù thạch địa tầng lơ lửng trong hẻm vực và vòm/cột đá chìm dưới Thâm Hải.

2. **Đại dương & Thâm hải nguyên thủy ([`ocean.vert.glsl`](src/render/shaders/ocean.vert.glsl), [`ocean.frag.glsl`](src/render/shaders/ocean.frag.glsl)):**
   - 6 sóng Gerstner đa hướng lọc Nyquist theo cỡ ô lưới clipmap, kết hợp normal gợn sóng nhiều tầng lọc theo diện tích điểm ảnh (`pxSize`) và độ nhám GGX chống nhiễu răng cưa.
   - Hấp thụ ánh sáng Beer–Lambert theo độ sâu từ cao trình bicubic (xanh ngọc vùng nông → chàm thẫm vực sâu), tán xạ dưới bề mặt (SSS), phản xạ Fresnel thiên quang/mây, bọt sóng bờ biển nhiễu hữu cơ, bọt xoáy chân thác và cửa sổ Snell khi lặn xuống Thâm Hải (`y < 0`) kèm tia sáng xuyên hải.

3. **Thủy văn & Thực vật ([`rivers.ts`](src/world/hydrology/rivers.ts), [`waterfalls.ts`](src/world/hydrology/waterfalls.ts), [`forestStreamer.ts`](src/world/flora/forestStreamer.ts)):**
   - Sông Thương Lâm, sông Huyền Uyên chảy xuyên hẻm vực, sông cao nguyên Thiên Trụ, Hồ Thương Lâm, Hồ Miệng Núi Viêm Cốc.
   - Thác 3 tầng Thiên Hà Đại Bộc đổ thẳng xuống vịnh biển kèm màn sương chân thác, thác Huyền Uyên và thác đầu nguồn Long Tích.
   - Rừng thông cổ sơ phân mảnh theo chunk (`720 m`), GPU instancing theo địa hình, độ dốc, độ ẩm và khoảng tránh lòng sông.

4. **Khí quyển, ánh sáng & phi hành tự do ([`atmosphere.ts`](src/render/atmosphere.ts), [`sky.glsl`](src/render/shaders/sky.glsl), [`post.glsl`](src/render/shaders/post.glsl), [`controller.ts`](src/flight/controller.ts)):**
   - 6 sắc thái khí quyển: *Ánh Vàng Xuyên Núi*, *Bình Minh Trên Đại Dương*, *Thiên Quang Trong Trẻo*, *Biển Mây Vờn Đỉnh*, *Giông Bão Ngoài Khơi*, *Sương Sâu Huyền Cốc*.
   - Bầu trời Rayleigh/Mie, mây thể tích tầng cao, Biển Mây bao phủ thung lũng (`~1.360–1.620 m`), sương biển/thung lũng, tia sáng xuyên khe mây và ACES filmic tone mapping.
   - 4 dải tốc độ phi hành (`28`, `115`, `460`, `1.550 m/s`), hỗ trợ bàn phím + chuột (`WASD`, `Space`/`Shift`, `Q`/`E`, `F` tự do bay xuống thâm hải), điều khiển cảm ứng mobile (joystick ảo + kéo xoay camera + nút Lên/Xuống), 11 cảnh giới nghiệm thu, tự du hành (`P`) và âm thanh thiên nhiên tổng hợp WebAudio tùy chọn.

---

## Hướng dẫn tái tạo và chạy cục bộ

### Yêu cầu môi trường
- Node.js `>= 20` (`npm` đi kèm)
- Trình duyệt hỗ trợ **WebGL2** (`EXT_color_buffer_float` khuyến nghị)
- (Tùy chọn cho script chụp nghiệm thu tự động) Python `3.10+`, `playwright` và Chromium/Chrome

### Cài đặt & chạy phát triển

```bash
npm install
npm run dev
```

Mở `http://localhost:4173/`.

### Kiểm tra kiểu TypeScript & đóng gói production

```bash
npm run build
npm run preview
```

Lệnh `npm run build` thực hiện `tsc --noEmit && vite build` và xuất static bundle vào thư mục `dist/`.

### Chụp ảnh nghiệm thu WebGL2 tự động

```bash
npx vite preview --host 127.0.0.1 --port 4173 --strictPort &
python3 -u scripts/capture-acceptance.py
```

Script mở phiên headless Chrome WebGL2 (1280×720 desktop và 390×844 mobile), kiểm tra 0 lỗi console/WebGL, thử nghiệm dịch chuyển phi hành bằng `KeyW`, rồi lưu toàn bộ 13 ảnh PNG cùng báo cáo đo đạc tại `screenshots/report.json`.

### URL tham số tiện ích

- `?view=1..11` — dịch chuyển thẳng tới một trong 11 cảnh giới bắt buộc.
- `?mood=golden|dawn|clear|cloudsea|storm|mist` — chọn trạng thái khí quyển.
- `?quality=low|medium|high|ultra` — chọn preset chất lượng đồ họa.
- `?hud=0` — ẩn HUD để chụp hoặc ngắm thuần cảnh.
- `?time=<seconds>` — cố định thời gian mô phỏng phục vụ tái lập khung hình.

---

## Cấu trúc mã nguồn

```text
son-hai-nguyen-gioi/
├── index.html                        # Tài liệu gốc WebGL2 + loading veil
├── cloudflare.config.ts              # Cấu hình Worker & Static Assets
├── worker/index.ts                   # Cloudflare Worker phân phối tài nguyên & bảo mật header
├── src/
│   ├── main.ts                       # Khởi động engine, vòng lặp RAF, handle window.__SHNG__
│   ├── core/                         # Toán học 3D, WebGL2 helper, profiler & preset
│   ├── world/
│   │   ├── worldConfig.ts            # Hằng số hành tinh, vùng địa lý, 11 điểm nhìn nghiệm thu
│   │   ├── terrainSynthesis.ts       # Pipeline tổng hợp cao trình & xói mòn GPU
│   │   ├── terrainSampler.ts         # Lấy mẫu cao trình/độ dốc/độ ẩm phía CPU
│   │   ├── geology/                  # Surface Nets SDF mesh builder & 20 kỳ quan địa chất
│   │   ├── hydrology/                # Hệ thống sông, hồ trên cao nguyên/núi lửa & thác 3 tầng
│   │   └── flora/                    # Sinh tán cây cổ sơ & streaming instanced chunks
│   ├── render/
│   │   ├── atmosphere.ts             # 6 sắc thái ánh sáng, gió, sương & mây
│   │   ├── clipmap.ts                # Lưới vòng đồng tâm GPU cho đại lục & đại dương
│   │   ├── renderer.ts               # Multi-pass HDR/Depth + Underwater + Post pipeline
│   │   └── shaders/                  # GLSL ES 3.00 shaders thuần (common, synth, sky, terrain, ocean, river, waterfall, flora, landmark, post)
│   ├── flight/                       # Hệ thống phi hành 6-DOF desktop/mobile & âm thanh WebAudio
│   └── ui/                           # HUD kính mờ tối giản & bảng chọn 11 cảnh giới
├── scripts/capture-acceptance.py     # Kiểm thử tự động 11 góc nhìn + desktop HUD + mobile touch
└── docs/
    ├── architecture.md               # Tài liệu kiến trúc đồ họa & mô hình địa chất
    └── performance-report.md         # Báo cáo hiệu năng đo đạc thực tế & phạm vi đã/chưa hoàn thiện
```
