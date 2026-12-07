# 03. Công Nghệ Bên Trong / Tech Stack & System Architecture

> Tài liệu kiến trúc hệ thống kỹ thuật cho **MERIDIAN LOGISTICS v6.0** — đối chiếu trực tiếp với `package.json`, `vite.config.ts`, `src/graphics/`, `src/engines/`, `backend/Meridian.sln`, và `docker-compose.yml`.

---

## 1. Bảng Công Nghệ Thực Tế / Verified Technology Stack

### Frontend SPA (`meridian-logistics/package.json`)
| Tầng / Layer | Công nghệ / Package | Phiên bản thực tế / Exact Version | Vai trò / Responsibility |
| :--- | :--- | :--- | :--- |
| **UI Runtime** | `react`, `react-dom` | `^19.2.0` | Declarative UI, `React.lazy` + `Suspense` code splitting |
| **Language** | `typescript` | `^5.8.3` | Strict mode (`strict: true`, `noUnusedLocals`, `noUnusedParameters`, `ES2022`) |
| **3D Graphics Engine** | `three`, `@types/three` | `^0.187.0` | WebGL2 PBR rendering, InstancedMesh, custom GLSL ShaderMaterials, PMREM IBL |
| **Styling System** | `tailwindcss`, `@tailwindcss/vite` | `^4.1.4` | CSS custom property theming (`[data-theme='dark'|'light']`), A4 `@media print` |
| **Build & Bundler** | `vite`, `@vitejs/plugin-react` | `^6.3.5` / `^4.4.1` | Manual chunk graph (`react`, `three`, `graphics-aaa`, `workbench-deep`, `engines`, `data`, `qrcode`) |
| **QR & Trade Docs** | `qrcode`, `@types/qrcode` | `^1.5.4` / `^1.5.5` | Offline SVG/Canvas QR generation for Bill of Lading & NAPAS 247 VietQR |
| **Unit Testing** | `vitest` | `^3.1.2` (runtime `3.2.7`) | 12 test suites verifying hydrostatics, bin-packing, FTA tax, Living World & docs |

### Backend & Infrastructure (`backend/` & `docker-compose.yml`)
| Tầng / Layer | Công nghệ / Stack | Cấu hình thực tế / Actual Configuration |
| :--- | :--- | :--- |
| **API Host** | `.NET 10` Minimal API (`Meridian.Api`) | `TargetFramework: net10.0`, `Nullable: enable`, `TreatWarningsAsErrors: true`, RFC 7807 `AddProblemDetails()` |
| **Domain Core** | `Meridian.Domain` (Clean Architecture) | 8 singleton services (`FreightQuote`, `VietnamCustoms`, `ContainerBalance`, `CorridorReroute`, `IncotermsAllocation`, `PortCorridorTelemetry`, `VesselHydrostatics`, `BerthSlotLock`) |
| **Backend Testing** | `xUnit` + `WebApplicationFactory<Program>` | `Meridian.Api.Tests` (34 API integration tests + 4 golden-vector parity tests = 38 tests) |
| **Database & Cache** | `postgres:16-alpine`, `redis:7-alpine` | PostgreSQL 16 (audit ledger) + Redis 7 (`--appendonly yes`, `128mb`, `allkeys-lru`) |
| **Edge Gateway** | Nginx Container (`meridian-web`) | Static SPA serving (`:8080`) + `/api/*` reverse proxy to `.NET 10` (`:5080`) |

---

## 2. Kiến Trúc Phân Tầng / Modular System Architecture

```text
+-----------------------------------------------------------------------------+
|  BROWSER CLIENT — React 19 + TypeScript + Tailwind CSS v4 (Strict CSP)      |
|                                                                             |
|  [src/App.tsx] — Archetype A3 Control Tower Shell (52px Masthead + Dock)    |
|     |                                                                       |
|     +--> Lazy: MaritimePort3DStage (Persistent WebGL2 Canvas)               |
|     |      |-- StudioStageRuntime (Dual-Tier GPU / SwiftShader Loop)        |
|     |      |-- portSceneBuilder.ts (4 GLSL Shaders, 18+ PBR Maps, 3 STS)    |
|     |      |-- livingPortActors.ts (OCR Portal, 2 Straddle AGVs, ASD Tug)   |
|     |      +-- portActivityDirector.ts (4-Phase Pure Choreography FSM)      |
|     |                                                                       |
|     +--> Lazy: MaritimeInspectorRail (330px, 5 Tabs: Hydro/Stow/Lane/...)   |
|     +--> Lazy: DeepStudioDrawer (7 Workbenches + TradeDocStudio A4 Print)   |
|     +--> Lazy: ProjectDocsDrawer (4 Standalone ?raw Docs, Zero-XSS JSX)     |
|     |                                                                       |
|     +--> Pure Domain Engines (src/engines/*)                                |
|            navalHydrostaticsEngine | maritimePort3dEngine | apiClient       |
|            containerPackingEngine  | customsDutyEngine    | freight         |
|            incotermsMatrixEngine   | rerouteSimulatorEngine                 |
+-------------------------------+---------------------------------------------+
                                |
          [Deterministic Twin (Default)]  OR  [Same-Origin /api/v1/* (?api=live)]
                                |
+-------------------------------v---------------------------------------------+
|  .NET 10 CLEAN ARCHITECTURE BACKEND (backend/Meridian.sln)                  |
|                                                                             |
|  Meridian.Api (Program.cs — 10 Endpoints, Security Headers, Validation)     |
|     |-- GET  /health                       |-- POST /api/v1/vessel/hydrostatics
|     |-- GET  /api/v1/corridors/ports       |-- POST /api/v1/vessel/admiralty-propulsion
|     |-- POST /api/v1/quotes/freight        |-- POST /api/v1/berths/lock (409 + Idempotency)
|     |-- POST /api/v1/customs/landed-cost   |-- POST /api/v1/incoterms/allocate
|     |-- POST /api/v1/containers/balance-check
|     +-- POST /api/v1/corridors/reroute                                      |
|                                                                             |
|  Meridian.Domain (Shared Bit-Exact Logic verified via tests/golden_vectors.json)
|  Infrastructure: PostgreSQL 16 + Redis 7 (docker-compose.yml)               |
+-----------------------------------------------------------------------------+
```

### Chiến lược Code Splitting (`vite.config.ts`)
Cấu hình `rollupOptions.output.manualChunks` tách riêng các nhóm nặng để giữ entry chunk gọn nhẹ và tải theo nhu cầu (`React.lazy`):
- `react`: `react`, `react-dom`, `scheduler`
- `three`: `node_modules/three` (chỉ tải cùng sân khấu 3D)
- `graphics-aaa`: `src/graphics/*`, `portSceneBuilder.ts`, `MaritimePort3DStage.tsx`
- `workbench-deep`: `MaritimeInspectorRail`, `DeepStudioDrawer`, `PortRerouteLab`, `Container3DPacker`, `CustomsDutyCalculator`, `IncotermsChainLab`, `FreightQuoteEngine`, `TradeDocStudio`, `BillOfLadingPrint`
- `engines` & `data`: Các engine tính toán thuần và danh mục tuyến biển
- `qrcode`: Thư viện tạo QR chỉ tải khi mở chứng từ / VietQR
- `ProjectDocsDrawer`: Lazy chunk độc lập chứa bộ đọc Markdown và 4 file `docs/01..04.md?raw`

---

## 3. Động Cơ Đồ Họa 3D & Vật Lý / 3D Rendering & Physics Engines

### A. 4 Custom GLSL Shaders (`src/graphics/`)
1. **`WaterFresnelGLSL` (`glslShaderLibrary.ts`):** Sóng Gerstner 4-octave có giảm chấn theo khoảng cách chân trời (`damp = 1 / (1 + dist * 0.0085)`), ánh sáng phản chiếu GGX mặt trời/mặt trăng, phản xạ chân trời theo góc Fresnel, biên độ sóng động `uStormChop` cho bão cấp 8, và vệt sóng chữ V **Kelvin wakes** cập nhật trực tiếp từ 2 tàu lai dắt qua mảng uniform `TUG_WAKE_BUFFER` (cấp phát sẵn, 0 cấp phát mới trong rAF).
2. **`AtmosphericSkyGLSL` (`glslShaderLibrary.ts`):** Bầu trời tán xạ Rayleigh/Mie đồng bộ 1:1 với giờ trong ngày (`06:00–21:00`) và độ phủ mây `uCloudCoverage`.
3. **`TerrainSplatFogGLSL` (`terrainSplatFogShader.ts`):** Địa hình mũi cửa sông Cái Mép (`EstuaryHeadlandAsset`) trộn texture theo cao độ/độ dốc và sương mù chân trời đồng bộ `FogExp2`.
4. **`VolumetricFieldGLSL` (`glslShaderLibrary.ts`):** Lớp trường sức nổi X-Ray Hydrostatics (`xrayRig.buoyancyFieldMat`) nhấp nháy quanh thân tàu khi bật chế độ `X-Ray GM`.

### B. Procedural PBR & Zero-PointLight Lighting Rig
- **18+ Procedural PBR Texture Maps (`maritimePbrTextures.ts` & `proceduralPbrFoundry.ts`):** Sinh trực tiếp `normalMap` (bộ lọc Sobel trên mảng `Float32Array` heightmap), `roughnessMap`, `metalnessMap` và albedo CanvasTexture cho thép sóng container, vỏ tàu 14,000-TEU, bê tông cầu bến, vạch kẻ an toàn, tháp lái, và bảng ma trận LED Cổng Hải Quan OCR (`VNCMT OCR-04`). Không fetch bất kỳ asset ảnh nào từ CDN bên ngoài.
- **0 PointLights Architecture:** Toàn bộ cảnh sử dụng duy nhất `SkyDiurnalPMREM` (IBL môi trường) + `1 Sun DirectionalLight` (shadow map) + `1 Moon DirectionalLight` (no shadow) + `1 HemisphereLight` + `FogExp2`. Tất cả đèn tàu, đèn xe khung nâng AGV, rèm tia laser Cổng OCR và tia LiDAR dùng emissive / additive materials thay vì PointLight để tránh suy giảm FPS trên shader phần mềm.

### C. Phương Trình Vật Lý & Kiểm Chứng Chéo (`tests/golden_vectors.json`)
Tất cả phương trình được kiểm chứng sai số khớp giữa **TypeScript (`Vitest`)** và **`.NET 10` (`xUnit`)**:

```text
1. SOLAS VGM Metacentric Height:
   GM = KM - KG - FSC >= 0.15 m
   where KG  = (W_lightship * KG_lightship + sum(w_i * z_i)) / Delta
         FSC = FSM / Delta

2. Exact Transverse Heel (1:1 coupled to 3D vesselGroup.rotation.z):
   theta = atan( sum(w_i * y_i) / (Delta * GM) )
   GZ    = GM * sin(|theta|)

3. Longitudinal Trim:
   Delta_T = sum(w_i * (x_i - LCF)) / (MCT_1cm * 100)

4. Cubic Admiralty Propulsion & IMO VLSFO Carbon Law:
   F_day(v)      = F_ref * (v / v_ref)^3
   F_voyage(v,d) = F_day(v) * (d / (24 * v)) = (F_ref / (24 * v_ref^3)) * v^2 * d
   CO2_tonnes    = F_voyage * 3.114
```

### D. Xếp Container 3D & Thuế Hải Quan Việt Nam Xếp Chồng
- **Bin Packing (`containerPackingEngine.ts`):** Sắp xếp ưu tiên SKU `stackable` lớn/nặng đặt tầng đáy trước -> ghép vào cột hiện có cùng SKU -> mở cột mới trong bay ngang -> mở bay mới theo chiều dài `X` tối ưu hóa độ phủ chiều rộng `W` (chọn xoay `L x W` hoặc `W x L`). Tính trọng tâm 3 trục `CG-X/Y/Z %` và kiểm tra 5 mã lỗi SOLAS (`OVERWEIGHT_PAYLOAD`, `OVERSIZE_CARGO`, `LONGITUDINAL_IMBALANCE`, `LATERAL_IMBALANCE`, `HIGH_VERTICAL_CG`).
- **Vietnam Customs Cascading Tax (`customsDutyEngine.ts`):**
  - `CIF = FOB + Freight + Insurance`
  - `ImportDuty = CIF * dutyRate(HS, Regime)`
  - `SCT (TTDB) = (CIF + ImportDuty) * sctRate`
  - `ImportVAT  = (CIF + ImportDuty + SCT) * vatRate (8% | 10%)`
  - `LandedCost = CIF + ImportDuty + SCT + ImportVAT + LocalClearanceFees`

---

## 4. Chiến Lược 60 FPS & Chống Lag SwiftShader / 60 FPS Anti-Lag Strategy

Lớp `StudioStageRuntime` (`src/graphics/studioStageRuntime.ts`) tự động phát hiện GPU phần cứng hay trình kết xuất phần mềm (`swiftshader|llvmpipe|softpipe|mesa offscreen|swrast`) để chọn cấu hình tối ưu:

| Cơ chế / Mechanism | Hardware GPU (`high-gpu`) | Software / Headless (`balanced-swiftshader`) |
| :--- | :--- | :--- |
| **Pixel Ratio (DPR)** | `min(nativeDpr, 1.5)` (integrated GPU `<= 1.25`, adaptive step-down nếu `frameMsEma > 24 ms`) | Giới hạn cứng `swiftshaderMaxDpr: 0.58` |
| **Shadow Map** | `2048 x 2048` `PCFSoftShadowMap`, `autoUpdate = true` | `512 x 512` `PCFShadowMap`, `autoUpdate = false` (chỉ re-bake khi gọi `invalidateShadows()`) |
| **Frame Pacing** | Full 60 FPS `requestAnimationFrame` | `setTimeout` + rAF với `minFrameIntervalMs: 175` |
| **GPU Backpressure** | WebGL2 `fenceSync` (`SYNC_GPU_COMMANDS_COMPLETE`, cap `180 ms`) | WebGL2 `fenceSync` (cap `2400 ms`) chống nghẽn command buffer |
| **Zero-Alloc rAF** | `StageScratchPool` (`vec3A..D`, `mat4A..B`, `raycaster`) + `TUG_WAKE_BUFFER` + `clampedDt <= 0.05s` | Giống 100% — 0 GC pause trong vòng lặp render |
| **Zero-GPU Idle Pause** | Tự động dừng render khi `document.hidden`, ngoài viewport (`IntersectionObserver 0.05`), đang scroll burst (`260 ms`), hoặc khi nhận sự kiện `tvt:pause-bg-webgl` (ví dụ mở **Docs Reader** -> **0% GPU**). | Giống 100% |
| **Memory Hygiene** | `DisposableRegistry` giải phóng triệt để toàn bộ Geometry, Material, Texture, PMREM & Renderer khi unmount. | Giống 100% |

---

## 5. Bảo Mật OWASP, Strict CSP & Chế Độ Dual-Mode API / Security & Concurrency

- **OWASP Strict CSP (`index.html`):**
  `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob: https://img.vietqr.io; connect-src 'self' data: blob:; object-src 'none'; base-uri 'self';`
- **Zero-XSS Frontend Guarantee:** Không dùng `dangerouslySetInnerHTML`, không `innerHTML`, không `eval`, không `new Function`. Bộ đọc tài liệu `ProjectDocsDrawer.tsx` phân tích Markdown trực tiếp thành cây React JSX thuần và chỉ cho phép giao thức liên kết an toàn (`https`, `http`, đường dẫn tương đối).
- **Backend Security Headers (`Program.cs`):** Gắn cứng `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options: DENY`, và chuẩn hóa lỗi đầu vào bằng RFC 7807 `Results.ValidationProblem`.
- **Zero-Error Dual-Mode API (`src/engines/apiClient.ts`):** Mặc định khởi động ở chế độ `deterministic-twin` (không bắn `fetch('http://localhost:...')` gây lỗi console trên GitHub Pages). Khi có `?api=live` hoặc người dùng bấm chuyển sang `LIVE API` trong môi trường Docker/Vite proxy, client tự động `probeSameOriginLiveApi()` qua `/health` và định tuyến `POST /api/v1/berths/lock` với header `Idempotency-Key` và xử lý đầy đủ `201 / 200 / 409 / 404`.
