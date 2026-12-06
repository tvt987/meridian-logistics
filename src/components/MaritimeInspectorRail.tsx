import { startTransition, useDeferredValue, useMemo, useState } from 'react';
import {
  CAI_MEP_BERTH_SLOTS,
  type ApiConnectionMode,
  type BerthIdempotencyEntry,
  type BerthSlotLockRecord,
  type BerthSlotLockResponse,
} from '../engines/apiClient';
import {
  calculateVietnamCustomsDuty,
  VIETNAM_HS_PRESETS,
} from '../engines/customsDutyEngine';
import { formatMoney } from '../engines/freight';
import {
  calculateIncotermsAllocation,
  INCOTERMS_2020_ORDER,
} from '../engines/incotermsMatrixEngine';
import {
  PORT_CONTAINER_SPECS,
  type PortContainerKind,
  type VesselStabilityReport,
} from '../engines/maritimePort3dEngine';
import {
  buildMaritimeControlGeoJson,
  computeAdmiraltyPropulsion,
  SEA_LANE_DISRUPTION_ROUTES,
  type CorridorDisruptionRoute,
} from '../engines/navalHydrostaticsEngine';
import type {
  Currency,
  CustomsDutyInput,
  DisruptionScenarioId,
  FtaRegime,
  Incoterm2020Code,
  Lang,
} from '../types/logistics';
import type { CraneHudSummary } from './MaritimePort3DStage';
import {
  AlertTriangleIcon,
  AnchorIcon,
  BoltIcon,
  CheckCircleIcon,
  CompassIcon,
  DownloadIcon,
  FileTextIcon,
  PrinterIcon,
  RefreshIcon,
  ScaleIcon,
  ShieldCheckIcon,
} from './Icons';

export type InspectorTabId = 'hydro' | 'stow' | 'lane' | 'trade' | 'berth';
export type DeepStudioModalId =
  | 'reroute'
  | 'incoterms'
  | 'packer'
  | 'customs'
  | 'quote'
  | 'vault'
  | 'alerts'
  | null;

export interface MaritimeInspectorRailProps {
  readonly lang: Lang;
  readonly currency: Currency;
  readonly apiMode: ApiConnectionMode;
  readonly activeTab: InspectorTabId;
  readonly onSelectTab: (tab: InspectorTabId) => void;
  readonly stability: VesselStabilityReport;
  readonly craneHud: CraneHudSummary;
  readonly selectedKind: PortContainerKind;
  readonly onSelectKind: (kind: PortContainerKind) => void;
  readonly onLoadOneContainer: (kind: PortContainerKind) => void;
  readonly onInjectImbalance: () => void;
  readonly onAutoTrim: () => void;
  readonly onResetDeck: () => void;
  readonly activeRoute: CorridorDisruptionRoute;
  readonly onSelectRoute: (route: CorridorDisruptionRoute) => void;
  readonly speedKnots: number;
  readonly onChangeSpeedKnots: (kn: number) => void;
  readonly activeDisruptions: DisruptionScenarioId[];
  readonly onToggleDisruption: (id: DisruptionScenarioId) => void;
  readonly dutyInput: CustomsDutyInput;
  readonly onChangeDutyInput: React.Dispatch<React.SetStateAction<CustomsDutyInput>>;
  readonly selectedIncoterm: Incoterm2020Code;
  readonly onSelectIncoterm: (code: Incoterm2020Code) => void;
  readonly activeLocks: Record<string, BerthSlotLockRecord>;
  readonly idempotencyLedger: Record<string, BerthIdempotencyEntry>;
  readonly lastLockReceipt: BerthSlotLockResponse | null;
  readonly onAcquireBerthLock: (berthId: string, vesselName: string, idempotencyKey: string) => void;
  readonly onOpenDeepStudio: (studio: Exclude<DeepStudioModalId, null>) => void;
  readonly onOpenPrintBl: () => void;
  readonly openAlertsCount: number;
}

function ShipInclinometerMini({
  heelAngleDeg,
  verdict,
}: {
  heelAngleDeg: number;
  verdict: VesselStabilityReport['verdict'];
}) {
  const clamped = Math.max(-14, Math.min(14, heelAngleDeg));
  const stroke =
    verdict === 'CRITICAL'
      ? '#FB7185'
      : verdict === 'ADVISORY'
        ? '#FBBF24'
        : '#34D399';

  return (
    <svg
      viewBox="0 0 116 62"
      className="h-12 w-24 shrink-0"
      aria-label={`Vessel heel ${heelAngleDeg.toFixed(1)} degrees`}
    >
      <line x1="8" y1="40" x2="108" y2="40" stroke="#94A3B8" strokeOpacity="0.35" strokeDasharray="3 2" strokeWidth="1" />
      <path d="M 16 40 A 42 42 0 0 1 100 40" fill="none" stroke="#94A3B8" strokeOpacity="0.28" strokeWidth="2" />
      <line x1="58" y1="5" x2="58" y2="11" stroke="#E2E8F0" strokeOpacity="0.6" strokeWidth="1.5" />
      <line x1="34" y1="12" x2="38" y2="17" stroke="#FB7185" strokeOpacity="0.8" strokeWidth="1.5" />
      <line x1="82" y1="12" x2="78" y2="17" stroke="#FB7185" strokeOpacity="0.8" strokeWidth="1.5" />
      <g transform={`rotate(${clamped * 2.1}, 58, 40)`}>
        <line x1="58" y1="40" x2="58" y2="10" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="58" cy="10" r="2.6" fill={stroke} />
        <path d="M 38 36 L 78 36 L 73 48 L 43 48 Z" fill="#1E3A5F" stroke="#E2E8F0" strokeWidth="1.1" />
        <path d="M 41 44 L 75 44 L 73 48 L 43 48 Z" fill="#DC2626" />
        <rect x="44" y="30" width="9" height="6" fill="#38BDF8" rx="0.8" />
        <rect x="54" y="30" width="9" height="6" fill="#F8FAFC" rx="0.8" />
        <rect x="64" y="30" width="9" height="6" fill="#F97316" rx="0.8" />
      </g>
      <text x="10" y="57" fontSize="8" fontFamily="monospace" fontWeight="700" fill="#CBD5E1">PORT</text>
      <text x="82" y="57" fontSize="8" fontFamily="monospace" fontWeight="700" fill="#CBD5E1">STBD</text>
    </svg>
  );
}

function downloadJsonBlob(filename: string, payload: unknown): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function MaritimeInspectorRail({
  lang,
  currency,
  apiMode,
  activeTab,
  onSelectTab,
  stability,
  craneHud,
  selectedKind,
  onSelectKind,
  onLoadOneContainer,
  onInjectImbalance,
  onAutoTrim,
  onResetDeck,
  activeRoute,
  onSelectRoute,
  speedKnots,
  onChangeSpeedKnots,
  activeDisruptions,
  onToggleDisruption,
  dutyInput,
  onChangeDutyInput,
  selectedIncoterm,
  onSelectIncoterm,
  activeLocks,
  lastLockReceipt,
  onAcquireBerthLock,
  onOpenDeepStudio,
  onOpenPrintBl,
  openAlertsCount,
}: MaritimeInspectorRailProps) {
  const [selectedBerthId, setSelectedBerthId] = useState<string>('CM-04');
  const [berthKeySeq, setBerthKeySeq] = useState<number>(101);
  const [exportNote, setExportNote] = useState<string | null>(null);

  const deferredSpeedKnots = useDeferredValue(speedKnots);
  const deferredActiveRoute = useDeferredValue(activeRoute);
  const deferredDutyInput = useDeferredValue(dutyInput);
  const deferredIncoterm = useDeferredValue(selectedIncoterm);

  const routePreset = useMemo(
    () =>
      SEA_LANE_DISRUPTION_ROUTES.find((r) => r.id === deferredActiveRoute) ??
      SEA_LANE_DISRUPTION_ROUTES[0],
    [deferredActiveRoute],
  );

  const propulsion = useMemo(
    () =>
      computeAdmiraltyPropulsion({
        speedKnots: deferredSpeedKnots,
        referenceSpeedKnots: 21,
        referenceFuelTonnesPerDay: 112,
        distanceNauticalMiles: routePreset.distanceNm,
        vlsfoPriceUsdPerTonne: 640,
        euEtsCarbonUsdPerTonneCo2: 88,
        euEtsCoverageRatio: 0.5,
        dailyDemurrageUsd: 38000,
      }),
    [deferredSpeedKnots, routePreset.distanceNm],
  );

  const baselineSuezPropulsion = useMemo(
    () =>
      computeAdmiraltyPropulsion({
        speedKnots: deferredSpeedKnots,
        referenceSpeedKnots: 21,
        referenceFuelTonnesPerDay: 112,
        distanceNauticalMiles: SEA_LANE_DISRUPTION_ROUTES[0].distanceNm,
      }),
    [deferredSpeedKnots],
  );

  const customsResult = useMemo(
    () => calculateVietnamCustomsDuty(deferredDutyInput),
    [deferredDutyInput],
  );

  const incotermResult = useMemo(
    () =>
      calculateIncotermsAllocation({
        incoterm: deferredIncoterm,
        cargoValueUsd: 128000,
        originInlandUsd: 420,
        exportCustomsUsd: 185,
        originThcUsd: 390,
        mainFreightUsd: 4480,
        insuranceRatePct: 0.45,
        importDutyRatePct: customsResult.appliedDutyRatePct,
        importCustomsUsd: 310,
        destinationDrayageUsd: 680,
      }),
    [deferredIncoterm, customsResult.appliedDutyRatePct],
  );

  // Ultra-concise tab labels guaranteeing scrollWidth <= clientWidth in BOTH EN and VI!
  const tabs: ReadonlyArray<{ id: InspectorTabId; en: string; vi: string }> = [
    { id: 'hydro', en: 'Hydro', vi: 'Tĩnh' },
    { id: 'stow', en: 'Stow', vi: 'Cont' },
    { id: 'lane', en: 'Lane', vi: 'Tuyến' },
    { id: 'trade', en: 'Trade', vi: 'Thuế' },
    { id: 'berth', en: 'Berth', vi: 'Bến' },
  ];

  const handleExportGeoJson = () => {
    const geojson = buildMaritimeControlGeoJson({
      vesselName: 'MV MERIDIAN VANGUARD',
      berthCode: selectedBerthId,
      gmMeters: stability.gmMeters,
      heelAngleDeg: stability.heelAngleDeg,
      trimMeters: stability.trimMeters,
      draftMeters: stability.draftMeters,
      totalVgmTonnes: stability.totalVgmTonnes,
      activeRoute,
      speedKnots,
      propulsion,
    });
    downloadJsonBlob(`meridian_${selectedBerthId.toLowerCase()}_telemetry.geojson`, geojson);
    setExportNote(lang === 'vi' ? 'Đã xuất GeoJSON (RFC 7946)' : 'Exported RFC 7946 GeoJSON');
  };

  const handleExportManifestJson = () => {
    downloadJsonBlob('meridian_solas_manifest.json', {
      schema: 'meridian-v6-maritime-twin',
      berth: selectedBerthId,
      stability,
      propulsion,
      route: routePreset.id,
      customsRegime: customsResult.regime,
      incoterm: selectedIncoterm,
      exportedAtUtc: new Date().toISOString(),
    });
    setExportNote(lang === 'vi' ? 'Đã xuất JSON Manifest' : 'Exported JSON Manifest');
  };

  const totalSideWeight = Math.max(
    1,
    stability.portWeightTonnes +
      stability.centerWeightTonnes +
      stability.starboardWeightTonnes,
  );
  const portPct = (stability.portWeightTonnes / totalSideWeight) * 100;
  const centerPct = (stability.centerWeightTonnes / totalSideWeight) * 100;
  const stbdPct = (stability.starboardWeightTonnes / totalSideWeight) * 100;

  return (
    <aside
      data-testid="maritime-inspector-rail"
      className="flex h-full w-full flex-col border-l border-slate-700/60 text-slate-100 lg:w-[330px] lg:shrink-0"
      style={{ backgroundColor: 'rgba(11, 22, 40, 0.94)' }}
    >
      {/* 5 Concise Inspector Mode Tabs (Zero Truncation EN/VI) */}
      <div
        role="tablist"
        aria-label="Control tower inspector tabs"
        className="grid shrink-0 grid-cols-5 gap-1 border-b border-slate-700/70 bg-slate-950/70 p-1.5"
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              data-testid={`rail-tab-${tab.id}`}
              onClick={() => startTransition(() => onSelectTab(tab.id))}
              className={`cursor-pointer truncate rounded-md px-1 py-1.5 text-center font-mono-tech text-[11px] font-bold transition-colors ${
                active
                  ? 'bg-sky-500 text-slate-950 shadow-sm'
                  : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
              }`}
            >
              {lang === 'vi' ? tab.vi : tab.en}
            </button>
          );
        })}
      </div>

      {/* Scrollable Inspector Body */}
      <div className="flex-1 space-y-3 overflow-y-auto p-3 text-xs">
        {/* ================= TAB 1: HYDROSTATICS & ADMIRALTY FUEL ================= */}
        {activeTab === 'hydro' && (
          <div className="space-y-3" data-testid="panel-hydro">
            {/* SOLAS VGM Stability Card */}
            <div className="rounded-xl border border-slate-700/80 bg-slate-900/85 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono-tech text-[10px] font-bold uppercase tracking-wider text-sky-300">
                  SOLAS VGM HYDROSTATICS
                </span>
                <span
                  data-testid="solas-verdict-pill"
                  className={`font-mono-tech rounded px-1.5 py-0.5 text-[10px] font-extrabold ${
                    stability.verdict === 'CRITICAL'
                      ? 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-400/50'
                      : stability.verdict === 'ADVISORY'
                        ? 'bg-amber-500/20 text-amber-200 ring-1 ring-amber-400/50'
                        : 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/50'
                  }`}
                >
                  {stability.verdict}
                </span>
              </div>

              <div className="mt-2.5 flex items-center justify-between gap-2">
                <ShipInclinometerMini
                  heelAngleDeg={stability.heelAngleDeg}
                  verdict={stability.verdict}
                />
                <div className="grid flex-1 grid-cols-2 gap-1.5">
                  <div className="rounded-lg bg-slate-950/80 p-2">
                    <div className="text-[10px] text-slate-400">HEEL θ</div>
                    <div
                      data-testid="metric-heel-deg"
                      className={`font-mono-tech text-sm font-extrabold ${
                        stability.verdict === 'CRITICAL'
                          ? 'text-rose-300'
                          : 'text-emerald-300'
                      }`}
                    >
                      {stability.heelAngleDeg >= 0 ? '+' : ''}
                      {stability.heelAngleDeg.toFixed(1)}°
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-950/80 p-2">
                    <div className="text-[10px] text-slate-400">GM (≥0.15m)</div>
                    <div
                      data-testid="metric-gm-meters"
                      className="font-mono-tech text-sm font-extrabold text-sky-300"
                    >
                      {stability.gmMeters.toFixed(2)}m
                    </div>
                  </div>
                </div>
              </div>

              {/* 4-cell Naval Architecture Readout */}
              <div className="mt-2.5 grid grid-cols-2 gap-1.5 font-mono-tech text-[11px]">
                <div className="flex justify-between rounded bg-slate-950/65 px-2 py-1">
                  <span className="text-slate-400">KM / KG</span>
                  <span className="font-bold text-slate-100">
                    {stability.kmMeters.toFixed(1)}/{stability.cgY.toFixed(1)}m
                  </span>
                </div>
                <div className="flex justify-between rounded bg-slate-950/65 px-2 py-1">
                  <span className="text-slate-400">FSC</span>
                  <span className="font-bold text-slate-100">
                    {stability.fscMeters.toFixed(2)}m
                  </span>
                </div>
                <div className="flex justify-between rounded bg-slate-950/65 px-2 py-1">
                  <span className="text-slate-400">TRIM ΔT</span>
                  <span className="font-bold text-amber-300">
                    {stability.trimMeters >= 0 ? '+' : ''}
                    {stability.trimMeters.toFixed(2)}m
                  </span>
                </div>
                <div className="flex justify-between rounded bg-slate-950/65 px-2 py-1">
                  <span className="text-slate-400">VGM</span>
                  <span className="font-bold text-slate-100">
                    {stability.totalVgmTonnes.toFixed(0)}t
                  </span>
                </div>
              </div>

              {/* Port / Center / Starboard Lateral Moment Bar */}
              <div className="mt-2.5">
                <div className="mb-1 flex justify-between font-mono-tech text-[10px] text-slate-300">
                  <span>PORT {stability.portWeightTonnes.toFixed(0)}t</span>
                  <span>CL {stability.centerWeightTonnes.toFixed(0)}t</span>
                  <span>STBD {stability.starboardWeightTonnes.toFixed(0)}t</span>
                </div>
                <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-800">
                  <div className="bg-sky-400" style={{ width: `${portPct}%` }} />
                  <div className="bg-slate-400" style={{ width: `${centerPct}%` }} />
                  <div className="bg-orange-400" style={{ width: `${stbdPct}%` }} />
                </div>
              </div>

              <p className="mt-2 text-[11px] leading-snug text-slate-300">
                {lang === 'vi' ? stability.advisoryVi : stability.advisoryEn}
              </p>
            </div>

            {/* Direct Crane Stow & Ballast Stabilizer Controls */}
            <div className="rounded-xl border border-slate-700/80 bg-slate-900/85 p-3">
              <div className="mb-2 flex items-center justify-between font-mono-tech text-[10px] font-bold uppercase text-slate-300">
                <span>{lang === 'vi' ? 'ĐIỀU PHỐI CẨU STS (3 CẨU)' : 'STS CRANE DISPATCH (3 RIGS)'}</span>
                <span className="text-sky-300">
                  {stability.containerCount}/{stability.maxSlots} FEU · {craneHud.completedLifts} LIFTS
                </span>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(['dry-40', 'reefer-40', 'hazmat-imo3'] as const).map((kind) => {
                  const spec = PORT_CONTAINER_SPECS[kind];
                  const active = selectedKind === kind;
                  return (
                    <button
                      key={kind}
                      type="button"
                      data-testid={`select-kind-${kind}`}
                      onClick={() => {
                        onSelectKind(kind);
                        onLoadOneContainer(kind);
                      }}
                      className={`cursor-pointer rounded-lg border px-1.5 py-2 text-center font-mono-tech text-[10px] font-bold transition-colors ${
                        active
                          ? 'border-sky-400 bg-sky-500/20 text-sky-100'
                          : 'border-slate-700 bg-slate-950/75 text-slate-200 hover:border-sky-500/60'
                      }`}
                    >
                      <div>{kind === 'dry-40' ? '+DRY' : kind === 'reefer-40' ? '+REEFER' : '+HAZMAT'}</div>
                      <div className="mt-0.5 text-[9px] text-slate-400">{spec.weightTonnes}t</div>
                    </button>
                  );
                })}
              </div>

              <div className="mt-2 grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  data-testid="rail-inject-imbalance"
                  onClick={onInjectImbalance}
                  className="flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-rose-500/60 bg-rose-950/70 px-2 py-2 font-mono-tech text-[10px] font-bold text-rose-100 transition-colors hover:bg-rose-900/80"
                >
                  <AlertTriangleIcon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{lang === 'vi' ? 'Gây nghiêng' : 'Imbalance'}</span>
                </button>
                <button
                  type="button"
                  data-testid="rail-auto-trim"
                  onClick={onAutoTrim}
                  className="flex cursor-pointer items-center justify-center gap-1 rounded-lg bg-emerald-600 px-2 py-2 font-mono-tech text-[10px] font-bold text-white transition-colors hover:bg-emerald-500"
                >
                  <ShieldCheckIcon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{lang === 'vi' ? 'Cân bằng GM' : 'Auto-Trim'}</span>
                </button>
              </div>
              <button
                type="button"
                data-testid="rail-reset-deck"
                onClick={onResetDeck}
                className="mt-1.5 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950/70 py-1.5 font-mono-tech text-[10px] font-semibold text-slate-300 hover:border-slate-500 hover:text-white"
              >
                <RefreshIcon className="h-3 w-3" />
                <span>{lang === 'vi' ? 'Đặt lại xếp hàng 24 FEU' : 'Reset Symmetric 24-FEU Stow'}</span>
              </button>
            </div>

            {/* Cubic Admiralty Bunker Propulsion Curve (F_day ~ v^3, F_voyage ~ v^2 * d) */}
            <div className="rounded-xl border border-slate-700/80 bg-slate-900/85 p-3">
              <div className="flex items-center justify-between font-mono-tech text-[10px] font-bold uppercase text-amber-300">
                <span>ADMIRALTY FUEL (v³)</span>
                <span data-testid="admiralty-speed-readout">{speedKnots.toFixed(1)} kn</span>
              </div>
              <input
                type="range"
                min={12}
                max={24}
                step={0.5}
                value={speedKnots}
                data-testid="admiralty-speed-slider"
                aria-label="Vessel steaming speed in knots"
                onChange={(e) => onChangeSpeedKnots(Number(e.target.value))}
                className="mt-2 w-full accent-amber-400"
              />
              <div className="mt-2 grid grid-cols-3 gap-1.5 font-mono-tech text-[10px]">
                <div className="rounded bg-slate-950/75 p-1.5">
                  <div className="text-[9px] text-slate-400">F_DAY</div>
                  <div className="font-bold text-amber-300">{propulsion.dailyFuelTonnes.toFixed(1)}t</div>
                </div>
                <div className="rounded bg-slate-950/75 p-1.5">
                  <div className="text-[9px] text-slate-400">VOYAGE</div>
                  <div className="font-bold text-sky-300">{propulsion.voyageFuelTonnes.toFixed(0)}t</div>
                </div>
                <div className="rounded bg-slate-950/75 p-1.5">
                  <div className="text-[9px] text-slate-400">CO2e</div>
                  <div className="font-bold text-emerald-300">{propulsion.co2Tonnes.toFixed(0)}t</div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================= TAB 2: 3D CONTAINER STUFFING OPTIMIZER ================= */}
        {activeTab === 'stow' && (
          <div className="space-y-3" data-testid="panel-stow">
            <div className="rounded-xl border border-slate-700/80 bg-slate-900/85 p-3">
              <div className="font-mono-tech text-[10px] font-bold uppercase tracking-wider text-sky-300">
                {lang === 'vi' ? 'TỐI ƯU XẾP CONTAINER & CÂN BẰNG' : '3D CONTAINER BIN-PACKING & TRIM'}
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-300">
                {lang === 'vi'
                  ? 'Đồng bộ hóa trọng tâm 3D (CG-X/Y/Z), kiểm định SOLAS e-VGM và tối ưu dằn tàu tự động đảm bảo GM >= 0.15m.'
                  : 'Couples ISO 20ft/40ft/HC/Reefer bin-packing with SOLAS e-VGM axle audits and vessel GM >= 0.15m ballast auto-trim.'}
              </p>

              <div className="mt-3 grid grid-cols-3 gap-1.5 font-mono-tech text-[11px]">
                <div className="rounded-lg bg-slate-950/80 p-2 text-center">
                  <div className="text-[9px] text-slate-400">DRY</div>
                  <div className="font-extrabold text-sky-300">{stability.dryCount}</div>
                </div>
                <div className="rounded-lg bg-slate-950/80 p-2 text-center">
                  <div className="text-[9px] text-slate-400">REEFER</div>
                  <div className="font-extrabold text-cyan-300">{stability.reeferCount}</div>
                </div>
                <div className="rounded-lg bg-slate-950/80 p-2 text-center">
                  <div className="text-[9px] text-slate-400">HAZMAT</div>
                  <div className="font-extrabold text-amber-300">{stability.hazmatCount}</div>
                </div>
              </div>

              <div className="mt-3 space-y-1.5">
                <button
                  type="button"
                  data-testid="open-packer-studio-btn"
                  onClick={() => onOpenDeepStudio('packer')}
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-sky-500 px-3 py-2 font-mono-tech text-[11px] font-extrabold text-slate-950 hover:bg-sky-400"
                >
                  <ScaleIcon className="h-3.5 w-3.5" />
                  <span>{lang === 'vi' ? 'Mở Trình Xếp Carton 3D' : 'Open 3D Bin-Packer Studio'}</span>
                </button>
                <button
                  type="button"
                  onClick={onAutoTrim}
                  className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-emerald-500/50 bg-emerald-950/70 px-3 py-2 font-mono-tech text-[11px] font-bold text-emerald-200 hover:bg-emerald-900/70"
                >
                  <ShieldCheckIcon className="h-3.5 w-3.5" />
                  <span>{lang === 'vi' ? 'Tự động dằn tàu (GM >= 0.15m)' : 'Auto-Trim Ballast (GM >= 0.15m)'}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ================= TAB 3: GLOBAL SEA-LANE DISRUPTION SIMULATOR ================= */}
        {activeTab === 'lane' && (
          <div className="space-y-3" data-testid="panel-lane">
            <div className="rounded-xl border border-slate-700/80 bg-slate-900/85 p-3">
              <div className="font-mono-tech text-[10px] font-bold uppercase tracking-wider text-amber-300">
                {lang === 'vi' ? 'MÔ PHỎNG ĐỨT GÃY TUYẾN BIỂN' : 'SEA-LANE DISRUPTION & BUNKER'}
              </div>

              <div className="mt-2 space-y-1.5">
                {SEA_LANE_DISRUPTION_ROUTES.map((r) => {
                  const selected = r.id === activeRoute;
                  return (
                    <button
                      key={r.id}
                      type="button"
                      data-testid={`route-select-${r.id}`}
                      onClick={() => onSelectRoute(r.id)}
                      className={`w-full cursor-pointer rounded-lg border p-2 text-left transition-colors ${
                        selected
                          ? 'border-amber-400 bg-amber-500/15 text-white'
                          : 'border-slate-700 bg-slate-950/70 text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      <div className="flex items-center justify-between font-mono-tech text-[11px] font-bold">
                        <span>{lang === 'vi' ? r.labelVi : r.labelEn}</span>
                        <span className="text-sky-300">{r.distanceNm.toLocaleString('en-US')} nm</span>
                      </div>
                      <div className="mt-0.5 truncate text-[10px] text-slate-400">
                        {lang === 'vi' ? r.routeVi : r.routeEn}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="mt-3 grid grid-cols-2 gap-1.5 font-mono-tech text-[10px]">
                <div className="rounded bg-slate-950/80 p-2">
                  <div className="text-slate-400">TRANSIT</div>
                  <div className="text-sm font-extrabold text-white">
                    {propulsion.transitDays.toFixed(1)}d
                  </div>
                </div>
                <div className="rounded bg-slate-950/80 p-2">
                  <div className="text-slate-400">BUNKER DELTA</div>
                  <div className="text-sm font-extrabold text-amber-300">
                    +
                    {Math.max(
                      0,
                      propulsion.voyageFuelTonnes - baselineSuezPropulsion.voyageFuelTonnes,
                    ).toFixed(0)}
                    t
                  </div>
                </div>
                <div className="rounded bg-slate-950/80 p-2">
                  <div className="text-slate-400">EU ETS TAX</div>
                  <div className="font-bold text-rose-300">
                    {formatMoney(propulsion.carbonTaxUsd, currency)}
                  </div>
                </div>
                <div className="rounded bg-slate-950/80 p-2">
                  <div className="text-slate-400">DEMURRAGE</div>
                  <div className="font-bold text-sky-300">
                    {formatMoney(propulsion.demurrageCostUsd, currency)}
                  </div>
                </div>
              </div>

              {/* Synced Port Shock Toggles */}
              <div className="mt-2.5 flex flex-wrap gap-1">
                {(
                  [
                    { id: 'red-sea-suez', label: 'Red Sea' },
                    { id: 'cat-lai-congestion', label: 'Cat Lai +4d' },
                    { id: 'uswc-port-strike', label: 'USWC +9d' },
                  ] as const
                ).map((chip) => {
                  const on = activeDisruptions.includes(chip.id);
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => onToggleDisruption(chip.id)}
                      className={`cursor-pointer rounded-full border px-2 py-0.5 font-mono-tech text-[10px] font-bold ${
                        on
                          ? 'border-rose-400 bg-rose-500/20 text-rose-200'
                          : 'border-slate-700 bg-slate-950 text-slate-400'
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                data-testid="open-reroute-studio-btn"
                onClick={() => onOpenDeepStudio('reroute')}
                className="mt-3 flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-sky-500 px-3 py-2 font-mono-tech text-[11px] font-extrabold text-slate-950 hover:bg-sky-400"
              >
                <CompassIcon className="h-3.5 w-3.5" />
                <span>{lang === 'vi' ? 'Mở Bản đồ & Định tuyến Biển' : 'Open Corridor Map & Reroute Lab'}</span>
              </button>
            </div>
          </div>
        )}

        {/* ================= TAB 4: INCOTERMS 2020 & VIETNAM FTA CUSTOMS ================= */}
        {activeTab === 'trade' && (
          <div className="space-y-3" data-testid="panel-trade">
            {/* Incoterms 2020 Compact Matrix */}
            <div className="rounded-xl border border-slate-700/80 bg-slate-900/85 p-3">
              <div className="flex items-center justify-between font-mono-tech text-[10px] font-bold uppercase text-sky-300">
                <span>INCOTERMS 2020</span>
                <span className="text-amber-300">
                  S {incotermResult.sellerSharePct}% / B {incotermResult.buyerSharePct}%
                </span>
              </div>
              <div className="mt-2 grid grid-cols-7 gap-1">
                {INCOTERMS_2020_ORDER.map((code) => (
                  <button
                    key={code}
                    type="button"
                    data-testid={`rail-incoterm-${code}`}
                    onClick={() => onSelectIncoterm(code)}
                    className={`cursor-pointer rounded py-1 font-mono-tech text-[10px] font-extrabold ${
                      selectedIncoterm === code
                        ? 'bg-sky-500 text-slate-950'
                        : 'bg-slate-950 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {code}
                  </button>
                ))}
              </div>
              <div className="mt-2 flex items-center justify-between font-mono-tech text-[10px] text-slate-300">
                <span>RISK STG {incotermResult.riskTransferStageIndex}</span>
                <span>COST STG {incotermResult.costTransferStageIndex}</span>
                <span className="text-emerald-300">
                  {incotermResult.hasCostRiskSplit ? 'SPLIT' : 'ALIGNED'}
                </span>
              </div>
              <button
                type="button"
                data-testid="open-incoterms-studio-btn"
                onClick={() => onOpenDeepStudio('incoterms')}
                className="mt-2 w-full cursor-pointer rounded-lg border border-sky-400/50 bg-sky-950/60 py-1.5 font-mono-tech text-[10px] font-bold text-sky-200 hover:bg-sky-900/70"
              >
                {lang === 'vi' ? 'Mở Ma trận Incoterms 2020' : 'Open Incoterms 2020 Matrix'}
              </button>
            </div>

            {/* Vietnam EVFTA / CPTPP / RCEP / ACFTA HS-Code Customs */}
            <div className="rounded-xl border border-slate-700/80 bg-slate-900/85 p-3">
              <div className="flex items-center justify-between font-mono-tech text-[10px] font-bold uppercase text-emerald-300">
                <span>VN FTA CUSTOMS (EVFTA/CPTPP/RCEP)</span>
                <span>HS {customsResult.hsCode}</span>
              </div>

              <select
                aria-label="HS Code Preset"
                value={dutyInput.presetId}
                onChange={(e) => {
                  const p = VIETNAM_HS_PRESETS.find((x) => x.id === e.target.value);
                  if (!p) return;
                  onChangeDutyInput((prev) => ({
                    ...prev,
                    presetId: p.id,
                    customHsCode: p.hsCode,
                    fobValueUsd: p.defaultFobUsd,
                    freightUsd: p.defaultFreightUsd,
                    insuranceUsd: p.defaultInsuranceUsd,
                    unitQuantity: p.defaultUnits,
                    vatRatePct: p.defaultVatRatePct,
                    sctRatePct: p.defaultSctRatePct,
                  }));
                }}
                className="mt-2 w-full rounded-lg border border-slate-700 bg-slate-950 px-2 py-1.5 font-mono-tech text-[11px] font-bold text-slate-100"
              >
                {VIETNAM_HS_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.hsCode} · {lang === 'vi' ? p.categoryVi : p.categoryEn}
                  </option>
                ))}
              </select>

              <div className="mt-2 grid grid-cols-5 gap-1">
                {(['MFN', 'EVFTA', 'CPTPP', 'RCEP', 'ACFTA'] as FtaRegime[]).map((reg) => (
                  <button
                    key={reg}
                    type="button"
                    data-testid={`rail-fta-${reg}`}
                    onClick={() => onChangeDutyInput((prev) => ({ ...prev, regime: reg }))}
                    className={`cursor-pointer rounded py-1 font-mono-tech text-[9px] font-extrabold ${
                      dutyInput.regime === reg
                        ? 'bg-emerald-500 text-slate-950'
                        : 'bg-slate-950 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {reg}
                  </button>
                ))}
              </div>

              <div className="mt-2.5 grid grid-cols-2 gap-1.5 font-mono-tech text-[10px]">
                <div className="rounded bg-slate-950/80 p-2">
                  <div className="text-slate-400">DUTY ({customsResult.appliedDutyRatePct}%)</div>
                  <div className="font-bold text-amber-300">
                    {formatMoney(customsResult.importDutyUsd, currency)}
                  </div>
                </div>
                <div className="rounded bg-slate-950/80 p-2">
                  <div className="text-slate-400">SAVINGS vs MFN</div>
                  <div className="font-bold text-emerald-300">
                    -{formatMoney(customsResult.savingsVsMfnUsd, currency)}
                  </div>
                </div>
              </div>

              <button
                type="button"
                data-testid="open-customs-studio-btn"
                onClick={() => onOpenDeepStudio('customs')}
                className="mt-2.5 w-full cursor-pointer rounded-lg bg-emerald-600 py-1.5 font-mono-tech text-[10px] font-bold text-white hover:bg-emerald-500"
              >
                {lang === 'vi' ? 'Mở Trình Tính Thuế EVFTA/RCEP' : 'Open Full VN Customs Duty Lab'}
              </button>
            </div>
          </div>
        )}

        {/* ================= TAB 5: BERTH 409 LOCK, B/L PDF & GEOJSON EXPORT ================= */}
        {activeTab === 'berth' && (
          <div className="space-y-3" data-testid="panel-berth">
            <div className="rounded-xl border border-slate-700/80 bg-slate-900/85 p-3">
              <div className="flex items-center justify-between font-mono-tech text-[10px] font-bold uppercase text-sky-300">
                <span>BERTH SLOT LOCK (HTTP 409)</span>
                <span className="text-emerald-300">
                  {apiMode === 'live' ? 'LIVE API' : 'TWIN'}
                </span>
              </div>

              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {CAI_MEP_BERTH_SLOTS.map((b) => {
                  const locked = Boolean(activeLocks[b.berthId]);
                  const selected = selectedBerthId === b.berthId;
                  return (
                    <button
                      key={b.berthId}
                      type="button"
                      data-testid={`berth-slot-${b.berthId}`}
                      onClick={() => setSelectedBerthId(b.berthId)}
                      className={`cursor-pointer rounded-lg border p-1.5 text-center font-mono-tech text-[10px] font-bold ${
                        selected
                          ? 'border-sky-400 bg-sky-500/20 text-white'
                          : 'border-slate-700 bg-slate-950/75 text-slate-300'
                      }`}
                    >
                      <div>{b.berthId}</div>
                      <div className={`text-[9px] ${locked ? 'text-amber-300' : 'text-emerald-300'}`}>
                        {locked ? 'LOCKED' : `${b.maxDraftM}m`}
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="mt-2.5 grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  data-testid="berth-lock-btn"
                  onClick={() => {
                    onAcquireBerthLock(
                      selectedBerthId,
                      'MV MERIDIAN VANGUARD',
                      `IDEMP-${selectedBerthId}-${berthKeySeq}`,
                    );
                  }}
                  className="flex cursor-pointer items-center justify-center gap-1 rounded-lg bg-sky-500 px-2 py-2 font-mono-tech text-[10px] font-extrabold text-slate-950 hover:bg-sky-400"
                >
                  <AnchorIcon className="h-3.5 w-3.5" />
                  <span>{lang === 'vi' ? 'Khóa bến (201)' : 'Lock Berth'}</span>
                </button>
                <button
                  type="button"
                  data-testid="berth-conflict-btn"
                  onClick={() => {
                    const nextKey = berthKeySeq + 1;
                    setBerthKeySeq(nextKey);
                    onAcquireBerthLock(
                      selectedBerthId,
                      'MV PACIFIC CHALLENGER',
                      `IDEMP-CONFLICT-${selectedBerthId}-${nextKey}`,
                    );
                  }}
                  className="flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-amber-400/60 bg-amber-950/70 px-2 py-2 font-mono-tech text-[10px] font-bold text-amber-200 hover:bg-amber-900/70"
                >
                  <BoltIcon className="h-3.5 w-3.5" />
                  <span>{lang === 'vi' ? 'Test 409' : 'Test 409 Race'}</span>
                </button>
              </div>

              {lastLockReceipt && (
                <div
                  data-testid="berth-lock-receipt"
                  className={`mt-2 rounded-lg border p-2 font-mono-tech text-[10px] leading-snug ${
                    lastLockReceipt.httpStatus === 409
                      ? 'border-rose-400/60 bg-rose-950/75 text-rose-200'
                      : 'border-emerald-400/60 bg-emerald-950/75 text-emerald-200'
                  }`}
                >
                  <div className="flex items-center gap-1 font-extrabold">
                    {lastLockReceipt.httpStatus === 409 ? (
                      <AlertTriangleIcon className="h-3.5 w-3.5" />
                    ) : (
                      <CheckCircleIcon className="h-3.5 w-3.5" />
                    )}
                    <span>
                      HTTP {lastLockReceipt.httpStatus} · {lastLockReceipt.idempotencyStatus}
                    </span>
                  </div>
                  <div className="mt-0.5">
                    {lang === 'vi' ? lastLockReceipt.messageVi : lastLockReceipt.messageEn}
                  </div>
                </div>
              )}
            </div>

            {/* Bill of Lading A4 PDF + GeoJSON / JSON Export + Vault & Alerts */}
            <div className="rounded-xl border border-slate-700/80 bg-slate-900/85 p-3">
              <div className="font-mono-tech text-[10px] font-bold uppercase tracking-wider text-slate-300">
                {lang === 'vi' ? 'XUẤT CHỨNG TỪ B/L & GEOJSON' : 'B/L A4 PDF & TELEMETRY EXPORTS'}
              </div>
              <div className="mt-2 space-y-1.5">
                <button
                  type="button"
                  data-testid="rail-print-bl-btn"
                  onClick={onOpenPrintBl}
                  className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-emerald-600 py-2 font-mono-tech text-[11px] font-bold text-white hover:bg-emerald-500"
                >
                  <PrinterIcon className="h-3.5 w-3.5" />
                  <span>{lang === 'vi' ? 'In Vận đơn A4 (B/L PDF)' : 'Print Bill of Lading (A4 PDF)'}</span>
                </button>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    data-testid="rail-export-geojson"
                    onClick={handleExportGeoJson}
                    className="flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-slate-600 bg-slate-950 py-1.5 font-mono-tech text-[10px] font-bold text-slate-200 hover:border-sky-400"
                  >
                    <DownloadIcon className="h-3 w-3" />
                    <span>GeoJSON</span>
                  </button>
                  <button
                    type="button"
                    data-testid="rail-export-json"
                    onClick={handleExportManifestJson}
                    className="flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-slate-600 bg-slate-950 py-1.5 font-mono-tech text-[10px] font-bold text-slate-200 hover:border-sky-400"
                  >
                    <FileTextIcon className="h-3 w-3" />
                    <span>JSON</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => onOpenDeepStudio('quote')}
                    className="cursor-pointer rounded-lg border border-slate-700 bg-slate-950/80 py-1.5 font-mono-tech text-[10px] font-bold text-sky-300 hover:border-sky-400"
                  >
                    {lang === 'vi' ? 'Báo giá & QR' : 'Freight Quote'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenDeepStudio('alerts')}
                    className="cursor-pointer rounded-lg border border-slate-700 bg-slate-950/80 py-1.5 font-mono-tech text-[10px] font-bold text-rose-300 hover:border-rose-400"
                  >
                    {lang === 'vi' ? `Cảnh báo (${openAlertsCount})` : `SLA Alerts (${openAlertsCount})`}
                  </button>
                </div>
              </div>
              {exportNote && (
                <div
                  data-testid="export-status-note"
                  className="mt-2 font-mono-tech text-[10px] font-bold text-emerald-300"
                >
                  {exportNote}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}

export default MaritimeInspectorRail;
