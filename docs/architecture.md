# Kiến trúc đồ họa — Sơn Hải Nguyên Giới

Dự án được xây dựng hoàn toàn độc lập từ đầu bằng TypeScript + WebGL2 + GLSL ES 3.00 (`0` phụ thuộc engine 3D ngoài), tối ưu cho quy mô thế giới rộng `160 km × 160 km` với độ cong hành tinh mô phỏng (`uPlanetRadius = 4.800.000 m`).

---

## 1. Pipeline tổng hợp địa hình GPU ([`terrainSynthesis.ts`](../src/world/terrainSynthesis.ts), [`terrainSynth.glsl`](../src/render/shaders/terrainSynth.glsl))

Khi khởi động, engine tạo 2 kết cấu thế giới độ chính xác `RGBA32F`:
- **Chiều phân giải thích ứng:** `512 × 512` (36 lượt xói mòn) trên software rasterizer / màn hình nhỏ để đảm bảo thời gian mở màn hình ngắn, và `1024 × 1024` (96 lượt xói mòn) trên GPU phần cứng desktop.
- **Pass Macro (`mode = 0`):** Tổng hợp biến thiên địa tầng theo 5 vùng:
  1. Thềm đại lục Đại Lục Côn Luân & đường bờ biển đa dạng (`southEdge` biến thiên hữu cơ).
  2. Cao nguyên Thiên Trụ & dãy vách đá dựng đứng hướng Nam.
  3. Chuỗi sơn mạch uốn cong *Long Tích* (`catenary / petrified wave strata`, đỉnh chạm `~4.200 m`).
  4. Thung lũng nội địa *Thương Lâm* (`455 m`), miệng núi cổ *Viêm Cốc* và biển nội địa *Thiên Hải*.
  5. Hẻm vực đứt gãy *Huyền Uyên* dài 26 km và vực chìm thâm hải *Vô Đáy Hải Câu*.
- **Pass Xói mòn (`mode = 1` ping-pong FBO):** Xói mòn thủy lực theo độ dốc và độ ẩm tích tụ trầm tích ven thung lũng/bờ biển.
- **Pass Normal + Cavity AO (`mode = 2`):** Tính pháp tuyến cao trình và Ambient Occlusion khe hẻm lưu vào `RGBA32F`, sau đó readback `heightTex` về `Float32Array` cho [`TerrainSampler`](../src/world/terrainSampler.ts) phục vụ va chạm camera, đặt thác, sông và rừng.

---

## 2. Clipmap đồng tâm & PBR địa chất 3 cấp ([`clipmap.ts`](../src/render/clipmap.ts), [`common.glsl`](../src/render/shaders/common.glsl))

- **Địa hình (12 vòng đồng tâm, `uBaseStep = 2.0 m`):** Các vòng trong chồng mép 2 ô với cờ `isInner`/`isOuter`; đỉnh vòng ngoài cùng tự giãn `×9` ra đường chân trời toàn cầu, các vòng trong ẩn gập mép tránh vết rách trắng.
- **Bình đồ Meso & Vật liệu Micro:** [`terrain.frag.glsl`](../src/render/shaders/terrain.frag.glsl) tính gradient pháp tuyến giải tích mượt từ `evalTerrainMesoDetail` (tránh hiện tượng đa giác phẳng tam giác clipmap) và pha trộn 4 loại đá (trầm tích, phiến núi cao, bazan núi lửa, đá khoáng hẻm vực), cát ven biển, vùng đá ướt sóng vỗ (`-2 m .. +8.2 m`), thảm thực vật/rêu và băng tuyết vùng đỉnh (`> 2.120 m`) qua triplanar PBR GGX + đổ bóng địa hình ray-marched + caustics dưới đáy biển.

---

## 3. Pipeline đại dương & Thâm hải ([`ocean.vert.glsl`](../src/render/shaders/ocean.vert.glsl), [`ocean.frag.glsl`](../src/render/shaders/ocean.frag.glsl))

- **Sóng Gerstner 6 thành phần (11 vòng clipmap, `uBaseStep = 1.2 m`):** Mỗi sóng có bộ lọc Nyquist mượt theo kích thước ô lưới để triệt tiêu aliasing xa bờ và giới hạn độ dốc tổng thể tránh tự gập đỉnh sóng.
- **Bình diện bề mặt chống răng cưa:** Tính diện tích điểm ảnh thế giới (`pxSize = max(|dFdx|, |dFdy|)`) để làm mượt 3 tầng gợn sóng (`swellFade`, `chopFade`, `fineFade`) và tăng độ nhám GGX theo khoảng cách + độ dốc sóng lớn (`slopeDisp`).
- **Hấp thụ ánh sáng & Đường bờ:** Dùng nội suy bicubic cao trình đáy biển (`sampleWorldBicubic`) kết hợp depth buffer gần camera để tính độ sâu quang học Beer–Lambert, tán xạ dưới đỉnh sóng (SSS), phản xạ Fresnel bầu trời/mây và bọt sóng hữu cơ có nhiễu domain warp.
- **Chế độ dưới nước (Thâm Hải):** Khi camera lặn dưới mực nước (`y < -0.25`) hoặc nhìn ngược mặt sóng (`!gl_FrontFacing`), mặt nước tính khúc xạ cửa sổ Snell + phản xạ toàn phần (TIR).

---

## 4. Hình học 3D, Thủy văn & Thực vật

- **3D Surface-Nets Landmarks ([`meshBuilder.ts`](../src/world/geology/meshBuilder.ts), [`landmarks.ts`](../src/world/geology/landmarks.ts)):** Sinh từ hàm trường khoảng cách có dấu (SDF) cho 6 nguyên mẫu: *vòm đá tự nhiên*, *cột đá biển*, *mái vòm hang đá ven biển*, *chóp sóng đá hóa thạch*, *phù thạch địa tầng lơ lửng*, và *công trình địa chất chìm dưới Thâm Hải*.
- **Sông & Thác ([`rivers.ts`](../src/world/hydrology/rivers.ts), [`waterfalls.ts`](../src/world/hydrology/waterfalls.ts)):** Dải sông bám sát đáy thung lũng/hẻm vực với dòng chảy thế giới mượt không tạo sọc ngang, hồ cao nguyên/miệng núi lửa và 3 cụm thác parabol đa lớp kèm sương nước.
- **Rừng nguyên sinh ([`forestStreamer.ts`](../src/world/flora/forestStreamer.ts), [`treeMesh.ts`](../src/world/flora/treeMesh.ts)):** Stream theo chunk `720 m`, loại trừ vùng lòng sông/hồ/núi lửa trọc/tuyết, kết xuất qua GPU instancing với 2 mức LOD và gió lay.

---

## 5. Khí quyển đa Pass ([`renderer.ts`](../src/render/renderer.ts), [`sky.glsl`](../src/render/shaders/sky.glsl), [`post.glsl`](../src/render/shaders/post.glsl))

Thứ tự render mỗi khung hình:
1. Bầu trời Rayleigh/Mie + mây thể tích tầng cao (`sky.glsl`) vào framebuffer nổi `RGBA16F` + `DEPTH24`.
2. Địa hình clipmap + 20 thực thể đá 3D + rừng thông cổ sơ.
3. Sao chép nền màu/độ sâu sang texture khúc xạ cho nước nông.
4. Sông, hồ, đại dương clipmap và thác nước bán trong suốt + màn sương.
5. Pass hậu kỳ (`post.glsl`): Biển mây tầng thấp (`Cloud Sea`) dò bóng tự che nắng, tia sáng xuyên khe mây trên không hoặc tia sáng xuyên hải & suy hao quang học dưới Thâm Hải, bloom nhẹ vùng cực sáng, ACES filmic tone mapping và sRGB.

---

## 6. Triển khai Cloudflare Workers ([`worker/index.ts`](../worker/index.ts), [`cloudflare.config.ts`](../cloudflare.config.ts))

Site sử dụng Worker thuần phân phối static assets từ `dist/` thông qua binding `env.ASSETS`, fallback SPA cho các đường dẫn không phần mở rộng, gắn header bảo mật (`X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`), cache bất biến 1 năm cho `/assets/*`, logging JSON có cấu trúc và bật observability/tracing trên Workers.
