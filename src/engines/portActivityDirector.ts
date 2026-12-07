import { QUAY_PICKUP_X, SHIP_CENTER_X } from './maritimePort3dEngine';

export type PortActivityPhaseId =
  | 'vessel-berth'
  | 'crane-hoist'
  | 'agv-dispatch'
  | 'optical-customs';

export type OcrPortalMode = 'standby' | 'scanning' | 'verified';

export type AsdTugMode =
  | 'berth-push'
  | 'bow-guard'
  | 'channel-sweep'
  | 'harbor-patrol';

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

export interface LivingStraddleAgvPose {
  readonly id: 'STRADDLE-01' | 'STRADDLE-02';
  readonly x: number;
  readonly z: number;
  readonly headingSign: 1 | -1;
  readonly speedMps: number;
  readonly wheelRollRad: number;
  readonly carryingContainer: boolean;
  readonly spreaderLift01: number; // 0 = lowered on quay, 1 = raised travel height
  readonly beaconIntensity: number;
  readonly inOcrScanZone: boolean;
}

export interface LivingOcrPortalPose {
  readonly mode: OcrPortalMode;
  readonly laserCurtainOpacity: number;
  readonly sweepBarHeightY: number;
  readonly weighbridgeLedIntensity: number;
  readonly gateClearProgress: number; // 0 = amber/cyan scanning, 1 = emerald VGM cleared
  readonly signboardPulse: number;
  readonly detectedContainerZ: number | null;
}

export interface LivingAsdTugboatPose {
  readonly mode: AsdTugMode;
  readonly x: number;
  readonly z: number;
  readonly yawRad: number;
  readonly pitchRad: number;
  readonly rollRad: number;
  readonly headingRad: number; // world heading for WaterFresnelGLSL Kelvin wake
  readonly thrustPower: number; // 0.4..1.45
  readonly bowFoamScale: number; // 0..1.35 churning white bow push-foam
  readonly bowFoamOpacity: number;
  readonly sternWakeScale: number;
  readonly azimuthSteerRad: number;
  readonly radarSpinRad: number;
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
  readonly asdTug: LivingAsdTugboatPose;
  readonly crane0: LivingCranePose;
  readonly straddles: readonly [LivingStraddleAgvPose, LivingStraddleAgvPose];
  readonly ocrPortal: LivingOcrPortalPose;
  readonly drone: LivingDronePose;
  readonly agvLaneGlow: number;
}

export const PORT_ACTIVITY_PHASES: readonly PortActivityPhaseMeta[] = [
  {
    id: 'vessel-berth',
    stepNumber: 1,
    durationSec: 9.0,
    labelEn: 'Tug & Berth',
    labelVi: 'Tàu Lai & Cập Cầu',
    shortEn: 'Berth',
    shortVi: 'Cập cầu',
    statusEn: 'ASD tugboat pushing Meridian Vanguard alongside Berth CM-04',
    statusVi: 'Tàu lai ASD đẩy tàu Meridian Vanguard cập cầu bến CM-04',
    accentHex: '#38BDF8',
  },
  {
    id: 'crane-hoist',
    stepNumber: 2,
    durationSec: 9.5,
    labelEn: 'STS Crane Hoist',
    labelVi: 'Cẩu STS & Bốc Hàng',
    shortEn: 'Hoist',
    shortVi: 'Bốc hàng',
    statusEn: 'STS-01 hoisting 40FT TEU onto straddle carrier STRADDLE-01',
    statusVi: 'Cẩu STS-01 hạ container 40FT vào xe nâng tự hành STRADDLE-01',
    accentHex: '#10B981',
  },
  {
    id: 'agv-dispatch',
    stepNumber: 3,
    durationSec: 9.0,
    labelEn: 'Straddle AGVs',
    labelVi: 'Đội Xe AGV Tự Hành',
    shortEn: 'AGVs',
    shortVi: 'Xe AGV',
    statusEn: 'Autonomous straddle AGVs gliding along quay & RTG lanes',
    statusVi: 'Đội xe khung nâng tự hành AGV chạy dọc cầu bến vào bãi RTG',
    accentHex: '#F59E0B',
  },
  {
    id: 'optical-customs',
    stepNumber: 4,
    durationSec: 9.0,
    labelEn: 'OCR Customs',
    labelVi: 'Hải Quan OCR',
    shortEn: 'OCR',
    shortVi: 'Quét OCR',
    statusEn: 'Optical-OCR weighbridge flashing cyan laser scan curtains',
    statusVi: 'Cổng hải quan OCR quét laser xanh & cân VGM tự động',
    accentHex: '#22D3EE',
  },
] as const;

export const PORT_ACTIVITY_PHASE_ORDER: readonly PortActivityPhaseId[] =
  PORT_ACTIVITY_PHASES.map((p) => p.id);

export const AGV_LANE_PRIMARY_X = QUAY_PICKUP_X; // -10.8m (under STS-01 & through Optical-OCR Portal)
export const AGV_LANE_YARD_X = -17.3; // Dedicated inner RTG yard transfer corridor
export const OCR_PORTAL_X = AGV_LANE_PRIMARY_X; // -10.8m
export const OCR_PORTAL_Z = -17.2; // Forward quay apron directly in clear hero sightline
export const OCR_SCAN_HALF_WINDOW_M = 4.6;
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
 * Evaluates smooth lateral vessel berthing glide toward Berth CM-04 fenders.
 */
function evaluateVesselBerth(
  phase: PortActivityPhaseId,
  phaseElapsedSec: number,
  totalElapsedSec: number,
): LivingVesselBerthPose {
  if (phase === 'vessel-berth') {
    const glide = smoothstep(Math.min(1, phaseElapsedSec / 6.0));
    const berthOffsetX = lerp(2.3, 0.0, glide);
    const berthOffsetZ = lerp(-1.2, 0.0, glide);
    return {
      berthOffsetX,
      berthOffsetZ,
      berthLaserOpacity: 0.52 + 0.36 * Math.sin(totalElapsedSec * 4.4),
      escortTugBoost: lerp(1.45, 1.05, glide),
    };
  }

  return {
    berthOffsetX: 0,
    berthOffsetZ: 0,
    berthLaserOpacity: 0.16,
    escortTugBoost: 1.0,
  };
}

/**
 * Evaluates the Articulated Harbor Azimuth-Stern-Drive (ASD) Tugboat (`ASD-TUG-01`)
 * actively pushing the Panamax vessel alongside Berth CM-04 with churning white bow foam
 * during Phase 1, then escorting the bow channel across Phases 2-4 without ever clipping the hull.
 */
function evaluateAsdTugboatPose(
  phase: PortActivityPhaseId,
  phaseElapsedSec: number,
  totalElapsedSec: number,
  vesselBerth: LivingVesselBerthPose,
): LivingAsdTugboatPose {
  const shipStarboardX = SHIP_CENTER_X + vesselBerth.berthOffsetX + 6.3;
  const radarSpinRad = totalElapsedSec * 4.2;

  if (phase === 'vessel-berth') {
    // Active bow-shoulder push (0..6.2s), then graceful stand-off back-down (6.2..9.0s)
    const pushDone = smoothstep(clamp((phaseElapsedSec - 6.2) / 2.8, 0, 1));
    const standoffGap = lerp(4.25, 7.6, pushDone);
    const x = shipStarboardX + standoffGap;
    const z = -6.8 + vesselBerth.berthOffsetZ - pushDone * 3.6;

    // Point bow (-Z local) squarely into ship starboard forward hull (-X, slight -Z)
    const dirX = lerp(-0.98, -0.58, pushDone);
    const dirZ = lerp(-0.18, -0.81, pushDone);
    const yawRad = Math.atan2(-dirX, -dirZ);
    const headingRad = Math.atan2(dirZ, dirX);
    const thrustPower = lerp(1.42, 0.72, pushDone);
    const surge = 0.92 + 0.08 * Math.sin(totalElapsedSec * 5.2);

    return {
      mode: 'berth-push',
      x,
      z,
      yawRad,
      pitchRad: lerp(0.036, 0.008, pushDone) + Math.sin(totalElapsedSec * 2.4) * 0.01,
      rollRad: Math.sin(totalElapsedSec * 2.0) * 0.025,
      headingRad,
      thrustPower: thrustPower * surge,
      bowFoamScale: lerp(1.35, 0.35, pushDone) * surge,
      bowFoamOpacity: lerp(0.95, 0.24, pushDone),
      sternWakeScale: lerp(1.38, 0.85, pushDone),
      azimuthSteerRad: Math.sin(totalElapsedSec * 1.9) * 0.28,
      radarSpinRad,
    };
  }

  if (phase === 'crane-hoist') {
    const t = phaseElapsedSec * 0.42;
    const x = 16.8 + Math.sin(t) * 2.4;
    const z = -12.6 + Math.cos(t) * 3.2;
    const vx = Math.cos(t) * 2.4 * 0.42;
    const vz = -Math.sin(t) * 3.2 * 0.42;
    const yawRad = Math.atan2(-vx, -vz);
    const headingRad = Math.atan2(vz, vx);

    return {
      mode: 'bow-guard',
      x,
      z,
      yawRad,
      pitchRad: Math.sin(totalElapsedSec * 2.1) * 0.012,
      rollRad: Math.cos(totalElapsedSec * 1.7) * 0.024,
      headingRad,
      thrustPower: 0.78,
      bowFoamScale: 0.48,
      bowFoamOpacity: 0.36,
      sternWakeScale: 0.96,
      azimuthSteerRad: clamp(-vx * 0.22, -0.35, 0.35),
      radarSpinRad,
    };
  }

  if (phase === 'agv-dispatch') {
    const ang = 2.0 + phaseElapsedSec * 0.34;
    const cx = 19.2;
    const cz = -12.0;
    const rx = 5.4;
    const rz = 9.2;
    const x = cx + Math.cos(ang) * rx;
    const z = cz + Math.sin(ang) * rz;
    const vx = -Math.sin(ang) * rx * 0.34;
    const vz = Math.cos(ang) * rz * 0.34;

    return {
      mode: 'channel-sweep',
      x,
      z,
      yawRad: Math.atan2(-vx, -vz),
      pitchRad: 0.015 + Math.sin(totalElapsedSec * 2.3) * 0.012,
      rollRad: Math.sin(totalElapsedSec * 1.9) * 0.032,
      headingRad: Math.atan2(vz, vx),
      thrustPower: 1.05,
      bowFoamScale: 0.72,
      bowFoamOpacity: 0.56,
      sternWakeScale: 1.16,
      azimuthSteerRad: Math.cos(ang) * 0.32,
      radarSpinRad,
    };
  }

  // Phase 4: Optical Customs - steady bow-basin harbor security patrol
  const ang = 2.45 + totalElapsedSec * 0.24;
  const cx = 18.8;
  const cz = -11.5;
  const rx = 5.0;
  const rz = 8.4;
  const x = cx + Math.cos(ang) * rx;
  const z = cz + Math.sin(ang) * rz;
  const vx = -Math.sin(ang) * rx * 0.24;
  const vz = Math.cos(ang) * rz * 0.24;

  return {
    mode: 'harbor-patrol',
    x,
    z,
    yawRad: Math.atan2(-vx, -vz),
    pitchRad: Math.sin(totalElapsedSec * 2.0) * 0.01,
    rollRad: Math.cos(totalElapsedSec * 1.8) * 0.025,
    headingRad: Math.atan2(vz, vx),
    thrustPower: 0.85,
    bowFoamScale: 0.55,
    bowFoamOpacity: 0.42,
    sternWakeScale: 1.0,
    azimuthSteerRad: Math.sin(ang) * 0.24,
    radarSpinRad,
  };
}

/**
 * Evaluates the deterministic 6.8-second STS-01 ship-to-quay container hoist cycle.
 * During Phase 2 (`crane-hoist`), starts at u0 = 0.36 so the glowing 40FT TEU container
 * is immediately suspended mid-air traversing smoothly from vessel bay to STRADDLE-01!
 */
function evaluateHeroCraneHoist(
  phase: PortActivityPhaseId,
  phaseElapsedSec: number,
  totalElapsedSec: number,
): LivingCranePose {
  const vesselPickX = SHIP_CENTER_X - 1.1; // +1.3m (over vessel forward bay)
  const quayDropX = AGV_LANE_PRIMARY_X; // -10.8m (directly over STRADDLE-01!)
  const vesselPickY = 6.7;
  const quayDropY = 5.35;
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

/**
 * Evaluates the 2 Articulated Unmanned Electric Straddle-Carrier AGVs:
 * - STRADDLE-01 (`x = -10.8`): Operates along the primary STS-01 apron corridor, gliding
 *   smoothly right through the Automated Optical-OCR Customs & Weighbridge Portal (`z = -17.2`)!
 * - STRADDLE-02 (`x = -17.3`): Shuttles along the dedicated inner RTG yard transfer corridor
 *   feeding reefer/dry containers between quay apron and yellow RTG stacking blocks.
 */
function evaluateStraddleAgvFleet(
  phase: PortActivityPhaseId,
  phaseElapsedSec: number,
  totalElapsedSec: number,
  cranePose: LivingCranePose,
): readonly [LivingStraddleAgvPose, LivingStraddleAgvPose] {
  const wheelRadius = 0.46;

  let s1Z = OCR_PORTAL_Z;
  let s1Heading: 1 | -1 = 1;
  let s1Speed = 0;
  let s1Carry = true;
  let s1Lift = 0.85;

  if (phase === 'vessel-berth') {
    // Glides smoothly right THROUGH the Optical-OCR Portal (z = -17.2 at t ~ 1.5..2.8s) toward STS-01!
    const glide = smoothstep(clamp(phaseElapsedSec / 7.5, 0, 1));
    s1Z = lerp(-19.0, STS_HERO_CRANE_Z, glide);
    s1Heading = 1;
    s1Speed = glide < 0.98 ? 2.1 : 0.0;
    s1Carry = true;
    s1Lift = 0.88;
  } else if (phase === 'crane-hoist') {
    // Positioned cleanly underneath STS-01 for container twist-lock handoff; internal spreader lifts upon receipt
    s1Z = STS_HERO_CRANE_Z;
    s1Heading = -1;
    s1Speed = 0;
    s1Carry = cranePose.cycleProgress >= 0.80 && cranePose.cycleProgress < 0.96;
    const liftT = s1Carry ? clamp((cranePose.cycleProgress - 0.80) / 0.10, 0, 1) : 0.18;
    s1Lift = lerp(0.18, 0.92, smoothstep(liftT));
  } else if (phase === 'agv-dispatch') {
    // Accelerates north (-Z) from STS-01 directly through the Optical-OCR Portal & loops cleanly along the quay!
    s1Heading = -1;
    s1Speed = 4.6;
    s1Z = wrapRange(STS_HERO_CRANE_Z - phaseElapsedSec * s1Speed, -30.5, 16.5);
    s1Carry = true;
    s1Lift = 0.92;
  } else {
    // Phase 4: Optical Customs - precision weighbridge & OCR scan pass back-and-forth through z = -17.2!
    const osc = Math.sin(phaseElapsedSec * 0.55);
    const vel = Math.cos(phaseElapsedSec * 0.55) * 5.4 * 0.55;
    s1Z = OCR_PORTAL_Z + osc * 5.4;
    s1Heading = vel >= 0 ? 1 : -1;
    s1Speed = Math.abs(vel);
    s1Carry = true;
    s1Lift = 0.82 + 0.08 * Math.sin(totalElapsedSec * 2.2);
  }

  // STRADDLE-02: Dedicated RTG yard corridor shuttle (x = -17.3, collision-free from cranes & light masts!)
  const s2Speed =
    phase === 'agv-dispatch' ? 4.8 : phase === 'optical-customs' ? 3.2 : 2.6;
  const s2Z = wrapRange(-14.5 + totalElapsedSec * s2Speed, -31.0, 21.0);
  const s2Lift = 0.86 + 0.06 * Math.sin(totalElapsedSec * 1.9 + 1.0);

  const pulse = 0.55 + 0.45 * Math.sin(totalElapsedSec * 5.8);
  const dispatchBoost = phase === 'agv-dispatch' ? 1.4 : phase === 'optical-customs' ? 1.15 : 0.82;
  const s1InOcr = Math.abs(s1Z - OCR_PORTAL_Z) <= OCR_SCAN_HALF_WINDOW_M;

  return [
    {
      id: 'STRADDLE-01',
      x: AGV_LANE_PRIMARY_X,
      z: s1Z,
      headingSign: s1Heading,
      speedMps: s1Speed,
      wheelRollRad: (s1Z * s1Heading) / wheelRadius,
      carryingContainer: s1Carry,
      spreaderLift01: s1Lift,
      beaconIntensity: dispatchBoost * pulse + (s1InOcr ? 0.45 : 0),
      inOcrScanZone: s1InOcr,
    },
    {
      id: 'STRADDLE-02',
      x: AGV_LANE_YARD_X,
      z: s2Z,
      headingSign: 1,
      speedMps: s2Speed,
      wheelRollRad: s2Z / wheelRadius,
      carryingContainer: true,
      spreaderLift01: s2Lift,
      beaconIntensity: dispatchBoost * (0.6 + 0.4 * Math.cos(totalElapsedSec * 5.0)),
      inOcrScanZone: false,
    },
  ];
}

/**
 * Evaluates the Automated Optical-OCR Customs & Weighbridge Portal (`z = -17.2`):
 * Flashes intense cyan laser scan curtains & sweeps horizontal optical scanners whenever
 * STRADDLE-01 transits the portal or during the dedicated Optical Customs scan phase!
 */
function evaluateOcrPortalPose(
  phase: PortActivityPhaseId,
  totalElapsedSec: number,
  straddle1: LivingStraddleAgvPose,
): LivingOcrPortalPose {
  const distToPortal = Math.abs(straddle1.z - OCR_PORTAL_Z);
  const proximity = clamp(1 - distToPortal / OCR_SCAN_HALF_WINDOW_M, 0, 1);
  const isDedicatedPhase = phase === 'optical-customs';
  const activeScan = Math.max(proximity, isDedicatedPhase ? 0.82 : 0.0);

  let mode: OcrPortalMode = 'standby';
  if (activeScan > 0.25) {
    mode = distToPortal < 2.2 || isDedicatedPhase ? 'scanning' : 'verified';
  }

  const flicker = 0.85 + 0.15 * Math.sin(totalElapsedSec * 14.0);
  const laserCurtainOpacity = (0.16 + activeScan * 0.56) * flicker;
  const sweepBarHeightY = 0.75 + (0.5 + 0.5 * Math.sin(totalElapsedSec * (isDedicatedPhase ? 5.2 : 3.4))) * 3.85;
  const gateClearProgress =
    mode === 'verified'
      ? 1.0
      : mode === 'scanning'
        ? 0.5 + 0.5 * Math.sin(totalElapsedSec * 3.6)
        : 0.25;

  return {
    mode,
    laserCurtainOpacity,
    sweepBarHeightY,
    weighbridgeLedIntensity: 0.55 + activeScan * 1.15,
    gateClearProgress,
    signboardPulse: 0.78 + activeScan * 0.48 + 0.12 * Math.sin(totalElapsedSec * 4.5),
    detectedContainerZ: straddle1.inOcrScanZone ? straddle1.z : null,
  };
}

/**
 * Evaluates the compact non-human Autonomous Inventory Quad-Drone patrolling the quay/yard
 * airspace cleanly outside the vessel's hero deck stack during Phases 1-2, and sweeping above
 * the Optical-OCR Customs corridor & RTG yard blocks during Phases 3-4.
 */
function evaluateQuadDrone(
  phase: PortActivityPhaseId,
  phaseElapsedSec: number,
  totalElapsedSec: number,
): LivingDronePose {
  const rotorSpinRad = totalElapsedSec * 34.0;
  const hoverBob = Math.sin(totalElapsedSec * 3.1) * 0.22;

  let x = -22.5;
  let y = 13.8;
  let z = -14.0;
  let yawRad = 0.45;
  let pitchRad = 0.04;
  let rollRad = 0;
  let lidarIntensity = 0.24;
  let lidarBeamHeight = 5.4;

  if (phase === 'vessel-berth') {
    const ang = totalElapsedSec * 0.5;
    x = -23.5 + Math.cos(ang) * 2.2;
    z = -18.5 + Math.sin(ang) * 3.0;
    y = 14.2 + hoverBob;
    yawRad = Math.atan2(-Math.sin(ang) * 2.2, Math.cos(ang) * 3.0);
    pitchRad = 0.04;
    rollRad = -Math.sin(ang) * 0.06;
    lidarIntensity = 0.22;
    lidarBeamHeight = 5.2;
  } else if (phase === 'crane-hoist') {
    const sway = Math.sin(phaseElapsedSec * 0.8);
    x = -14.2 + sway * 1.8;
    z = -11.5 + Math.cos(phaseElapsedSec * 0.65) * 1.4;
    y = 14.4 + hoverBob * 0.8;
    yawRad = Math.atan2(AGV_LANE_PRIMARY_X - x, STS_HERO_CRANE_Z - z);
    pitchRad = 0.06;
    rollRad = -sway * 0.07;
    lidarIntensity = 0.38;
    lidarBeamHeight = 6.2;
  } else if (phase === 'agv-dispatch') {
    const patrol = Math.sin(phaseElapsedSec * 0.72);
    x = AGV_LANE_YARD_X + Math.cos(phaseElapsedSec * 0.85) * 1.4;
    z = -4.0 + patrol * 11.0;
    y = 12.2 + hoverBob;
    yawRad = patrol >= 0 ? 0 : Math.PI;
    pitchRad = 0.08;
    rollRad = Math.sin(phaseElapsedSec * 0.85) * 0.08;
    lidarIntensity = 0.56;
    lidarBeamHeight = 5.8;
  } else {
    const sweepT = phaseElapsedSec * 0.65;
    x = OCR_PORTAL_X - 2.6 + Math.sin(sweepT) * 4.8;
    z = OCR_PORTAL_Z + Math.cos(sweepT * 0.75) * 4.2;
    y = 12.4 + hoverBob * 0.7;
    const vx = Math.cos(sweepT) * 4.8 * 0.65;
    const vz = -Math.sin(sweepT * 0.75) * 4.2 * 0.75 * 0.65;
    yawRad = Math.atan2(vx, vz);
    pitchRad = 0.06;
    rollRad = clamp(-vx * 0.025, -0.12, 0.12);
    lidarIntensity = 0.82;
    lidarBeamHeight = 5.6;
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
    lidarSweepOffset: Math.sin(totalElapsedSec * 4.4) * 0.85,
    lidarBeamHeight,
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
  const asdTug = evaluateAsdTugboatPose(
    state.activePhase,
    state.phaseElapsedSec,
    state.totalElapsedSec,
    vesselBerth,
  );
  const crane0 = evaluateHeroCraneHoist(
    state.activePhase,
    state.phaseElapsedSec,
    state.totalElapsedSec,
  );
  const straddles = evaluateStraddleAgvFleet(
    state.activePhase,
    state.phaseElapsedSec,
    state.totalElapsedSec,
    crane0,
  );
  const ocrPortal = evaluateOcrPortalPose(
    state.activePhase,
    state.totalElapsedSec,
    straddles[0],
  );
  const drone = evaluateQuadDrone(
    state.activePhase,
    state.phaseElapsedSec,
    state.totalElapsedSec,
  );

  const agvLaneGlow =
    state.activePhase === 'agv-dispatch'
      ? 1.3 + 0.3 * Math.sin(state.totalElapsedSec * 5.0)
      : state.activePhase === 'optical-customs'
        ? 1.05 + 0.25 * Math.sin(state.totalElapsedSec * 4.6)
        : state.activePhase === 'crane-hoist'
          ? 0.78
          : 0.48;

  return {
    activePhase: state.activePhase,
    phaseProgress,
    vesselBerth,
    asdTug,
    crane0,
    straddles,
    ocrPortal,
    drone,
    agvLaneGlow,
  };
}

/* ============================================================================
 * WAVE 21B — GUIDED CINEMATIC CAMERA TOUR KINEMATICS (100% AUTOMATED SMART PORT)
 * Smoothly glides across:
 *   1. STS Cranes & AGV Fleet -> 2. Harbor Tugboat & Berth
 *   -> 3. Optical Customs Portal -> 4. Full Smart Port Terminal
 * ============================================================================ */

export type GuidedTourStopId =
  | 'sts-cranes-agv'
  | 'tugboat-berth'
  | 'optical-customs'
  | 'smart-terminal';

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
    id: 'sts-cranes-agv',
    stopNumber: 1,
    durationSec: 6.5,
    labelEn: 'STS Cranes & AGV Fleet',
    labelVi: 'Cẩu STS & Đội Xe AGV',
    captionEn: 'STS gantry cranes hoisting 40FT TEUs onto autonomous straddle AGVs',
    captionVi: 'Cẩu giàn STS bốc container 40FT đồng bộ đội xe khung nâng AGV',
    position: [28.0, 19.6, -29.0],
    target: [-6.0, 10.6, -5.8],
    orbitSwayAmp: [1.5, 0.4, 1.1],
  },
  {
    id: 'tugboat-berth',
    stopNumber: 2,
    durationSec: 6.5,
    labelEn: 'Harbor Tugboat & Berth',
    labelVi: 'Tàu Lai Dắt & Cầu Bến',
    captionEn: 'ASD harbor tug pushing 14,000-TEU Meridian Vanguard to Berth CM-04',
    captionVi: 'Tàu lai dắt ASD đẩy tàu 14.000 TEU cập sát cầu bến CM-04',
    position: [27.5, 10.6, -25.5],
    target: [5.4, 4.4, -6.5],
    orbitSwayAmp: [1.8, 0.35, 1.5],
  },
  {
    id: 'optical-customs',
    stopNumber: 3,
    durationSec: 6.0,
    labelEn: 'Optical Customs Portal',
    labelVi: 'Cổng Hải Quan Quang Học OCR',
    captionEn: 'OCR weighbridge gantry flashing cyan laser scan curtains over AGVs',
    captionVi: 'Cổng hải quan OCR quét laser xanh & cân VGM khi xe AGV đi qua',
    position: [5.5, 10.4, -30.5],
    target: [-10.8, 5.2, -17.2],
    orbitSwayAmp: [1.1, 0.25, 0.85],
  },
  {
    id: 'smart-terminal',
    stopNumber: 4,
    durationSec: 6.5,
    labelEn: 'Full Smart Port Terminal',
    labelVi: 'Toàn Cảnh Cảng Thông Minh',
    captionEn: 'Cai Mep deep-water automated terminal with RTG yard & berth twin',
    captionVi: 'Toàn cảnh cảng nước sâu Cái Mép với bãi RTG & làn AGV tự động',
    position: [37.5, 22.0, -36.0],
    target: [-6.5, 7.6, -2.5],
    orbitSwayAmp: [1.9, 0.45, 1.5],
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
