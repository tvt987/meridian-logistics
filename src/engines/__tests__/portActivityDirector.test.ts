import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AGV_LANE_PRIMARY_X,
  AGV_LANE_YARD_X,
  createInitialPortActivityState,
  evaluatePortLivingChoreography,
  getNextPortActivityPhase,
  getPortActivityPhaseMeta,
  OCR_PORTAL_Z,
  PORT_ACTIVITY_PHASE_ORDER,
  PORT_ACTIVITY_PHASES,
  selectPortActivityPhase,
  stepPortActivityDirector,
  STS_HERO_CRANE_Z,
  togglePortActivityAutoCycle,
  type PortActivityPhaseId,
} from '../portActivityDirector';

describe('Wave 21B Automated Smart Port Director & Non-Human Interactive Actors', () => {
  it('1. exposes all 4 bilingual EN/VI automated smart port phases in exact operational order', () => {
    expect(PORT_ACTIVITY_PHASES).toHaveLength(4);
    expect(PORT_ACTIVITY_PHASE_ORDER).toEqual([
      'vessel-berth',
      'crane-hoist',
      'agv-dispatch',
      'optical-customs',
    ]);

    expect(getPortActivityPhaseMeta('vessel-berth').labelEn).toBe('Tug & Berth');
    expect(getPortActivityPhaseMeta('vessel-berth').labelVi).toBe('Tàu Lai & Cập Cầu');
    expect(getPortActivityPhaseMeta('crane-hoist').labelEn).toBe('STS Crane Hoist');
    expect(getPortActivityPhaseMeta('crane-hoist').labelVi).toBe('Cẩu STS & Bốc Hàng');
    expect(getPortActivityPhaseMeta('agv-dispatch').labelEn).toBe('Straddle AGVs');
    expect(getPortActivityPhaseMeta('agv-dispatch').labelVi).toBe('Đội Xe AGV Tự Hành');
    expect(getPortActivityPhaseMeta('optical-customs').labelEn).toBe('OCR Customs');
    expect(getPortActivityPhaseMeta('optical-customs').labelVi).toBe('Hải Quan OCR');
  });

  it('2. cycles smoothly through all 4 phases and increments completedCycles on wraparound', () => {
    let state = createInitialPortActivityState('vessel-berth', true);
    const visited: PortActivityPhaseId[] = [state.activePhase];

    for (let i = 0; i < 820; i++) {
      state = stepPortActivityDirector(state, 0.05);
      if (visited[visited.length - 1] !== state.activePhase) {
        visited.push(state.activePhase);
      }
      if (state.completedCycles >= 1) break;
    }

    expect(visited).toEqual([
      'vessel-berth',
      'crane-hoist',
      'agv-dispatch',
      'optical-customs',
      'vessel-berth',
    ]);
    expect(state.completedCycles).toBe(1);
    expect(getNextPortActivityPhase('optical-customs')).toBe('vessel-berth');
  });

  it('3. locks manual phase selection (autoCycle=false) and allows toggling Auto-Cycle cleanly', () => {
    const initial = createInitialPortActivityState('vessel-berth', true);
    const selected = selectPortActivityPhase(initial, 'crane-hoist');
    expect(selected.activePhase).toBe('crane-hoist');
    expect(selected.phaseElapsedSec).toBe(0);
    expect(selected.autoCycle).toBe(false);

    let held = selected;
    for (let i = 0; i < 300; i++) {
      held = stepPortActivityDirector(held, 0.05);
    }
    expect(held.activePhase).toBe('crane-hoist');
    expect(held.completedCycles).toBe(0);

    const resumed = togglePortActivityAutoCycle(held);
    expect(resumed.autoCycle).toBe(true);
    const next = stepPortActivityDirector(resumed, 0.05);
    expect(next.activePhase).toBe('agv-dispatch');
  });

  it('4. clamps abnormal delta spikes strictly to <= 0.05s and ignores non-positive/NaN dt', () => {
    const initial = createInitialPortActivityState('vessel-berth', true);
    expect(stepPortActivityDirector(initial, 0)).toBe(initial);
    expect(stepPortActivityDirector(initial, -1.5)).toBe(initial);
    expect(stepPortActivityDirector(initial, Number.NaN)).toBe(initial);

    const spiked = stepPortActivityDirector(initial, 12.0);
    expect(spiked.phaseElapsedSec).toBeCloseTo(0.05, 6);
    expect(spiked.totalElapsedSec).toBeCloseTo(0.05, 6);
  });

  it('5. Tug & Berth drives ASD harbor tug pushing Panamax ship with churning bow foam and zero hull clipping', () => {
    const startState = createInitialPortActivityState('vessel-berth', false);
    const fStart = evaluatePortLivingChoreography(startState);
    expect(fStart.vesselBerth.berthOffsetX).toBeGreaterThan(1.5);
    expect(fStart.asdTug.mode).toBe('berth-push');
    expect(fStart.asdTug.bowFoamScale).toBeGreaterThan(1.0);
    expect(fStart.asdTug.thrustPower).toBeGreaterThan(1.1);
    expect(fStart.asdTug.x).toBeGreaterThan(2.4 + fStart.vesselBerth.berthOffsetX + 6.3 + 4.1);

    let settled = startState;
    for (let i = 0; i < 140; i++) {
      settled = stepPortActivityDirector(settled, 0.05);
    }
    const fEnd = evaluatePortLivingChoreography(settled);
    expect(fEnd.vesselBerth.berthOffsetX).toBeCloseTo(0, 4);
    expect(fEnd.vesselBerth.berthOffsetZ).toBeCloseTo(0, 4);
    expect(fEnd.asdTug.x).toBeGreaterThan(12.5);
  });

  it('6. STS Crane Hoist synchronizes glowing TEU lift directly onto STRADDLE-01 with internal spreader lift', () => {
    let state = selectPortActivityPhase(createInitialPortActivityState(), 'crane-hoist');
    const f0 = evaluatePortLivingChoreography(state);
    expect(f0.crane0.carryingContainer).toBe(true);
    expect(f0.crane0.twistLockEngaged).toBe(true);
    expect(f0.crane0.spreaderY).toBeGreaterThan(10.0);
    expect(f0.straddles[0].z).toBeCloseTo(STS_HERO_CRANE_Z, 2);
    expect(f0.asdTug.mode).toBe('bow-guard');

    let minTrolleyX = Number.POSITIVE_INFINITY;
    let maxTrolleyX = Number.NEGATIVE_INFINITY;
    let sawStraddleHandoff = false;
    let maxStraddleLift = 0;

    for (let i = 0; i < 160; i++) {
      state = stepPortActivityDirector(state, 0.05);
      const frame = evaluatePortLivingChoreography(state);
      minTrolleyX = Math.min(minTrolleyX, frame.crane0.trolleyX);
      maxTrolleyX = Math.max(maxTrolleyX, frame.crane0.trolleyX);
      if (frame.straddles[0].carryingContainer) {
        sawStraddleHandoff = true;
        maxStraddleLift = Math.max(maxStraddleLift, frame.straddles[0].spreaderLift01);
      }
    }

    expect(minTrolleyX).toBeCloseTo(AGV_LANE_PRIMARY_X, 1);
    expect(maxTrolleyX).toBeGreaterThan(0.5);
    expect(sawStraddleHandoff).toBe(true);
    expect(maxStraddleLift).toBeGreaterThan(0.8);
  });

  it('7. Straddle AGVs drives both articulated unmanned straddle carriers on separate collision-free lanes', () => {
    let state = selectPortActivityPhase(createInitialPortActivityState(), 'agv-dispatch');
    const f0 = evaluatePortLivingChoreography(state);

    expect(f0.straddles).toHaveLength(2);
    expect(f0.straddles[0].id).toBe('STRADDLE-01');
    expect(f0.straddles[1].id).toBe('STRADDLE-02');
    expect(f0.straddles[0].x).toBe(AGV_LANE_PRIMARY_X);
    expect(f0.straddles[1].x).toBe(AGV_LANE_YARD_X);
    expect(Math.abs(f0.straddles[0].x - f0.straddles[1].x)).toBeGreaterThan(5.5);
    expect(f0.straddles.every((a) => a.carryingContainer)).toBe(true);
    expect(f0.agvLaneGlow).toBeGreaterThan(0.9);
    expect(f0.asdTug.mode).toBe('channel-sweep');

    let triggeredOcrPortal = false;
    for (let i = 0; i < 80; i++) {
      state = stepPortActivityDirector(state, 0.05);
      const frame = evaluatePortLivingChoreography(state);
      if (frame.straddles[0].inOcrScanZone && frame.ocrPortal.mode !== 'standby') {
        triggeredOcrPortal = true;
      }
    }
    const f4 = evaluatePortLivingChoreography(state);
    expect(f4.straddles[0].z).not.toBeCloseTo(f0.straddles[0].z, 1);
    expect(f4.straddles[1].z).not.toBeCloseTo(f0.straddles[1].z, 1);
    expect(f4.straddles[0].wheelRollRad).not.toBeCloseTo(f0.straddles[0].wheelRollRad, 1);
    expect(triggeredOcrPortal).toBe(true);
  });

  it('8. OCR Customs flashes cyan laser scan curtains as STRADDLE-01 transits the weighbridge portal', () => {
    let state = selectPortActivityPhase(createInitialPortActivityState(), 'optical-customs');
    const f0 = evaluatePortLivingChoreography(state);
    expect(f0.ocrPortal.mode).toBe('scanning');
    expect(f0.ocrPortal.laserCurtainOpacity).toBeGreaterThan(0.5);
    expect(f0.ocrPortal.weighbridgeLedIntensity).toBeGreaterThan(1.2);
    expect(f0.straddles[0].z).toBeCloseTo(OCR_PORTAL_Z, 1);
    expect(f0.straddles[0].inOcrScanZone).toBe(true);
    expect(f0.asdTug.mode).toBe('harbor-patrol');

    let minSweepY = Number.POSITIVE_INFINITY;
    let maxSweepY = Number.NEGATIVE_INFINITY;
    for (let i = 0; i < 50; i++) {
      state = stepPortActivityDirector(state, 0.05);
      const frame = evaluatePortLivingChoreography(state);
      minSweepY = Math.min(minSweepY, frame.ocrPortal.sweepBarHeightY);
      maxSweepY = Math.max(maxSweepY, frame.ocrPortal.sweepBarHeightY);
    }
    expect(maxSweepY - minSweepY).toBeGreaterThan(2.5);
  });

  it('9. guarantees zero cartoon human / commander / control balcony regressions in port stage source', () => {
    const root = process.cwd();
    const files = [
      'src/engines/livingPortActors.ts',
      'src/engines/portActivityDirector.ts',
      'src/components/MaritimePort3DStage.tsx',
    ];
    for (const rel of files) {
      const src = readFileSync(resolve(root, rel), 'utf-8');
      expect(src).not.toMatch(/buildPortCommander|LivingCommanderRig|PORT_OPERATIONS_COMMANDER/);
      expect(src).not.toMatch(/buildElevatedControlBalcony|CAI_MEP_ELEVATED_CONTROL_BALCONY/);
      expect(src).not.toMatch(/port-director|Chỉ Huy Vận Hành|chỉ huy ký duyệt/);
      expect(src).not.toMatch(/new\s+(?:THREE\.)?PointLight\b/);
    }
  });
});
