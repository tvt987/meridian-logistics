# 04. Kỹ Năng Kỹ Thuật Đã Dùng / Engineering Skills Matrix

> Bản đồ năng lực kỹ thuật cấp **Solution Architect & Senior/Master Full-Stack Engineer** được chứng minh trực tiếp qua từng module mã nguồn của **MERIDIAN LOGISTICS v6.0** — mọi kỹ năng đều gắn chặt với tệp mã nguồn và bằng chứng kiểm thử thực tế.

---

## 1. Tổng Hợp Ma Trận Năng Lực / Competency Matrix

| Trụ cột kỹ năng / Domain Pillar | Cấp độ / Level | Bằng chứng thực thi trong dự án / Codebase Proof |
| :--- | :--- | :--- |
| **Full-Stack Clean Architecture (`.NET 10` + React 19)** | Architect / Master | Tách bạch `Meridian.Domain` vs `Meridian.Api` (`TreatWarningsAsErrors`), 8 singleton domain services, 10 REST endpoints, Dual-Mode `apiClient.ts` (`DETERMINISTIC TWIN` & `LIVE API`), Docker Compose 4 container. |
| **High-Concurrency & Idempotency Engineering** | Senior / Master | Cơ chế khóa cầu bến lạc quan (`BerthSlotLockService` + `acquireDeterministicBerthLock`) dùng `Idempotency-Key`, phân biệt rõ `201 Created`, `200 OK` replay, `409 Conflict` chống tranh chấp & sai lệch khóa. |
| **Cross-Language Parity & Contract Testing** | Architect | Bộ chuẩn `tests/golden_vectors.json` kiểm chứng sai số bit-exact giữa TypeScript (`Vitest`) và C# `.NET 10` (`xUnit`), kèm đặc tả `docs/openapi.yaml` (OpenAPI 3.1) và 2 tài liệu ADR. |
| **Real-Time 3D Graphics, GLSL & Procedural PBR** | Senior / Master | Three.js r187, 4 custom GLSL shaders (`WaterFresnelGLSL`, `AtmosphericSkyGLSL`, `TerrainSplatFogGLSL`, `VolumetricFieldGLSL`), 18+ procedural PBR maps (Sobel normal synthesis), `SkyDiurnalPMREM`, 0 PointLights. |
| **Browser Performance & GPU Systems** | Senior / Master | `StudioStageRuntime` (dual-tier GPU/SwiftShader, WebGL2 `fenceSync` backpressure, zero-alloc `StageScratchPool`, `InstancedMesh`, demand-cached shadows, `tvt:pause-bg-webgl` 0% GPU modal pause). |
| **Naval Hydrostatics, OR & Trade Domain Math** | Domain Architect | Closed-form SOLAS VGM (`GM/KG/KM/FSC/Heel/Trim`), Cubic Admiralty Fuel Law (`v^3`), 3D multi-SKU bay-column bin-packing & axle beam mechanics, Vietnam cascading Duty/SCT/VAT & Incoterms 2020. |
| **OWASP Security & Zero-Proxy QA** | Senior / Master | Strict CSP, zero `dangerouslySetInnerHTML`/`innerHTML`/`eval`, pure-JSX Markdown AST renderer, 162+ Vitest + 38 xUnit tests, Playwright headless visual & overflow QA (`1440x900` & `390x844`). |

---

## 2. Kiến Trúc Hệ Thống & Backend `.NET 10` / Distributed Systems & Backend Architecture

- **Clean Architecture & Dependency Inversion (`backend/Meridian.sln`):** Toàn bộ nghiệp vụ lõi (thủy tĩnh học, thuế hải quan, xếp container, đứt gãy tuyến biển, phân bổ Incoterms, khóa cầu bến) nằm trong `Meridian.Domain` với các interface rõ ràng (`IVesselHydrostaticsService`, `IBerthSlotLockService`, `IVietnamCustomsService`, ...), tách biệt hoàn toàn khỏi tầng HTTP trong `Meridian.Api/Program.cs`.
- **Idempotency & Optimistic Concurrency Design:** Áp dụng tư duy chống double-spending thực chiến vào bài toán đặt cầu bến cảng nước sâu (`POST /api/v1/berths/lock`):
  - Lưu vết `Idempotency-Key` kèm `(berthId, vesselName)` để trả về `200 OK` (idempotent replay) khi client retry do đứt mạng.
  - Từ chối ngay bằng `409 Conflict` khi cùng `Idempotency-Key` bị tái sử dụng cho tàu/cầu bến khác, hoặc khi cầu bến đã có tàu khác giữ trong cửa sổ 24h.
- **Zero-Error Resilient Client Architecture (`src/engines/apiClient.ts`):** Tự động phát hiện môi trường tĩnh (`github.io`) để chạy `Deterministic Twin` với 0 lỗi mạng, đồng thời hỗ trợ chuyển đổi mượt sang same-origin `/api/v1/*` trong môi trường Nginx/Docker mà không thay đổi trải nghiệm người dùng.
- **API Governance & Observability:** Chuẩn hóa lỗi đầu vào bằng RFC 7807 `ValidationProblemDetails`, cung cấp endpoint `/health` báo cáo runtime `.NET 10` và số lượng danh mục đã nạp, đóng gói sẵn 4 dịch vụ (`web`, `api`, `postgres:16-alpine`, `redis:7-alpine`) trong `docker-compose.yml` có healthcheck đầy đủ.

---

## 3. Đồ Họa 3D Thời Gian Thực, GLSL & Living World / 3D Graphics & Spatial UX

- **Lập trình Shader GLSL Thuần (`src/graphics/glslShaderLibrary.ts`, `terrainSplatFogShader.ts`):** Tự viết vertex/fragment shader cho mặt nước đại dương Gerstner 4-octave, phản xạ Fresnel, sóng chữ V Kelvin theo tọa độ thời gian thực của tàu lai dắt, bầu trời tán xạ khí quyển, địa hình cửa sông và trường sức nổi Volumetric X-Ray.
- **Procedural PBR Texture Synthesis (`src/graphics/maritimePbrTextures.ts`):** Dùng toán tử Sobel trên heightmap `Float32Array` để sinh normal map thép sóng container, thép vỏ tàu, bê tông cảng và bản đồ độ nhám/kim loại ngay trong trình duyệt — không cần tệp `.png`/`.hdr` nặng hàng chục MB.
- **Kinematic Animation & Pure Choreography State Machines (`portActivityDirector.ts`, `livingPortActors.ts`, `maritimePort3dEngine.ts`):**
  - Thiết kế máy trạng thái thuần khiết (pure functional state machines) cho 2 cẩu bờ giàn STS 8 pha và 4 pha cảng tự động Living World (`Tug & Berth`, `STS Crane Hoist`, `Straddle AGVs`, `OCR Customs`), kiểm thử 100% bằng unit test không cần DOM hay WebGL context.
  - Hỗ trợ nhường quyền mượt (clean handoff): `STS-01` tự động dừng chu trình demo ngay khi người dùng raycast bấm chọn một ô bay 3D cụ thể.
- **Instanced Rendering & Resource Lifecycle:** Gom nhóm các container trên boong (`containerInstancedDry`, `Reefer`, `Hazmat`), thanh giằng giàn thép cẩu (`buildInstancedStruts`), khung Cổng Hải Quan OCR, 16 bánh xe Straddle-Carrier AGV và 30 vạch dẫn đường AGV vào `THREE.InstancedMesh` để giảm tối đa số lượng draw calls, kết hợp `DisposableRegistry` triệt tiêu rò rỉ VRAM.

---

## 4. Toán Học Chuyên Ngành, Vật Lý & Nghiệp Vụ Chuỗi Cung Ứng / Applied Physics & Domain Engineering

- **Thủy tĩnh học Hàng hải (Naval Architecture):** Xây dựng bộ giải SOLAS VGM (`GM = KM - KG - FSC`), tính mô-men nghiêng ngang và dọc, góc nghiêng `atan`, cánh tay đòn phục hồi `GZ`, và bộ tối ưu `computeBalancedStowPlan` (xếp container nặng xuống tầng thấp, ghép cặp đối xứng mạn trái/phải để triệt tiêu mô-men nghiêng).
- **Kinh tế Vận tải Biển & Phát thải Carbon:** Mô hình hóa định luật lực đẩy Admiralty bậc 3 (`F_day ~ v^3`, `F_voyage ~ v^2 * d`), hệ số phát thải IMO VLSFO (`3.114`), chi phí carbon `EU-ETS`, phí kênh đào và chi phí nằm chờ (demurrage).
- **Tối ưu Hóa Tổ Hợp 3D (Operations Research):** Thuật toán heuristic xếp thùng 3D đa SKU (`containerPackingEngine.ts`) có xét xoay 90 độ, ràng buộc chồng tầng (`stackable`), tải trọng tối đa, tính trọng tâm 3 chiều và phản lực dầm tĩnh học trên trục Kingpin / Rear Tandem theo chuẩn CTU Code & SOLAS e-VGM.
- **Nghiệp vụ Thương mại Quốc tế Việt Nam:** Triển khai chính xác công thức thuế xếp chồng Hải quan Việt Nam (`CIF -> Duty -> SCT -> VAT 8%/10%`) trên 5 chế độ thuế (`MFN`, `EVFTA`, `CPTPP`, `RCEP`, `ACFTA`) và logic tách điểm chuyển rủi ro / chi phí của 7 điều kiện Incoterms 2020.

---

## 5. Tối Ưu Hiệu Năng, Bảo Mật & Kiểm Thử Tự Động / Performance, Security & QA Rigor

- **Kiểm soát Hiệu năng Trình duyệt:**
  - `StudioStageRuntime` dùng WebGL2 `fenceSync` chống ùn ứ lệnh GPU, `clampDeltaTime <= 0.05s`, exponential damping (`1 - exp(-k * dt)`) độc lập tốc độ khung hình, và sự kiện `tvt:pause-bg-webgl` ngắt 100% tải GPU khi người dùng đọc tài liệu.
  - Phân mảnh bundle thông minh (`React.lazy` + Vite `manualChunks`) giúp entry JS nhẹ, tải `three` và các Deep Studio theo yêu cầu.
- **Bảo mật Front-to-Back (OWASP Hygiene):**
  - Strict CSP chặn inline script và object/base injection; không dùng `dangerouslySetInnerHTML`, `innerHTML`, `eval`.
  - Xây dựng trình kết xuất Markdown sang JSX thuần (`ProjectDocsDrawer.tsx`) có kiểm duyệt giao thức URL an toàn.
  - Header bảo mật phía API (`nosniff`, `DENY`, `strict-origin-when-cross-origin`).
- **Kỷ luật Kiểm thử Zero-Proxy (Verification Rigor):**
  - **Frontend:** 12 bộ test Vitest (162+ tests) bao phủ toàn bộ engine tính toán, 4 pha Living World, golden vectors, và chất lượng tài liệu nhúng.
  - **Backend:** 38 bộ test xUnit + `WebApplicationFactory<Program>` kiểm thử tích hợp HTTP thật, validation 400, xung đột 409 và đối chiếu `golden_vectors.json`.
  - **Visual & Responsive E2E:** Kiểm tra tự động trên Playwright Chromium (SwiftShader) ở cả hai khung hình `1440x900` (Desktop) và `390x844` (Mobile) với tiêu chí `0` console error, `0` page error, `0px` horizontal overflow và nghiệm thu hình ảnh trực tiếp.
