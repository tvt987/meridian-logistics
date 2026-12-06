# 02. Hướng Dẫn Sử Dụng / Interactive User Guide

> Hướng dẫn thao tác từng bước cho **MERIDIAN LOGISTICS v6.0** — từ điều khiển cảng 3D Cái Mép, điều phối 4 pha Living World, kiểm định thủy tĩnh học SOLAS VGM, xếp container 3D, tính thuế FTA Việt Nam đến khóa cầu bến HTTP 409 và xuất chứng từ A4.

---

## 1. Bố Cục Giao Diện / Workspace Layout

Giao diện tuân theo mô hình **Archetype A3 Control Tower** (giữ nguyên Sân khấu 3D toàn màn hình ở trung tâm, tuyệt đối không unmount WebGL khi chuyển module):

| Khu vực / Zone | Vị trí / Position | Chức năng chính / Key Controls |
| :--- | :--- | :--- |
| **Command Masthead (52px)** | Thanh trên cùng | Logo `MERIDIAN · CAI MEP TWIN v6.0`, nút chuyển chế độ `DETERMINISTIC TWIN / LIVE API`, 5 nút mở nhanh Deep Studio (`Corridors`, `3D Packer`, `Incoterms`, `VN FTA Tax`, `Quote & B/L`), chuyển tiền tệ (`USD / VNĐ`), ngôn ngữ (`VI / EN`), giao diện (`Dark / Light`), nút mở **Tài liệu (`Docs`)**, bảng phím tắt (`?`), và thu gọn `Hide Rail`. |
| **3D Port Theater** | Khung chính bên trái/giữa | Sân khấu WebGL Cảng Cái Mép với HUD trạng thái SOLAS góc trên trái (`VNCMT · CM-04`, `GM`, `HEEL`, `DRAFT`), thẻ trạng thái pha Living World góc trên phải, và thanh **Port Living Operations Bar** ở cạnh dưới. |
| **Control Dock (52px)** | Ngay dưới sân khấu 3D | 5 góc camera (`Quay Hero`, `Crane POV`, `Vessel Bow`, `X-Ray GM`, `Suez Storm`), 3 nút chiếu sáng nhanh (`AM`, `Gold`, `Night`), thanh trượt giờ trong ngày (`06:00` – `21:00`), nút bật/tắt bão biển `BFT-8 STORM / CALM SEA`, và nút cân bằng nhanh `Auto-Trim`. |
| **Inspector Rail (330px)** | Cột bên phải (có thể ẩn) | 5 tab chuyên sâu: `Hydro` (Thủy tĩnh & Admiralty), `Stow` (Xếp bay 3D & Cẩu STS), `Lane` (Tuyến biển & Đứt gãy), `Trade` (Thuế FTA & Incoterms), `Berth` (Khóa cầu bến 409 & Xuất GeoJSON/B/L). |
| **Deep Studio Drawer** | Ngăn trượt bên phải | Mở rộng các phòng lab chuyên sâu (`Corridors`, `3D Packer`, `Incoterms`, `VN FTA Tax`, `Quote & B/L`, `Shipment Vault`, `Exception Tower`) trong khi sân khấu 3D vẫn giữ nguyên phía dưới. |

---

## 2. Điều Phối 4 Pha Living World / Living World Activity Choreography

Ở cạnh dưới sân khấu 3D là thanh **Port Living Operations Bar** (`data-testid="port-living-operations-bar"`). Bạn có thể để chế độ **`Auto-Cycle`** (mặc định BẬT — tự động quay vòng 4 pha mỗi 9.0–9.5 giây) hoặc bấm trực tiếp vào từng nút pha để khóa và quan sát kỹ pha đó:

### Pha 01 — Vessel Berth / Tàu Cập Cảng (`9.0s`)
- **Hành động 3D:** Tàu 14,000-TEU `MV MERIDIAN VANGUARD` lướt êm từ khoảng cách `+2.1 m` ngoài đệm va vào đúng vị trí neo tại cầu bến `CM-04` (`0.0 m`). Tia laser căn lề cầu bến nhấp nháy, tàu lai dắt hộ tống tăng lực đẩy tạo sóng Kelvin mạnh hơn (`escortTugBoost = 1.45`).
- **Nhân vật:** Chỉ huy trưởng trên đài quan sát kính giơ tay phải ra tín hiệu `berth-signal` dẫn tàu cập cầu; Drone bay trinh sát phía mũi tàu.

### Pha 02 — Crane Hoist / Cẩu Bốc Container (`9.5s`)
- **Hành động 3D:** Cẩu giàn `STS-01` vận hành chu trình bốc hàng 6.8 giây (`u0 = 0.36` nên container 40FT phát sáng xanh lam xuất hiện ngay trên không): hạ khung chụp spreader, khóa chốt twist-lock (đèn LED chuyển xanh), nâng container qua lan can tàu và đặt xuống rơ-moóc xe **`AGV-01`** đang chờ ngay bên dưới (`x = -10.8 m`).
- **Nhân vật:** Chỉ huy trưởng xoay đầu và chỉ tay theo nhịp xe con (`track-hoist`); Drone treo trên cao quét xác thực kiện hàng.
- **Lưu ý tương tác:** Ngay khi bạn tự bấm vào một ô bay trên boong tàu để gọi cẩu STS thủ công, `STS-01` tự động nhường quyền cho lệnh của bạn để tránh xung đột chuyển động.

### Pha 03 — AGV Dispatch / Xe Tự Hành Chuyển Bãi (`9.0s`)
- **Hành động 3D:** Sau khi nhận container, **`AGV-01`** tăng tốc `5.4 m/s` cùng **`AGV-02`** (container lạnh trắng, `6.2 m/s`) và **`AGV-03`** (container đỏ cam chiều ngược lại, `5.8 m/s`) chạy thành đoàn trên 3 làn độc lập. Dải đèn dẫn đường cyan sáng rực (`agvLaneGlow` tăng lên `1.25+`), toàn bộ 8 bánh xe quay đồng bộ theo vận tốc.
- **Nhân vật:** Chỉ huy trưởng cúi nhẹ thao tác trên bàn điều khiển 3 màn hình (`dispatch-console`); Drone bay hộ tống dọc hành lang AGV.

### Pha 04 — Drone Audit / Drone Kiểm Kê (`9.0s`)
- **Hành động 3D:** Quad-Drone bay theo quỹ đạo zíc-zắc (serpentine sweep) ngay phía trên 4 khoang container, bật công suất tối đa nón tia LiDAR xanh (`lidarIntensity = 1.0`) và thanh laser quét dọc nóc container để kiểm kê tự động.
- **Nhân vật:** Chỉ huy trưởng nâng máy tính bảng manifest phát sáng (`tabletHighlight = 1.35`) và thực hiện động tác ký duyệt (`audit-signoff`).

---

## 3. Thao Tác Sân Khấu 3D & Camera / 3D Stage & Camera Controls

1. **Xoay góc nhìn (Orbit):** Giữ chuột trái và kéo trên khung 3D để xoay tự do quanh cảng Cái Mép.
2. **Phóng to / Thu nhỏ (Zoom):** Giữ `Ctrl` (hoặc `Cmd` / `Alt`) + cuộn chuột (ngăn cuộn nhầm giao diện).
3. **5 Góc Camera Chuyên Dụng (Bottom Control Dock):**
   - **`Quay Hero`:** Toàn cảnh cầu bến CM-04, đài chỉ huy, 3 cẩu STS, đoàn AGV và tàu 14,000-TEU.
   - **`Crane POV`:** Góc nhìn từ cabin cẩu giàn nhìn thẳng xuống boong container.
   - **`Vessel Bow`:** Góc cận cảnh mũi quả lê đỏ, vạch nước Plimsoll và sóng mũi.
   - **`X-Ray GM`:** Tự động bật lớp X-Ray Thủy tĩnh học (hiển thị lớp bao sức nổi Volumetric, trục tâm nghiêng `KM`, trọng tâm `KG`, chiều cao `GM` và cánh tay đòn phục hồi `GZ`).
   - **`Suez Storm`:** Tự động chuyển sang thời tiết **Bão Cấp 8 (`BFT-8 STORM`)**, chuyển tuyến sang `Red Sea -> Cape of Good Hope` và tăng biên độ sóng Gerstner.
4. **Thời gian trong ngày & Thời tiết:** Bấm nhanh `AM` (`09:30`), `Gold` (`17:15` hoàng hôn), `Night` (`20:30` đèn cảng và cabin bật sáng) hoặc kéo thanh trượt từ `06:00` đến `21:00`. Bấm `CALM SEA / BFT-8 STORM` để kiểm tra phản ứng lắc tàu trong bão.
5. **Bấm trực tiếp để cẩu STS xếp container:** Di chuột qua mặt boong tàu (các ô `B01..B04 · P2/P1/CL/S1/S2 · T82..T88`) -> khung định vị sáng lên -> bấm chuột trái để điều động cẩu `STS-01` (Bay 0–1) hoặc `STS-02` (Bay 2–3) chạy đủ 8 pha xếp container xuống đúng vị trí.

---

## 4. Quy Trình Kiểm Định SOLAS VGM & Hydrostatics (`Hydro` & `Stow`)

1. Mở tab **`Hydro`** (hoặc bấm phím `1`) trên Inspector Rail để xem đồng hồ nghiêng SVG (Inclinometer), giá trị `GM (m)`, `KM`, `KG`, `FSC`, `Heel (deg)`, `Trim (m)`, `Draft (m)` và phân bổ trọng lượng `Port / Center / Starboard`.
2. Chuyển sang tab **`Stow`** (phím `2`):
   - Chọn loại container muốn xếp: **`40FT DRY` (`26.5t`)**, **`40FT REEFER -18 deg C` (`29.2t`)**, hoặc **`HAZMAT IMO-3` (`31.8t`)**.
   - Bấm nút xếp từng container hoặc bấm trực tiếp lên boong tàu 3D.
   - Bấm **`Inject Imbalance`** (Gây lệch mạn phải): Hệ thống tự động bơm các container nặng (`HAZMAT 31.8t` / `REEFER 29.2t`) ra cánh mạn phải (`col 4 & 3`), làm tàu nghiêng rõ rệt `> 6.5 deg` và kích hoạt cảnh báo đỏ **`SOLAS CRITICAL`**.
   - Bấm **`Auto-Trim`** (ở Rail hoặc Bottom Dock): Thuật toán tối ưu trọng lượng sắp xếp các container nặng xuống tầng đáy và đối xứng hai mạn, kéo góc nghiêng về `< 0.5 deg` và phục hồi `GM > 1.8 m` (`SOLAS NOMINAL`).
   - Bấm **`Reset Deck`** để khôi phục đội hình 24 container chuẩn ban đầu.

---

## 5. Xếp Hàng Container 3D & Kiểm Định SOLAS e-VGM (`3D Packer`)

Mở **`3D Packer`** từ thanh Masthead (hoặc từ tab `Stow`):

1. **Chọn loại vỏ container ISO:** `20'GP` (`33.1 CBM`, payload `28,200 kg`), `40'GP` (`67.6 CBM`, `26,700 kg`), `40'HC` (`76.1 CBM`, `26,500 kg`), hoặc `40'RF` Reefer (`59.7 CBM`, `27,400 kg`).
2. **Nạp kịch bản mẫu (Presets):**
   - *AI Servers & Industrial Electronics* (`40'HC` gồm `SRV-4U`, `UPS-HV`, `LDR-PRO` không chồng tầng)
   - *Vietnam Apparel & Footwear Consol* (`20'GP`)
   - *EU Reefer Seafood & Pharma Pallets* (`40'RF`)
3. **Tùy chỉnh SKU:** Thêm/sửa kích thước (`L x W x H cm`), khối lượng (`kg`), số lượng kiện và thuộc tính cho phép chồng tầng (`stackable`).
4. **Đọc kết quả Kiểm định SOLAS e-VGM:**
   - Quan sát hình chiếu 3D Isometric, mặt cắt dọc (`L x H`) và mặt bằng (`L x W`).
   - Kiểm tra trọng tâm 3 trục: `CG-X` (chuẩn `[36%..64%]`), `CG-Y` (chuẩn `[38%..62%]`), `CG-Z` (chuẩn `<= 58%`).
   - Xem tỷ lệ tải trọng trục đầu kéo (**Kingpin / Front Axle**) vs trục sau (**Rear Tandem**), tổng khối lượng xác minh **`VGM Gross = Tare + Payload`** và trạng thái **`PASS / FAIL`**.
   - Bấm nút chuyển trực tiếp kết quả sang **Quote Engine** để tính cước vận chuyển.

---

## 6. Tính Thuế Hải Quan VN FTA & Ma Trận Incoterms 2020 (`VN FTA Tax` & `Incoterms`)

### A. Tính Thuế Xuất Nhập Khẩu Việt Nam (`VN FTA Tax`)
1. Chọn một trong **6 bộ mã HS thực tế** (hoặc nhập mã HS tùy chỉnh):
   - `8471.50.10` — Electronics / AI Servers (`MFN 5% -> EVFTA/CPTPP/RCEP/ACFTA 0%`, VAT `8%`)
   - `8457.10.00` — Industrial CNC Machinery (`MFN 10% -> FTA 0%`, VAT `8%`)
   - `6201.40.90` — Apparel / Textiles (`MFN 20% -> CPTPP 0%`, `EVFTA 3.5%`, `RCEP 4.5%`, `ACFTA 5%`)
   - `0901.21.20` — Specialty Coffee (`MFN 30% -> CPTPP 4%`, `EVFTA/RCEP/ACFTA 5%`)
   - `8708.99.80` — Automotive EV Parts (`MFN 18% -> CPTPP 3.5%`, VAT `10%`)
   - `3304.99.30` — Cosmetics / Medical (`MFN 20%`, có mô phỏng Thuế TTĐB `SCT 10%` & VAT `10%`)
2. Nhập giá trị **`FOB`**, **`Freight`**, **`Insurance`**, số lượng đơn vị, mức **`VAT (8% / 10%)`** và **`SCT (%)`**.
3. Chọn biểu thuế (`MFN`, `EVFTA`, `CPTPP`, `RCEP`, `ACFTA`) và đối chiếu bảng **5-Regime Savings Matrix** hiển thị số tiền tiết kiệm bằng USD & VNĐ, `Landed Cost / Unit` và gợi ý loại C/O cần xuất trình (`EUR.1 / REX`, `CPTPP Cert`, `RCEP C/O`, `Form E`).

### B. Phân Bổ Chi Phí & Rủi Ro Incoterms 2020 (`Incoterms`)
1. Chọn bất kỳ điều kiện nào trong 7 mã **Incoterms 2020**: `EXW`, `FCA`, `FOB`, `CFR`, `CIF`, `DAP`, `DDP`.
2. Theo dõi sơ đồ 8 chặng (*Factory Gate -> Origin Inland -> Export Customs -> Port Loading -> Main Freight -> Marine Insurance -> Import & Duty -> Buyer Warehouse*) để thấy chính xác điểm chuyển giao **Chi phí (Cost Split)** vs **Rủi ro (Risk Transfer)** (đặc biệt lưu ý nhóm C: `CFR`/`CIF` tách điểm chuyển rủi ro tại cảng xếp nhưng người bán trả cước tới cảng đích) và tổng nghĩa vụ Seller vs Buyer.

---

## 7. Đứt Gãy Tuyến Biển, Khóa Cầu Bến 409 & Chứng Từ (`Lane`, `Berth`, `Quote & B/L`)

- **Tab `Lane` & Studio `Corridors`:** Chuyển đổi tuyến `Suez Direct (8,950 nm)`, `Red Sea -> Cape (12,450 nm)`, `Panama Drought (13,750 nm)`; kéo thanh tốc độ `speedKnots` để thấy mức tiêu thụ nhiên liệu Admiralty bậc 3 (`t/ngày`, `t/chuyến`, `CO2`, thuế `EU-ETS`, `Demurrage`). Bật/tắt 3 kịch bản sốc (`Red Sea +12d`, `Cat Lai +4d`, `USWC +9d`) để so sánh `Ocean` vs `Sea-Air (DXB/SIN)` vs `Air`.
- **Tab `Berth` (Khóa cầu bến chống tranh chấp HTTP 409):**
  1. Chọn cầu bến (`CM-04`, `CM-03`, hoặc `CM-05`).
  2. Bấm khóa cầu bến cho `MV MERIDIAN VANGUARD` với `Idempotency-Key` -> Nhận biên lai **`HTTP 201 Created`**.
  3. Bấm thử lại cùng `Idempotency-Key` -> Nhận **`HTTP 200 OK (REPLAYED)`** trả về đúng mã khóa cũ (chống tạo trùng lặp khi mạng chập chờn).
  4. Thử khóa cùng cầu bến bằng một con tàu khác -> Hệ thống chặn bằng **`HTTP 409 Conflict`**.
  5. Xuất dữ liệu thời gian thực bằng nút **Export GeoJSON (RFC 7946)** hoặc **Export JSON Manifest**.
- **Studio `Quote & B/L`:** Tính cước FCL / LCL / Air (IATA volumetric divisor `6000` / `5000`), tạo vận đơn lưu trong `Shipment Vault` (`localStorage`), xem cảnh báo sự cố, quét mã **MBBank VietQR**, và mở **TradeDocStudio** để in A4 **Bill of Lading**, **Commercial Invoice**, và **Packing List**.

---

## 8. Phím Tắt Nhanh / Keyboard Shortcuts

| Phím / Key | Chức năng (EN) | Chức năng (VI) |
| :--- | :--- | :--- |
| `1` – `5` | Switch Inspector Tabs (`Hydro`, `Stow`, `Lane`, `Trade`, `Berth`) | Chuyển nhanh 5 tab Thanh kiểm định |
| `Space` | Play / Pause 3D Port animation | Tạm dừng / Tiếp tục sân khấu 3D |
| `R` | Reset 3D Camera to Quay Hero & Calm Sea | Đặt lại góc nhìn 3D & Biển lặng |
| `L` | Toggle Language `EN / VI` | Đổi ngôn ngữ Anh / Việt |
| `?` | Toggle Shortcut Legend dialog | Mở / Đóng bảng phím tắt |
| `Esc` | Close active Docs Reader, Deep Studio, or B/L Print modal | Đóng cửa sổ Tài liệu / Studio / In B/L |
