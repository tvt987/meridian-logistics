import { useMemo } from 'react';
import { I18N } from '../data/i18n';
import { CONTAINER_SPECS, STUFFING_PRESETS } from '../engines/containerPackingEngine';
import { calculateVietnamCustomsDuty } from '../engines/customsDutyEngine';
import { loadStoredWaybills } from '../engines/waybillEngine';
import type {
  CargoSkuItem,
  ContainerTypeId,
  Currency,
  CustomsDutyInput,
  Lang,
  PrintDocTab,
  WaybillRecord,
} from '../types/logistics';
import { BillOfLadingPrint } from './BillOfLadingPrint';

export interface TradeDocStudioProps {
  readonly lang: Lang;
  readonly currency: Currency;
  readonly printWaybill: WaybillRecord | null;
  readonly modalWaybill: WaybillRecord | null;
  readonly activeWaybillId: string;
  readonly docTab: PrintDocTab;
  readonly setDocTab: (tab: PrintDocTab) => void;
  readonly containerType: ContainerTypeId;
  readonly packingSkus: CargoSkuItem[] | null;
  readonly dutyInput: CustomsDutyInput;
  readonly onCloseModal: () => void;
}

export function TradeDocStudio({
  lang,
  currency,
  printWaybill,
  modalWaybill,
  activeWaybillId,
  docTab,
  setDocTab,
  containerType,
  packingSkus,
  dutyInput,
  onCloseModal,
}: TradeDocStudioProps) {
  const t = I18N[lang];
  const resolvedWaybill = useMemo(() => {
    if (modalWaybill) return modalWaybill;
    if (printWaybill) return printWaybill;
    const stored = loadStoredWaybills();
    return stored.find((w) => w.id === activeWaybillId) ?? stored[0];
  }, [modalWaybill, printWaybill, activeWaybillId]);

  const resolvedSkus = useMemo(
    () => packingSkus ?? STUFFING_PRESETS[0].skus.map((s) => ({ ...s })),
    [packingSkus],
  );

  const customsResult = useMemo(
    () => calculateVietnamCustomsDuty(dutyInput),
    [dutyInput],
  );

  if (!resolvedWaybill) return null;

  return (
    <BillOfLadingPrint
      t={t}
      lang={lang}
      currency={currency}
      printWaybill={resolvedWaybill}
      modalWaybill={resolvedWaybill}
      docTab={docTab}
      setDocTab={setDocTab}
      packingSkus={resolvedSkus}
      packingContainer={CONTAINER_SPECS[containerType]}
      customsResult={customsResult}
      onCloseModal={onCloseModal}
    />
  );
}

export default TradeDocStudio;
