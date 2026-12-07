import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  dampFactor,
  dampValue,
  dampVector3,
  SkyDiurnalPMREM,
  StudioStageRuntime,
  updateSkyUniforms,
  updateTerrainSplatUniforms,
  updateVolumetricFieldUniforms,
  updateWaterUniforms,
  type DiurnalAtmosphereState,
} from '../graphics';
import {
  BAY_SPACING_M,
  COL_SPACING_M,
  CRANE_BOOM_Y,
  createInitialCraneState,
  enqueueCraneJob,
  findNextOpenSlot,
  getCameraPresetPose,
  getSlotLocalPosition,
  sampleOceanWaveMotion,
  SHIP_CENTER_X,
  SPREADER_HEIGHT_M,
  stepCraneState,
  VESSEL_BAY_COUNT,
  VESSEL_COL_COUNT,
  type CameraPresetId,
  type CranePhase,
  type CraneRuntimeState,
  type PortContainer,
  type PortContainerKind,
  type SeaStateMode,
  type VesselStabilityReport,
} from '../engines/maritimePort3dEngine';
import {
  buildLivingPortActors,
  updateLivingPortActors,
  type LivingPortActorsRig,
} from '../engines/livingPortActors';
import {
  createInitialGuidedTourState,
  createInitialPortActivityState,
  evaluateGuidedTourCamera,
  evaluatePortLivingChoreography,
  getPortActivityPhaseMeta,
  GUIDED_TOUR_STOPS,
  PORT_ACTIVITY_PHASES,
  selectPortActivityPhase,
  setGuidedTourActive,
  stepGuidedTour,
  stepPortActivityDirector,
  toggleGuidedTour,
  togglePortActivityAutoCycle,
  type GuidedTourState,
  type PortActivityDirectorState,
  type PortActivityPhaseId,
} from '../engines/portActivityDirector';
import { MaritimeHarborFoley } from '../engines/maritimeAudioFoley';
import {
  buildCaiMepPortWorld,
  createCraneLiftContainerMesh,
  syncHydrostaticXrayVisuals,
  syncVesselContainerInstances,
  type BuiltLatticeCraneRig,
  type BuiltPortWorld,
} from '../engines/portSceneBuilder';
import {
  WAVE9_STAGE_CONTROL_EVENT,
  type Wave9StageControlDetail,
} from '../engines/wave9Studio';
import type { Lang, Theme } from '../types/logistics';
import {
  ActivityIcon,
  ContainerIcon,
  RefreshIcon,
  ShipIcon,
  TruckIcon,
  VideoCameraIcon,
  VolumeOffIcon,
  VolumeOnIcon,
} from './Icons';

export interface CraneDispatchSignal {
  readonly seq: number;
  readonly container: PortContainer;
}

export interface CraneHudSummary {
  readonly crane0Phase: CranePhase;
  readonly crane1Phase: CranePhase;
  readonly activeQueued: number;
  readonly completedLifts: number;
}

export interface MaritimePort3DStageProps {
  readonly lang: Lang;
  readonly theme: Theme;
  readonly containers: readonly PortContainer[];
  readonly stability: VesselStabilityReport;
  readonly selectedKind: PortContainerKind;
  readonly timeOfDayHours: number;
  readonly seaState: SeaStateMode;
  readonly cameraPreset: CameraPresetId;
  readonly xrayMode: boolean;
  readonly dispatchSignal: CraneDispatchSignal | null;
  readonly onBayClick: (bay: number, col: number) => void;
  readonly onCranePlaced: (container: PortContainer) => void;
  readonly onCraneHudChange?: (hud: CraneHudSummary) => void;
}

interface HoveredSlotInfo {
  readonly bay: number;
  readonly col: number;
  readonly tier: number;
}

const BAY_CODES = ['B01', 'B02', 'B03', 'B04'] as const;
const COL_CODES = ['P2', 'P1', 'CL', 'S1', 'S2'] as const;
const TIER_CODES = ['T82', 'T84', 'T86', 'T88'] as const;

// Pre-allocated mutable tuple buffer for tugboat Kelvin wakes (zero allocation inside rAF!)
const TUG_WAKE_BUFFER: [[number, number, number, number], [number, number, number, number]] = [
  [0, 0, 0, 0],
  [0, 0, 0, 0],
];

// Modulate diurnal atmosphere smoothly for Beaufort-8 Suez Storm Sea while keeping sky/water/terrain 1:1 locked!
function applyStormAtmosphereOverride(
  base: DiurnalAtmosphereState,
  stormBlend: number,
): DiurnalAtmosphereState {
  if (stormBlend <= 0.005) return base;
  return {
    ...base,
    zenithColorHex: '#152236',
    midSkyColorHex: '#253850',
    horizonColorHex: '#4b6177',
    fogColorHex: '#4b6177',
    sunColorHex: '#b4c6d8',
    ambientSkyHex: '#5a728a',
    ambientGroundHex: '#1c2a3a',
    cloudTintHex: '#33465c',
    waterDeepHex: '#081829',
    waterShallowHex: '#17374f',
    sunIntensity: base.sunIntensity * (1 - 0.58 * stormBlend),
    hemiIntensity: Math.max(0.62, base.hemiIntensity * 0.84),
    envIntensity: Math.max(0.74, base.envIntensity * 0.82),
    exposure: Math.min(1.02, base.exposure * 0.94),
    fogDensity: Math.max(base.fogDensity, 0.00115),
    specularGlitterStrength: base.specularGlitterStrength * (1 - 0.45 * stormBlend),
  };
}

function syncCraneRigMeshes(
  rig: BuiltLatticeCraneRig,
  state: CraneRuntimeState,
  world: BuiltPortWorld,
): void {
  rig.root.position.z = state.gantryZ;
  rig.trolleyGroup.position.x = state.trolleyX;
  rig.spreaderPivot.rotation.z = state.swayRad;

  const trolleyWorldY = CRANE_BOOM_Y - 0.72;
  const dropLen = Math.max(0.8, trolleyWorldY - state.spreaderY);
  rig.spreaderBody.position.y = -dropLen;

  const cableLen = Math.max(0.4, dropLen - SPREADER_HEIGHT_M * 0.45);
  for (let i = 0; i < rig.cableMeshes.length; i++) {
    const cable = rig.cableMeshes[i];
    cable.scale.y = cableLen;
    cable.position.y = -cableLen * 0.5;
  }

  const ledMat = state.twistLockEngaged ? world.ledLockedMat : world.ledUnlockedMat;
  for (let i = 0; i < rig.twistLockLeds.length; i++) {
    rig.twistLockLeds[i].material = ledMat;
  }

  // Carried container suspended directly beneath telescopic spreader
  const carried = state.carryingContainer;
  if (carried) {
    if (rig.carriedContainerId !== carried.id) {
      if (rig.carriedMesh) {
        rig.carriedAnchor.remove(rig.carriedMesh);
      }
      rig.carriedMesh = createCraneLiftContainerMesh(world, carried);
      rig.carriedAnchor.add(rig.carriedMesh);
      rig.carriedContainerId = carried.id;
    }
    if (rig.carriedMesh) rig.carriedMesh.visible = true;
  } else if (rig.carriedMesh) {
    rig.carriedMesh.visible = false;
  }

  // Waiting container staged on quay flatbed chassis before hoist
  const activeJob = state.activeJob;
  const showWaiting =
    activeJob !== null &&
    (state.phase === 'SLEW_TO_QUAY' ||
      state.phase === 'LOWER_SPREADER' ||
      (state.phase === 'LATCH' && !state.carryingContainer));
  rig.waitingGroup.visible = showWaiting;
  if (showWaiting && activeJob) {
    if (rig.waitingContainerId !== activeJob.container.id) {
      if (rig.waitingMesh) {
        rig.waitingGroup.remove(rig.waitingMesh);
      }
      const mesh = createCraneLiftContainerMesh(world, activeJob.container);
      mesh.position.y = 0.34 + 1.65 * 0.5;
      rig.waitingGroup.add(mesh);
      rig.waitingMesh = mesh;
      rig.waitingContainerId = activeJob.container.id;
    }
  }
}

export function MaritimePort3DStage({
  lang,
  containers,
  stability,
  selectedKind,
  timeOfDayHours,
  seaState,
  cameraPreset,
  xrayMode,
  dispatchSignal,
  onBayClick,
  onCranePlaced,
  onCraneHudChange,
}: MaritimePort3DStageProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const [hoveredSlot, setHoveredSlot] = useState<HoveredSlotInfo | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [activePhase, setActivePhase] = useState<PortActivityPhaseId>('vessel-berth');
  const [autoCycle, setAutoCycle] = useState<boolean>(true);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(false);
  const [tourActive, setTourActive] = useState<boolean>(false);
  const [tourStopIndex, setTourStopIndex] = useState<number>(0);

  // Mutable live refs consumed cleanly inside StudioStageRuntime rAF (zero re-mounts!)
  const containersRef = useRef<readonly PortContainer[]>(containers);
  const stabilityRef = useRef<VesselStabilityReport>(stability);
  const timeOfDayRef = useRef<number>(timeOfDayHours);
  const seaStateRef = useRef<SeaStateMode>(seaState);
  const xrayModeRef = useRef<boolean>(xrayMode);
  const isPausedRef = useRef<boolean>(false);
  const onBayClickRef = useRef(onBayClick);
  const onCranePlacedRef = useRef(onCranePlaced);
  const onCraneHudChangeRef = useRef(onCraneHudChange);

  // Living World Activity Director, Guided Tour & Procedural Harbor Foley refs (zero per-frame React re-renders!)
  const activityStateRef = useRef<PortActivityDirectorState>(
    createInitialPortActivityState('vessel-berth', true),
  );
  const tourStateRef = useRef<GuidedTourState>(createInitialGuidedTourState(false));
  const foleyRef = useRef<MaritimeHarborFoley | null>(null);
  const livingRigRef = useRef<LivingPortActorsRig | null>(null);

  const handleSelectLivingPhase = (phaseId: PortActivityPhaseId) => {
    activityStateRef.current = selectPortActivityPhase(activityStateRef.current, phaseId, false);
    setActivePhase(phaseId);
    setAutoCycle(false);
    if (phaseId === 'vessel-berth') {
      foleyRef.current?.triggerShipHorn();
    } else if (phaseId === 'crane-hoist') {
      foleyRef.current?.triggerGantryHoistChime();
    }
    runtimeRef.current?.invalidateShadows();
  };

  const handleToggleAutoCycle = () => {
    activityStateRef.current = togglePortActivityAutoCycle(activityStateRef.current);
    setAutoCycle(activityStateRef.current.autoCycle);
  };

  const handleToggleSound = () => {
    const foley = foleyRef.current;
    if (!foley) return;
    const nextEnabled = foley.toggle();
    setSoundEnabled(nextEnabled);
    if (nextEnabled) {
      foley.setSeaState(seaStateRef.current);
      if (activityStateRef.current.activePhase === 'crane-hoist') {
        foley.triggerGantryHoistChime();
      } else {
        foley.triggerShipHorn();
      }
    }
  };

  const handleToggleTour = () => {
    const nextState = toggleGuidedTour(tourStateRef.current);
    tourStateRef.current = nextState;
    setTourActive(nextState.active);
    setTourStopIndex(nextState.stopIndex);
    if (nextState.active) {
      manualOrbitRef.current = false;
      const pose = evaluateGuidedTourCamera(nextState);
      desiredCamPosRef.current.set(pose.position[0], pose.position[1], pose.position[2]);
      desiredTargetRef.current.set(pose.target[0], pose.target[1], pose.target[2]);
    }
  };

  // Orbit spherical state & preset animation targets (allocated once)
  const orbitTargetRef = useRef(new THREE.Vector3(-2.4, 7.6, 1.0));
  const desiredTargetRef = useRef(new THREE.Vector3(-2.4, 7.6, 1.0));
  const desiredCamPosRef = useRef(new THREE.Vector3(36.5, 19.5, -31.0));
  const currentCamPosRef = useRef(new THREE.Vector3(36.5, 19.5, -31.0));
  const manualOrbitRef = useRef(false);
  const sphericalRef = useRef(new THREE.Spherical(49.5, 1.24, 2.38));

  // Crane state machines & dirty flags
  const craneStatesRef = useRef<[CraneRuntimeState, CraneRuntimeState]>([
    createInitialCraneState(0),
    createInitialCraneState(1),
  ]);
  const worldRef = useRef<BuiltPortWorld | null>(null);
  const runtimeRef = useRef<StudioStageRuntime | null>(null);
  const lastDispatchSeqRef = useRef<number>(-1);
  const lastEnvDirtyKeyRef = useRef<string>('');
  const lastHudSignatureRef = useRef<string>('');

  containersRef.current = containers;
  stabilityRef.current = stability;
  timeOfDayRef.current = timeOfDayHours;
  seaStateRef.current = seaState;
  xrayModeRef.current = xrayMode;
  onBayClickRef.current = onBayClick;
  onCranePlacedRef.current = onCranePlaced;
  onCraneHudChangeRef.current = onCraneHudChange;

  // Sync onboard container instances outside rAF whenever containers array mutates
  useEffect(() => {
    const world = worldRef.current;
    if (!world) return;
    syncVesselContainerInstances(world, containers);
    runtimeRef.current?.invalidateShadows();
  }, [containers]);

  // Sync X-Ray GM / KG / KM hydrostatic overlay outside rAF
  useEffect(() => {
    const world = worldRef.current;
    if (!world) return;
    syncHydrostaticXrayVisuals(world, stability, xrayMode);
  }, [stability, xrayMode]);

  // Sync sea state to opt-in harbor wave wash audio foley
  useEffect(() => {
    foleyRef.current?.setSeaState(seaState);
  }, [seaState]);

  // Enqueue animated STS crane dispatch whenever a new dispatchSignal arrives
  useEffect(() => {
    if (!dispatchSignal || dispatchSignal.seq === lastDispatchSeqRef.current) return;
    lastDispatchSeqRef.current = dispatchSignal.seq;
    const targetCraneIdx = dispatchSignal.container.bay <= 1 ? 0 : 1;
    const states = craneStatesRef.current;
    states[targetCraneIdx] = enqueueCraneJob(
      states[targetCraneIdx],
      dispatchSignal.container,
    );
    foleyRef.current?.triggerGantryHoistChime();
  }, [dispatchSignal]);

  // Smooth camera preset transition (manual preset selection gracefully yields Guided Tour)
  useEffect(() => {
    const pose = getCameraPresetPose(cameraPreset);
    if (tourStateRef.current.active) {
      tourStateRef.current = setGuidedTourActive(tourStateRef.current, false);
      setTourActive(false);
    }
    manualOrbitRef.current = false;
    desiredCamPosRef.current.set(pose.position[0], pose.position[1], pose.position[2]);
    desiredTargetRef.current.set(pose.target[0], pose.target[1], pose.target[2]);
  }, [cameraPreset]);

  // Keyboard shortcuts (Space pause/resume, R reset camera)
  useEffect(() => {
    const onControl = (ev: Event) => {
      const detail = (ev as CustomEvent<Wave9StageControlDetail>).detail;
      if (!detail) return;
      if (detail.action === 'toggle-pause') {
        isPausedRef.current = !isPausedRef.current;
        setIsPaused(isPausedRef.current);
        foleyRef.current?.setStagePaused(isPausedRef.current);
      } else if (detail.action === 'reset-camera') {
        const pose = getCameraPresetPose('quay-overview');
        if (tourStateRef.current.active) {
          tourStateRef.current = setGuidedTourActive(tourStateRef.current, false);
          setTourActive(false);
        }
        manualOrbitRef.current = false;
        desiredCamPosRef.current.set(pose.position[0], pose.position[1], pose.position[2]);
        desiredTargetRef.current.set(pose.target[0], pose.target[1], pose.target[2]);
      }
    };
    window.addEventListener(WAVE9_STAGE_CONTROL_EVENT, onControl);
    return () => window.removeEventListener(WAVE9_STAGE_CONTROL_EVENT, onControl);
  }, []);

  // Main WebGL lifecycle (mounted ONCE — persistent canvas, zero unmount!)
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, 16 / 10, 0.5, 900);
    const initPose = getCameraPresetPose('quay-overview');
    camera.position.set(initPose.position[0], initPose.position[1], initPose.position[2]);
    currentCamPosRef.current.copy(camera.position);
    orbitTargetRef.current.set(initPose.target[0], initPose.target[1], initPose.target[2]);
    camera.lookAt(orbitTargetRef.current);

    let runtime: StudioStageRuntime;
    try {
      runtime = new StudioStageRuntime({
        container,
        scene,
        camera,
        hasRaycast: true,
        enablePostBloomOnHighGpu: false,
        swiftshaderMaxDpr: 0.58,
        swiftshaderMinFrameIntervalMs: 175,
        antialias: true,
        preserveDrawingBuffer: false,
      });
    } catch {
      return;
    }
    runtimeRef.current = runtime;

    // Enforce CSS 100% fill for zero canvas distortion across collapsible rail resizes
    const canvasEl = runtime.renderer.domElement;
    canvasEl.style.width = '100%';
    canvasEl.style.height = '100%';
    canvasEl.style.display = 'block';
    canvasEl.style.touchAction = 'none';

    // Lighting Rig: SkyDiurnalPMREM (IBL) + Sun DirectionalLight + Moon DirectionalLight + HemisphereLight
    // ZERO extra PointLights for SwiftShader #245 60 FPS compliance!
    const pmrem = new SkyDiurnalPMREM(runtime.renderer, 'vernal');
    runtime.registry.track(pmrem);

    // Opt-in Procedural Maritime Harbor Foley (strictly muted until user enables Sound)
    const foley = new MaritimeHarborFoley();
    foley.setSeaState(seaStateRef.current);
    foleyRef.current = foley;

    const sunLight = new THREE.DirectionalLight('#fff7e6', 3.35);
    sunLight.castShadow = true;
    const shadowSize = runtime.tierProfile.shadowMapSize; // 512 SW / 1024 GPU
    sunLight.shadow.mapSize.set(shadowSize, shadowSize);
    sunLight.shadow.camera.near = 10;
    sunLight.shadow.camera.far = 165;
    sunLight.shadow.camera.left = -46;
    sunLight.shadow.camera.right = 46;
    sunLight.shadow.camera.top = 38;
    sunLight.shadow.camera.bottom = -38;
    sunLight.shadow.bias = -0.0007;
    sunLight.shadow.normalBias = 0.03;
    scene.add(sunLight);

    const moonLight = new THREE.DirectionalLight('#9bb8eb', 0.2);
    moonLight.castShadow = false;
    scene.add(moonLight);

    const hemiLight = new THREE.HemisphereLight('#aed6fa', '#4a5f70', 1.04);
    scene.add(hemiLight);

    const fog = new THREE.FogExp2('#b6ddf7', 0.0003);
    scene.fog = fog;

    const lightRig = {
      sunLight,
      moonLight,
      hemiLight,
      fog,
      sunDistance: 92,
    };

    // Build sculpted Cái Mép port world (4 custom shaders + 18+ PBR maps + 3 lattice STS cranes + 14k-TEU ship)
    const world = buildCaiMepPortWorld(scene, runtime.registry, {
      isSoftwareTier: runtime.renderTier === 'balanced-swiftshader',
    });
    worldRef.current = world;
    syncVesselContainerInstances(world, containersRef.current);
    syncHydrostaticXrayVisuals(world, stabilityRef.current, xrayModeRef.current);

    // Mount Wave 21B Context-Authentic Automated Port Actors (Optical-OCR Portal + 2 Straddle-Carrier AGVs + ASD Tugboat + Live STS Hoist)
    const livingRig = buildLivingPortActors(scene, world, runtime.registry);
    livingRigRef.current = livingRig;
    updateLivingPortActors(
      livingRig,
      world,
      evaluatePortLivingChoreography(activityStateRef.current),
      false,
      0,
      seaStateRef.current === 'storm' ? 1 : 0,
    );

    // Apply initial 09:30 Crisp Maritime Harbor Daylight atmosphere & IBL
    const initAtmo = pmrem.applyToScene(scene, runtime.renderer, timeOfDayRef.current, 'vernal', lightRig);
    updateSkyUniforms(world.skyMat, initAtmo, 0);
    updateWaterUniforms(world.waterMat, initAtmo, 0, undefined, 0);
    updateTerrainSplatUniforms(world.estuaryHeadland.material, initAtmo, 0.22);
    runtime.invalidateShadows();

    // Pointer orbit drag + 3D Raycaster vessel bay picking
    let isDragging = false;
    let pointerDownX = 0;
    let pointerDownY = 0;
    let lastPtrX = 0;
    let lastPtrY = 0;
    let movedPx = 0;
    const rayOffset = new THREE.Vector3();

    const updateNdc = (clientX: number, clientY: number) => {
      const rect = canvasEl.getBoundingClientRect();
      runtime.scratch.vec2A.set(
        ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
        -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1,
      );
    };

    const pickHoveredSlot = (clientX: number, clientY: number): HoveredSlotInfo | null => {
      updateNdc(clientX, clientY);
      runtime.scratch.raycaster.setFromCamera(runtime.scratch.vec2A, camera);
      const hits = runtime.scratch.raycaster.intersectObject(world.bayHitMesh, false);
      if (hits.length === 0) return null;
      runtime.scratch.vec3B.copy(hits[0].point);
      world.vesselGroup.worldToLocal(runtime.scratch.vec3B);
      const col = Math.min(
        VESSEL_COL_COUNT - 1,
        Math.max(0, Math.floor(runtime.scratch.vec3B.x / COL_SPACING_M + VESSEL_COL_COUNT / 2)),
      );
      const bay = Math.min(
        VESSEL_BAY_COUNT - 1,
        Math.max(0, Math.floor(runtime.scratch.vec3B.z / BAY_SPACING_M + VESSEL_BAY_COUNT / 2)),
      );
      const reserved: { bay: number; col: number; tier: number }[] = [];
      for (const cs of craneStatesRef.current) {
        if (cs.activeJob) {
          reserved.push({
            bay: cs.activeJob.container.bay,
            col: cs.activeJob.container.col,
            tier: cs.activeJob.container.tier,
          });
        }
        for (const q of cs.queue) {
          reserved.push({ bay: q.container.bay, col: q.container.col, tier: q.container.tier });
        }
      }
      const open = findNextOpenSlot(containersRef.current, reserved, bay, col);
      if (!open) return null;
      return open;
    };

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
      lastPtrX = e.clientX;
      lastPtrY = e.clientY;
      movedPx = 0;
      canvasEl.setPointerCapture(e.pointerId);
    };

    let lastHoverRaycastMs = 0;
    const onPointerMove = (e: PointerEvent) => {
      if (isDragging) {
        const dx = e.clientX - lastPtrX;
        const dy = e.clientY - lastPtrY;
        movedPx += Math.hypot(dx, dy);
        lastPtrX = e.clientX;
        lastPtrY = e.clientY;

        if (!manualOrbitRef.current) {
          rayOffset.copy(currentCamPosRef.current).sub(orbitTargetRef.current);
          sphericalRef.current.setFromVector3(rayOffset);
          manualOrbitRef.current = true;
          if (tourStateRef.current.active) {
            tourStateRef.current = setGuidedTourActive(tourStateRef.current, false);
            setTourActive(false);
          }
        }
        sphericalRef.current.theta -= dx * 0.0058;
        sphericalRef.current.phi = Math.max(
          0.26,
          Math.min(1.44, sphericalRef.current.phi - dy * 0.0052),
        );
        return;
      }

      const _nowH = performance.now();
      if (_nowH - lastHoverRaycastMs < 45) return;
      lastHoverRaycastMs = _nowH;
      const slot = pickHoveredSlot(e.clientX, e.clientY);
      if (slot) {
        const lp = getSlotLocalPosition(slot.bay, slot.col, slot.tier);
        world.hoverHighlightMesh.position.set(lp.x, lp.y, lp.z);
        world.hoverHighlightMesh.visible = true;
        canvasEl.style.cursor = 'pointer';
        setHoveredSlot((prev) =>
          prev && prev.bay === slot.bay && prev.col === slot.col && prev.tier === slot.tier
            ? prev
            : slot,
        );
      } else {
        world.hoverHighlightMesh.visible = false;
        canvasEl.style.cursor = 'grab';
        setHoveredSlot((prev) => (prev === null ? null : null));
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      if (!isDragging) return;
      isDragging = false;
      try {
        canvasEl.releasePointerCapture(e.pointerId);
      } catch {
        // ignore if pointer already released
      }
      const clickDist = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
      if (movedPx < 8 && clickDist < 8) {
        const slot = pickHoveredSlot(e.clientX, e.clientY);
        if (slot) {
          onBayClickRef.current(slot.bay, slot.col);
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey || e.altKey)) return;
      e.preventDefault();
      if (!manualOrbitRef.current) {
        rayOffset.copy(currentCamPosRef.current).sub(orbitTargetRef.current);
        sphericalRef.current.setFromVector3(rayOffset);
        manualOrbitRef.current = true;
        if (tourStateRef.current.active) {
          tourStateRef.current = setGuidedTourActive(tourStateRef.current, false);
          setTourActive(false);
        }
      }
      sphericalRef.current.radius = Math.max(
        18,
        Math.min(92, sphericalRef.current.radius + e.deltaY * 0.032),
      );
    };

    canvasEl.addEventListener('pointerdown', onPointerDown);
    canvasEl.addEventListener('pointermove', onPointerMove, { passive: true });
    canvasEl.addEventListener('pointerup', onPointerUp);
    canvasEl.addEventListener('pointercancel', onPointerUp);
    canvasEl.addEventListener('wheel', onWheel, { passive: false });

    // Smoothly damped physical vessel dynamics variables (zero alloc!)
    let currentRollRad = 0;
    let currentPitchRad = 0;
    let currentHeaveY = 0;
    let currentBerthX = 0;
    let currentBerthZ = 0;
    let simTimeSec = 0;
    let stormBlend = seaStateRef.current === 'storm' ? 1 : 0;
    let lastPmremHourKey = timeOfDayRef.current.toFixed(2);
    let lastStormKey = stormBlend.toFixed(2);
    let lastSyncedPhase: PortActivityPhaseId = activityStateRef.current.activePhase;
    let lastSyncedTourStop = tourStateRef.current.stopIndex;
    let cachedBaseAtmo = initAtmo;

    runtime.start((dt, _elapsedSec, scratch) => {
      const clampedDt = Math.min(0.05, Math.max(0, dt));
      const effectiveDt = isPausedRef.current ? 0 : clampedDt;
      simTimeSec += effectiveDt;

      // 0. Step Wave 18 Living Port Activity Director (pure choreography engine!)
      activityStateRef.current = stepPortActivityDirector(activityStateRef.current, effectiveDt);
      if (activityStateRef.current.activePhase !== lastSyncedPhase) {
        lastSyncedPhase = activityStateRef.current.activePhase;
        setActivePhase(lastSyncedPhase);
        if (lastSyncedPhase === 'vessel-berth') {
          foley.triggerShipHorn();
        } else if (lastSyncedPhase === 'crane-hoist') {
          foley.triggerGantryHoistChime();
        }
      }
      const livingFrame = evaluatePortLivingChoreography(activityStateRef.current);

      // 0b. Step Wave 19C Guided Cinematic Camera Tour (zero alloc when active!)
      if (tourStateRef.current.active) {
        tourStateRef.current = stepGuidedTour(tourStateRef.current, effectiveDt);
        if (tourStateRef.current.stopIndex !== lastSyncedTourStop) {
          lastSyncedTourStop = tourStateRef.current.stopIndex;
          setTourStopIndex(lastSyncedTourStop);
        }
        const tourPose = evaluateGuidedTourCamera(tourStateRef.current);
        desiredCamPosRef.current.set(
          tourPose.position[0],
          tourPose.position[1],
          tourPose.position[2],
        );
        desiredTargetRef.current.set(
          tourPose.target[0],
          tourPose.target[1],
          tourPose.target[2],
        );
      }

      // 1. Atmosphere & Diurnal / Beaufort-8 Storm Update (PMREM only rebuilds when time-of-day moves!)
      const targetStorm = seaStateRef.current === 'storm' ? 1 : 0;
      stormBlend = dampValue(stormBlend, targetStorm, 4.5, clampedDt);

      const hourKey = timeOfDayRef.current.toFixed(2);
      const stormKey = stormBlend.toFixed(2);
      if (hourKey !== lastPmremHourKey) {
        lastPmremHourKey = hourKey;
        cachedBaseAtmo = pmrem.applyToScene(
          scene,
          runtime.renderer,
          timeOfDayRef.current,
          'vernal',
          lightRig,
        );
        runtime.invalidateShadows();
      }

      const activeAtmo = applyStormAtmosphereOverride(cachedBaseAtmo, stormBlend);
      if (hourKey !== lastEnvDirtyKeyRef.current || stormKey !== lastStormKey) {
        lastEnvDirtyKeyRef.current = hourKey;
        lastStormKey = stormKey;
        sunLight.intensity = activeAtmo.sunIntensity;
        hemiLight.intensity = activeAtmo.hemiIntensity;
        fog.color.set(activeAtmo.fogColorHex);
        fog.density = activeAtmo.fogDensity;
        scene.environmentIntensity = activeAtmo.envIntensity;
        runtime.renderer.toneMappingExposure = activeAtmo.exposure;
        world.skyMat.uniforms.uCloudCoverage.value = 0.5 + stormBlend * 0.44;
        world.nightEmissiveMats[0].emissiveIntensity =
          0.03 + activeAtmo.nightFactor * 0.92 + stormBlend * 0.22;
        world.nightEmissiveMats[1].emissiveIntensity =
          0.55 + activeAtmo.nightFactor * 1.45 + stormBlend * 0.55;
      }

      // 2. Articulated Harbour ASD Tugboats driving live Kelvin V-wakes in WaterFresnelGLSL
      // Tug 01 (Primary ASD Berth Tug) is driven directly by livingFrame.asdTug inside updateLivingPortActors!
      const asdTug = livingFrame.asdTug;
      TUG_WAKE_BUFFER[0][0] = asdTug.x;
      TUG_WAKE_BUFFER[0][1] = asdTug.z;
      TUG_WAKE_BUFFER[0][2] = asdTug.headingRad;
      TUG_WAKE_BUFFER[0][3] = world.tugboats[0].wakeStrength * asdTug.thrustPower;

      // Tug 02 patrols the outer harbor approach channel
      const outerTug = world.tugboats[1];
      const ang1 = simTimeSec * outerTug.angularSpeed + outerTug.phaseOffset;
      const tx1 = outerTug.centerX + Math.cos(ang1) * outerTug.baseRadiusX;
      const tz1 = outerTug.centerZ + Math.sin(ang1) * outerTug.baseRadiusZ;
      const vx1 = -Math.sin(ang1) * outerTug.baseRadiusX * outerTug.angularSpeed;
      const vz1 = Math.cos(ang1) * outerTug.baseRadiusZ * outerTug.angularSpeed;
      const heading1 = Math.atan2(vz1, vx1);
      outerTug.group.position.set(
        tx1,
        Math.sin(simTimeSec * 2.1 + 2.0) * (0.08 + stormBlend * 0.22),
        tz1,
      );
      outerTug.group.rotation.set(
        0,
        Math.atan2(-vx1, -vz1),
        Math.sin(simTimeSec * 1.8 + 1.0) * (0.03 + stormBlend * 0.08),
        'YXZ',
      );
      outerTug.radarBar.rotation.y = simTimeSec * 3.8;
      outerTug.bowFoamMesh.visible = false;
      TUG_WAKE_BUFFER[1][0] = tx1;
      TUG_WAKE_BUFFER[1][1] = tz1;
      TUG_WAKE_BUFFER[1][2] = heading1;
      TUG_WAKE_BUFFER[1][3] = outerTug.wakeStrength;

      // 3. Update All 4 Custom GLSL Shaders (Zero Alloc!)
      updateSkyUniforms(world.skyMat, activeAtmo, simTimeSec);
      updateWaterUniforms(world.waterMat, activeAtmo, simTimeSec, TUG_WAKE_BUFFER, stormBlend);
      updateTerrainSplatUniforms(world.estuaryHeadland.material, activeAtmo, 0.22);
      updateVolumetricFieldUniforms(world.xrayRig.buoyancyFieldMat, simTimeSec, {
        pulseRadius: 3.5 + Math.sin(simTimeSec * 2.2) * 1.4,
      });

      // 4. Physical 1:1 SOLAS Vessel Hydrostatics + Smooth Vessel Berthing Glide
      const wave = sampleOceanWaveMotion(simTimeSec, seaStateRef.current);
      const stab = stabilityRef.current;
      // 1:1 closed-form heel angle in radians drives vessel roll!
      const targetRollRad = -stab.heelAngleRad + wave.waveRollRad;
      const targetPitchRad = (stab.trimPitchDeg * Math.PI) / 180 + wave.wavePitchRad;
      const draftSinkY = -(stab.draftMeters - 10.4) * 0.34;
      const targetHeaveY = draftSinkY + wave.heaveY;

      const damp = dampFactor(4.6, Math.max(clampedDt, 0.016));
      currentRollRad += (targetRollRad - currentRollRad) * damp;
      currentPitchRad += (targetPitchRad - currentPitchRad) * damp;
      currentHeaveY += (targetHeaveY - currentHeaveY) * damp;
      currentBerthX += (livingFrame.vesselBerth.berthOffsetX - currentBerthX) * damp;
      currentBerthZ += (livingFrame.vesselBerth.berthOffsetZ - currentBerthZ) * damp;

      world.vesselGroup.rotation.z = currentRollRad;
      world.vesselGroup.rotation.x = currentPitchRad;
      world.vesselGroup.position.set(SHIP_CENTER_X + currentBerthX, currentHeaveY, currentBerthZ);
      world.radarBar.rotation.y += effectiveDt * 2.4;

      // 5. Step Articulated Lattice STS Cranes (STS-01 & STS-02 user-driven + Living Port Choreography)
      const cs = craneStatesRef.current;
      for (let i = 0; i < 2; i++) {
        const res = stepCraneState(cs[i], effectiveDt);
        cs[i] = res.nextState;
        if (i === 1 || cs[0].phase !== 'IDLE' || cs[0].activeJob !== null || cs[0].queue.length > 0) {
          syncCraneRigMeshes(world.cranes[i], cs[i], world);
        }
        if (res.placedContainer) {
          onCranePlacedRef.current(res.placedContainer);
        }
      }

      const crane0ManualBusy =
        cs[0].phase !== 'IDLE' || cs[0].activeJob !== null || cs[0].queue.length > 0;
      updateLivingPortActors(
        livingRig,
        world,
        livingFrame,
        crane0ManualBusy,
        effectiveDt,
        stormBlend,
      );

      // STS-03 smooth autonomous quay-to-stern patrol cycle (keeps all 3 lattice cranes visibly alive!)
      const crane2 = world.cranes[2];
      const c2Cycle = Math.sin(simTimeSec * 0.55);
      crane2.trolleyGroup.position.x = -5.2 + c2Cycle * 5.8;
      crane2.spreaderPivot.rotation.z = -Math.cos(simTimeSec * 0.55) * 0.025;
      const c2Drop = 4.2 + (0.5 + 0.5 * Math.cos(simTimeSec * 0.9)) * 3.4;
      crane2.spreaderBody.position.y = -c2Drop;
      const c2CableLen = Math.max(0.5, c2Drop - SPREADER_HEIGHT_M * 0.45);
      for (let i = 0; i < crane2.cableMeshes.length; i++) {
        crane2.cableMeshes[i].scale.y = c2CableLen;
        crane2.cableMeshes[i].position.y = -c2CableLen * 0.5;
      }

      // Emit throttled crane HUD snapshot only on state change
      const hudSig = `${cs[0].phase}|${cs[1].phase}|${cs[0].queue.length + cs[1].queue.length}|${cs[0].completedLifts + cs[1].completedLifts}`;
      if (hudSig !== lastHudSignatureRef.current) {
        lastHudSignatureRef.current = hudSig;
        onCraneHudChangeRef.current?.({
          crane0Phase: cs[0].phase,
          crane1Phase: cs[1].phase,
          activeQueued:
            (cs[0].activeJob ? 1 : 0) +
            (cs[1].activeJob ? 1 : 0) +
            cs[0].queue.length +
            cs[1].queue.length,
          completedLifts: cs[0].completedLifts + cs[1].completedLifts,
        });
      }

      // 6. Smooth Exponential Camera Damping
      if (manualOrbitRef.current) {
        scratch.vec3A.setFromSpherical(sphericalRef.current).add(orbitTargetRef.current);
        dampVector3(currentCamPosRef.current, scratch.vec3A, 8.0, Math.max(clampedDt, 0.016));
      } else {
        dampVector3(currentCamPosRef.current, desiredCamPosRef.current, 4.6, Math.max(clampedDt, 0.016));
        dampVector3(orbitTargetRef.current, desiredTargetRef.current, 4.6, Math.max(clampedDt, 0.016));
      }
      camera.position.copy(currentCamPosRef.current);
      camera.lookAt(orbitTargetRef.current);
    });

    return () => {
      canvasEl.removeEventListener('pointerdown', onPointerDown);
      canvasEl.removeEventListener('pointermove', onPointerMove);
      canvasEl.removeEventListener('pointerup', onPointerUp);
      canvasEl.removeEventListener('pointercancel', onPointerUp);
      canvasEl.removeEventListener('wheel', onWheel);
      foley.dispose();
      foleyRef.current = null;
      livingRigRef.current = null;
      worldRef.current = null;
      runtimeRef.current = null;
      runtime.dispose();
    };
  }, []);

  const activePhaseMeta = getPortActivityPhaseMeta(activePhase);
  const activeTourStop = GUIDED_TOUR_STOPS[tourStopIndex] ?? GUIDED_TOUR_STOPS[0];

  const renderPhaseIcon = (phaseId: PortActivityPhaseId) => {
    if (phaseId === 'vessel-berth') return <ShipIcon className="h-3.5 w-3.5 shrink-0" />;
    if (phaseId === 'crane-hoist') return <ContainerIcon className="h-3.5 w-3.5 shrink-0" />;
    if (phaseId === 'agv-dispatch') return <TruckIcon className="h-3.5 w-3.5 shrink-0" />;
    return <ActivityIcon className="h-3.5 w-3.5 shrink-0" />;
  };

  const verdictTone =
    stability.verdict === 'CRITICAL'
      ? 'border-rose-400/70 bg-rose-950/85 text-rose-100'
      : stability.verdict === 'ADVISORY'
        ? 'border-amber-400/70 bg-amber-950/85 text-amber-100'
        : 'border-emerald-400/60 bg-emerald-950/80 text-emerald-100';

  return (
    <div
      className="relative h-full w-full overflow-hidden bg-[#0b1628]"
      data-testid="maritime-port-3d-stage"
    >
      {/* Full-bleed WebGL Mount Container */}
      <div
        ref={mountRef}
        className="h-full w-full"
        aria-label="Cai Mep Deep-Water Container Port and 14,000-TEU Vessel 3D Hydrostatics Twin"
      />

      {/* High-Contrast (>= 7:1) Top-Left Telemetry Strip (zero WebGL readback!) */}
      <div className="pointer-events-none absolute top-2 left-2 z-10 flex flex-wrap items-center gap-1.5 sm:top-3 sm:left-3 sm:gap-2">
        <div
          className="flex items-center gap-1.5 rounded-lg border border-slate-300/25 px-2 py-1 shadow-lg sm:gap-2 sm:px-3 sm:py-1.5"
          style={{ backgroundColor: 'rgba(11, 22, 40, 0.90)' }}
        >
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              isPaused ? 'bg-amber-400' : 'bg-emerald-400'
            }`}
          />
          <span className="font-mono-tech text-[10px] font-bold tracking-wide text-slate-50 sm:text-[11px]">
            VNCMT · CM-04
            <span className="hidden sm:inline"> · MV MERIDIAN VANGUARD (14,000 TEU)</span>
          </span>
        </div>

        <div
          data-testid="hud-solas-badge"
          className={`font-mono-tech rounded-lg border px-2 py-1 text-[10px] font-bold shadow-lg sm:px-2.5 sm:py-1.5 sm:text-[11px] ${verdictTone}`}
        >
          GM {stability.gmMeters.toFixed(2)}m · HEEL {stability.heelAngleDeg >= 0 ? '+' : ''}
          {stability.heelAngleDeg.toFixed(1)}°
          <span className="hidden sm:inline"> · DRAFT {stability.draftMeters.toFixed(1)}m</span>
        </div>

        {xrayMode && (
          <div
            className="font-mono-tech rounded-lg border border-sky-400/50 px-2.5 py-1.5 text-[11px] font-bold text-sky-100 shadow-lg"
            style={{ backgroundColor: 'rgba(11, 22, 40, 0.92)' }}
          >
            X-RAY HYDROSTATICS · KM {stability.kmMeters.toFixed(2)}m · KG {stability.cgY.toFixed(2)}m · GZ{' '}
            {stability.gzRightingArmM.toFixed(2)}m
          </div>
        )}
      </div>

      {/* Compact Top-Right Live Port Operations / Guided Tour Readout Pill (Desktop/Tablet) */}
      <div
        data-testid="port-living-status-pill"
        className="pointer-events-none absolute top-3 right-3 z-10 hidden max-w-[380px] items-center gap-2 rounded-lg border border-sky-400/35 px-3 py-1.5 shadow-lg xl:flex"
        style={{ backgroundColor: 'rgba(11, 22, 40, 0.88)' }}
      >
        <span
          className="h-2 w-2 shrink-0 rounded-full"
          style={{
            backgroundColor: tourActive ? '#F59E0B' : activePhaseMeta.accentHex,
          }}
        />
        <div className="min-w-0 leading-tight">
          <div className="truncate font-mono-tech text-[10px] font-extrabold uppercase tracking-wider text-sky-300">
            {tourActive
              ? `TOUR 0${activeTourStop.stopNumber}/04 · ${lang === 'vi' ? activeTourStop.labelVi : activeTourStop.labelEn}`
              : `0${activePhaseMeta.stepNumber} · ${lang === 'vi' ? activePhaseMeta.labelVi : activePhaseMeta.labelEn}`}
          </div>
          <div className="truncate text-[10px] text-slate-200">
            {tourActive
              ? lang === 'vi'
                ? activeTourStop.captionVi
                : activeTourStop.captionEn
              : lang === 'vi'
                ? activePhaseMeta.statusVi
                : activePhaseMeta.statusEn}
          </div>
        </div>
      </div>

      {/* Hover-Only Precision Bay Callout Pin (Cleared cleanly above Living Operations Bar!) */}
      {hoveredSlot && (
        <div
          className="pointer-events-none absolute bottom-16 left-3 z-10 rounded-lg border border-sky-400/55 px-3 py-1.5 font-mono-tech text-[11px] font-bold text-sky-50 shadow-lg"
          style={{ backgroundColor: 'rgba(11, 22, 40, 0.92)' }}
        >
          {BAY_CODES[hoveredSlot.bay]} · {COL_CODES[hoveredSlot.col]} ·{' '}
          {TIER_CODES[hoveredSlot.tier]} —{' '}
          {lang === 'vi'
            ? `Bấm để cẩu STS xếp ${selectedKind.toUpperCase()}`
            : `Click to Dispatch STS Crane (${selectedKind.toUpperCase()})`}
        </div>
      )}

      {/* Wave 18 Compact Port Living Operations Bar (4 Interactive Choreography Phases + Auto-Cycle) */}
      <div className="pointer-events-none absolute inset-x-2 bottom-2 z-20 flex justify-center sm:inset-x-3 sm:bottom-3">
        <div
          role="toolbar"
          aria-label={lang === 'vi' ? 'Điều phối hoạt động cảng trực tiếp' : 'Port Living Operations Director'}
          data-testid="port-living-operations-bar"
          className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1 rounded-xl border border-slate-300/25 px-1.5 py-1 shadow-xl sm:gap-1.5 sm:px-2 sm:py-1.5"
          style={{ backgroundColor: 'rgba(11, 22, 40, 0.90)' }}
        >
          {PORT_ACTIVITY_PHASES.map((phase) => {
            const isActive = activePhase === phase.id;
            const label = lang === 'vi' ? phase.labelVi : phase.labelEn;
            return (
              <button
                key={phase.id}
                type="button"
                aria-pressed={isActive}
                data-testid={`living-phase-${phase.id}`}
                onClick={() => handleSelectLivingPhase(phase.id)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 font-mono-tech text-[10px] font-bold transition-colors sm:px-2.5 sm:py-1 sm:text-[11px] ${
                  isActive
                    ? 'border-sky-300 bg-sky-400 text-slate-950 shadow-sm'
                    : 'border-slate-700/90 bg-slate-900/90 text-slate-100 hover:border-sky-400/70 hover:text-white'
                }`}
              >
                <span
                  className={`hidden font-mono-tech text-[9px] font-extrabold sm:inline ${
                    isActive ? 'text-slate-900' : 'text-sky-400'
                  }`}
                >
                  0{phase.stepNumber}
                </span>
                {renderPhaseIcon(phase.id)}
                <span className="whitespace-nowrap">{label}</span>
              </button>
            );
          })}

          <div className="mx-0.5 hidden h-4 w-px bg-slate-600/70 sm:block" aria-hidden="true" />

          <button
            type="button"
            aria-pressed={autoCycle}
            data-testid="living-auto-cycle-toggle"
            onClick={handleToggleAutoCycle}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 font-mono-tech text-[10px] font-bold transition-colors sm:px-2.5 sm:py-1 sm:text-[11px] ${
              autoCycle
                ? 'border-emerald-400/70 bg-emerald-950/90 text-emerald-200 hover:border-emerald-300'
                : 'border-slate-700/90 bg-slate-900/90 text-slate-300 hover:border-slate-500 hover:text-white'
            }`}
          >
            <span
              className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                autoCycle ? 'bg-emerald-400' : 'bg-slate-500'
              }`}
            />
            <RefreshIcon className="h-3 w-3 shrink-0" />
            <span className="whitespace-nowrap">
              {lang === 'vi' ? 'Tự động' : 'Auto-Cycle'}
            </span>
          </button>

          <button
            type="button"
            aria-pressed={tourActive}
            data-testid="guided-tour-toggle"
            onClick={handleToggleTour}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 font-mono-tech text-[10px] font-bold transition-colors sm:px-2.5 sm:py-1 sm:text-[11px] ${
              tourActive
                ? 'border-amber-300 bg-amber-400 text-slate-950 shadow-sm'
                : 'border-slate-700/90 bg-slate-900/90 text-slate-200 hover:border-amber-400/70 hover:text-white'
            }`}
          >
            <VideoCameraIcon className="h-3 w-3 shrink-0" />
            <span className="whitespace-nowrap">
              {lang === 'vi'
                ? tourActive
                  ? 'Tham quan: BẬT'
                  : 'Tham quan'
                : tourActive
                  ? 'Tour: ON'
                  : 'Tour'}
            </span>
          </button>

          <button
            type="button"
            aria-pressed={soundEnabled}
            data-testid="harbor-audio-toggle"
            onClick={handleToggleSound}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 font-mono-tech text-[10px] font-bold transition-colors sm:px-2.5 sm:py-1 sm:text-[11px] ${
              soundEnabled
                ? 'border-cyan-300 bg-cyan-950/90 text-cyan-200 hover:border-cyan-200'
                : 'border-slate-700/90 bg-slate-900/90 text-slate-300 hover:border-cyan-400/70 hover:text-white'
            }`}
          >
            {soundEnabled ? (
              <VolumeOnIcon className="h-3 w-3 shrink-0" />
            ) : (
              <VolumeOffIcon className="h-3 w-3 shrink-0" />
            )}
            <span className="whitespace-nowrap">
              {lang === 'vi'
                ? soundEnabled
                  ? 'Âm thanh: BẬT'
                  : 'Âm thanh: TẮT'
                : soundEnabled
                  ? 'Sound: ON'
                  : 'Sound: OFF'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}

export default MaritimePort3DStage;
