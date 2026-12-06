import { lazy, startTransition, Suspense, useEffect, useMemo } from 'react';
import { I18N, type I18nDict } from '../data/i18n';
import { STUFFING_PRESETS } from '../engines/containerPackingEngine';
import {
  countActiveExceptions,
  createSimulatedAlert,
  loadStoredExceptions,
  saveExceptions,
  updateAlertStatus,
} from '../engines/exceptionEngine';
import { calculateFreightQuote } from '../engines/freight';
import { buildGlobalMapState } from '../engines/maritimeMapEngine';
import {
  advanceWaybillStage,
  createBookedWaybill,
  deleteUserWaybill,
  loadStoredWaybills,
  saveWaybills,
} from '../engines/waybillEngine';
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
  Lang,
  PrintDocTab,
  TransportMode,
  WaybillRecord,
} from '../types/logistics';
import type { DeepStudioModalId } from './MaritimeInspectorRail';
import { CloseIcon } from './Icons';

const GlobalCorridorMap = lazy(() =>
  import('./GlobalCorridorMap').then((m) => ({ default: m.GlobalCorridorMap })),
);
const PortRerouteLab = lazy(() => import('./PortRerouteLab'));
const IncotermsChainLab = lazy(() => import('./IncotermsChainLab'));
const Container3DPacker = lazy(() => import('./Container3DPacker'));
const CustomsDutyCalculator = lazy(() =>
  import('./CustomsDutyCalculator').then((m) => ({
    default: m.CustomsDutyCalculator,
  })),
);
const FreightQuoteEngine = lazy(() =>
  import('./FreightQuoteEngine').then((m) => ({
    default: m.FreightQuoteEngine,
  })),
);
const WaybillTrackerSection = lazy(() =>
  import('./WaybillTrackerSection').then((m) => ({
    default: m.WaybillTrackerSection,
  })),
);
const ExceptionControlTower = lazy(() =>
  import('./ExceptionControlTower').then((m) => ({
    default: m.ExceptionControlTower,
  })),
);

export interface DeepStudioDrawerProps {
  readonly activeStudio: Exclude<DeepStudioModalId, null>;
  readonly onClose: () => void;
  readonly onSwitchStudio: (studio: Exclude<DeepStudioModalId, null>) => void;
  readonly t?: I18nDict;
  readonly lang: Lang;
  readonly currency: Currency;
  readonly selectedCorridorId: string;
  readonly onSelectCorridor: (id: string) => void;
  readonly activeDisruptions: DisruptionScenarioId[];
  readonly onToggleDisruption: (id: DisruptionScenarioId) => void;
  readonly onSetDisruptions: (ids: DisruptionScenarioId[]) => void;
  readonly containerType: ContainerTypeId;
  readonly setContainerType: React.Dispatch<React.SetStateAction<ContainerTypeId>>;
  readonly packingSkus: CargoSkuItem[] | null;
  readonly setPackingSkus: React.Dispatch<React.SetStateAction<CargoSkuItem[] | null>>;
  readonly dutyInput: CustomsDutyInput;
  readonly setDutyInput: React.Dispatch<React.SetStateAction<CustomsDutyInput>>;
  readonly quoteInput: FreightQuoteInput;
  readonly setQuoteInput: React.Dispatch<React.SetStateAction<FreightQuoteInput>>;
  readonly waybills: WaybillRecord[] | null;
  readonly setWaybills: React.Dispatch<React.SetStateAction<WaybillRecord[] | null>>;
  readonly activeWaybillId: string;
  readonly onSelectWaybill: (id: string) => void;
  readonly onOpenPrintDoc: (waybill: WaybillRecord, tab: PrintDocTab) => void;
  readonly alerts: ExceptionAlert[] | null;
  readonly setAlerts: React.Dispatch<React.SetStateAction<ExceptionAlert[] | null>>;
  readonly onOpenAlertsCountChange: (count: number) => void;
  readonly onApplyRerouteToQuote: (payload: {
    corridorId: string;
    mode: TransportMode;
    cargoWeightKg: number;
    cargoVolumeCbm: number;
    cargoValueUsd: number;
  }) => void;
  readonly onSendContainerLoadToQuote: (payload: {
    container: ContainerSpec;
    totalWeightKg: number;
    totalVolumeCbm: number;
    totalCartons: number;
    containersRequired: number;
  }) => void;
}

const STUDIO_NAV: ReadonlyArray<{
  id: Exclude<DeepStudioModalId, null>;
  en: string;
  vi: string;
}> = [
  { id: 'reroute', en: 'Corridors', vi: 'Tuyến biển' },
  { id: 'packer', en: '3D Packer', vi: 'Xếp Cont' },
  { id: 'incoterms', en: 'Incoterms', vi: 'Incoterms' },
  { id: 'customs', en: 'VN FTA Tax', vi: 'Thuế FTA' },
  { id: 'quote', en: 'Quote & QR', vi: 'Báo giá' },
  { id: 'vault', en: 'Waybills', vi: 'Vận đơn' },
  { id: 'alerts', en: 'SLA Alerts', vi: 'Cảnh báo' },
];

/**
 * Slide-over Deep Maritime Workbench Drawer.
 * Intentionally leaves the left portion of the 3D WebGL <canvas> mounted & visible
 * (ZERO canvas unmounting across all 7 deep interactive studios!).
 */
export function DeepStudioDrawer({
  activeStudio,
  onClose,
  onSwitchStudio,
  t: providedT,
  lang,
  currency,
  selectedCorridorId,
  onSelectCorridor,
  activeDisruptions,
  onToggleDisruption,
  onSetDisruptions,
  containerType,
  setContainerType,
  packingSkus,
  setPackingSkus,
  dutyInput,
  setDutyInput,
  quoteInput,
  setQuoteInput,
  waybills,
  setWaybills,
  activeWaybillId,
  onSelectWaybill,
  onOpenPrintDoc,
  alerts,
  setAlerts,
  onOpenAlertsCountChange,
  onApplyRerouteToQuote,
  onSendContainerLoadToQuote,
}: DeepStudioDrawerProps) {
  const t = providedT ?? I18N[lang];

  const resolvedSkus = useMemo(
    () => packingSkus ?? STUFFING_PRESETS[0].skus.map((s) => ({ ...s })),
    [packingSkus],
  );
  const resolvedWaybills = useMemo(
    () => waybills ?? loadStoredWaybills(),
    [waybills],
  );
  const resolvedAlerts = useMemo(
    () => alerts ?? loadStoredExceptions(),
    [alerts],
  );

  useEffect(() => {
    if (waybills === null) setWaybills(resolvedWaybills);
  }, [waybills, resolvedWaybills, setWaybills]);

  useEffect(() => {
    if (alerts === null) setAlerts(resolvedAlerts);
  }, [alerts, resolvedAlerts, setAlerts]);

  useEffect(() => {
    onOpenAlertsCountChange(countActiveExceptions(resolvedAlerts).totalActive);
  }, [resolvedAlerts, onOpenAlertsCountChange]);

  const setResolvedSkus: React.Dispatch<React.SetStateAction<CargoSkuItem[]>> = (
    updater,
  ) => {
    setPackingSkus((prev) => {
      const base = prev ?? STUFFING_PRESETS[0].skus.map((s) => ({ ...s }));
      return typeof updater === 'function' ? updater(base) : updater;
    });
  };

  const liveQuoteResult = useMemo(
    () => calculateFreightQuote(quoteInput),
    [quoteInput],
  );
  const currentQuoteFreightUsd =
    liveQuoteResult.baseFreightUsd + liveQuoteResult.fuelSurchargeUsd;
  const currentQuoteInsuranceUsd = liveQuoteResult.insuranceUsd;

  const handleCreateBooking = (
    input: FreightQuoteInput,
    form: BookingCustomerForm,
  ): WaybillRecord => {
    const quote = calculateFreightQuote(input);
    const created = createBookedWaybill(
      input,
      quote,
      form,
      new Set(resolvedWaybills.map((w) => w.id)),
    );
    const updated = [created, ...resolvedWaybills];
    setWaybills(updated);
    saveWaybills(updated);
    onSelectWaybill(created.id);
    return created;
  };

  const handleAdvanceStage = (waybillId: string) => {
    const updated = advanceWaybillStage(resolvedWaybills, waybillId);
    setWaybills(updated);
    saveWaybills(updated);
  };

  const handleDeleteUserWaybill = (waybillId: string) => {
    const updated = deleteUserWaybill(resolvedWaybills, waybillId);
    setWaybills(updated);
    saveWaybills(updated);
    if (activeWaybillId === waybillId) {
      onSelectWaybill(updated[0]?.id ?? 'MRD-88412');
    }
  };

  const handleUpdateAlertStatus = (alertId: string, status: AlertStatus) => {
    const updated = updateAlertStatus(resolvedAlerts, alertId, status);
    setAlerts(updated);
    saveExceptions(updated);
  };

  const handleSimulateAlert = () => {
    const updated = [createSimulatedAlert(resolvedAlerts), ...resolvedAlerts];
    setAlerts(updated);
    saveExceptions(updated);
  };

  const mapState = useMemo(
    () => buildGlobalMapState(activeDisruptions),
    [activeDisruptions],
  );
  const activePrintWaybill =
    resolvedWaybills.find((w) => w.id === activeWaybillId) ?? resolvedWaybills[0];

  return (
    <div
      data-testid="deep-studio-drawer"
      className="no-print fixed top-[52px] right-0 bottom-0 z-30 flex w-full max-w-[920px] flex-col border-l border-[var(--border-strong)] bg-[var(--bg)] shadow-2xl"
    >
      {/* Drawer Header */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--bg-elevated)] px-3 py-2">
        <div className="flex flex-wrap items-center gap-1">
          {STUDIO_NAV.map((item) => (
            <button
              key={item.id}
              type="button"
              data-testid={`studio-switch-${item.id}`}
              onClick={() => startTransition(() => onSwitchStudio(item.id))}
              className={`cursor-pointer rounded-md px-2.5 py-1 font-mono-tech text-[11px] font-bold transition-colors ${
                activeStudio === item.id
                  ? 'bg-[var(--bg-navy)] text-white'
                  : 'border border-[var(--border)] bg-[var(--bg)] text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              {lang === 'vi' ? item.vi : item.en}
            </button>
          ))}
        </div>
        <button
          type="button"
          data-testid="close-deep-studio-btn"
          onClick={onClose}
          aria-label="Close deep studio drawer"
          className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-md border border-[var(--border)] bg-[var(--bg)] text-[var(--text)] hover:border-[var(--accent-cyan)]"
        >
          <CloseIcon className="h-4 w-4" />
        </button>
      </div>

      {/* Scrollable Studio Body */}
      <div className="flex-1 overflow-y-auto">
        <Suspense
          fallback={
            <div className="flex h-64 items-center justify-center font-mono-tech text-xs text-[var(--text-muted)]">
              Loading Deep Maritime Studio...
            </div>
          }
        >
          {activeStudio === 'reroute' && (
            <div>
              <div className="border-b border-[var(--border)] p-4">
                <GlobalCorridorMap
                  t={t}
                  lang={lang}
                  mapState={mapState}
                  laneFilter="all"
                  selectedCorridorId={selectedCorridorId}
                  selectedPortCode="VNSGN"
                  paused={false}
                  onSelectPort={(port) => onSelectCorridor(port.linkedCorridorId)}
                  onSelectLane={(lane) => onSelectCorridor(lane.corridorId)}
                  onToggleDisruption={onToggleDisruption}
                />
              </div>
              <PortRerouteLab
                t={t}
                lang={lang}
                currency={currency}
                activeDisruptions={activeDisruptions}
                onToggleDisruption={onToggleDisruption}
                onSetDisruptions={onSetDisruptions}
                onApplyRerouteToQuote={(payload) => {
                  onApplyRerouteToQuote(payload);
                  onSwitchStudio('quote');
                }}
              />
            </div>
          )}

          {activeStudio === 'packer' && (
            <Container3DPacker
              t={t}
              lang={lang}
              containerType={containerType}
              setContainerType={setContainerType}
              skus={resolvedSkus}
              setSkus={setResolvedSkus}
              onSendLoadToQuote={(payload) => {
                onSendContainerLoadToQuote(payload);
                onSwitchStudio('quote');
              }}
              onOpenPackingListPrint={() => {
                if (activePrintWaybill) onOpenPrintDoc(activePrintWaybill, 'packing');
              }}
            />
          )}

          {activeStudio === 'incoterms' && (
            <IncotermsChainLab
              t={t}
              lang={lang}
              currency={currency}
              currentQuoteFreightUsd={currentQuoteFreightUsd}
              currentQuoteDeclaredUsd={quoteInput.declaredValueUsd}
            />
          )}

          {activeStudio === 'customs' && (
            <CustomsDutyCalculator
              t={t}
              lang={lang}
              currency={currency}
              dutyInput={dutyInput}
              setDutyInput={setDutyInput}
              currentQuoteFreightUsd={currentQuoteFreightUsd}
              currentQuoteInsuranceUsd={currentQuoteInsuranceUsd}
              currentQuoteDeclaredUsd={quoteInput.declaredValueUsd}
            />
          )}

          {activeStudio === 'quote' && (
            <FreightQuoteEngine
              t={t}
              lang={lang}
              currency={currency}
              quoteInput={quoteInput}
              setQuoteInput={setQuoteInput}
              onCreateBooking={handleCreateBooking}
              onTrackWaybill={(id) => {
                onSelectWaybill(id);
                onSwitchStudio('vault');
              }}
              onPreviewBl={(wb) => onOpenPrintDoc(wb, 'bl')}
            />
          )}

          {activeStudio === 'vault' && (
            <WaybillTrackerSection
              t={t}
              lang={lang}
              currency={currency}
              waybills={resolvedWaybills}
              activeWaybillId={activeWaybillId}
              onSelectWaybill={onSelectWaybill}
              onPreviewDoc={onOpenPrintDoc}
              onAdvanceStage={handleAdvanceStage}
              onDeleteUserWaybill={handleDeleteUserWaybill}
            />
          )}

          {activeStudio === 'alerts' && (
            <ExceptionControlTower
              t={t}
              lang={lang}
              alerts={resolvedAlerts}
              onUpdateStatus={handleUpdateAlertStatus}
              onSimulateAlert={handleSimulateAlert}
              onInspectWaybill={(id) => {
                onSelectWaybill(id);
                onSwitchStudio('vault');
              }}
            />
          )}
        </Suspense>
      </div>
    </div>
  );
}

export default DeepStudioDrawer;
