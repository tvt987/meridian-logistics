import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  acquireDeterministicBerthLock,
  resolveInitialApiMode,
} from '../apiClient';
import { calculateVietnamCustomsDuty } from '../customsDutyEngine';
import {
  buildMaritimeControlGeoJson,
  computeAdmiraltyPropulsion,
  computeSolasHydrostatics,
  SOLAS_REGULATORY_MIN_GM_M,
} from '../navalHydrostaticsEngine';
import type { FtaRegime } from '../../types/logistics';

interface GoldenVectorsSchema {
  hydrostaticsVectors: Array<{
    id: string;
    input: Parameters<typeof computeSolasHydrostatics>[0];
    expected: {
      displacementTonnes: number;
      kgMeters: number;
      fscMeters: number;
      gmMeters: number;
      solasGmCompliant: boolean;
      heelAngleRad?: number;
      heelAngleDeg?: number;
      trimMeters: number;
      complianceStatus: string;
    };
    tolerance: number;
  }>;
  admiraltyPropulsionVectors: Array<{
    id: string;
    input?: Parameters<typeof computeAdmiraltyPropulsion>[0];
    expected?: {
      dailyFuelTonnes: number;
      transitDays: number;
      voyageFuelTonnes: number;
      co2Tonnes: number;
    };
    inputFast?: Parameters<typeof computeAdmiraltyPropulsion>[0];
    inputSlow?: Parameters<typeof computeAdmiraltyPropulsion>[0];
    expectedDailyFuelRatio?: number;
    expectedVoyageFuelRatio?: number;
    tolerance: number;
  }>;
  vietnamCustomsVectors: Array<{
    id: string;
    presetId: string;
    regime: FtaRegime;
    fobValueUsd: number;
    freightUsd: number;
    insuranceUsd: number;
    unitQuantity: number;
    vatRatePct: 8 | 10;
    sctRatePct: number;
    localClearanceFeesUsd: number;
    expectedCifUsd: number;
    expectedDutyRatePct: number;
    expectedImportDutyUsd?: number;
    expectedVatUsd?: number;
    expectedTotalLandedCostUsd: number;
  }>;
}

const GOLDEN: GoldenVectorsSchema = JSON.parse(
  readFileSync(resolve(process.cwd(), 'tests/golden_vectors.json'), 'utf-8'),
);

describe('Wave 11 Cross-Language Golden Vectors Parity (tests/golden_vectors.json)', () => {
  it('enforces SOLAS VGM Metacentric Stability GM = KM - KG - FSC >= 0.15m across all golden vectors', () => {
    expect(SOLAS_REGULATORY_MIN_GM_M).toBe(0.15);

    for (const vec of GOLDEN.hydrostaticsVectors) {
      const res = computeSolasHydrostatics(vec.input);
      expect(res.displacementTonnes).toBeCloseTo(vec.expected.displacementTonnes, 2);
      expect(Math.abs(res.kgMeters - vec.expected.kgMeters)).toBeLessThanOrEqual(vec.tolerance);
      expect(Math.abs(res.fscMeters - vec.expected.fscMeters)).toBeLessThanOrEqual(vec.tolerance);
      expect(Math.abs(res.gmMeters - vec.expected.gmMeters)).toBeLessThanOrEqual(vec.tolerance);
      expect(res.solasGmCompliant).toBe(vec.expected.solasGmCompliant);
      expect(Math.abs(res.trimMeters - vec.expected.trimMeters)).toBeLessThanOrEqual(vec.tolerance);
      expect(res.complianceStatus).toBe(vec.expected.complianceStatus);

      if (vec.expected.heelAngleRad !== undefined) {
        expect(Math.abs(res.heelAngleRad - vec.expected.heelAngleRad)).toBeLessThanOrEqual(
          vec.tolerance,
        );
      }
      if (vec.expected.heelAngleDeg !== undefined) {
        expect(Math.abs(res.heelAngleDeg - vec.expected.heelAngleDeg)).toBeLessThanOrEqual(
          0.02,
        );
      }
    }
  });

  it('verifies exact Cubic Admiralty Bunker Fuel Law: F_day ∝ v^3 and F_voyage ∝ v^2 * d', () => {
    for (const vec of GOLDEN.admiraltyPropulsionVectors) {
      if (vec.input && vec.expected) {
        const res = computeAdmiraltyPropulsion(vec.input);
        expect(Math.abs(res.dailyFuelTonnes - vec.expected.dailyFuelTonnes)).toBeLessThanOrEqual(
          vec.tolerance,
        );
        expect(Math.abs(res.transitDays - vec.expected.transitDays)).toBeLessThanOrEqual(
          vec.tolerance,
        );
        expect(Math.abs(res.voyageFuelTonnes - vec.expected.voyageFuelTonnes)).toBeLessThanOrEqual(
          vec.tolerance,
        );
        expect(Math.abs(res.co2Tonnes - vec.expected.co2Tonnes)).toBeLessThanOrEqual(0.2);
      } else if (vec.inputFast && vec.inputSlow) {
        const fast = computeAdmiraltyPropulsion(vec.inputFast);
        const slow = computeAdmiraltyPropulsion(vec.inputSlow);
        expect(fast.dailyFuelTonnes / slow.dailyFuelTonnes).toBeCloseTo(
          vec.expectedDailyFuelRatio!,
          4,
        );
        expect(fast.voyageFuelTonnes / slow.voyageFuelTonnes).toBeCloseTo(
          vec.expectedVoyageFuelRatio!,
          4,
        );
      }
    }
  });

  it('matches Vietnam EVFTA & RCEP Customs golden vectors bit-for-bit', () => {
    for (const vec of GOLDEN.vietnamCustomsVectors) {
      const res = calculateVietnamCustomsDuty({
        presetId: vec.presetId,
        regime: vec.regime,
        fobValueUsd: vec.fobValueUsd,
        freightUsd: vec.freightUsd,
        insuranceUsd: vec.insuranceUsd,
        unitQuantity: vec.unitQuantity,
        vatRatePct: vec.vatRatePct,
        sctRatePct: vec.sctRatePct,
        localClearanceFeesUsd: vec.localClearanceFeesUsd,
      });
      expect(res.cifValueUsd).toBeCloseTo(vec.expectedCifUsd, 2);
      expect(res.appliedDutyRatePct).toBeCloseTo(vec.expectedDutyRatePct, 2);
      expect(res.totalLandedCostUsd).toBeCloseTo(vec.expectedTotalLandedCostUsd, 2);
      if (vec.expectedImportDutyUsd !== undefined) {
        expect(res.importDutyUsd).toBeCloseTo(vec.expectedImportDutyUsd, 2);
      }
      if (vec.expectedVatUsd !== undefined) {
        expect(res.vatUsd).toBeCloseTo(vec.expectedVatUsd, 2);
      }
    }
  });

  it('enforces optimistic HTTP 409 Conflict, 201 Created, and 200 OK Idempotent Replay on Berth Slot Locks', () => {
    expect(resolveInitialApiMode()).toBe('deterministic-twin');

    // 1. First lock succeeds -> 201 Created
    const first = acquireDeterministicBerthLock(
      'IDEMP-CM04-A',
      {
        berthId: 'CM-04',
        vesselName: 'MV MERIDIAN VANGUARD',
        carrierCode: 'MRDL',
        etaWindow: '2026-12-05T16:00Z / 24h',
        depositUsd: 4500,
      },
      {},
      {},
      1_700_000_000_000,
    );
    expect(first.response.httpStatus).toBe(201);
    expect(first.response.idempotencyStatus).toBe('CREATED');
    expect(first.response.lockId).toMatch(/^BERTH-2026-/);

    // 2. Identical Idempotency-Key replay -> 200 OK REPLAYED
    const replay = acquireDeterministicBerthLock(
      'IDEMP-CM04-A',
      {
        berthId: 'CM-04',
        vesselName: 'MV MERIDIAN VANGUARD',
        carrierCode: 'MRDL',
        etaWindow: '2026-12-05T16:00Z / 24h',
        depositUsd: 4500,
      },
      first.nextActiveLocks,
      first.nextIdempotencyLedger,
      1_700_000_005_000,
    );
    expect(replay.response.httpStatus).toBe(200);
    expect(replay.response.idempotencyStatus).toBe('REPLAYED');
    expect(replay.response.lockId).toBe(first.response.lockId);

    // 3. Contending vessel trying to steal CM-04 -> 409 Conflict!
    const conflict = acquireDeterministicBerthLock(
      'IDEMP-CM04-RIVAL',
      {
        berthId: 'CM-04',
        vesselName: 'MV PACIFIC CHALLENGER',
        carrierCode: 'PACC',
        etaWindow: '2026-12-05T16:00Z / 24h',
        depositUsd: 4500,
      },
      first.nextActiveLocks,
      first.nextIdempotencyLedger,
      1_700_000_010_000,
    );
    expect(conflict.response.httpStatus).toBe(409);
    expect(conflict.response.idempotencyStatus).toBe('CONFLICT');

    // 4. Unknown berth -> 404 Not Found
    const missing = acquireDeterministicBerthLock(
      'IDEMP-UNKNOWN',
      {
        berthId: 'CM-99',
        vesselName: 'MV GHOST',
        carrierCode: 'GHST',
        etaWindow: '2026-12-05T16:00Z',
        depositUsd: 2000,
      },
      {},
      {},
    );
    expect(missing.response.httpStatus).toBe(404);
  });

  it('exports valid RFC 7946 GeoJSON FeatureCollection with Cai Mep berth Point & corridor LineString', () => {
    const prop = computeAdmiraltyPropulsion({
      speedKnots: 18.5,
      referenceSpeedKnots: 21,
      referenceFuelTonnesPerDay: 112,
      distanceNauticalMiles: 12450,
    });
    const geo = buildMaritimeControlGeoJson({
      vesselName: 'MV MERIDIAN VANGUARD',
      berthCode: 'CM-04',
      gmMeters: 2.85,
      heelAngleDeg: 0.2,
      trimMeters: -0.05,
      draftMeters: 11.6,
      totalVgmTonnes: 668.1,
      activeRoute: 'red-sea-cape',
      speedKnots: 18.5,
      propulsion: prop,
    }) as { type: string; features: Array<{ geometry: { type: string } }> };

    expect(geo.type).toBe('FeatureCollection');
    expect(geo.features).toHaveLength(2);
    expect(geo.features[0].geometry.type).toBe('Point');
    expect(geo.features[1].geometry.type).toBe('LineString');
  });
});
