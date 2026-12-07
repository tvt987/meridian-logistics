# 01. Tổng Quan Dự Án / Project Overview — MERIDIAN LOGISTICS v6.0

> **Phiên bản / Release:** Cái Mép Deep-Water Port & 14,000-TEU SOLAS Hydrostatics Control Tower (`meridian-logistics` v5.0.0 package / `CAI MEP TWIN v6.0` UI)
> **Tác giả / Architect:** Trương Văn Tình — Solution Architect & Full-Stack `.NET` / React Engineer (`github.com/tvt987`)

---

## 1. Tóm Tắt Điều Hành / Executive Summary

### Tiếng Việt
**MERIDIAN LOGISTICS v6.0** là nền tảng **Bản Sao Số Cảng Nước Sâu Cái Mép – Thị Vải (VNCMT · Cầu bến CM-04)** kết hợp **Tháp Điều Hành Hàng Hải (Maritime Control Tower)** full-stack theo chuẩn Clean Architecture. Hệ thống hợp nhất trực tiếp các năng lực cốt lõi sau trong một không gian làm việc thống nhất:

- **Sân khấu 3D PBR 60 FPS thời gian thực (Three.js r187 + 4 GLSL shaders):** Mô phỏng tàu container 14,000-TEU `MV MERIDIAN VANGUARD` neo tại cầu bến CM-04, 3 cẩu bờ giàn khung STS (`STS-01`, `STS-02`, `STS-03`), tàu lai dắt chân vịt phương vị ASD đẩy cập cầu tạo sóng bọt mũi & sóng chữ V Kelvin, cùng hệ sinh thái cảng tự động **Living World** gồm 2 xe khung nâng điện tự hành Straddle-Carrier AGV, Cổng Hải Quan Quang Học OCR & Cân Tải tự động quét tia laser xanh, và Drone Quad-Rotor kiểm kê LiDAR.
- **Động cơ Thủy tĩnh học Tàu thủy SOLAS VGM & Lực đẩy Admiralty Bậc 3:** Tính toán giải tích chính xác chiều cao tâm nghiêng `GM = KM - KG - FSC >= 0.15 m`, góc nghiêng `theta` liên kết 1:1 vào góc roll 3D của thân tàu, độ chúi mũi/lái `trim`, cùng định luật tiêu hao nhiên liệu bậc 3 (`F_day ~ v^3`) và thuế carbon EU-ETS.
- **Chuỗi Công cụ Thương mại & Chuỗi Cung ứng Quốc tế:** Xếp container 3D (`Container3DPacker`) kiểm định trục tải trọng SOLAS e-VGM, tính thuế hải quan Việt Nam xếp chồng (`MFN / EVFTA / CPTPP / RCEP / ACFTA`), ma trận phân bổ chi phí – rủi ro **Incoterms 2020** (`EXW` đến `DDP`), mô phỏng đứt gãy tuyến biển (Biển Đỏ / Cát Lái / USWC), khóa cầu bến chống tranh chấp (`HTTP 409 Conflict` + `Idempotency-Key`), báo giá IATA/FCL/LCL, thanh toán MBBank VietQR và in bộ chứng từ A4 (`B/L`, `Invoice`, `Packing List`).
- **Song sinh Full-Stack React 19 + `.NET 10`:** Dùng chung bộ vector kiểm chứng `tests/golden_vectors.json` khớp chính xác giữa TypeScript (`Vitest`) và `.NET 10` (`xUnit` + `WebApplicationFactory`), vận hành mượt cả ở chế độ `DETERMINISTIC TWIN` (không cần backend khi triển khai tĩnh) lẫn `LIVE API` (Docker Compose + PostgreSQL 16 + Redis 7).

### English
**MERIDIAN LOGISTICS v6.0** is a full-stack **Cai Mep – Thi Vai Deep-Water Port Digital Twin (VNCMT · Berth CM-04)** and **Maritime Control Tower** engineered with **React 19 + TypeScript + Three.js PBR** on the client and a **Clean Architecture `.NET 10` Minimal API** (`Meridian.Domain` + `Meridian.Api`) on the server.

It unifies real-time 3D port operations choreography, closed-form **SOLAS Chapter VI VGM naval hydrostatics**, **Cubic Admiralty bunker fuel & EU-ETS carbon modeling**, **3D multi-SKU container stuffing & axle load compliance**, **Vietnam HS/FTA cascading customs landed-cost calculation**, **Incoterms 2020 cost/risk allocation**, **multimodal disruption rerouting**, and **optimistic concurrency berth slot locking (`HTTP 409 Conflict`)** inside a single deterministic workspace.

---

## 2. Bài Toán Thực Tế / Real-World Domain Problems Solved

| Lĩnh vực / Domain | Vấn đề thực tế / Operational Pain Point | Giải pháp trong Meridian v6.0 / Implemented Solution |
| :--- | :--- | :--- |
| **Vessel Stability & SOLAS VGM** | Xếp container lệch mạn (asymmetric wing stowage) hoặc xếp hàng nặng lên tầng cao làm giảm `GM` dưới ngưỡng an toàn SOLAS (`0.15 m`) và gây nghiêng thân tàu nguy hiểm (`> 4.5 deg`). | Tính toán thủy tĩnh học giải tích tức thì (`computeVesselStability` & `computeSolasHydrostatics`), gắn 1:1 góc nghiêng `heelAngleRad` vào 3D mesh tàu, tích hợp nút `Inject Starboard Imbalance` và bộ tối ưu `Auto-Trim` đưa góc nghiêng về `< 0.5 deg`. |
| **Port Choreography & Yard Bottlenecks** | Điều phối cảng nước sâu phải đồng bộ cùng lúc tàu lai dắt cập bến, cẩu STS, xe khung nâng tự hành AGV và cổng soi chiếu hải quan OCR; lệch nhịp gây ùn tắc cầu bến và đội phí lưu tàu demurrage (`$38,000/ngày`). | Bộ điều phối `portActivityDirector.ts` & `livingPortActors.ts` mô phỏng 4 pha vận hành đồng bộ: `Tug & Berth -> STS Crane Hoist -> Straddle AGVs -> OCR Customs` cùng cơ chế khóa slot cầu bến `CM-03/04/05` bằng `Idempotency-Key`. |
| **Sea-Lane Shocks & Carbon Cost** | Đứt gãy Kênh đào Suez (vòng Mũi Hảo Vọng `+3,500 nm`, `+12 ngày`), ùn tắc Cát Lái (`+4 ngày`) hay đình công Bờ Tây Mỹ USWC (`+9 ngày`) làm biến động mạnh chi phí nhiên liệu, vốn lưu động và phạt SLA. | Mô phỏng Admiralty bậc 3 (`F_day ~ v^3`, hệ số phát thải `3.114 t CO2 / t VLSFO`, EU-ETS) và `PortRerouteLab` so sánh trực diện `Ocean Direct` vs `Sea-Air Hybrid (DXB/SIN)` vs `Direct Air Freight`. |
| **Container Stuffing & Axle Imbalance** | Nhiều doanh nghiệp xuất khẩu xếp hàng theo cảm tính dẫn đến lệch trọng tâm `CG-X / CG-Y / CG-Z`, quá tải trục đầu kéo/rơ-moóc hoặc vi phạm SOLAS e-VGM khi hạ bãi. | Thuật toán xếp 3D bay-column (`containerPackingEngine.ts`) hỗ trợ xoay ngang 90 deg, phân biệt hàng `stackable` / non-stackable, đo phân bổ trục Kingpin vs Rear Tandem và cổng kiểm duyệt SOLAS `PASS / FAIL`. |
| **Vietnam FTA Tariff & Incoterms Risk** | Tính thuế nhập khẩu vào Việt Nam dễ sai công thức xếp chồng `CIF -> Thuế NK -> TTĐB (SCT) -> VAT (8%/10%)` và bỏ lỡ ưu đãi C/O (`EVFTA`, `CPTPP`, `RCEP`, `ACFTA Form E`). | Động cơ `customsDutyEngine.ts` + `incotermsMatrixEngine.ts` đối chiếu đồng thời 5 biểu thuế (`MFN` + 4 FTA) trên 6 nhóm mã HS thực tế và 7 điều kiện Incoterms 2020 qua 8 chặng giao nhận. |

---

## 3. Các Năng Lực Cốt Lõi / Flagship Capabilities

| Phân hệ / Module | Mã nguồn chính / Primary Source | Thông số thực tế / Verified Specifications |
| :--- | :--- | :--- |
| **3D Deep-Water Port Theater** | `src/components/MaritimePort3DStage.tsx`, `src/engines/portSceneBuilder.ts` | Berth `CM-04` (VNCMT), tàu 14,000-TEU (80 FEU / 160 TEU active deck block: 4 bays x 5 cols x 4 tiers), 24 container khởi tạo cân bằng, 3 cẩu giàn STS, 2 tàu lai dắt, 4 shader GLSL, 18+ PBR texture nội sinh, 0 PointLights. |
| **Automated Smart Port Director** | `src/engines/portActivityDirector.ts`, `src/engines/livingPortActors.ts` | 4 pha tự động / thủ công (`Tug & Berth 9.0s`, `STS Crane Hoist 9.5s`, `Straddle AGVs 9.0s`, `OCR Customs 9.0s`), tàu lai dắt ASD, 2 xe khung nâng điện Straddle-Carrier AGV, Cổng Hải Quan OCR quét laser xanh & Drone LiDAR. |
| **SOLAS Hydrostatics & X-Ray** | `src/engines/navalHydrostaticsEngine.ts`, `src/engines/maritimePort3dEngine.ts` | Tính `GM`, `KM`, `KG`, `FSC`, `GZ`, `Heel (deg/rad)`, `Trim (m/deg)`, `Draft`, X-Ray Volumetric Buoyancy Envelope, xuất `RFC 7946 GeoJSON` và `JSON Manifest`. |
| **Deep Studio Workbenches** | `src/components/DeepStudioDrawer.tsx` + 7 studio con | `Corridors` (Reroute & Global Map), `3D Packer` (20'GP/40'GP/40'HC/40'RF), `Incoterms` (EXW–DDP), `VN FTA Tax` (MFN/EVFTA/CPTPP/RCEP/ACFTA), `Quote & B/L` (Freight Quote, Vault, Alerts, A4 Print, VietQR). |
| **Optimistic Berth Slot Lock** | `src/engines/apiClient.ts`, `backend/.../BerthSlotLockService.cs` | Khóa cầu bến độc quyền 24h (`CM-04`, `CM-03`, `CM-05`): trả `201 Created`, `200 OK` (Idempotent Replay), `409 Conflict` (tranh chấp tàu hoặc lệch khóa), `404 Not Found`. |
| **Clean Architecture `.NET 10` API** | `backend/src/Meridian.Api`, `backend/src/Meridian.Domain` | 10 REST endpoints (`/health`, `/api/v1/*`), 8 singleton domain services, RFC 7807 `ValidationProblemDetails`, `TreatWarningsAsErrors=true`, 38 xUnit integration & parity tests. |

---

## 4. Hệ Sinh Thái Thiết Bị Tự Động Hóa 3D Living World / Autonomous 3D Port Actors

Toàn bộ cầu bến Cái Mép vận hành như một cảng nước sâu tự động hóa tỷ lệ chuẩn được dẫn dắt bởi máy trạng thái thuần khiết (`portActivityDirector.ts`), không gây re-render React mỗi khung hình:

1. **Automated Optical-OCR Customs & Weighbridge Portal (`CAI_MEP_OPTICAL_OCR_CUSTOMS_PORTAL`):** Cổng giàn thép trắng – đen chuẩn công nghiệp bắc ngang làn container chính (`x = -10.8 m, z = -17.2 m`) kèm trụ đệm va sọc vàng đen, bảng ma trận LED 2 mặt (`VNCMT OCR-04`), bàn cân tải trọng âm sàn và rèm tia laser xanh lam quét tự động (`laserCurtainOpacity` & thanh quét ngang) ngay khi xe khung nâng chở container đi qua, chuyển đèn tín hiệu xanh ngọc `VGM CLEAR`.
2. **2 Articulated Unmanned Electric Straddle-Carrier AGVs (`STRADDLE-01`, `STRADDLE-02`):** Hai xe khung nâng điện không người lái cao `5.35 m` với tháp LiDAR 360 độ trên nóc, dải đèn LED xanh tự hành, 8 bánh bogie quay đồng bộ qua `InstancedMesh` và khung chụp spreader thủy lực nâng hạ container 40FT ngay bên trong vòm xe trên 2 làn độc lập không va chạm (`x = -10.8 m` và `-17.3 m`).
3. **Articulated Harbor Azimuth-Stern-Drive (ASD) Tugboat & MV MERIDIAN VANGUARD (14,000 TEU):** Tàu lai dắt chân vịt phương vị ASD áp mũi đệm cao su trực tiếp vào mạn phải tàu container 14,000-TEU để đẩy cập cầu `CM-04` với bọt mũi trắng xóa, hai họng đẩy chân vịt xoay phương vị và vệt sóng chữ V Kelvin cập nhật trực tiếp vào uniform `uBoatPos` của `WaterFresnelGLSL`.
4. **3 Articulated Lattice STS Gantry Cranes (`STS-01`, `STS-02`, `STS-03`):** `STS-01` và `STS-02` vận hành máy trạng thái 8 bước (`IDLE -> SLEW_TO_QUAY -> LOWER_SPREADER -> LATCH -> HOIST -> TROLLEY_OVER_BAY -> PLACE_ON_SHIP -> RETURN`) khi người dùng bấm chọn ô bay 3D; khi rảnh, `STS-01` chạy chu trình bốc container phát sáng 6.8 giây bàn giao trực tiếp cho `STRADDLE-01`, còn `STS-03` tuần tra khu vực lái tàu.
5. **Compact Autonomous Inventory Quad-Drone (`PORT_AUTONOMOUS_LIDAR_QUAD_DRONE`):** Thiết bị bay không người lái 4 cánh hỗ trợ kiểm tra niêm phong nóc container trên hành lang OCR và bãi RTG bằng tia LiDAR xanh lam nhẹ.

---

## 5. Giá Trị Kinh Doanh & Kỹ Thuật / Business & Engineering ROI

- **Giảm rủi ro an toàn hàng hải (SOLAS Compliance):** Phát hiện sớm tình trạng lệch mạn (`> 4.5 deg`) hoặc suy giảm `GM < 0.15 m` trước khi tàu rời cầu bến; bộ `Auto-Trim` sắp xếp lại container nặng xuống tầng đáy chỉ trong `< 1 ms`.
- **Tối ưu chi phí nhiên liệu & thuế carbon EU-ETS:** Cho phép giảm tốc độ kinh tế (slow steaming, ví dụ từ `21 kn` xuống `16 kn`) và đo ngay mức cắt giảm nhiên liệu hàng ngày theo lũy thừa bậc 3 (`(16/21)^3 = 44.2%` mức tiêu thụ gốc) đối chiếu trực tiếp với chi phí lưu tàu demurrage.
- **Triệt tiêu tranh chấp đặt cầu bến (Zero Double-Berthing):** Cơ chế khóa lạc quan `HTTP 409 Conflict` kết hợp `Idempotency-Key` bảo vệ hệ thống trước lỗi gửi lặp khi nghẽn mạng (`200 OK` replay) và tranh chấp đồng thời giữa nhiều hãng tàu.
- **Tối ưu thuế xuất nhập khẩu Việt Nam:** Chỉ ra ngay hiệp định FTA tối ưu nhất (tiết kiệm hàng chục nghìn USD giữa `MFN 20%–30%` và `EVFTA / CPTPP 0%–5%` trên mã HS thực tế) và làm rõ ranh giới chi phí – rủi ro Incoterms 2020.
- **Khả năng trình diễn 0 lỗi (Zero-Defect Portability):** Chạy mượt 60 FPS trên GPU phần cứng và không treo trên trình duyệt software SwiftShader, 0 phụ thuộc CDN ngoài, tuân thủ Strict CSP OWASP.
