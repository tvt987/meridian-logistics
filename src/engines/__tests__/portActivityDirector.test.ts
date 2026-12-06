import { describe, expect, it } from 'vitest';
import {
  AGV_LANE_EXPRESS_X,
  AGV_LANE_PRIMARY_X,
  AGV_LANE_RETURN_X,
  createInitialPortActivityState,
  evaluatePortLivingChoreography,
  getNextPortActivityPhase,
  getPortActivityPhaseMeta,
  PORT_ACTIVITY_PHASE_ORDER,
  PORT_ACTIVITY_PHASES,
  selectPortActivityPhase,
  stepPortActivityDirector,
  STS_HERO_CRANE_Z,
  togglePortActivityAutoCycle,
  type PortActivityPhaseId,
} from '../portActivityDirector';

describe('Wave 18 Port Activity Director & Living World Choreography Engine', () => {
  it('1. exposes all 4 bilingual EN/VI living port phases in exact operational order', () => {
    expect(PORT_ACTIVITY_PHASES).toHaveLength(4);
    expect(PORT_ACTIVITY_PHASE_ORDER).toEqual([
      'vessel-berth',
      'crane-hoist',
      'agv-dispatch',
      'drone-audit',
    ]);

    expect(getPortActivityPhaseMeta('vessel-berth').labelEn).toBe('Vessel Berth');
    expect(getPortActivityPhaseMeta('vessel-berth').labelVi).toBe('Tàu Cập Cảng');
    expect(getPortActivityPhaseMeta('crane-hoist').labelEn).toBe('Crane Hoist');
    expect(getPortActivityPhaseMeta('crane-hoist').labelVi).toBe('Cẩu Bốc Container');
    expect(getPortActivityPhaseMeta('agv-dispatch').labelEn).toBe('AGV Dispatch');
    expect(getPortActivityPhaseMeta('agv-dispatch').labelVi).toBe('Xe Tự Hành Chuyển Bãi');
    expect(getPortActivityPhaseMeta('drone-audit').labelEn).toBe('Drone Audit');
    expect(getPortActivityPhaseMeta('drone-audit').labelVi).toBe('Drone Kiểm Kê');
  });

  it('2. cycles smoothly through all 4 phases and increments completedCycles on wraparound', () => {
    let state = createInitialPortActivityState('vessel-berth', true);
    const visited: PortActivityPhaseId[] = [state.activePhase];

    // Step at 0.05s increments across ~40s (> sum of all 4 phase durations)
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
      'drone-audit',
      'vessel-berth',
    ]);
    expect(state.completedCycles).toBe(1);
    expect(getNextPortActivityPhase('drone-audit')).toBe('vessel-berth');
  });

  it('3. locks manual phase selection (autoCycle=false) and allows toggling Auto-Cycle cleanly', () => {
    const initial = createInitialPortActivityState('vessel-berth', true);
    const selected = selectPortActivityPhase(initial, 'crane-hoist');
    expect(selected.activePhase).toBe('crane-hoist');
    expect(selected.phaseElapsedSec).toBe(0);
    expect(selected.autoCycle).toBe(false);

    // Stepping well past phase duration should NOT leave crane-hoist when autoCycle is false
    let held = selected;
    for (let i = 0; i < 300; i++) {
      held = stepPortActivityDirector(held, 0.05);
    }
    expect(held.activePhase).toBe('crane-hoist');
    expect(held.completedCycles).toBe(0);

    // Re-enabling Auto-Cycle resumes automatic phase progression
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

  it('5. Vessel Berth glides ship smoothly toward final fender alignment with energized tug escort', () => {
    const startState = createInitialPortActivityState('vessel-berth', false);
    const fStart = evaluatePortLivingChoreography(startState);
    expect(fStart.vesselBerth.berthOffsetX).toBeGreaterThan(1.5);
    expect(fStart.vesselBerth.escortTugBoost).toBeGreaterThan(1.2);
    expect(fStart.commander.gestureMode).toBe('berth-signal');

    let settled = startState;
    for (let i = 0; i < 140; i++) {
      settled = stepPortActivityDirector(settled, 0.05); // 7.0s
    }
    const fEnd = evaluatePortLivingChoreography(settled);
    expect(fEnd.vesselBerth.berthOffsetX).toBeCloseTo(0, 4);
    expect(fEnd.vesselBerth.berthOffsetZ).toBeCloseTo(0, 4);
  });

  it('6. Crane Hoist immediately lifts a glowing TEU container and smoothly traverses from vessel to quay AGV lane', () => {
    let state = selectPortActivityPhase(createInitialPortActivityState(), 'crane-hoist');
    const f0 = evaluatePortLivingChoreography(state);
    expect(f0.crane0.carryingContainer).toBe(true);
    expect(f0.crane0.twistLockEngaged).toBe(true);
    expect(f0.crane0.spreaderY).toBeGreaterThan(10.0);
    expect(f0.commander.gestureMode).toBe('track-hoist');
    expect(f0.agvs[0].z).toBeCloseTo(STS_HERO_CRANE_Z, 2);

    let minTrolleyX = Number.POSITIVE_INFINITY;
    let maxTrolleyX = Number.NEGATIVE_INFINITY;
    let sawAgvHandoffCarry = false;

    for (let i = 0; i < 160; i++) {
      state = stepPortActivityDirector(state, 0.05); // 8.0s (> full hoist loop)
      const frame = evaluatePortLivingChoreography(state);
      minTrolleyX = Math.min(minTrolleyX, frame.crane0.trolleyX);
      maxTrolleyX = Math.max(maxTrolleyX, frame.crane0.trolleyX);
      if (frame.agvs[0].carryingContainer) sawAgvHandoffCarry = true;
    }

    expect(minTrolleyX).toBeCloseTo(AGV_LANE_PRIMARY_X, 1);
    expect(maxTrolleyX).toBeGreaterThan(0.5);
    expect(sawAgvHandoffCarry).toBe(true);
  });

  it('7. AGV Dispatch drives all 3 autonomous trucks on separate collision-free lanes with boosted quay guidance', () => {
    let state = selectPortActivityPhase(createInitialPortActivityState(), 'agv-dispatch');
    const f0 = evaluatePortLivingChoreography(state);

    // Distinct collision-free X lanes
    expect(f0.agvs[0].x).toBe(AGV_LANE_PRIMARY_X);
    expect(f0.agvs[1].x).toBe(AGV_LANE_EXPRESS_X);
    expect(f0.agvs[2].x).toBe(AGV_LANE_RETURN_X);
    expect(f0.agvs.every((a) => a.carryingContainer)).toBe(true);
    expect(f0.agvLaneGlow).toBeGreaterThan(0.9);
    expect(f0.commander.gestureMode).toBe('dispatch-console');

    for (let i = 0; i < 40; i++) {
      state = stepPortActivityDirector(state, 0.05); // 2.0s
    }
    const f2 = evaluatePortLivingChoreography(state);
    expect(f2.agvs[0].z).not.toBeCloseTo(f0.agvs[0].z, 1);
    expect(f2.agvs[1].z).not.toBeCloseTo(f0.agvs[1].z, 1);
    expect(f2.agvs[2].z).not.toBeCloseTo(f0.agvs[2].z, 1);
    expect(f2.agvs[0].wheelRollRad).not.toBeCloseTo(f0.agvs[0].wheelRollRad, 1);
  });

  it('8. Drone Audit engages full-power cyan LiDAR sweep while commander raises glowing manifest tablet', () => {
    let state = selectPortActivityPhase(createInitialPortActivityState(), 'drone-audit');
    const f0 = evaluatePortLivingChoreography(state);
    expect(f0.drone.lidarIntensity).toBe(1.0);
    expect(f0.commander.gestureMode).toBe('audit-signoff');
    expect(f0.commander.tabletHighlight).toBeGreaterThan(1.0);

    for (let i = 0; i < 50; i++) {
      state = stepPortActivityDirector(state, 0.05); // 2.5s
    }
    const f2 = evaluatePortLivingChoreography(state);
    expect(f2.drone.rotorSpinRad).toBeGreaterThan(f0.drone.rotorSpinRad + 50);
    expect(Math.hypot(f2.drone.x - f0.drone.x, f2.drone.z - f0.drone.z)).toBeGreaterThan(2.0);
  });
});
