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

### Pha 01 — Tug & Berth / Tàu Lai & Cập Cầu (`9.0s`)
- **Hành động 3D:** Tàu lai dắt chân vịt phương vị **ASD (`ASD-TUG-01`)** áp mũi đệm cao su trực tiếp vào mạn phải mũi tàu 14,000-TEU `MV MERIDIAN VANGUARD`, tạo dải bọt mũi trắng xóa và luồng sóng chữ V Kelvin đẩy êm thân tàu từ `+2.3 m` vào sát cầu bến `CM-04` (`0.0 m`). Cảm biến laser căn lề trên mép cầu bến nhấp nháy xanh.
- **Tự động hóa cầu bến:** Xe khung nâng tự hành **`STRADDLE-01`** lướt xuyên qua Cổng Hải Quan Quang Học OCR (`z = -17.2 m`) kích hoạt rèm laser quét xanh lam; **`STRADDLE-02`** vận chuyển container lạnh dọc hành lang bãi RTG.

### Pha 02 — STS Crane Hoist / Cẩu STS & Bốc Hàng (`9.5s`)
- **Hành động 3D:** Cẩu giàn `STS-01` vận hành chu trình bốc hàng 6.8 giây (`u0 = 0.36` nên container 40FT phát sáng xanh lam xuất hiện ngay trên không): hạ khung chụp spreader, khóa chốt twist-lock (đèn LED chuyển xanh), nâng container qua lan can tàu và hạ trực tiếp vào khung gầm xe khung nâng điện tự hành **`STRADDLE-01`** đang chờ ngay bên dưới (`x = -10.8 m`).
- **Tương tác đồng bộ:** Khung nâng thủy lực bên trong `STRADDLE-01` tự động nâng container lên độ cao hành trình khi tiếp nhận, trong khi tàu lai dắt ASD chuyển sang quỹ đạo canh gác mũi tàu.
- **Lưu ý tương tác:** Ngay khi bạn tự bấm vào một ô bay trên boong tàu để gọi cẩu STS thủ công, `STS-01` tự động nhường quyền cho lệnh của bạn để tránh xung đột chuyển động.

### Pha 03 — Straddle AGVs / Đội Xe AGV Tự Hành (`9.0s`)
- **Hành động 3D:** **`STRADDLE-01`** tăng tốc `4.6 m/s` chạy thẳng qua **Cổng Hải Quan Quang Học OCR (`z = -17.2 m`)** làm bừng sáng rèm tia laser quét xanh và dải đèn cân tải trọng, trong khi **`STRADDLE-02`** (`4.8 m/s`, container lạnh trắng) chạy song song trên hành lang chuyển bãi RTG (`x = -17.3 m`). Toàn bộ 16 bánh bogie quay khớp vận tốc và dải đèn dẫn đường cyan trên hai làn phát sáng rực (`agvLaneGlow >= 1.3`).

### Pha 04 — OCR Customs / Hải Quan OCR (`9.0s`)
- **Hành động 3D:** **`STRADDLE-01`** thực hiện lượt kiểm định chính xác qua bàn cân tải trọng và **Cổng Hải Quan Quang Học OCR (`CAI_MEP_OPTICAL_OCR_CUSTOMS_PORTAL`)**: rèm laser xanh lam quét công suất tối đa, thanh laser ngang quét dọc thành container đối chiếu mã `ISO 6346`, đèn tín hiệu cổng chuyển xanh ngọc `VGM CLEAR`, kết hợp Drone Quad-Rotor quét LiDAR kiểm tra niêm phong nóc container từ trên cao.

---

## 3. Thao Tác Sân Khấu 3D & Camera / 3D Stage & Camera Controls

1. **Xoay góc nhìn (Orbit):** Giữ chuột trái và kéo trên khung 3D để xoay tự do quanh cảng Cái Mép.
2. **Phóng to / Thu nhỏ (Zoom):** Giữ `Ctrl` (hoặc `Cmd` / `Alt`) + cuộn chuột (ngăn cuộn nhầm giao diện).
3. **4 Điểm Dừng Camera Tự Động (`Tour` / `Tham quan`):** Bấm nút `Tour` trên thanh dưới sân khấu để tự động lướt mượt qua 4 điểm mốc: *01 Cẩu STS & Đội Xe AGV -> 02 Tàu Lai Dắt & Cầu Bến -> 03 Cổng Hải Quan Quang Học OCR -> 04 Toàn Cảnh Cảng Thông Minh*.
4. **5 Góc Camera Chuyên Dụng (Bottom Control Dock):**
   - **`Quay Hero`:** Toàn cảnh cầu bến CM-04, Cổng Hải Quan OCR, 3 cẩu STS, 2 xe khung nâng Straddle AGV, tàu lai dắt ASD và tàu 14,000-TEU.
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
