/**
 * Naval Hydrostatics, SOLAS VGM Metacentric Stability & Cubic Admiralty Propulsion Engine
 * ---------------------------------------------------------------------------------------
 * Shared bit-exact closed-form physics verified against `tests/golden_vectors.json`
 * across BOTH TypeScript (Vitest) and .NET 10 (`Meridian.Domain.Services.VesselHydrostaticsService`).
 *
 * Locked Equations:
 *  1. SOLAS VGM Metacentric Stability:
 *       GM = KM - KG - FSC >= 0.15 m
 *  2. Exact Heel Angle (coupled 1:1 to 3D vessel roll radians):
 *       theta = atan( sum(w_i * y_i) / (Delta * GM) )
 *  3. Longitudinal Trim (meters):
 *       dT = sum(w_i * (x_i - LCF)) / (MCT * 100)
 *  4. Cubic Admiralty Bunker Fuel Law:
 *       F_day(v) = F_ref * (v / v_ref)^3
 *       F_voyage(v, d) = F_day(v) * (d / (24 * v)) = (F_ref / (24 * v_ref^3)) * v^2 * d
 */

export const SOLAS_REGULATORY_MIN_GM_M = 0.15;
export const IMO_VLSFO_CO2_FACTOR = 3.114; // tonnes CO2 per tonne VLSFO burned

export interface HydrostaticCargoLoad {
  readonly id?: string;
  readonly weightTonnes: number;
  /** Longitudinal lever arm from midships in meters (+Stern, -Bow) */
  readonly xMeters: number;
  /** Transverse lever arm from centerline in meters (+Starboard, -Port) */
  readonly yMeters: number;
  /** Vertical center of gravity height above keel K in meters */
  readonly zMeters: number;
}

export interface SolasHydrostaticsInput {
  readonly lightshipTonnes: number;
  readonly lightshipKgMeters: number;
  readonly kmMeters: number;
  /** Free Surface Moment of slack ballast/fuel tanks in tonne-meters (FSM) */
  readonly freeSurfaceMomentTonnesM: number;
  /** Longitudinal Center of Flotation in meters (+Aft of midships, -Fwd) */
  readonly lcfMeters: number;
  /** Moment to Change Trim 1 cm in tonne-meters/cm (MCT 1cm) */
  readonly mctTonnesMPerCm: number;
  /** Length Between Perpendiculars in meters (for trim pitch angle) */
  readonly lbpMeters?: number;
  readonly baseDraftMeters?: number;
  readonly tpcTonnesPerCm?: number;
  readonly loads: readonly HydrostaticCargoLoad[];
}

export interface SolasHydrostaticsResult {
  readonly displacementTonnes: number;
  readonly totalCargoTonnes: number;
  readonly kgMeters: number;
  readonly kmMeters: number;
  readonly fscMeters: number;
  readonly gmMeters: number;
  readonly solasGmCompliant: boolean;
  readonly heelingMomentTonnesM: number;
  readonly heelAngleRad: number;
  readonly heelAngleDeg: number;
  readonly gzRightingArmMeters: number;
  readonly trimmingMomentTonnesM: number;
  readonly trimMeters: number;
  readonly trimPitchRad: number;
  readonly trimPitchDeg: number;
  readonly meanDraftMeters: number;
  readonly forwardDraftMeters: number;
  readonly aftDraftMeters: number;
  readonly complianceStatus: 'SOLAS_COMPLIANT' | 'SOLAS_ADVISORY' | 'SOLAS_NON_COMPLIANT';
}

export type CorridorDisruptionRoute = 'nominal-suez' | 'red-sea-cape' | 'panama-drought';

export interface AdmiraltyPropulsionInput {
  readonly speedKnots: number;
  readonly referenceSpeedKnots: number;
  readonly referenceFuelTonnesPerDay: number;
  readonly distanceNauticalMiles: number;
  readonly vlsfoPriceUsdPerTonne?: number;
  readonly euEtsCarbonUsdPerTonneCo2?: number;
  readonly euEtsCoverageRatio?: number;
  readonly dailyDemurrageUsd?: number;
}

export interface AdmiraltyPropulsionResult {
  readonly speedKnots: number;
  readonly referenceSpeedKnots: number;
  readonly distanceNauticalMiles: number;
  readonly transitDays: number;
  readonly dailyFuelTonnes: number;
  readonly voyageFuelTonnes: number;
  readonly co2Tonnes: number;
  readonly bunkerCostUsd: number;
  readonly carbonTaxUsd: number;
  readonly demurrageCostUsd: number;
  readonly totalVoyageCostUsd: number;
}

export interface SeaLaneRoutePreset {
  readonly id: CorridorDisruptionRoute;
  readonly labelEn: string;
  readonly labelVi: string;
  readonly routeEn: string;
  readonly routeVi: string;
  readonly distanceNm: number;
  readonly baseDistanceNm: number;
  readonly canalFeeUsd: number;
  readonly extraDemurrageDays: number;
  readonly coordinates: readonly (readonly [number, number])[];
}

export const SEA_LANE_DISRUPTION_ROUTES: readonly SeaLaneRoutePreset[] = [
  {
    id: 'nominal-suez',
    labelEn: 'Suez Direct (Nominal)',
    labelVi: 'Kênh Suez (Tiêu chuẩn)',
    routeEn: 'Cai Mep (VNCMT) -> Malacca -> Suez -> Rotterdam (NLRTM)',
    routeVi: 'Cái Mép (VNCMT) -> Malacca -> Suez -> Rotterdam (NLRTM)',
    distanceNm: 8950,
    baseDistanceNm: 8950,
    canalFeeUsd: 485000,
    extraDemurrageDays: 0,
    coordinates: [
      [107.0182, 10.5094],
      [103.8198, 1.2644],
      [80.2707, 6.0],
      [43.4, 12.6],
      [32.34, 30.8],
      [14.5, 36.2],
      [-5.6, 36.0],
      [4.4777, 51.9244],
    ],
  },
  {
    id: 'red-sea-cape',
    labelEn: 'Red Sea -> Cape of Good Hope',
    labelVi: 'Biển Đỏ -> Mũi Hảo Vọng',
    routeEn: 'Cai Mep (VNCMT) -> Indian Ocean -> Cape (ZACPT) -> Rotterdam',
    routeVi: 'Cái Mép (VNCMT) -> Ấn Độ Dương -> Mũi Hảo Vọng -> Rotterdam',
    distanceNm: 12450,
    baseDistanceNm: 8950,
    canalFeeUsd: 0,
    extraDemurrageDays: 2.5,
    coordinates: [
      [107.0182, 10.5094],
      [103.8198, 1.2644],
      [72.0, -8.0],
      [32.0, -32.0],
      [18.4241, -34.3568],
      [4.0, -10.0],
      [-17.5, 14.7],
      [-10.0, 38.0],
      [4.4777, 51.9244],
    ],
  },
  {
    id: 'panama-drought',
    labelEn: 'Panama Drought Diversion',
    labelVi: 'Hạn hán Panama (Vòng Nam)',
    routeEn: 'Cai Mep -> Trans-Pacific -> Panama Restriction / Cape Horn -> US East',
    routeVi: 'Cái Mép -> Thái Bình Dương -> Hạn chế Panama -> Bờ Đông Mỹ',
    distanceNm: 13750,
    baseDistanceNm: 11650,
    canalFeeUsd: 215000,
    extraDemurrageDays: 4.0,
    coordinates: [
      [107.0182, 10.5094],
      [139.69, 35.44],
      [-155.0, 20.0],
      [-118.24, 33.74],
      [-79.9, 8.95],
      [-74.0, 40.7],
    ],
  },
] as const;

function round4(n: number): number {
  return Math.round((n + Number.EPSILON) * 10000) / 10000;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Exact closed-form SOLAS VGM Metacentric Hydrostatics solver.
 */
export function computeSolasHydrostatics(
  input: SolasHydrostaticsInput,
): SolasHydrostaticsResult {
  const lightshipTonnes = Math.max(100, Number(input.lightshipTonnes) || 100);
  const lightshipKgMeters = Math.max(0.1, Number(input.lightshipKgMeters) || 0.1);
  const kmMeters = Math.max(0.5, Number(input.kmMeters) || 0.5);
  const fsm = Math.max(0, Number(input.freeSurfaceMomentTonnesM) || 0);
  const lcf = Number(input.lcfMeters) || 0;
  const mct = Math.max(1, Number(input.mctTonnesMPerCm) || 1);
  const lbp = Math.max(50, Number(input.lbpMeters) || 350);
  const baseDraft = Math.max(2, Number(input.baseDraftMeters) || 10.4);
  const tpc = Math.max(1, Number(input.tpcTonnesPerCm) || 118);

  let totalCargoTonnes = 0;
  let sumWz = 0;
  let heelingMomentTonnesM = 0;
  let trimmingMomentTonnesM = 0;

  for (const load of input.loads) {
    const w = Math.max(0, Number(load.weightTonnes) || 0);
    totalCargoTonnes += w;
    sumWz += w * load.zMeters;
    heelingMomentTonnesM += w * load.yMeters;
    trimmingMomentTonnesM += w * (load.xMeters - lcf);
  }

  const displacementTonnes = lightshipTonnes + totalCargoTonnes;
  const kgMeters = (lightshipTonnes * lightshipKgMeters + sumWz) / displacementTonnes;
  const fscMeters = fsm / displacementTonnes;
  const gmMeters = kmMeters - kgMeters - fscMeters;
  const solasGmCompliant = gmMeters >= SOLAS_REGULATORY_MIN_GM_M;

  // Guard denominator strictly positive for heel angle calculation even in negative-GM capsize tests
  const effectiveGmForHeel = Math.max(0.05, gmMeters);
  const heelAngleRad = Math.atan(
    heelingMomentTonnesM / (displacementTonnes * effectiveGmForHeel),
  );
  const heelAngleDeg = (heelAngleRad * 180) / Math.PI;
  const gzRightingArmMeters = gmMeters * Math.sin(Math.abs(heelAngleRad));

  // Longitudinal trim Delta-T (meters): dT = sum(w_i * (x_i - LCF)) / (MCT * 100)
  const trimMeters = trimmingMomentTonnesM / (mct * 100);
  const trimPitchRad = Math.atan(trimMeters / lbp);
  const trimPitchDeg = (trimPitchRad * 180) / Math.PI;

  const meanDraftMeters = baseDraft + totalCargoTonnes / (tpc * 100);
  const forwardDraftMeters = meanDraftMeters - 0.5 * trimMeters;
  const aftDraftMeters = meanDraftMeters + 0.5 * trimMeters;

  const absHeel = Math.abs(heelAngleDeg);
  let complianceStatus: SolasHydrostaticsResult['complianceStatus'] = 'SOLAS_COMPLIANT';
  if (!solasGmCompliant || absHeel > 4.5) {
    complianceStatus = 'SOLAS_NON_COMPLIANT';
  } else if (gmMeters < 0.8 || absHeel >= 2.0) {
    complianceStatus = 'SOLAS_ADVISORY';
  }

  return {
    displacementTonnes: round2(displacementTonnes),
    totalCargoTonnes: round2(totalCargoTonnes),
    kgMeters: round4(kgMeters),
    kmMeters: round4(kmMeters),
    fscMeters: round4(fscMeters),
    gmMeters: round4(gmMeters),
    solasGmCompliant,
    heelingMomentTonnesM: round2(heelingMomentTonnesM),
    heelAngleRad: round4(heelAngleRad),
    heelAngleDeg: round4(heelAngleDeg),
    gzRightingArmMeters: round4(gzRightingArmMeters),
    trimmingMomentTonnesM: round2(trimmingMomentTonnesM),
    trimMeters: round4(trimMeters),
    trimPitchRad: round4(trimPitchRad),
    trimPitchDeg: round4(trimPitchDeg),
    meanDraftMeters: round4(meanDraftMeters),
    forwardDraftMeters: round4(forwardDraftMeters),
    aftDraftMeters: round4(aftDraftMeters),
    complianceStatus,
  };
}

/**
 * Exact closed-form Cubic Admiralty Propulsion Bunker Fuel & Carbon Tax calculator.
 * Verifies F_day ∝ v^3 and F_voyage ∝ v^2 * d.
 */
export function computeAdmiraltyPropulsion(
  input: AdmiraltyPropulsionInput,
): AdmiraltyPropulsionResult {
  const speedKnots = Math.max(4, Math.min(30, Number(input.speedKnots) || 18));
  const refSpeed = Math.max(4, Number(input.referenceSpeedKnots) || 21);
  const refFuel = Math.max(1, Number(input.referenceFuelTonnesPerDay) || 112);
  const distanceNm = Math.max(1, Number(input.distanceNauticalMiles) || 8950);
  const vlsfoPrice = Math.max(0, Number(input.vlsfoPriceUsdPerTonne ?? 640));
  const carbonPrice = Math.max(0, Number(input.euEtsCarbonUsdPerTonneCo2 ?? 88));
  const etsCoverage = Math.max(0, Math.min(1, Number(input.euEtsCoverageRatio ?? 0.5)));
  const dailyDemurrage = Math.max(0, Number(input.dailyDemurrageUsd ?? 38000));

  const speedRatio = speedKnots / refSpeed;
  const dailyFuelTonnes = refFuel * speedRatio * speedRatio * speedRatio;
  const transitDays = distanceNm / (24 * speedKnots);
  const voyageFuelTonnes = dailyFuelTonnes * transitDays;
  const co2Tonnes = voyageFuelTonnes * IMO_VLSFO_CO2_FACTOR;

  const bunkerCostUsd = voyageFuelTonnes * vlsfoPrice;
  const carbonTaxUsd = co2Tonnes * etsCoverage * carbonPrice;
  const demurrageCostUsd = transitDays * dailyDemurrage;
  const totalVoyageCostUsd = bunkerCostUsd + carbonTaxUsd + demurrageCostUsd;

  return {
    speedKnots: round2(speedKnots),
    referenceSpeedKnots: round2(refSpeed),
    distanceNauticalMiles: round2(distanceNm),
    transitDays: round4(transitDays),
    dailyFuelTonnes: round4(dailyFuelTonnes),
    voyageFuelTonnes: round4(voyageFuelTonnes),
    co2Tonnes: round2(co2Tonnes),
    bunkerCostUsd: round2(bunkerCostUsd),
    carbonTaxUsd: round2(carbonTaxUsd),
    demurrageCostUsd: round2(demurrageCostUsd),
    totalVoyageCostUsd: round2(totalVoyageCostUsd),
  };
}

/**
 * Generates an RFC 7946 GeoJSON FeatureCollection exporting Cái Mép–Thị Vải Berth CM-04
 * live hydrostatic stability state + active sea-lane disruption corridor geometry.
 */
export function buildMaritimeControlGeoJson(payload: {
  readonly vesselName: string;
  readonly berthCode: string;
  readonly gmMeters: number;
  readonly heelAngleDeg: number;
  readonly trimMeters: number;
  readonly draftMeters: number;
  readonly totalVgmTonnes: number;
  readonly activeRoute: CorridorDisruptionRoute;
  readonly speedKnots: number;
  readonly propulsion: AdmiraltyPropulsionResult;
}): Record<string, unknown> {
  const route =
    SEA_LANE_DISRUPTION_ROUTES.find((r) => r.id === payload.activeRoute) ??
    SEA_LANE_DISRUPTION_ROUTES[0];

  return {
    type: 'FeatureCollection',
    name: 'Meridian_CaiMep_Maritime_Control_Twin',
    generatedAtUtc: new Date().toISOString(),
    features: [
      {
        type: 'Feature',
        id: 'berth-cm04',
        geometry: {
          type: 'Point',
          coordinates: [107.0182, 10.5094],
        },
        properties: {
          kind: 'deep-water-berth',
          terminal: 'Cai Mep - Thi Vai Deep-Water Terminal (VNCMT)',
          berthCode: payload.berthCode,
          vesselName: payload.vesselName,
          gmMeters: payload.gmMeters,
          heelAngleDeg: payload.heelAngleDeg,
          trimMeters: payload.trimMeters,
          draftMeters: payload.draftMeters,
          totalVgmTonnes: payload.totalVgmTonnes,
          solasCompliant: payload.gmMeters >= SOLAS_REGULATORY_MIN_GM_M && Math.abs(payload.heelAngleDeg) <= 4.5,
        },
      },
      {
        type: 'Feature',
        id: `corridor-${route.id}`,
        geometry: {
          type: 'LineString',
          coordinates: route.coordinates.map(([lon, lat]) => [lon, lat]),
        },
        properties: {
          kind: 'sea-lane-corridor',
          routeId: route.id,
          routeLabel: route.routeEn,
          distanceNauticalMiles: route.distanceNm,
          speedKnots: payload.speedKnots,
          transitDays: payload.propulsion.transitDays,
          dailyFuelTonnes: payload.propulsion.dailyFuelTonnes,
          voyageFuelTonnes: payload.propulsion.voyageFuelTonnes,
          co2Tonnes: payload.propulsion.co2Tonnes,
          totalVoyageCostUsd: payload.propulsion.totalVoyageCostUsd,
        },
      },
    ],
  };
}
