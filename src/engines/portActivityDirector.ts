import { QUAY_PICKUP_X, SHIP_CENTER_X } from './maritimePort3dEngine';

export type PortActivityPhaseId =
  | 'vessel-berth'
  | 'crane-hoist'
  | 'agv-dispatch'
  | 'drone-audit';

export type CommanderGestureMode =
  | 'berth-signal'
  | 'track-hoist'
  | 'dispatch-console'
  | 'audit-signoff';

export interface PortActivityPhaseMeta {
  readonly id: PortActivityPhaseId;
  readonly stepNumber: 1 | 2 | 3 | 4;
  readonly durationSec: number;
  readonly labelEn: string;
  readonly labelVi: string;
  readonly shortEn: string;
  readonly shortVi: string;
  readonly statusEn: string;
  readonly statusVi: string;
  readonly accentHex: string;
}

export interface PortActivityDirectorState {
  readonly activePhase: PortActivityPhaseId;
  readonly phaseElapsedSec: number;
  readonly totalElapsedSec: number;
  readonly autoCycle: boolean;
  readonly completedCycles: number;
}

export interface LivingCranePose {
  readonly active: boolean;
  readonly gantryZ: number;
  readonly trolleyX: number;
  readonly spreaderY: number;
  readonly swayRad: number;
  readonly twistLockEngaged: boolean;
  readonly carryingContainer: boolean;
  readonly containerGlowIntensity: number;
  readonly cycleProgress: number;
}

export interface LivingAgvPose {
  readonly id: 'AGV-01' | 'AGV-02' | 'AGV-03';
  readonly x: number;
  readonly z: number;
  readonly headingSign: 1 | -1;
  readonly speedMps: number;
  readonly wheelRollRad: number;
  readonly carryingContainer: boolean;
  readonly beaconIntensity: number;
}

export interface LivingDronePose {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yawRad: number;
  readonly pitchRad: number;
  readonly rollRad: number;
  readonly rotorSpinRad: number;
  readonly lidarIntensity: number;
  readonly lidarSweepOffset: number;
  readonly lidarBeamHeight: number;
}

export interface LivingCommanderPose {
  readonly gestureMode: CommanderGestureMode;
  readonly headYawRad: number;
  readonly headPitchRad: number;
  readonly torsoBreathY: number;
  readonly torsoLeanX: number;
  readonly leftShoulderX: number;
  readonly leftShoulderZ: number;
  readonly leftElbowX: number;
  readonly rightShoulderX: number;
  readonly rightShoulderZ: number;
  readonly rightElbowX: number;
  readonly tabletHighlight: number;
  readonly consolePulse: number;
}

export interface LivingVesselBerthPose {
  readonly berthOffsetX: number;
  readonly berthOffsetZ: number;
  readonly berthLaserOpacity: number;
  readonly escortTugBoost: number;
}

export interface PortLivingChoreographyFrame {
  readonly activePhase: PortActivityPhaseId;
  readonly phaseProgress: number; // 0..1 within current phase duration
  readonly vesselBerth: LivingVesselBerthPose;
  readonly crane0: LivingCranePose;
  readonly agvs: readonly [LivingAgvPose, LivingAgvPose, LivingAgvPose];
  readonly drone: LivingDronePose;
  readonly commander: LivingCommanderPose;
  readonly agvLaneGlow: number;
}

export const PORT_ACTIVITY_PHASES: readonly PortActivityPhaseMeta[] = [
  {
    id: 'vessel-berth',
    stepNumber: 1,
    durationSec: 9.0,
    labelEn: 'Vessel Berth',
    labelVi: 'Tàu Cập Cảng',
    shortEn: 'Berth',
    shortVi: 'Cập cảng',
    statusEn: 'Meridian Vanguard berthing at CM-04 under tug escort',
    statusVi: 'Tàu cập cầu CM-04 với tàu lai dắt hộ tống',
    accentHex: '#38BDF8',
  },
  {
    id: 'crane-hoist',
    stepNumber: 2,
    durationSec: 9.5,
    labelEn: 'Crane Hoist',
    labelVi: 'Cẩu Bốc Container',
    shortEn: 'Hoist',
    shortVi: 'Bốc hàng',
    statusEn: 'STS-01 hoisting glowing 40FT TEU from ship to AGV-01',
    statusVi: 'Cẩu STS-01 nhấc container 40FT từ tàu sang AGV-01',
    accentHex: '#10B981',
  },
  {
    id: 'agv-dispatch',
    stepNumber: 3,
    durationSec: 9.0,
    labelEn: 'AGV Dispatch',
    labelVi: 'Xe Tự Hành Chuyển Bãi',
    shortEn: 'AGV',
    shortVi: 'Xe tự hành',
    statusEn: 'Autonomous AGV convoy transferring TEUs to RTG yard',
    statusVi: 'Đoàn xe AGV tự hành chuyển container vào bãi RTG',
    accentHex: '#F59E0B',
  },
  {
    id: 'drone-audit',
    stepNumber: 4,
    durationSec: 9.0,
    labelEn: 'Drone Audit',
    labelVi: 'Drone Kiểm Kê',
    shortEn: 'Audit',
    shortVi: 'Kiểm kê',
    statusEn: 'Quad-drone sweeping cyan LiDAR scan · manifest signoff',
    statusVi: 'Drone quét LiDAR xanh kiểm kê · chỉ huy ký duyệt',
    accentHex: '#22D3EE',
  },
] as const;

export const PORT_ACTIVITY_PHASE_ORDER: readonly PortActivityPhaseId[] =
  PORT_ACTIVITY_PHASES.map((p) => p.id);

export const AGV_LANE_PRIMARY_X = QUAY_PICKUP_X; // -10.8m (directly beneath STS-01 hoist)
export const AGV_LANE_EXPRESS_X = -13.1; // Inner portal bypass lane
export const AGV_LANE_RETURN_X = -17.6; // Yard feeder return lane
export const STS_HERO_CRANE_Z = -4.85;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp(t, 0, 1);
}

function smoothstep(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

function wrapRange(v: number, min: number, max: number): number {
  const span = max - min;
  if (span <= 0) return min;
  let rel = (v - min) % span;
  if (rel < 0) rel += span;
  return min + rel;
}

export function getPortActivityPhaseMeta(id: PortActivityPhaseId): PortActivityPhaseMeta {
  const found = PORT_ACTIVITY_PHASES.find((p) => p.id === id);
  return found ?? PORT_ACTIVITY_PHASES[0];
}

export function getNextPortActivityPhase(id: PortActivityPhaseId): PortActivityPhaseId {
  const idx = PORT_ACTIVITY_PHASE_ORDER.indexOf(id);
  if (idx === -1) return PORT_ACTIVITY_PHASE_ORDER[0];
  return PORT_ACTIVITY_PHASE_ORDER[(idx + 1) % PORT_ACTIVITY_PHASE_ORDER.length];
}

export function createInitialPortActivityState(
  initialPhase: PortActivityPhaseId = 'vessel-berth',
  autoCycle = true,
): PortActivityDirectorState {
  return {
    activePhase: initialPhase,
    phaseElapsedSec: 0,
    totalElapsedSec: 0,
    autoCycle,
    completedCycles: 0,
  };
}

export function selectPortActivityPhase(
  state: PortActivityDirectorState,
  phase: PortActivityPhaseId,
  keepAutoCycle = false,
): PortActivityDirectorState {
  return {
    ...state,
    activePhase: phase,
    phaseElapsedSec: 0,
    autoCycle: keepAutoCycle ? state.autoCycle : false,
  };
}

export function togglePortActivityAutoCycle(
  state: PortActivityDirectorState,
): PortActivityDirectorState {
  return {
    ...state,
    autoCycle: !state.autoCycle,
  };
}

export function stepPortActivityDirector(
  state: PortActivityDirectorState,
  rawDtSec: number,
): PortActivityDirectorState {
  const dt = Number.isFinite(rawDtSec) && rawDtSec > 0 ? Math.min(rawDtSec, 0.05) : 0;
  if (dt === 0) return state;

  const meta = getPortActivityPhaseMeta(state.activePhase);
  let nextPhase = state.activePhase;
  let nextPhaseElapsed = state.phaseElapsedSec + dt;
  let completedCycles = state.completedCycles;

  if (state.autoCycle && nextPhaseElapsed >= meta.durationSec) {
    nextPhaseElapsed -= meta.durationSec;
    const advanced = getNextPortActivityPhase(state.activePhase);
    if (advanced === PORT_ACTIVITY_PHASE_ORDER[0]) {
      completedCycles += 1;
    }
    nextPhase = advanced;
  }

  return {
    activePhase: nextPhase,
    phaseElapsedSec: nextPhaseElapsed,
    totalElapsedSec: state.totalElapsedSec + dt,
    autoCycle: state.autoCycle,
    completedCycles,
  };
}

/**
 * Evaluates the deterministic 6-second STS-01 ship-to-quay container hoist cycle.
 * During Phase 2 (`crane-hoist`), starts at u0 = 0.36 so the glowing TEU container
 * is immediately suspended mid-air traversing smoothly from vessel to quay AGV!
 */
function evaluateHeroCraneHoist(
  phase: PortActivityPhaseId,
  phaseElapsedSec: number,
  totalElapsedSec: number,
): LivingCranePose {
  const vesselPickX = SHIP_CENTER_X - 1.1; // +1.3m (over vessel forward bay)
  const quayDropX = AGV_LANE_PRIMARY_X; // -10.8m (directly over AGV-01!)
  const vesselPickY = 6.7;
  const quayDropY = 5.05;
  const safeHoistY = 12.85;

  if (phase === 'crane-hoist') {
    const cycleLen = 6.8;
    const u = wrapRange(0.36 + phaseElapsedSec / cycleLen, 0, 1);

    let trolleyX = vesselPickX;
    let spreaderY = safeHoistY;
    let swayRad = 0;
    let twistLockEngaged = false;
    let carryingContainer = false;

    if (u < 0.14) {
      const k = smoothstep(u / 0.14);
      trolleyX = vesselPickX;
      spreaderY = lerp(safeHoistY, vesselPickY, k);
    } else if (u < 0.22) {
      trolleyX = vesselPickX;
      spreaderY = vesselPickY;
      twistLockEngaged = true;
      carryingContainer = u >= 0.18;
    } else if (u < 0.38) {
      const k = smoothstep((u - 0.22) / 0.16);
      trolleyX = vesselPickX;
      spreaderY = lerp(vesselPickY, safeHoistY, k);
      twistLockEngaged = true;
      carryingContainer = true;
      swayRad = Math.sin(k * Math.PI) * 0.018;
    } else if (u < 0.68) {
      const k = smoothstep((u - 0.38) / 0.30);
      trolleyX = lerp(vesselPickX, quayDropX, k);
      spreaderY = safeHoistY - Math.sin(k * Math.PI) * 0.32;
      twistLockEngaged = true;
      carryingContainer = true;
      swayRad = Math.sin(k * Math.PI) * 0.055;
    } else if (u < 0.82) {
      const k = smoothstep((u - 0.68) / 0.14);
      trolleyX = quayDropX;
      spreaderY = lerp(safeHoistY, quayDropY, k);
      twistLockEngaged = true;
      carryingContainer = true;
      swayRad = (1 - k) * 0.015;
    } else if (u < 0.88) {
      trolleyX = quayDropX;
      spreaderY = quayDropY;
      twistLockEngaged = false;
      carryingContainer = false;
    } else {
      const k = smoothstep((u - 0.88) / 0.12);
      trolleyX = lerp(quayDropX, vesselPickX, k);
      spreaderY = lerp(quayDropY, safeHoistY, k);
      swayRad = -Math.sin(k * Math.PI) * 0.03;
    }

    return {
      active: true,
      gantryZ: STS_HERO_CRANE_Z,
      trolleyX,
      spreaderY,
      swayRad,
      twistLockEngaged,
      carryingContainer,
      containerGlowIntensity: carryingContainer ? 1.15 + Math.sin(totalElapsedSec * 5.0) * 0.25 : 0.2,
      cycleProgress: u,
    };
  }

  // Alive background berth activity during phases 1, 3, and 4
  const ambientCycle = 0.5 + 0.5 * Math.sin(totalElapsedSec * 0.52 + 0.7);
  const trolleyX =
    phase === 'vessel-berth'
      ? lerp(-7.8, -4.4, ambientCycle)
      : lerp(-9.4, +0.8, ambientCycle);
  const spreaderY =
    phase === 'vessel-berth'
      ? 11.9 + Math.cos(totalElapsedSec * 0.7) * 0.45
      : 10.6 + Math.cos(totalElapsedSec * 0.8) * 1.1;
  const ambientCarry = phase !== 'vessel-berth';

  return {
    active: true,
    gantryZ: STS_HERO_CRANE_Z,
    trolleyX,
    spreaderY,
    swayRad: Math.cos(totalElapsedSec * 0.52 + 0.7) * 0.022,
    twistLockEngaged: ambientCarry,
    carryingContainer: ambientCarry,
    containerGlowIntensity: ambientCarry ? 0.55 : 0.15,
    cycleProgress: ambientCycle,
  };
}

function evaluateAgvFleet(
  phase: PortActivityPhaseId,
  phaseElapsedSec: number,
  totalElapsedSec: number,
  cranePose: LivingCranePose,
): readonly [LivingAgvPose, LivingAgvPose, LivingAgvPose] {
  const wheelRadius = 0.42;

  // AGV-01: Primary crane handoff AGV directly under STS-01 (x = -10.8)
  let agv1Z = -4.85;
  let agv1Speed = 0;
  let agv1Carry = true;
  if (phase === 'vessel-berth') {
    const approach = smoothstep(Math.min(1, phaseElapsedSec / 4.2));
    agv1Z = lerp(-8.4, STS_HERO_CRANE_Z, approach);
    agv1Speed = approach < 0.99 ? 1.4 : 0.0;
    agv1Carry = false;
  } else if (phase === 'crane-hoist') {
    // Parked neatly beneath STS-01 spreader waiting for twist-lock handoff
    agv1Z = STS_HERO_CRANE_Z;
    agv1Speed = 0;
    agv1Carry = cranePose.cycleProgress >= 0.80 && cranePose.cycleProgress < 0.96;
  } else if (phase === 'agv-dispatch') {
    // Accelerates smoothly down the quay corridor carrying the freshly hoisted TEU!
    agv1Speed = 5.4;
    agv1Z = wrapRange(STS_HERO_CRANE_Z + phaseElapsedSec * agv1Speed, -24, 24);
    agv1Carry = true;
  } else {
    // Drone audit: slow steady inspection crawl along berth
    agv1Speed = 1.8;
    agv1Z = wrapRange(-8.0 + phaseElapsedSec * agv1Speed, -24, 24);
    agv1Carry = true;
  }

  // AGV-02: Express inner portal AGV (x = -13.1, heading +Z, white Reefer in open foreground apron)
  const agv2Speed =
    phase === 'agv-dispatch' ? 6.2 : phase === 'crane-hoist' ? 3.2 : 2.5;
  const agv2Z = wrapRange(-21.6 + totalElapsedSec * agv2Speed, -28, 28);

  // AGV-03: Yard feeder return AGV (x = -17.6, heading -Z, vermilion container)
  const agv3Speed =
    phase === 'agv-dispatch' ? 5.8 : phase === 'drone-audit' ? 2.0 : 3.0;
  const agv3Z = wrapRange(-9.5 - totalElapsedSec * agv3Speed, -28, 28);

  const pulse = 0.55 + 0.45 * Math.sin(totalElapsedSec * 6.0);
  const dispatchBoost = phase === 'agv-dispatch' ? 1.45 : 0.78;

  return [
    {
      id: 'AGV-01',
      x: AGV_LANE_PRIMARY_X,
      z: agv1Z,
      headingSign: 1,
      speedMps: agv1Speed,
      wheelRollRad: (agv1Z / wheelRadius),
      carryingContainer: agv1Carry,
      beaconIntensity: dispatchBoost * pulse + (phase === 'crane-hoist' ? 0.55 : 0),
    },
    {
      id: 'AGV-02',
      x: AGV_LANE_EXPRESS_X,
      z: agv2Z,
      headingSign: 1,
      speedMps: agv2Speed,
      wheelRollRad: (agv2Z / wheelRadius),
      carryingContainer: true,
      beaconIntensity: dispatchBoost * (0.6 + 0.4 * Math.cos(totalElapsedSec * 5.2)),
    },
    {
      id: 'AGV-03',
      x: AGV_LANE_RETURN_X,
      z: agv3Z,
      headingSign: -1,
      speedMps: agv3Speed,
      wheelRollRad: (-agv3Z / wheelRadius),
      carryingContainer: true,
      beaconIntensity: dispatchBoost * (0.6 + 0.4 * Math.sin(totalElapsedSec * 4.8 + 1.1)),
    },
  ];
}

function evaluateQuadDrone(
  phase: PortActivityPhaseId,
  phaseElapsedSec: number,
  totalElapsedSec: number,
): LivingDronePose {
  const rotorSpinRad = totalElapsedSec * 34.0;
  const hoverBob = Math.sin(totalElapsedSec * 3.1) * 0.24;

  let x = -2.2;
  let y = 12.6;
  let z = -10.0;
  let yawRad = 0.45;
  let pitchRad = 0.04;
  let rollRad = 0;
  let lidarIntensity = 0.55;
  let lidarBeamHeight = 7.4;

  if (phase === 'vessel-berth') {
    // Bow-quarter harbor scout hovering cleanly over forward deck container stack
    const ang = totalElapsedSec * 0.65;
    x = 1.4 + Math.cos(ang) * 2.8;
    z = -7.6 + Math.sin(ang) * 2.2;
    y = 12.0 + hoverBob;
    yawRad = Math.atan2(-Math.sin(ang) * 2.8, Math.cos(ang) * 2.2);
    pitchRad = 0.06;
    rollRad = -Math.sin(ang) * 0.08;
    lidarIntensity = 0.52;
    lidarBeamHeight = 6.2;
  } else if (phase === 'crane-hoist') {
    // Observing & laser-verifying STS-01 hoisted TEU container above forward bay stack
    const sway = Math.sin(phaseElapsedSec * 0.85);
    x = -1.6 + sway * 2.4;
    z = -8.6 + Math.cos(phaseElapsedSec * 0.7) * 1.1;
    y = 13.6 + hoverBob * 0.8;
    yawRad = Math.atan2(0 - x, STS_HERO_CRANE_Z - z);
    pitchRad = 0.08;
    rollRad = -sway * 0.09;
    lidarIntensity = 0.72;
    lidarBeamHeight = 7.4;
  } else if (phase === 'agv-dispatch') {
    // Escorting along quay AGV corridor above autonomous prime-movers
    const patrol = Math.sin(phaseElapsedSec * 0.75);
    x = -12.0 + Math.cos(phaseElapsedSec * 0.9) * 1.6;
    z = -2.0 + patrol * 9.5;
    y = 11.2 + hoverBob;
    yawRad = patrol >= 0 ? 0 : Math.PI;
    pitchRad = 0.1;
    rollRad = Math.sin(phaseElapsedSec * 0.9) * 0.1;
    lidarIntensity = 0.78;
    lidarBeamHeight = 6.8;
  } else {
    // Phase 4: Active Drone Audit serpentine LiDAR sweep directly over container bays!
    const sweepT = phaseElapsedSec * 0.68;
    x = -1.5 + Math.sin(sweepT) * 6.4;
    z = -1.5 + Math.cos(sweepT * 0.62) * 7.8;
    y = 11.1 + hoverBob * 0.7;
    const vx = Math.cos(sweepT) * 6.4 * 0.68;
    const vz = -Math.sin(sweepT * 0.62) * 7.8 * 0.62 * 0.68;
    yawRad = Math.atan2(vx, vz);
    pitchRad = 0.07;
    rollRad = clamp(-vx * 0.028, -0.14, 0.14);
    lidarIntensity = 1.0;
    lidarBeamHeight = 6.4;
  }

  return {
    x,
    y,
    z,
    yawRad,
    pitchRad,
    rollRad,
    rotorSpinRad,
    lidarIntensity,
    lidarSweepOffset: Math.sin(totalElapsedSec * 4.4) * 0.9,
    lidarBeamHeight,
  };
}

function evaluateCommanderPose(
  phase: PortActivityPhaseId,
  totalElapsedSec: number,
  cranePose: LivingCranePose,
  dronePose: LivingDronePose,
): LivingCommanderPose {
  const breath = Math.sin(totalElapsedSec * 2.2) * 0.018;
  const subtleNod = Math.sin(totalElapsedSec * 1.7) * 0.04;

  if (phase === 'vessel-berth') {
    // Tracking vessel arrival & raising right hand in berthing clearance signal
    return {
      gestureMode: 'berth-signal',
      headYawRad: 0.18 + Math.sin(totalElapsedSec * 0.9) * 0.24,
      headPitchRad: 0.04 + subtleNod * 0.6,
      torsoBreathY: breath,
      torsoLeanX: 0.03,
      leftShoulderX: -0.45,
      leftShoulderZ: 0.12,
      leftElbowX: -0.58 + Math.sin(totalElapsedSec * 2.4) * 0.08,
      rightShoulderX: -1.18 + Math.sin(totalElapsedSec * 2.8) * 0.18,
      rightShoulderZ: -0.26,
      rightElbowX: -0.62 + Math.sin(totalElapsedSec * 2.8) * 0.16,
      tabletHighlight: 0.35,
      consolePulse: 0.7 + 0.3 * Math.sin(totalElapsedSec * 3.2),
    };
  }

  if (phase === 'crane-hoist') {
    // Watching & directing STS-01 crane hoist smoothly across vessel-to-quay arc
    const craneTrack = clamp((cranePose.trolleyX + 6) / 10, -1, 1);
    return {
      gestureMode: 'track-hoist',
      headYawRad: -0.15 + craneTrack * 0.38,
      headPitchRad: -0.14 + Math.sin(totalElapsedSec * 1.6) * 0.05,
      torsoBreathY: breath,
      torsoLeanX: 0.05,
      leftShoulderX: -0.52,
      leftShoulderZ: 0.16,
      leftElbowX: -0.65,
      rightShoulderX: -1.32 + Math.sin(totalElapsedSec * 2.1) * 0.14,
      rightShoulderZ: -0.35 + craneTrack * 0.22,
      rightElbowX: -0.42,
      tabletHighlight: 0.5,
      consolePulse: 0.95 + 0.25 * Math.sin(totalElapsedSec * 5.0),
    };
  }

  if (phase === 'agv-dispatch') {
    // Operating illuminated dispatch console routing the autonomous AGV fleet
    const tap = Math.sin(totalElapsedSec * 6.5);
    return {
      gestureMode: 'dispatch-console',
      headYawRad: -0.34 + Math.sin(totalElapsedSec * 1.4) * 0.22,
      headPitchRad: 0.16 + Math.sin(totalElapsedSec * 2.6) * 0.04,
      torsoBreathY: breath,
      torsoLeanX: 0.08,
      leftShoulderX: -0.68 + tap * 0.12,
      leftShoulderZ: 0.14,
      leftElbowX: -0.78 - tap * 0.14,
      rightShoulderX: -0.66 - tap * 0.12,
      rightShoulderZ: -0.14,
      rightElbowX: -0.76 + tap * 0.14,
      tabletHighlight: 0.45,
      consolePulse: 1.15 + 0.3 * Math.sin(totalElapsedSec * 7.2),
    };
  }

  // Phase 4: Drone Audit — holding glowing cyan manifest tablet & signing off!
  const droneYaw = clamp(dronePose.x * 0.055, -0.38, 0.38);
  return {
    gestureMode: 'audit-signoff',
    headYawRad: droneYaw,
    headPitchRad: -0.08 + Math.sin(totalElapsedSec * 3.0) * 0.07,
    torsoBreathY: breath,
    torsoLeanX: 0.02,
    leftShoulderX: -0.82,
    leftShoulderZ: 0.22,
    leftElbowX: -0.95,
    rightShoulderX: -1.05 + Math.sin(totalElapsedSec * 3.4) * 0.24,
    rightShoulderZ: -0.32,
    rightElbowX: -0.65 + Math.cos(totalElapsedSec * 3.4) * 0.18,
    tabletHighlight: 1.35,
    consolePulse: 0.85 + 0.25 * Math.sin(totalElapsedSec * 4.5),
  };
}

function evaluateVesselBerth(
  phase: PortActivityPhaseId,
  phaseElapsedSec: number,
  totalElapsedSec: number,
): LivingVesselBerthPose {
  if (phase === 'vessel-berth') {
    const glide = smoothstep(Math.min(1, phaseElapsedSec / 5.4));
    // Smoothly eases from +2.1m off quay fenders right into final berth alignment (0.0m)!
    const berthOffsetX = lerp(2.1, 0.0, glide);
    const berthOffsetZ = lerp(-1.4, 0.0, glide);
    return {
      berthOffsetX,
      berthOffsetZ,
      berthLaserOpacity: 0.55 + 0.35 * Math.sin(totalElapsedSec * 4.2),
      escortTugBoost: 1.45,
    };
  }

  return {
    berthOffsetX: 0,
    berthOffsetZ: 0,
    berthLaserOpacity: 0.14,
    escortTugBoost: 1.0,
  };
}

export function evaluatePortLivingChoreography(
  state: PortActivityDirectorState,
): PortLivingChoreographyFrame {
  const meta = getPortActivityPhaseMeta(state.activePhase);
  const phaseProgress = clamp(state.phaseElapsedSec / meta.durationSec, 0, 1);

  const vesselBerth = evaluateVesselBerth(
    state.activePhase,
    state.phaseElapsedSec,
    state.totalElapsedSec,
  );
  const crane0 = evaluateHeroCraneHoist(
    state.activePhase,
    state.phaseElapsedSec,
    state.totalElapsedSec,
  );
  const agvs = evaluateAgvFleet(
    state.activePhase,
    state.phaseElapsedSec,
    state.totalElapsedSec,
    crane0,
  );
  const drone = evaluateQuadDrone(
    state.activePhase,
    state.phaseElapsedSec,
    state.totalElapsedSec,
  );
  const commander = evaluateCommanderPose(
    state.activePhase,
    state.totalElapsedSec,
    crane0,
    drone,
  );

  const agvLaneGlow =
    state.activePhase === 'agv-dispatch'
      ? 1.25 + 0.3 * Math.sin(state.totalElapsedSec * 5.0)
      : state.activePhase === 'crane-hoist'
        ? 0.72
        : 0.34;

  return {
    activePhase: state.activePhase,
    phaseProgress,
    vesselBerth,
    crane0,
    agvs,
    drone,
    commander,
    agvLaneGlow,
  };
}

/* ============================================================================
 * WAVE 19C — GUIDED CINEMATIC CAMERA TOUR KINEMATICS
 * Smoothly glides across:
 *   1. STS Gantry Cranes -> 2. Panamax Container Vessel
 *   -> 3. Port Operations Director -> 4. Automated Yard
 * ============================================================================ */

export type GuidedTourStopId =
  | 'sts-cranes'
  | 'panamax-vessel'
  | 'port-director'
  | 'automated-yard';

export interface GuidedTourStop {
  readonly id: GuidedTourStopId;
  readonly stopNumber: 1 | 2 | 3 | 4;
  readonly durationSec: number;
  readonly labelEn: string;
  readonly labelVi: string;
  readonly captionEn: string;
  readonly captionVi: string;
  readonly position: readonly [number, number, number];
  readonly target: readonly [number, number, number];
  readonly orbitSwayAmp: readonly [number, number, number];
}

export interface GuidedTourState {
  readonly active: boolean;
  readonly elapsedSec: number;
  readonly stopIndex: number;
  readonly completedLoops: number;
}

export interface GuidedTourCameraPose {
  readonly stopId: GuidedTourStopId;
  readonly stopNumber: 1 | 2 | 3 | 4;
  readonly stopProgress: number; // 0..1 within current waypoint segment
  readonly labelEn: string;
  readonly labelVi: string;
  readonly captionEn: string;
  readonly captionVi: string;
  readonly position: readonly [number, number, number];
  readonly target: readonly [number, number, number];
}

export const GUIDED_TOUR_STOPS: readonly GuidedTourStop[] = [
  {
    id: 'sts-cranes',
    stopNumber: 1,
    durationSec: 6.5,
    labelEn: 'STS Gantry Cranes',
    labelVi: 'Cẩu Bờ STS',
    captionEn: 'Super-Post-Panamax lattice cranes hoisting 40FT TEU cargo',
    captionVi: 'Hệ cẩu giàn STS vươn cần bốc xếp container 40FT',
    position: [22.0, 17.5, -24.0],
    target: [-6.0, 11.4, -3.5],
    orbitSwayAmp: [1.6, 0.45, 1.2],
  },
  {
    id: 'panamax-vessel',
    stopNumber: 2,
    durationSec: 6.5,
    labelEn: 'Panamax Container Vessel',
    labelVi: 'Tàu Container Panamax',
    captionEn: 'MV Meridian Vanguard (14,000 TEU) with SOLAS GM trim & tug wakes',
    captionVi: 'Tàu MV Meridian Vanguard 14.000 TEU ổn định SOLAS & tàu lai dắt',
    position: [27.5, 11.2, -26.5],
    target: [2.4, 6.0, 1.5],
    orbitSwayAmp: [1.8, 0.35, 1.5],
  },
  {
    id: 'port-director',
    stopNumber: 3,
    durationSec: 6.0,
    labelEn: 'Port Operations Director',
    labelVi: 'Chỉ Huy Vận Hành Cảng',
    captionEn: 'Elevated control balcony commander coordinating berthing & LiDAR audit',
    captionVi: 'Chỉ huy trên đài quan sát điều phối cập cầu & kiểm kê LiDAR',
    position: [6.8, 12.6, -21.8],
    target: [-6.8, 9.7, -15.6],
    orbitSwayAmp: [0.95, 0.25, 0.75],
  },
  {
    id: 'automated-yard',
    stopNumber: 4,
    durationSec: 6.5,
    labelEn: 'Automated Yard',
    labelVi: 'Bãi Container Tự Động',
    captionEn: 'Autonomous AGV prime-movers & yellow RTG stacking blocks',
    captionVi: 'Đoàn xe tự hành AGV và dàn cẩu bãi RTG tự động hóa',
    position: [-1.5, 18.2, -37.5],
    target: [-21.5, 5.8, -9.5],
    orbitSwayAmp: [1.8, 0.45, 1.4],
  },
] as const;

export const GUIDED_TOUR_TOTAL_DURATION_SEC = GUIDED_TOUR_STOPS.reduce(
  (sum, stop) => sum + stop.durationSec,
  0,
);

export function createInitialGuidedTourState(active = false): GuidedTourState {
  return {
    active,
    elapsedSec: 0,
    stopIndex: 0,
    completedLoops: 0,
  };
}

export function toggleGuidedTour(state: GuidedTourState): GuidedTourState {
  if (state.active) {
    return {
      ...state,
      active: false,
    };
  }
  return {
    active: true,
    elapsedSec: 0,
    stopIndex: 0,
    completedLoops: state.completedLoops,
  };
}

export function setGuidedTourActive(
  state: GuidedTourState,
  active: boolean,
): GuidedTourState {
  if (state.active === active) return state;
  return active
    ? { active: true, elapsedSec: 0, stopIndex: 0, completedLoops: state.completedLoops }
    : { ...state, active: false };
}

function resolveTourStopAtElapsed(elapsedSec: number): {
  stopIndex: number;
  localProgress: number;
} {
  let cursor = wrapRange(elapsedSec, 0, GUIDED_TOUR_TOTAL_DURATION_SEC);
  for (let i = 0; i < GUIDED_TOUR_STOPS.length; i++) {
    const dur = GUIDED_TOUR_STOPS[i].durationSec;
    if (cursor < dur || i === GUIDED_TOUR_STOPS.length - 1) {
      return {
        stopIndex: i,
        localProgress: clamp(cursor / dur, 0, 1),
      };
    }
    cursor -= dur;
  }
  return { stopIndex: 0, localProgress: 0 };
}

export function stepGuidedTour(
  state: GuidedTourState,
  rawDtSec: number,
): GuidedTourState {
  if (!state.active) return state;
  const dt = Number.isFinite(rawDtSec) && rawDtSec > 0 ? Math.min(rawDtSec, 0.05) : 0;
  if (dt === 0) return state;

  let nextElapsed = state.elapsedSec + dt;
  let completedLoops = state.completedLoops;
  while (nextElapsed >= GUIDED_TOUR_TOTAL_DURATION_SEC) {
    nextElapsed -= GUIDED_TOUR_TOTAL_DURATION_SEC;
    completedLoops += 1;
  }

  const { stopIndex } = resolveTourStopAtElapsed(nextElapsed);
  return {
    active: true,
    elapsedSec: nextElapsed,
    stopIndex,
    completedLoops,
  };
}

/**
 * Evaluates a silky continuous camera position & lookAt target across all 4 port landmarks.
 * Uses gentle orbital drift during the showcase dwell (0..0.68) followed by a cubic-eased
 * transition (0.68..1.0) directly into the next landmark so there are zero camera snaps!
 */
export function evaluateGuidedTourCamera(
  state: GuidedTourState,
): GuidedTourCameraPose {
  const { stopIndex, localProgress } = resolveTourStopAtElapsed(state.elapsedSec);
  const current = GUIDED_TOUR_STOPS[stopIndex];
  const next = GUIDED_TOUR_STOPS[(stopIndex + 1) % GUIDED_TOUR_STOPS.length];

  // Dwell smoothly with micro-orbit parallax, then glide seamlessly into next landmark
  const transitionStart = 0.68;
  const blend =
    localProgress <= transitionStart
      ? 0
      : smoothstep((localProgress - transitionStart) / (1 - transitionStart));

  const dwellPhase = clamp(localProgress / transitionStart, 0, 1);
  const swaySin = Math.sin(dwellPhase * Math.PI);
  const swayCos = Math.cos(dwellPhase * Math.PI) * 0.5;
  const swayWeight = 1 - blend;

  const px =
    lerp(current.position[0], next.position[0], blend) +
    current.orbitSwayAmp[0] * swaySin * swayWeight;
  const py =
    lerp(current.position[1], next.position[1], blend) +
    current.orbitSwayAmp[1] * swayCos * swayWeight;
  const pz =
    lerp(current.position[2], next.position[2], blend) +
    current.orbitSwayAmp[2] * swayCos * swayWeight;

  const tx = lerp(current.target[0], next.target[0], blend);
  const ty = lerp(current.target[1], next.target[1], blend);
  const tz = lerp(current.target[2], next.target[2], blend);

  return {
    stopId: current.id,
    stopNumber: current.stopNumber,
    stopProgress: localProgress,
    labelEn: current.labelEn,
    labelVi: current.labelVi,
    captionEn: current.captionEn,
    captionVi: current.captionVi,
    position: [px, py, pz],
    target: [tx, ty, tz],
  };
}
