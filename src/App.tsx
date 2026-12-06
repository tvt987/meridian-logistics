import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CloseIcon, FileTextIcon, MeridianLogo, MoonIcon, SunIcon } from './components/Icons';
import {
  StudioShortcutLegend,
  type StudioShortcutItem,
} from './components/StudioShortcutLegend';
import { SHIPPING_CORRIDORS } from './data/corridors';
import { I18N } from './data/i18n';
import {
  probeSameOriginLiveApi,
  resolveInitialApiMode,
  submitBerthSlotLock,
  type ApiConnectionMode,
  type BerthIdempotencyEntry,
  type BerthSlotLockRecord,
  type BerthSlotLockResponse,
} from './engines/apiClient';
import {
  CONTAINER_SPECS,
  STUFFING_PRESETS,
} from './engines/containerPackingEngine';
import {
  calculateVietnamCustomsDuty,
  VIETNAM_HS_PRESETS,
} from './engines/customsDutyEngine';
import {
  countActiveExceptions,
  createSimulatedAlert,
  loadStoredExceptions,
  saveExceptions,
  updateAlertStatus,
} from './engines/exceptionEngine';
import { calculateFreightQuote } from './engines/freight';
import {
  computeBalancedStowPlan,
  computeVesselStability,
  createInitialPortContainers,
  createPortContainer,
  findNextOpenSlot,
  injectStarboardImbalance,
  type CameraPresetId,
  type PortContainer,
  type PortContainerKind,
  type SeaStateMode,
} from './engines/maritimePort3dEngine';
import type { CorridorDisruptionRoute } from './engines/navalHydrostaticsEngine';
import {
  dispatchWave9StageControl,
  extractShortcutEventLike,
  resolveStudioShortcut,
} from './engines/wave9Studio';
import {
  advanceWaybillStage,
  createBookedWaybill,
  deleteUserWaybill,
  loadStoredWaybills,
  saveWaybills,
} from './engines/waybillEngine';
import type {
  AlertStatus,
  BookingCustomerForm,
  CargoSkuItem,
  ContainerSpec,
  ContainerTypeId,
  Currency,
  CustomsDutyInput,
  DisruptionScenarioId,
  ExceptionAlert,
  FreightQuoteInput,
  Incoterm2020Code,
  Lang,
  PrintDocTab,
  Theme,
  TransportMode,
  WaybillRecord,
} from './types/logistics';
import type {
  CraneDispatchSignal,
  CraneHudSummary,
} from './components/MaritimePort3DStage';
import type {
  DeepStudioModalId,
  InspectorTabId,
} from './components/MaritimeInspectorRail';

const MaritimePort3DStage = lazy(() => import('./components/MaritimePort3DStage'));
const MaritimeInspectorRail = lazy(() => import('./components/MaritimeInspectorRail'));
const DeepStudioDrawer = lazy(() => import('./components/DeepStudioDrawer'));
const TradeDocStudio = lazy(() => import('./components/TradeDocStudio'));
const ProjectDocsDrawer = lazy(() => import('./components/ProjectDocsDrawer'));

const MERIDIAN_SHORTCUT_ITEMS: readonly StudioShortcutItem[] = [
  { keys: '1-5', labelEn: 'Switch Inspector Tabs', labelVi: 'Đổi tab Thanh kiểm định' },
  { keys: 'Space', labelEn: 'Play / Pause 3D Port', labelVi: 'Chạy / Dừng Cảng 3D' },
  { keys: 'R', labelEn: 'Reset 3D Camera', labelVi: 'Đặt lại góc nhìn 3D' },
  { keys: 'L', labelEn: 'Toggle EN / VI', labelVi: 'Đổi ngôn ngữ EN / VI' },
  { keys: '?', labelEn: 'Shortcut Legend', labelVi: 'Bảng phím tắt' },
];

const CAMERA_BUTTONS: ReadonlyArray<{
  id: CameraPresetId;
  en: string;
  vi: string;
}> = [
  { id: 'quay-overview', en: 'Quay Hero', vi: 'Toàn cảng' },
  { id: 'crane-cabin', en: 'Crane POV', vi: 'Cabin cẩu' },
  { id: 'vessel-bow', en: 'Vessel Bow', vi: 'Mũi tàu' },
  { id: 'xray-gm', en: 'X-Ray GM', vi: 'X-Ray GM' },
  { id: 'suez-storm', en: 'Suez Storm', vi: 'Bão Suez' },
];

const RAIL_TAB_ORDER: readonly InspectorTabId[] = [
  'hydro',
  'stow',
  'lane',
  'trade',
  'berth',
];

function formatHourLabel(h: number): string {
  const hrs = Math.floor(h);
  const mins = Math.round((h - hrs) * 60);
  return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
}

export function App() {
  const [lang, setLang] = useState<Lang>('en');
  const [theme, setTheme] = useState<Theme>('dark');
  const [currency, setCurrency] = useState<Currency>('USD');
  const [apiMode, setApiMode] = useState<ApiConnectionMode>(() => resolveInitialApiMode());
  const [railOpen, setRailOpen] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<InspectorTabId>('hydro');
  const [activeStudio, setActiveStudio] = useState<DeepStudioModalId>(null);
  const [shortcutHelpOpen, setShortcutHelpOpen] = useState(false);
  const [docsOpen, setDocsOpen] = useState(false);

  // 3D Deep-Water Port & SOLAS Hydrostatics State (Default: 09:30 Crisp Maritime Harbor Morning!)
  const [containers, setContainers] = useState<PortContainer[]>(() =>
    createInitialPortContainers(),
  );
  const [selectedKind, setSelectedKind] = useState<PortContainerKind>('dry-40');
  const [timeOfDayHours, setTimeOfDayHours] = useState<number>(9.5);
  const [seaState, setSeaState] = useState<SeaStateMode>('calm');
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('quay-overview');
  const [xrayMode, setXrayMode] = useState<boolean>(false);
  const [dispatchSignal, setDispatchSignal] = useState<CraneDispatchSignal | null>(null);
  const [craneHud, setCraneHud] = useState<CraneHudSummary>({
    crane0Phase: 'IDLE',
    crane1Phase: 'IDLE',
    activeQueued: 0,
    completedLifts: 0,
  });
  const containerSeqRef = useRef<number>(200);
  const dispatchSeqRef = useRef<number>(1);

  // Sea-Lane Disruption & Admiralty Propulsion Speed State
  const [activeRoute, setActiveRoute] = useState<CorridorDisruptionRoute>('nominal-suez');
  const [speedKnots, setSpeedKnots] = useState<number>(18.5);
  const [selectedCorridorId, setSelectedCorridorId] = useState<string>(
    SHIPPING_CORRIDORS[0].id,
  );
  const [activeDisruptions, setActiveDisruptions] = useState<DisruptionScenarioId[]>([
    'red-sea-suez',
  ]);

  // 3D Container Stuffing Bin-Packing State
  const [containerType, setContainerType] = useState<ContainerTypeId>(
    STUFFING_PRESETS[0].containerType,
  );
  const [packingSkus, setPackingSkus] = useState<CargoSkuItem[]>(() =>
    STUFFING_PRESETS[0].skus.map((s) => ({ ...s })),
  );

  // Incoterms 2020 + Vietnam EVFTA / CPTPP / RCEP / ACFTA Customs State
  const [selectedIncoterm, setSelectedIncoterm] = useState<Incoterm2020Code>('CIF');
  const [dutyInput, setDutyInput] = useState<CustomsDutyInput>(() => {
    const p = VIETNAM_HS_PRESETS[0];
    return {
      presetId: p.id,
      customHsCode: p.hsCode,
      regime: 'EVFTA',
      fobValueUsd: p.defaultFobUsd,
      freightUsd: p.defaultFreightUsd,
      insuranceUsd: p.defaultInsuranceUsd,
      unitQuantity: p.defaultUnits,
      vatRatePct: p.defaultVatRatePct,
      sctRatePct: p.defaultSctRatePct,
      localClearanceFeesUsd: 340,
    };
  });

  // Freight Quote, Waybills, Alerts & Optimistic 409 Berth Slot Lock State
  const [quoteInput, setQuoteInput] = useState<FreightQuoteInput>({
    corridorId: SHIPPING_CORRIDORS[0].id,
    mode: 'sea-fcl-40',
    lengthCm: 120,
    widthCm: 80,
    heightCm: 95,
    grossWeightKg: 95,
    packages: 6,
    declaredValueUsd: 85000,
    incoterm: 'CIF',
    customsClearance: true,
    cargoInsurance: true,
    reeferMonitoring: false,
  });
  const [waybills, setWaybills] = useState<WaybillRecord[]>(() => loadStoredWaybills());
  const [activeWaybillId, setActiveWaybillId] = useState<string>(
    () => loadStoredWaybills()[0]?.id ?? 'MRD-88412',
  );
  const [alerts, setAlerts] = useState<ExceptionAlert[]>(() => loadStoredExceptions());
  const [blModalWaybill, setBlModalWaybill] = useState<WaybillRecord | null>(null);
  const [docTab, setDocTab] = useState<PrintDocTab>('bl');

  const [activeLocks, setActiveLocks] = useState<Record<string, BerthSlotLockRecord>>({});
  const [idempotencyLedger, setIdempotencyLedger] = useState<
    Record<string, BerthIdempotencyEntry>
  >({});
  const [lastLockReceipt, setLastLockReceipt] = useState<BerthSlotLockResponse | null>(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (docsOpen) {
        if (e.key === 'Escape') {
          setDocsOpen(false);
        }
        return;
      }
      if (e.key === 'Escape') {
        if (blModalWaybill) {
          setBlModalWaybill(null);
          return;
        }
        if (activeStudio) {
          setActiveStudio(null);
          return;
        }
      }
      const action = resolveStudioShortcut(
        extractShortcutEventLike(e),
        RAIL_TAB_ORDER.length,
        shortcutHelpOpen,
      );
      if (!action) return;
      if (action.type === 'toggle-pause') {
        e.preventDefault();
        dispatchWave9StageControl('toggle-pause');
      } else if (action.type === 'reset-camera') {
        dispatchWave9StageControl('reset-camera');
        setCameraPreset('quay-overview');
        setXrayMode(false);
        setSeaState('calm');
      } else if (action.type === 'toggle-lang') {
        setLang((prev) => (prev === 'en' ? 'vi' : 'en'));
      } else if (action.type === 'toggle-help') {
        e.preventDefault();
        setShortcutHelpOpen((prev) => !prev);
      } else if (action.type === 'close-help') {
        setShortcutHelpOpen(false);
      } else if (action.type === 'section') {
        const nextTab = RAIL_TAB_ORDER[action.index - 1];
        if (nextTab) {
          setRailOpen(true);
          setActiveTab(nextTab);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shortcutHelpOpen, blModalWaybill, activeStudio, docsOpen]);

  const t = I18N[lang];
  const stability = useMemo(() => computeVesselStability(containers), [containers]);
  const liveQuoteResult = useMemo(() => calculateFreightQuote(quoteInput), [quoteInput]);
  const liveCustomsResult = useMemo(() => calculateVietnamCustomsDuty(dutyInput), [dutyInput]);
  const alertCounts = useMemo(() => countActiveExceptions(alerts), [alerts]);
  const activePrintWaybill = useMemo(
    () => waybills.find((w) => w.id === activeWaybillId) ?? waybills[0],
    [waybills, activeWaybillId],
  );

  // Direct 3D Bay Click or Quick Load -> dispatches animated lattice STS crane!
  const handleDispatchContainer = useCallback(
    (kind: PortContainerKind, bay?: number, col?: number) => {
      const slot = findNextOpenSlot(containers, [], bay, col);
      if (!slot) return;
      containerSeqRef.current += 1;
      const box = createPortContainer(kind, slot.bay, slot.col, slot.tier, containerSeqRef.current);
      dispatchSeqRef.current += 1;
      setDispatchSignal({ seq: dispatchSeqRef.current, container: box });
    },
    [containers],
  );

  const handleBayClick = useCallback(
    (bay: number, col: number) => {
      handleDispatchContainer(selectedKind, bay, col);
    },
    [handleDispatchContainer, selectedKind],
  );

  const handleCranePlaced = useCallback((placed: PortContainer) => {
    setContainers((prev) => {
      if (prev.some((c) => c.bay === placed.bay && c.col === placed.col && c.tier === placed.tier)) {
        return prev;
      }
      return [...prev, placed];
    });
  }, []);

  const handleInjectImbalance = useCallback(() => {
    setContainers((prev) => {
      const res = injectStarboardImbalance(prev, containerSeqRef.current);
      containerSeqRef.current = res.nextSeq;
      return res.containers;
    });
  }, []);

  const handleAutoTrim = useCallback(() => {
    setContainers((prev) => computeBalancedStowPlan(prev));
  }, []);

  const handleResetDeck = useCallback(() => {
    setContainers(createInitialPortContainers());
  }, []);

  const handleSelectCameraPreset = useCallback((preset: CameraPresetId) => {
    setCameraPreset(preset);
    if (preset === 'xray-gm') {
      setXrayMode(true);
      setSeaState('calm');
    } else if (preset === 'suez-storm') {
      setXrayMode(false);
      setSeaState('storm');
      setActiveRoute('red-sea-cape');
    } else {
      setXrayMode(false);
    }
  }, []);

  const handleToggleApiMode = useCallback(async () => {
    if (apiMode === 'live') {
      setApiMode('deterministic-twin');
      return;
    }
    const probe = await probeSameOriginLiveApi();
    setApiMode(probe.reachable ? 'live' : 'deterministic-twin');
  }, [apiMode]);

  const handleAcquireBerthLock = useCallback(
    async (berthId: string, vesselName: string, idempotencyKey: string) => {
      const res = await submitBerthSlotLock(
        apiMode,
        idempotencyKey,
        {
          berthId,
          vesselName,
          carrierCode: vesselName.includes('MERIDIAN') ? 'MRDL' : 'PACC',
          etaWindow: '2026-12-05T16:00Z / 24h',
          depositUsd: 4500,
        },
        activeLocks,
        idempotencyLedger,
      );
      setActiveLocks(res.nextActiveLocks);
      setIdempotencyLedger(res.nextIdempotencyLedger);
      setLastLockReceipt(res.response);
    },
    [apiMode, activeLocks, idempotencyLedger],
  );

  const handleToggleDisruption = (id: DisruptionScenarioId) => {
    setActiveDisruptions((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const handleApplyRerouteToQuote = (payload: {
    corridorId: string;
    mode: TransportMode;
    cargoWeightKg: number;
    cargoVolumeCbm: number;
    cargoValueUsd: number;
  }) => {
    const packages = Math.max(1, Math.round(payload.cargoVolumeCbm / 1.1));
    const avgPkgWeight = Math.max(1, Math.round(payload.cargoWeightKg / packages));
    const sideCm = Math.max(25, Math.round(Math.cbrt((payload.cargoVolumeCbm / packages) * 1_000_000)));
    setQuoteInput((prev) => ({
      ...prev,
      corridorId: payload.corridorId,
      mode: payload.mode,
      lengthCm: sideCm,
      widthCm: sideCm,
      heightCm: sideCm,
      grossWeightKg: avgPkgWeight,
      packages,
      declaredValueUsd: payload.cargoValueUsd,
    }));
  };

  const handleSendContainerLoadToQuote = (payload: {
    container: ContainerSpec;
    totalWeightKg: number;
    totalVolumeCbm: number;
    totalCartons: number;
    containersRequired: number;
  }) => {
    const avgPkgWeight = Math.max(
      1,
      Math.round(payload.totalWeightKg / Math.max(1, payload.totalCartons)),
    );
    const sideCm = Math.max(
      20,
      Math.round(
        Math.cbrt((payload.totalVolumeCbm / Math.max(1, payload.totalCartons)) * 1_000_000),
      ),
    );
    setQuoteInput((prev) => ({
      ...prev,
      mode: payload.container.linkedQuoteMode,
      lengthCm: sideCm,
      widthCm: sideCm,
      heightCm: sideCm,
      grossWeightKg: avgPkgWeight,
      packages: payload.totalCartons,
      reeferMonitoring: payload.container.isReefer,
    }));
  };

  const handleCreateBooking = (
    input: FreightQuoteInput,
    form: BookingCustomerForm,
  ): WaybillRecord => {
    const quote = calculateFreightQuote(input);
    const created = createBookedWaybill(
      input,
      quote,
      form,
      new Set(waybills.map((w) => w.id)),
    );
    const updated = [created, ...waybills];
    setWaybills(updated);
    saveWaybills(updated);
    setActiveWaybillId(created.id);
    return created;
  };

  const handleAdvanceStage = (waybillId: string) => {
    setWaybills((prev) => {
      const updated = advanceWaybillStage(prev, waybillId);
      saveWaybills(updated);
      return updated;
    });
  };

  const handleDeleteUserWaybill = (waybillId: string) => {
    setWaybills((prev) => {
      const updated = deleteUserWaybill(prev, waybillId);
      saveWaybills(updated);
      if (activeWaybillId === waybillId) {
        setActiveWaybillId(updated[0]?.id ?? 'MRD-88412');
      }
      return updated;
    });
  };

  const handleUpdateAlertStatus = (alertId: string, status: AlertStatus) => {
    setAlerts((prev) => {
      const updated = updateAlertStatus(prev, alertId, status);
      saveExceptions(updated);
      return updated;
    });
  };

  const handleSimulateAlert = () => {
    setAlerts((prev) => {
      const updated = [createSimulatedAlert(prev), ...prev];
      saveExceptions(updated);
      return updated;
    });
  };

  return (
    <div className="flex min-h-screen w-full flex-col overflow-x-clip bg-[#08111D] text-slate-100 lg:h-screen lg:overflow-hidden">
      {/* ==================== COMPACT 52px MARITIME COMMAND MASTHEAD ==================== */}
      <header
        data-testid="maritime-masthead"
        className="no-print z-40 flex h-[52px] w-full shrink-0 items-center justify-between gap-2 border-b border-slate-700/70 bg-[#0B1628] px-3"
      >
        {/* Brand + Berth Code */}
        <div className="flex min-w-0 items-center gap-2">
          <MeridianLogo className="h-7 w-7 shrink-0" />
          <div className="min-w-0 leading-none">
            <div className="truncate font-mono-tech text-xs font-extrabold tracking-wide text-white sm:text-sm">
              MERIDIAN
            </div>
            <div className="truncate font-mono-tech text-[9px] font-bold tracking-[0.08em] text-sky-400">
              CAI MEP TWIN v6.0
            </div>
          </div>

          <button
            type="button"
            data-testid="api-mode-pill"
            onClick={handleToggleApiMode}
            className="hidden cursor-pointer items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-950/60 px-2.5 py-0.5 font-mono-tech text-[10px] font-bold text-emerald-200 hover:border-emerald-300 md:inline-flex"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            <span>{apiMode === 'live' ? 'LIVE API' : 'DETERMINISTIC TWIN'}</span>
          </button>
        </div>

        {/* Center Studio Quick Launchers (Desktop XL+) */}
        <nav aria-label="Deep maritime studios" className="hidden items-center gap-1 xl:flex">
          {(
            [
              { id: 'reroute', en: 'Corridors', vi: 'Tuyến biển' },
              { id: 'packer', en: '3D Packer', vi: 'Xếp Cont' },
              { id: 'incoterms', en: 'Incoterms', vi: 'Incoterms' },
              { id: 'customs', en: 'VN FTA Tax', vi: 'Thuế FTA' },
              { id: 'quote', en: 'Quote & B/L', vi: 'Báo giá' },
            ] as const
          ).map((nav) => (
            <button
              key={nav.id}
              type="button"
              data-testid={`nav-studio-${nav.id}`}
              onClick={() => setActiveStudio((prev) => (prev === nav.id ? null : nav.id))}
              className={`cursor-pointer whitespace-nowrap rounded-md px-2.5 py-1 font-mono-tech text-[11px] font-bold transition-colors ${
                activeStudio === nav.id
                  ? 'bg-sky-500 text-slate-950'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              {lang === 'vi' ? nav.vi : nav.en}
            </button>
          ))}
        </nav>

        {/* Right Compact Controls */}
        <div className="flex shrink-0 items-center gap-1.5">
          {/* Interactive 4-Doc Engineering Dossier Launcher (Cleanly in 52px Masthead — zero HUD overlap!) */}
          <button
            type="button"
            onClick={() => setDocsOpen(true)}
            data-testid="project-docs-launcher"
            aria-label={lang === 'vi' ? 'Mở Tài liệu Dự án & Kiến trúc' : 'Open Project Docs & Architecture'}
            className={`inline-flex cursor-pointer items-center gap-1 rounded-md border px-2 py-1 font-mono-tech text-[10px] font-bold transition-colors ${
              docsOpen
                ? 'border-sky-400 bg-sky-500 text-slate-950'
                : 'border-sky-400/55 bg-sky-950/60 text-sky-200 hover:border-sky-300 hover:bg-sky-900/70 hover:text-white'
            }`}
          >
            <FileTextIcon className="h-3 w-3 shrink-0" />
            <span className="whitespace-nowrap">
              {lang === 'vi' ? 'Tài liệu' : 'Docs'}
            </span>
          </button>

          {/* Currency */}
          <div className="hidden items-center rounded-md border border-slate-700 bg-slate-900 p-0.5 sm:flex">
            {(['USD', 'VND'] as Currency[]).map((cur) => (
              <button
                key={cur}
                type="button"
                onClick={() => setCurrency(cur)}
                data-testid={`currency-${cur.toLowerCase()}`}
                className={`cursor-pointer rounded px-1.5 py-0.5 font-mono-tech text-[10px] font-bold ${
                  currency === cur
                    ? 'bg-sky-500 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {cur === 'VND' ? 'VNĐ' : 'USD'}
              </button>
            ))}
          </div>

          {/* Language */}
          <div className="flex items-center rounded-md border border-slate-700 bg-slate-900 p-0.5">
            {(['vi', 'en'] as Lang[]).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setLang(code)}
                data-testid={`lang-${code}`}
                className={`cursor-pointer rounded px-1.5 py-0.5 font-mono-tech text-[10px] font-bold uppercase ${
                  lang === code
                    ? 'bg-amber-400 text-slate-950'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                {code}
              </button>
            ))}
          </div>

          {/* Theme */}
          <button
            type="button"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            data-testid="theme-toggle"
            aria-label="Toggle color theme"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-slate-700 bg-slate-900 text-slate-200 hover:border-sky-400"
          >
            {theme === 'dark' ? (
              <SunIcon className="h-3.5 w-3.5 text-amber-300" />
            ) : (
              <MoonIcon className="h-3.5 w-3.5 text-sky-300" />
            )}
          </button>

          {/* Shortcut Legend Toggle (Cleanly in 52px Masthead — zero dock overlap!) */}
          <button
            type="button"
            onClick={() => setShortcutHelpOpen((prev) => !prev)}
            data-testid="studio-shortcut-pill"
            aria-label="Toggle keyboard shortcuts"
            className="hidden h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-slate-700 bg-slate-900 font-mono-tech text-[11px] font-extrabold text-slate-200 hover:border-sky-400 sm:flex"
          >
            ?
          </button>

          {/* Collapse / Expand Inspector Rail (Desktop) */}
          <button
            type="button"
            data-testid="toggle-rail-btn"
            onClick={() => setRailOpen((v) => !v)}
            className="hidden cursor-pointer rounded-md border border-slate-700 bg-slate-900 px-2 py-1 font-mono-tech text-[10px] font-bold text-slate-200 hover:border-sky-400 lg:inline-flex"
          >
            {railOpen ? (lang === 'vi' ? 'Ẩn bảng' : 'Hide Rail') : (lang === 'vi' ? 'Mở bảng' : 'Inspector')}
          </button>
        </div>
      </header>

      {/* ==================== PERSISTENT ARCHETYPE A3 CONTROL TOWER BODY ==================== */}
      <main className="relative flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Left/Center Persistent 3D Port Theater + 52px Bottom Control Dock */}
        <div className="flex min-w-0 flex-1 flex-col">
          {/* Full-Bleed Persistent 3D Canvas Container (>= 64% width x >= 600px height at 1440x900!) */}
          <div className="relative h-[360px] w-full shrink-0 sm:h-[460px] lg:h-auto lg:min-h-[600px] lg:flex-1">
            <Suspense
              fallback={
                <div className="flex h-full w-full items-center justify-center bg-[#0B1628] font-mono-tech text-xs font-bold tracking-widest text-sky-300">
                  INITIALIZING CAI MEP 3D PORT &amp; SOLAS HYDROSTATICS TWIN...
                </div>
              }
            >
              <MaritimePort3DStage
                lang={lang}
                theme={theme}
                containers={containers}
                stability={stability}
                selectedKind={selectedKind}
                timeOfDayHours={timeOfDayHours}
                seaState={seaState}
                cameraPreset={cameraPreset}
                xrayMode={xrayMode}
                dispatchSignal={dispatchSignal}
                onBayClick={handleBayClick}
                onCranePlaced={handleCranePlaced}
                onCraneHudChange={setCraneHud}
              />
            </Suspense>
          </div>

          {/* Bottom 52px Diurnal / Weather / 5-Camera / Stowage Dock */}
          <div
            data-testid="port-control-dock"
            className="no-print z-20 flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-slate-700/70 bg-[#0B1628] px-3 py-1.5 lg:h-[52px] lg:flex-nowrap lg:py-0"
          >
            {/* 5 Camera Presets */}
            <div className="flex flex-wrap items-center gap-1">
              {CAMERA_BUTTONS.map((cam) => {
                const active = cameraPreset === cam.id;
                return (
                  <button
                    key={cam.id}
                    type="button"
                    data-testid={`cam-preset-${cam.id}`}
                    onClick={() => handleSelectCameraPreset(cam.id)}
                    className={`cursor-pointer whitespace-nowrap rounded-md px-2 py-1 font-mono-tech text-[10px] font-bold transition-colors ${
                      active
                        ? cam.id === 'suez-storm'
                          ? 'bg-amber-400 text-slate-950'
                          : cam.id === 'xray-gm'
                            ? 'bg-emerald-400 text-slate-950'
                            : 'bg-sky-500 text-slate-950'
                        : 'border border-slate-700 bg-slate-900 text-slate-200 hover:border-sky-400'
                    }`}
                  >
                    {lang === 'vi' ? cam.vi : cam.en}
                  </button>
                );
              })}
            </div>

            {/* Instant Morning / Golden / Night Lighting Toggles + Diurnal Scrubber + Storm Toggle */}
            <div className="flex items-center gap-1.5">
              <div className="hidden items-center rounded-md border border-slate-700 bg-slate-900 p-0.5 xl:flex">
                {(
                  [
                    { id: 'morning', hour: 9.5, en: 'AM', vi: 'Sáng' },
                    { id: 'golden', hour: 17.25, en: 'Gold', vi: 'Hoàng hôn' },
                    { id: 'night', hour: 20.5, en: 'Night', vi: 'Đêm' },
                  ] as const
                ).map((preset) => {
                  const isActive =
                    seaState === 'calm' && Math.abs(timeOfDayHours - preset.hour) < 1.25;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      data-testid={`lighting-preset-${preset.id}`}
                      onClick={() => {
                        setTimeOfDayHours(preset.hour);
                        if (seaState === 'storm') setSeaState('calm');
                      }}
                      className={`cursor-pointer whitespace-nowrap rounded px-1.5 py-0.5 font-mono-tech text-[10px] font-bold transition-colors ${
                        isActive
                          ? preset.id === 'morning'
                            ? 'bg-sky-400 text-slate-950'
                            : preset.id === 'golden'
                              ? 'bg-amber-400 text-slate-950'
                              : 'bg-indigo-400 text-slate-950'
                          : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {lang === 'vi' ? preset.vi : preset.en}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-2 py-1">
                <span
                  data-testid="diurnal-hour-label"
                  className="font-mono-tech text-[10px] font-bold text-sky-300"
                >
                  {formatHourLabel(timeOfDayHours)}
                </span>
                <input
                  type="range"
                  min={6}
                  max={21}
                  step={0.25}
                  value={timeOfDayHours}
                  data-testid="diurnal-time-slider"
                  aria-label="Port time of day"
                  onChange={(e) => {
                    setTimeOfDayHours(Number(e.target.value));
                    if (seaState === 'storm') setSeaState('calm');
                  }}
                  className="w-16 accent-sky-400 sm:w-20"
                />
              </div>

              <button
                type="button"
                data-testid="sea-state-storm-btn"
                onClick={() =>
                  setSeaState((prev) => (prev === 'storm' ? 'calm' : 'storm'))
                }
                className={`cursor-pointer whitespace-nowrap rounded-md border px-2 py-1 font-mono-tech text-[10px] font-bold ${
                  seaState === 'storm'
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-amber-400'
                }`}
              >
                {seaState === 'storm' ? 'BFT-8 STORM' : 'CALM SEA'}
              </button>

              <button
                type="button"
                data-testid="dock-auto-trim-btn"
                onClick={handleAutoTrim}
                className="hidden cursor-pointer whitespace-nowrap rounded-md bg-emerald-600 px-2.5 py-1 font-mono-tech text-[10px] font-bold text-white hover:bg-emerald-500 md:inline-flex"
              >
                {lang === 'vi' ? 'Cân GM' : 'Auto-Trim'}
              </button>
            </div>
          </div>
        </div>

        {/* Right Collapsible 330px Frosted-Glass Inspector Rail */}
        {railOpen && (
          <Suspense
            fallback={
              <div className="flex w-full items-center justify-center bg-[#0B1628] p-4 font-mono-tech text-xs text-slate-400 lg:w-[330px]">
                Loading Control Rail...
              </div>
            }
          >
            <MaritimeInspectorRail
              lang={lang}
              currency={currency}
              apiMode={apiMode}
              activeTab={activeTab}
              onSelectTab={setActiveTab}
              stability={stability}
              craneHud={craneHud}
              selectedKind={selectedKind}
              onSelectKind={setSelectedKind}
              onLoadOneContainer={(kind) => handleDispatchContainer(kind)}
              onInjectImbalance={handleInjectImbalance}
              onAutoTrim={handleAutoTrim}
              onResetDeck={handleResetDeck}
              activeRoute={activeRoute}
              onSelectRoute={(r) => {
                setActiveRoute(r);
                if (r === 'red-sea-cape' && !activeDisruptions.includes('red-sea-suez')) {
                  setActiveDisruptions((prev) => [...prev, 'red-sea-suez']);
                }
              }}
              speedKnots={speedKnots}
              onChangeSpeedKnots={setSpeedKnots}
              activeDisruptions={activeDisruptions}
              onToggleDisruption={handleToggleDisruption}
              dutyInput={dutyInput}
              onChangeDutyInput={setDutyInput}
              selectedIncoterm={selectedIncoterm}
              onSelectIncoterm={setSelectedIncoterm}
              activeLocks={activeLocks}
              idempotencyLedger={idempotencyLedger}
              lastLockReceipt={lastLockReceipt}
              onAcquireBerthLock={handleAcquireBerthLock}
              onOpenDeepStudio={(studio) => setActiveStudio(studio)}
              onOpenPrintBl={() => {
                if (activePrintWaybill) {
                  setDocTab('bl');
                  setBlModalWaybill(activePrintWaybill);
                }
              }}
              openAlertsCount={alertCounts.totalActive}
            />
          </Suspense>
        )}

        {/* Slide-Over Deep Studio Workbench Drawer (3D Canvas stays mounted underneath!) */}
        {activeStudio && (
          <Suspense
            fallback={
              <div className="fixed top-[52px] right-0 bottom-0 z-30 flex w-full max-w-[920px] items-center justify-center bg-[var(--bg)] font-mono-tech text-xs text-[var(--text-muted)] shadow-2xl">
                <button
                  type="button"
                  onClick={() => setActiveStudio(null)}
                  className="absolute top-3 right-3 rounded border border-[var(--border)] p-1.5"
                >
                  <CloseIcon className="h-4 w-4" />
                </button>
                Loading Maritime Studio...
              </div>
            }
          >
            <DeepStudioDrawer
              activeStudio={activeStudio}
              onClose={() => setActiveStudio(null)}
              onSwitchStudio={setActiveStudio}
              t={t}
              lang={lang}
              currency={currency}
              selectedCorridorId={selectedCorridorId}
              onSelectCorridor={setSelectedCorridorId}
              activeDisruptions={activeDisruptions}
              onToggleDisruption={handleToggleDisruption}
              onSetDisruptions={setActiveDisruptions}
              containerType={containerType}
              setContainerType={setContainerType}
              packingSkus={packingSkus}
              setPackingSkus={setPackingSkus}
              dutyInput={dutyInput}
              setDutyInput={setDutyInput}
              quoteInput={quoteInput}
              setQuoteInput={setQuoteInput}
              currentQuoteFreightUsd={
                liveQuoteResult.baseFreightUsd + liveQuoteResult.fuelSurchargeUsd
              }
              currentQuoteInsuranceUsd={liveQuoteResult.insuranceUsd}
              waybills={waybills}
              activeWaybillId={activeWaybillId}
              onSelectWaybill={setActiveWaybillId}
              onCreateBooking={handleCreateBooking}
              onAdvanceStage={handleAdvanceStage}
              onDeleteUserWaybill={handleDeleteUserWaybill}
              onOpenPrintDoc={(wb, tab) => {
                setDocTab(tab);
                setBlModalWaybill(wb);
              }}
              alerts={alerts}
              onUpdateAlertStatus={handleUpdateAlertStatus}
              onSimulateAlert={handleSimulateAlert}
              onApplyRerouteToQuote={handleApplyRerouteToQuote}
              onSendContainerLoadToQuote={handleSendContainerLoadToQuote}
            />
          </Suspense>
        )}
      </main>

      <StudioShortcutLegend
        lang={lang}
        open={shortcutHelpOpen}
        onToggle={() => setShortcutHelpOpen((prev) => !prev)}
        onClose={() => setShortcutHelpOpen(false)}
        items={MERIDIAN_SHORTCUT_ITEMS}
        hideFloatingButton
      />

      {docsOpen && (
        <Suspense fallback={null}>
          <ProjectDocsDrawer
            open={docsOpen}
            onClose={() => setDocsOpen(false)}
            lang={lang}
            theme={theme}
          />
        </Suspense>
      )}

      {activePrintWaybill && blModalWaybill && (
        <Suspense fallback={null}>
          <TradeDocStudio
            t={t}
            lang={lang}
            currency={currency}
            printWaybill={activePrintWaybill}
            modalWaybill={blModalWaybill}
            docTab={docTab}
            setDocTab={setDocTab}
            packingSkus={packingSkus}
            packingContainer={CONTAINER_SPECS[containerType]}
            customsResult={liveCustomsResult}
            onCloseModal={() => setBlModalWaybill(null)}
          />
        </Suspense>
      )}
    </div>
  );
}

export default App;
