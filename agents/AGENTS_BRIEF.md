# AGENTS BRIEF — E-Commerce 3D Interactive Product Studio (Forma3D)

> **Single Source of Truth** cho 3 agent phối hợp: **Antigravity (Orchestrator)**, **DeepSeek Harness (Backend & Runtime Orchestrator)**, và **Codex CLI (Frontend 3D Studio & UI)**.
> Mọi bổ sung chi tiết từ người dùng (bao gồm nội dung gửi qua Dot của ChatGPT) sẽ được cập nhật trực tiếp tại cuối tài liệu này.

## 1. Mục tiêu sản phẩm
Web mô phỏng 3D tương tác sản phẩm thương mại điện tử từ **1 hình ảnh sản phẩm** người dùng tải lên (Shopee / Lazada / Tiki / Amazon).

## 2. Kiến trúc Hybrid 3D & Dual-Agent Runtime
- **Chế độ mặc định (`hybrid-instant`):**
  1. Tiền xử lý ảnh bằng `sharp` (resize <= 1024px, trích bảng màu chủ đạo, chuẩn hóa tỷ lệ).
  2. **Agent 1 — Codex Vision (`codex.cmd exec -i <imgPath> --output-schema <schemaPath> -o <outPath> -s read-only --ephemeral --skip-git-repo-check -`)**: Đọc trực tiếp ảnh sản phẩm và xuất `ProductBlueprint` đúng JSON Schema.
  3. **Agent 2 — DeepSeek Harness (`DeepSeek Harness.exe` headless với `ELECTRON_RUN_AS_NODE=1`)**: Kiểm tra va chạm hình học, chuẩn hóa vector tách lớp (`explodeVector`), tinh chỉnh thông số PBR (`metalness`, `roughness`, `finish`), Việt hóa mượt nội dung e-commerce cho `hotspots` và `colorVariants`.
  4. **Fallback cục bộ (`fast-local` hoặc khi agent lỗi/timeout)**: Sinh ngay `ProductBlueprint` từ màu chủ đạo + relief plane chiếu texture ảnh sản phẩm, bảo đảm ứng dụng không bao giờ bị lỗi treo.
- **Chế độ mở rộng (`hybrid-glb`):**
  - Cho phép nhập API key (Fal.ai TRELLIS/Hunyuan3D, Tripo3D, hoặc Meshy) qua Settings UI hoặc `.env`.
  - Backend gửi ảnh đến provider, poll tiến độ qua SSE, tải file `.glb` vào `backend/storage/models/<jobId>.glb` và trả URL `/assets/models/<jobId>.glb` cho Frontend nạp bằng `useGLTF`.

## 3. Tính năng tương tác 3D bắt buộc
1. **360° Studio Viewer:** Xoay/zoom/pan mượt, tự xoay, 4 preset ánh sáng procedural (`studio-bright`, `luxury-dark`, `warm-editorial`, `daylight-loft`), 3 kiểu nền/bục (`pedestal`, `cyclorama`, `grid`), khung đo kích thước (cm), nút chuyển góc camera nhanh (`front`, `hero`, `side`, `top`, `back`), chụp ảnh PNG và xuất file `.glb`.
2. **Hotspots tương tác 3D:** Điểm ghim 3D gắn chặt vào từng bộ phận (tự di chuyển theo bộ phận khi tách lớp), click vào mở thẻ thông số (chất liệu / kích thước / tính năng) và lia camera mượt tới vị trí bộ phận đó.
3. **Material & Color Configurator + Exploded View:**
   - Chọn Colorway gợi ý theo sản phẩm hoặc click trực tiếp từng bộ phận trên canvas 3D để đổi màu, đổi chất liệu (`matte`, `satin`, `glossy`, `metallic`, `glass`, `leather`, `fabric`), chỉnh `metalness` & `roughness`.
   - Thanh kéo **Exploded View (0% → 100%)** kèm nút Play/Reset animation tách rời các bộ phận mượt mà theo `explodeVector`.
4. **Agent Trace & AI Refine:**
   - Ngăn trượt hiển thị log thời gian thực của Codex & DeepSeek Harness qua SSE.
   - Ô nhập prompt tinh chỉnh tiếp mô hình 3D hiện tại (`POST /api/jobs/:id/refine`).

## 4. Hợp đồng API (Backend `http://localhost:3001` <-> Frontend Vite proxy `/api` & `/assets`)
- `GET /api/health` -> `{ ok, codexAvailable, dshAvailable, dshModel, configuredProviders: string[] }`
- `GET /api/samples` -> `{ samples: ProductBlueprint[] }`
- `POST /api/jobs` (multipart: `image`, `mode`, `prompt?`, `provider?`, headers tùy chọn `x-provider-key`) -> `{ jobId, imageUrl, initialStep }`
- `GET /api/jobs/:id` -> `{ job }`
- `GET /api/jobs/:id/stream` (SSE: `event: trace | blueprint | glb | done | error`)
- `POST /api/jobs/:id/refine` (JSON: `{ instruction: string, blueprint: ProductBlueprint }`) -> `{ blueprint, traceStep }`

## 5. Phong cách thiết kế UI
- High-craft Industrial Product Studio (cảm hứng Apple Product Viewer / Spline / Linear).
- Tương phản rõ ràng, bảng điều khiển nổi translucent gọn nhẹ không che sản phẩm, không dùng màu neon tím generic.
- Hỗ trợ hoàn toàn tiếng Việt tự nhiên cho giao diện.

## 6. Ghi chú bổ sung từ Dot / ChatGPT
*(Chưa có bổ sung mới — sẽ cập nhật tại đây ngay khi người dùng gửi thêm.)*
