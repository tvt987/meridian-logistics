import * as THREE from 'three';
import { createHazardStripeTexture, DisposableRegistry } from '../graphics';
import {
  CONTAINER_HEIGHT_M,
  CONTAINER_LENGTH_M,
  CONTAINER_WIDTH_M,
  CRANE_BOOM_Y,
  QUAY_DECK_Y,
  QUAY_EDGE_X,
  SPREADER_HEIGHT_M,
} from './maritimePort3dEngine';
import type { BuiltPortWorld } from './portSceneBuilder';
import {
  AGV_LANE_PRIMARY_X,
  AGV_LANE_YARD_X,
  OCR_PORTAL_X,
  OCR_PORTAL_Z,
  type PortLivingChoreographyFrame,
} from './portActivityDirector';

export interface LivingOcrPortalRig {
  readonly root: THREE.Group;
  readonly laserCurtainMat: THREE.MeshBasicMaterial;
  readonly sweepBarMesh: THREE.Mesh;
  readonly sweepBarMat: THREE.MeshBasicMaterial;
  readonly weighbridgeLedMat: THREE.MeshStandardMaterial;
  readonly gateSignalMat: THREE.MeshStandardMaterial;
  readonly signboardMat: THREE.MeshStandardMaterial;
  readonly beaconMat: THREE.MeshStandardMaterial;
  readonly berthLaserMat: THREE.MeshBasicMaterial;
  readonly radarPodMeshes: THREE.Mesh[];
}

export interface LivingStraddleAgvRig {
  readonly root: THREE.Group;
  readonly wheelsInst: THREE.InstancedMesh;
  readonly wheelOffsets: readonly [number, number, number][];
  readonly spreaderGroup: THREE.Group;
  readonly hoistCablesMesh: THREE.Mesh;
  readonly cargoContainer: THREE.Group;
  readonly lightbarMat: THREE.MeshStandardMaterial;
  readonly beaconMat: THREE.MeshStandardMaterial;
}

export interface LivingDroneRig {
  readonly root: THREE.Group;
  readonly rotors: THREE.Group[];
  readonly lidarBeamMesh: THREE.Mesh;
  readonly lidarBeamMat: THREE.MeshBasicMaterial;
  readonly lidarScanRing: THREE.Mesh;
  readonly lidarScanRingMat: THREE.MeshBasicMaterial;
  readonly lidarSweepBar: THREE.Mesh;
  readonly lidarSweepBarMat: THREE.MeshBasicMaterial;
}

export interface LivingPortActorsRig {
  readonly root: THREE.Group;
  readonly ocrPortal: LivingOcrPortalRig;
  readonly heroHoistContainer: THREE.Group;
  readonly heroHoistGlowMat: THREE.MeshStandardMaterial;
  readonly straddles: readonly [LivingStraddleAgvRig, LivingStraddleAgvRig];
  readonly agvLaneGuideMat: THREE.MeshStandardMaterial;
  readonly drone: LivingDroneRig;
}

interface StrutEntry {
  p1: [number, number, number];
  p2: [number, number, number];
  thicknessX: number;
  thicknessZ: number;
}

// Pre-allocated scratch helpers (zero per-frame allocations!)
const SCRATCH_MAT4 = new THREE.Matrix4();
const SCRATCH_POS = new THREE.Vector3();
const SCRATCH_QUAT = new THREE.Quaternion();
const SCRATCH_SCALE = new THREE.Vector3();
const SCRATCH_UP = new THREE.Vector3(0, 1, 0);
const SCRATCH_DIR = new THREE.Vector3();
const SCRATCH_EULER = new THREE.Euler();
const SCRATCH_COLOR = new THREE.Color();
const GATE_SCAN_COLOR = new THREE.Color('#22D3EE');
const GATE_CLEAR_COLOR = new THREE.Color('#10B981');

function buildInstancedStruts(
  entries: readonly StrutEntry[],
  unitBoxGeom: THREE.BoxGeometry,
  material: THREE.Material,
  castShadow: boolean,
): THREE.InstancedMesh {
  const inst = new THREE.InstancedMesh(unitBoxGeom, material, Math.max(1, entries.length));
  inst.castShadow = castShadow;
  inst.receiveShadow = true;

  const p1 = new THREE.Vector3();
  const p2 = new THREE.Vector3();
  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    p1.set(e.p1[0], e.p1[1], e.p1[2]);
    p2.set(e.p2[0], e.p2[1], e.p2[2]);
    SCRATCH_DIR.subVectors(p2, p1);
    const len = Math.max(0.04, SCRATCH_DIR.length());
    SCRATCH_POS.copy(p1).add(p2).multiplyScalar(0.5);
    SCRATCH_DIR.divideScalar(len);
    SCRATCH_QUAT.setFromUnitVectors(SCRATCH_UP, SCRATCH_DIR);
    SCRATCH_SCALE.set(e.thicknessX, len, e.thicknessZ);
    SCRATCH_MAT4.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE);
    inst.setMatrixAt(i, SCRATCH_MAT4);
  }
  inst.instanceMatrix.needsUpdate = true;
  return inst;
}

function createOcrSignboardTexture(registry: DisposableRegistry): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#061526';
    ctx.fillRect(0, 0, 512, 160);

    // Subtle precision telemetry grid
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.2)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= 512; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 160);
      ctx.stroke();
    }
    for (let y = 0; y <= 160; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
    }

    // Top cyan accent banner
    ctx.fillStyle = '#0EA5E9';
    ctx.fillRect(12, 12, 488, 32);
    ctx.fillStyle = '#041220';
    ctx.font = 'bold 19px monospace';
    ctx.fillText('VNCMT OCR-04  |  CUSTOMS & WEIGHBRIDGE', 24, 34);

    // Middle ISO 6346 container OCR readout
    ctx.fillStyle = '#E0F2FE';
    ctx.font = 'bold 26px monospace';
    ctx.fillText('ISO: MRDU-401884  40HC', 24, 86);

    // Verified VGM green pill
    ctx.fillStyle = '#10B981';
    ctx.fillRect(368, 60, 128, 34);
    ctx.fillStyle = '#041220';
    ctx.font = 'bold 18px monospace';
    ctx.fillText('VGM CLEAR', 382, 83);

    // Bottom load-cell weighbridge bar + barcode ticks
    ctx.fillStyle = '#22D3EE';
    ctx.font = 'bold 16px monospace';
    ctx.fillText('AXLE SCALE: 28.4T  |  OPTICAL LASER LOCK', 24, 132);
    for (let i = 0; i < 14; i++) {
      ctx.fillStyle = i % 3 === 0 ? '#10B981' : '#38BDF8';
      ctx.fillRect(396 + i * 7, 114, 4, 24);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  registry.track(tex);
  return tex;
}

/**
 * Builds the Automated Optical-OCR Customs & Weighbridge Portal straddling the primary
 * container apron corridor (`x = -10.8, z = -17.2`) with twin architectural steel columns,
 * yellow/black hazard collision bumpers, dual-sided digital OCR matrix signboards, embedded
 * weighbridge load-cell deck, flashing cyan laser scan curtains, animated horizontal sweep bar,
 * and dockside berth-alignment rangefinder lasers!
 */
function buildOpticalOcrCustomsPortal(
  unitBoxGeom: THREE.BoxGeometry,
  hazardTex: THREE.Texture,
  registry: DisposableRegistry,
): LivingOcrPortalRig {
  const root = new THREE.Group();
  root.name = 'CAI_MEP_OPTICAL_OCR_CUSTOMS_PORTAL';
  root.position.set(OCR_PORTAL_X, QUAY_DECK_Y, OCR_PORTAL_Z);

  const whiteArchMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#F1F5F9',
      roughness: 0.34,
      metalness: 0.24,
    }),
  );
  const darkSteelMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#1E293B',
      roughness: 0.38,
      metalness: 0.72,
    }),
  );
  const navyTrimMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#0F2942',
      roughness: 0.42,
      metalness: 0.36,
    }),
  );
  const hazardMat = registry.track(
    new THREE.MeshStandardMaterial({
      map: hazardTex,
      roughness: 0.46,
      metalness: 0.2,
    }),
  );
  const signboardTex = createOcrSignboardTexture(registry);
  const signboardMat = registry.track(
    new THREE.MeshStandardMaterial({
      map: signboardTex,
      emissiveMap: signboardTex,
      emissive: '#38BDF8',
      emissiveIntensity: 0.92,
      roughness: 0.22,
    }),
  );
  const weighbridgeLedMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#22D3EE',
      emissive: '#06B6D4',
      emissiveIntensity: 0.9,
      roughness: 0.2,
    }),
  );
  const gateSignalMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#22D3EE',
      emissive: '#22D3EE',
      emissiveIntensity: 1.25,
      roughness: 0.18,
    }),
  );
  const beaconMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#F59E0B',
      emissive: '#F59E0B',
      emissiveIntensity: 1.15,
      roughness: 0.2,
    }),
  );

  // Portal geometry clearances: inner span x = -2.52..+2.52 (5.04m wide), inner ceiling y = 6.55m!
  // Autonomous straddle carriers (width 2.92m, height 5.35m) glide smoothly right underneath!
  const colX = 2.92;
  const deckH = 6.65;
  const whiteStruts: StrutEntry[] = [];
  const steelStruts: StrutEntry[] = [];
  const hazardStruts: StrutEntry[] = [];

  for (const side of [-1, 1] as const) {
    const cx = side * colX;
    // Lower hazard collision bumper jacket (0.15m..1.65m)
    hazardStruts.push({
      p1: [cx, 0.12, 0],
      p2: [cx, 1.65, 0],
      thicknessX: 0.92,
      thicknessZ: 1.78,
    });
    // Main white architectural portal tower column
    whiteStruts.push({
      p1: [cx, 1.65, 0],
      p2: [cx, deckH + 1.32, 0],
      thicknessX: 0.78,
      thicknessZ: 1.56,
    });
    // Steel reinforcement ribs & interior optical camera housings
    steelStruts.push(
      { p1: [cx, 0.02, 0], p2: [cx, 0.2, 0], thicknessX: 1.12, thicknessZ: 2.04 },
      { p1: [cx - side * 0.44, 1.85, 0], p2: [cx - side * 0.44, 5.45, 0], thicknessX: 0.18, thicknessZ: 0.84 },
      // Angled structural knee gussets bracing overhead bridge
      { p1: [cx - side * 0.28, 5.35, -0.58], p2: [cx - side * 1.15, deckH + 0.08, -0.58], thicknessX: 0.18, thicknessZ: 0.18 },
      { p1: [cx - side * 0.28, 5.35, 0.58], p2: [cx - side * 1.15, deckH + 0.08, 0.58], thicknessX: 0.18, thicknessZ: 0.18 },
      // Side optical-OCR flood camera arms projecting slightly inward
      { p1: [cx - side * 0.42, 3.6, -0.92], p2: [cx - side * 0.62, 3.6, -0.92], thicknessX: 0.34, thicknessZ: 0.26 },
      { p1: [cx - side * 0.42, 3.6, 0.92], p2: [cx - side * 0.62, 3.6, 0.92], thicknessX: 0.34, thicknessZ: 0.26 },
    );
  }

  // Overhead Cantilevered Optical-OCR & X-Ray Gantry Bridge (span 7.35m, y = 6.65..7.95m)
  whiteStruts.push(
    { p1: [-3.68, deckH + 0.64, 0], p2: [3.68, deckH + 0.64, 0], thicknessX: 1.32, thicknessZ: 2.38 },
  );
  steelStruts.push(
    // Dark steel top cornice & under-soffit optical sensor rail
    { p1: [-3.78, deckH + 1.32, 0], p2: [3.78, deckH + 1.32, 0], thicknessX: 0.18, thicknessZ: 2.54 },
    { p1: [-3.55, deckH - 0.06, 0], p2: [3.55, deckH - 0.06, 0], thicknessX: 0.18, thicknessZ: 2.1 },
    // Roof telemetry mast & dual LiDAR scanner pedestals
    { p1: [-1.5, deckH + 1.38, 0], p2: [-1.5, deckH + 2.08, 0], thicknessX: 0.24, thicknessZ: 0.24 },
    { p1: [1.5, deckH + 1.38, 0], p2: [1.5, deckH + 2.08, 0], thicknessX: 0.24, thicknessZ: 0.24 },
    { p1: [0, deckH + 1.38, 0], p2: [0, deckH + 2.65, 0], thicknessX: 0.14, thicknessZ: 0.14 },
  );

  root.add(buildInstancedStruts(whiteStruts, unitBoxGeom, whiteArchMat, true));
  root.add(buildInstancedStruts(steelStruts, unitBoxGeom, darkSteelMat, false));
  root.add(buildInstancedStruts(hazardStruts, unitBoxGeom, hazardMat, false));

  // Dual-sided illuminated VNCMT OCR-04 Digital Matrix Signboards (facing -Z hero camera & +Z berth!)
  // Plus crisp waterside +X glowing OCR telemetry banner so 3/4 harbor cameras read vivid cyan OCR signage!
  const signGeom = registry.track(new THREE.PlaneGeometry(5.1, 1.08));
  const signBackMesh = new THREE.Mesh(signGeom, signboardMat);
  signBackMesh.position.set(0, deckH + 0.66, -1.22);
  signBackMesh.rotation.y = Math.PI;
  root.add(signBackMesh);

  const signFrontMesh = new THREE.Mesh(signGeom, signboardMat);
  signFrontMesh.position.set(0, deckH + 0.66, 1.22);
  root.add(signFrontMesh);

  const sideSignMesh = new THREE.Mesh(
    registry.track(new THREE.PlaneGeometry(2.15, 1.02)),
    signboardMat,
  );
  sideSignMesh.position.set(3.71, deckH + 0.66, 0);
  sideSignMesh.rotation.y = Math.PI / 2;
  root.add(sideSignMesh);

  // Dual Overhead Gate Status LED Bars + Waterside LED Fascia Strip (Cyan scanning -> Emerald VGM Verified!)
  const signalBarGeom = registry.track(new THREE.BoxGeometry(5.3, 0.18, 0.16));
  for (const sz of [-1.24, 1.24]) {
    const bar = new THREE.Mesh(signalBarGeom, gateSignalMat);
    bar.position.set(0, deckH + 0.04, sz);
    root.add(bar);
  }
  const sideSignalBar = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(0.16, 0.18, 2.42)),
    gateSignalMat,
  );
  sideSignalBar.position.set(3.71, deckH + 0.04, 0);
  root.add(sideSignalBar);

  // Roof optical LiDAR turret pods (rotating) + twin amber warning strobes
  const radarPodMeshes: THREE.Mesh[] = [];
  const podGeom = registry.track(new THREE.CylinderGeometry(0.26, 0.30, 0.34, 10));
  for (const px of [-1.5, 1.5]) {
    const pod = new THREE.Mesh(podGeom, navyTrimMat);
    pod.position.set(px, deckH + 2.24, 0);
    root.add(pod);
    radarPodMeshes.push(pod);

    const strobe = new THREE.Mesh(
      registry.track(new THREE.CylinderGeometry(0.13, 0.15, 0.22, 8)),
      beaconMat,
    );
    strobe.position.set(px * 1.95, deckH + 1.54, 0);
    root.add(strobe);
  }

  // Embedded Weighbridge Load-Cell Deck Plate flush on quay concrete + glowing cyan sensor rails
  const weighPlate = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(4.2, 0.05, 6.6)),
    navyTrimMat,
  );
  weighPlate.position.set(0, 0.03, 0);
  weighPlate.receiveShadow = true;
  root.add(weighPlate);

  const ledRailEntries: StrutEntry[] = [
    { p1: [-2.18, 0.06, -3.2], p2: [-2.18, 0.06, 3.2], thicknessX: 0.14, thicknessZ: 0.08 },
    { p1: [2.18, 0.06, -3.2], p2: [2.18, 0.06, 3.2], thicknessX: 0.14, thicknessZ: 0.08 },
    { p1: [-2.18, 0.06, -3.2], p2: [2.18, 0.06, -3.2], thicknessX: 0.12, thicknessZ: 0.08 },
    { p1: [-2.18, 0.06, 3.2], p2: [2.18, 0.06, 3.2], thicknessX: 0.12, thicknessZ: 0.08 },
  ];
  root.add(buildInstancedStruts(ledRailEntries, unitBoxGeom, weighbridgeLedMat, false));

  // Flashing Vivid Electric-Cyan Optical-OCR Laser Scan Curtains (NormalBlending keeps rich cyan crisp in daylight!)
  const laserCurtainMat = registry.track(
    new THREE.MeshBasicMaterial({
      color: '#00E5FF',
      transparent: true,
      opacity: 0.44,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const curtainGeom = registry.track(new THREE.PlaneGeometry(5.05, 6.25));
  for (const cz of [-0.62, 0.62]) {
    const curtain = new THREE.Mesh(curtainGeom, laserCurtainMat);
    curtain.position.set(0, 3.25, cz);
    root.add(curtain);
  }
  // Angled side-wall laser scan sheets + 8 crisp vertical optical laser beam rays (batched in 1 InstancedMesh!)
  const sideFanGeom = registry.track(new THREE.PlaneGeometry(2.6, 5.5));
  for (const side of [-1, 1] as const) {
    const fan = new THREE.Mesh(sideFanGeom, laserCurtainMat);
    fan.position.set(side * 1.48, 3.15, 0);
    fan.rotation.y = side * (Math.PI * 0.34);
    root.add(fan);
  }

  const laserRayMat = registry.track(
    new THREE.MeshBasicMaterial({
      color: '#67E8F9',
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    }),
  );
  const laserRays: StrutEntry[] = [];
  for (const rx of [-2.1, -1.26, -0.42, 0.42, 1.26, 2.1]) {
    laserRays.push({
      p1: [rx, 0.08, -0.64],
      p2: [rx, 6.45, -0.64],
      thicknessX: 0.055,
      thicknessZ: 0.055,
    });
  }
  // Converging diagonal optical side-camera laser emitter lines
  laserRays.push(
    { p1: [-2.42, 3.6, -0.88], p2: [0, 1.85, -0.64], thicknessX: 0.05, thicknessZ: 0.05 },
    { p1: [2.42, 3.6, -0.88], p2: [0, 1.85, -0.64], thicknessX: 0.05, thicknessZ: 0.05 },
  );
  root.add(buildInstancedStruts(laserRays, unitBoxGeom, laserRayMat, false));

  // Animated Bright Horizontal Optical-OCR Laser Sweep Bar scanning up & down across containers!
  const sweepBarMat = registry.track(
    new THREE.MeshBasicMaterial({
      color: '#A5F3FC',
      transparent: true,
      opacity: 0.96,
      depthWrite: false,
    }),
  );
  const sweepBarMesh = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(5.04, 0.16, 0.22)),
    sweepBarMat,
  );
  sweepBarMesh.position.set(0, 2.8, -0.62);
  root.add(sweepBarMesh);

  // Low-Profile Dockside Berth-Alignment Laser Rangefinder Beams at Quay Coping Edge
  const berthLaserMat = registry.track(
    new THREE.MeshBasicMaterial({
      color: '#38BDF8',
      transparent: true,
      opacity: 0.45,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const copingLocalX = QUAY_EDGE_X - 0.55 - OCR_PORTAL_X; // sits cleanly at quay coping x = -5.75
  const laserGeom = registry.track(new THREE.CylinderGeometry(0.038, 0.065, 5.4, 8, 1, true));
  laserGeom.rotateZ(Math.PI / 2);
  for (const lz of [2.4, 6.2]) {
    const pedestal = new THREE.Mesh(
      registry.track(new THREE.BoxGeometry(0.42, 1.35, 0.42)),
      darkSteelMat,
    );
    pedestal.position.set(copingLocalX, 0.68, lz);
    root.add(pedestal);

    const beam = new THREE.Mesh(laserGeom, berthLaserMat);
    beam.position.set(copingLocalX + 2.8, 1.28, lz);
    root.add(beam);
  }

  return {
    root,
    laserCurtainMat,
    sweepBarMesh,
    sweepBarMat,
    weighbridgeLedMat,
    gateSignalMat,
    signboardMat,
    beaconMat,
    berthLaserMat,
    radarPodMeshes,
  };
}

/**
 * Builds the glowing Meridian Express 40FT TEU Container hoisted live by STS-01
 * during Phase 2 (`Crane Hoist`) and mirrored on AGV-01 after handoff.
 */
function buildGlowingHeroTeuContainer(
  registry: DisposableRegistry,
  accentHex: string,
  bodyHex: string,
  withGlowBeacons: boolean,
): { group: THREE.Group; glowMat: THREE.MeshStandardMaterial } {
  const group = new THREE.Group();

  const bodyMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: bodyHex,
      roughness: 0.42,
      metalness: 0.34,
    }),
  );
  const stripeMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#F8FAFC',
      roughness: 0.34,
      metalness: 0.16,
    }),
  );
  const glowMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: accentHex,
      emissive: accentHex,
      emissiveIntensity: withGlowBeacons ? 1.1 : 0.4,
      roughness: 0.2,
    }),
  );

  const mainBox = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(CONTAINER_WIDTH_M, CONTAINER_HEIGHT_M, CONTAINER_LENGTH_M)),
    bodyMat,
  );
  mainBox.castShadow = true;
  mainBox.receiveShadow = true;
  group.add(mainBox);

  // Crisp side livery band
  const band = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(CONTAINER_WIDTH_M + 0.04, 0.28, CONTAINER_LENGTH_M * 0.78)),
    stripeMat,
  );
  band.position.y = 0.08;
  group.add(band);

  if (withGlowBeacons) {
    // Glowing top twist-lock corner telemetry rails so hoisted TEU gleams clearly mid-air!
    const topBarGeom = registry.track(new THREE.BoxGeometry(CONTAINER_WIDTH_M + 0.08, 0.12, 0.24));
    for (const tz of [-CONTAINER_LENGTH_M * 0.44, CONTAINER_LENGTH_M * 0.44]) {
      const bar = new THREE.Mesh(topBarGeom, glowMat);
      bar.position.set(0, CONTAINER_HEIGHT_M * 0.5 + 0.02, tz);
      group.add(bar);
    }
    const sideAccent = new THREE.Mesh(
      registry.track(new THREE.BoxGeometry(CONTAINER_WIDTH_M + 0.06, 0.12, CONTAINER_LENGTH_M * 0.86)),
      glowMat,
    );
    sideAccent.position.y = -0.32;
    group.add(sideAccent);
  }

  return { group, glowMat };
}

/**
 * Merges 4 vertical steel internal hoist cables into 1 unit-height BufferGeometry
 * for zero-draw-call-bloat internal spreader lifting inside Autonomous Straddle Carriers!
 */
function buildStraddleQuadCableGeometry(registry: DisposableRegistry): THREE.BufferGeometry {
  const offsets: readonly [number, number][] = [
    [-0.78, -1.78],
    [0.78, -1.78],
    [-0.78, 1.78],
    [0.78, 1.78],
  ];
  const base = new THREE.CylinderGeometry(0.028, 0.028, 1.0, 5, 1, true);
  const srcPos = base.attributes.position;
  const srcNorm = base.attributes.normal;
  const srcIdx = base.index!;

  const vertPerRope = srcPos.count;
  const idxPerRope = srcIdx.count;
  const positions = new Float32Array(vertPerRope * offsets.length * 3);
  const normals = new Float32Array(vertPerRope * offsets.length * 3);
  const indices = new Uint16Array(idxPerRope * offsets.length);

  for (let r = 0; r < offsets.length; r++) {
    const [ox, oz] = offsets[r];
    const vOff = r * vertPerRope;
    for (let i = 0; i < vertPerRope; i++) {
      positions[(vOff + i) * 3] = srcPos.getX(i) + ox;
      positions[(vOff + i) * 3 + 1] = srcPos.getY(i);
      positions[(vOff + i) * 3 + 2] = srcPos.getZ(i) + oz;
      normals[(vOff + i) * 3] = srcNorm.getX(i);
      normals[(vOff + i) * 3 + 1] = srcNorm.getY(i);
      normals[(vOff + i) * 3 + 2] = srcNorm.getZ(i);
    }
    const iOff = r * idxPerRope;
    for (let i = 0; i < idxPerRope; i++) {
      indices[iOff + i] = srcIdx.getX(i) + vOff;
    }
  }
  base.dispose();

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.setIndex(new THREE.BufferAttribute(indices, 1));
  registry.track(merged);
  return merged;
}

/**
 * Builds an Articulated Unmanned Electric Autonomous Straddle-Carrier AGV (5.35m tall,
 * 2.92m wide, 5.8m long — real Rotterdam/Cai Mep AutoStrad proportions!):
 * - Zero driver cabin: sleek top electric battery deck + 360-deg autonomous LiDAR dome
 * - Tall twin-arch white & safety-orange portal frame batched via InstancedMesh
 * - 8 independent rotating bogie wheels batched into 1 InstancedMesh updated cleanly in rAF
 * - Articulated internal hydraulic yellow spreader + 4 steel cables lifting a 40FT container!
 */
function buildAutonomousStraddleCarrier(
  unitBoxGeom: THREE.BoxGeometry,
  quadCableGeom: THREE.BufferGeometry,
  frameAccentHex: string,
  cargoBodyHex: string,
  cargoAccentHex: string,
  withCargoGlow: boolean,
  registry: DisposableRegistry,
): LivingStraddleAgvRig {
  const root = new THREE.Group();

  const bodyWhiteMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#F1F5F9',
      roughness: 0.34,
      metalness: 0.24,
    }),
  );
  const frameAccentMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: frameAccentHex,
      roughness: 0.38,
      metalness: 0.26,
    }),
  );
  const chassisDarkMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#1E293B',
      roughness: 0.44,
      metalness: 0.68,
    }),
  );
  const spreaderYellowMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#F5B301',
      roughness: 0.34,
      metalness: 0.32,
    }),
  );
  const cableMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#64748B',
      roughness: 0.28,
      metalness: 0.85,
    }),
  );
  const tireMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#0F172A',
      roughness: 0.84,
      metalness: 0.08,
    }),
  );
  const lightbarMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#22D3EE',
      emissive: '#06B6D4',
      emissiveIntensity: 1.15,
      roughness: 0.18,
    }),
  );
  const beaconMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#F59E0B',
      emissive: '#F59E0B',
      emissiveIntensity: 1.0,
      roughness: 0.2,
    }),
  );

  // Dimensions carefully matched to quay clearances:
  // Half-width = 1.32m (outer wheel-beam edge = 1.46m), height = 4.95m (LiDAR dome at 5.35m)
  const legX = 1.32;
  const topY = 4.45;
  const whiteStruts: StrutEntry[] = [];
  const accentStruts: StrutEntry[] = [];
  const darkStruts: StrutEntry[] = [];
  const cyanStruts: StrutEntry[] = [];

  for (const sx of [-legX, legX]) {
    // Lower dark-steel bogie wheel-beam runner (y = 0.56..0.98, z = -2.85..+2.85)
    darkStruts.push({
      p1: [sx, 0.78, -2.85],
      p2: [sx, 0.78, 2.85],
      thicknessX: 0.28,
      thicknessZ: 0.42,
    });
    // Safety-accent collision bumper end-caps at fore & aft ends of wheel beams
    accentStruts.push(
      { p1: [sx, 0.46, -2.92], p2: [sx, 0.96, -2.92], thicknessX: 0.34, thicknessZ: 0.22 },
      { p1: [sx, 0.46, 2.92], p2: [sx, 0.96, 2.92], thicknessX: 0.34, thicknessZ: 0.22 },
    );
    // Cyan autonomous proximity bumper LED strips
    cyanStruts.push(
      { p1: [sx, 0.72, -3.05], p2: [sx, 0.84, -3.05], thicknessX: 0.26, thicknessZ: 0.08 },
      { p1: [sx, 0.72, 3.05], p2: [sx, 0.84, 3.05], thicknessX: 0.26, thicknessZ: 0.08 },
    );

    // 4 Tall Sculpted Portal Legs (front pair at z = -2.15, rear pair at z = +2.15)
    for (const lz of [-2.15, 2.15]) {
      whiteStruts.push({
        p1: [sx, 0.96, lz],
        p2: [sx * 0.94, topY, lz * 0.92],
        thicknessX: 0.24,
        thicknessZ: 0.3,
      });
    }
    // Side upper longitudinal girder + diagonal shear-bracing between fore & aft legs
    accentStruts.push({
      p1: [sx * 0.94, topY - 0.16, -2.55],
      p2: [sx * 0.94, topY - 0.16, 2.55],
      thicknessX: 0.28,
      thicknessZ: 0.34,
    });
    whiteStruts.push(
      { p1: [sx * 0.98, 2.55, -2.08], p2: [sx * 0.94, topY - 0.15, -0.4], thicknessX: 0.14, thicknessZ: 0.16 },
      { p1: [sx * 0.98, 2.55, 2.08], p2: [sx * 0.94, topY - 0.15, 0.4], thicknessX: 0.14, thicknessZ: 0.16 },
    );
  }

  // Unmanned Aerodynamic Top Electric Battery & Winch Machinery Bridge (y = 4.45..4.98m)
  whiteStruts.push(
    { p1: [-1.36, topY + 0.24, 0], p2: [1.36, topY + 0.24, 0], thicknessX: 0.48, thicknessZ: 5.25 },
  );
  accentStruts.push(
    { p1: [-1.4, topY + 0.52, -1.98], p2: [1.4, topY + 0.52, -1.98], thicknessX: 0.2, thicknessZ: 0.95 },
    { p1: [-1.4, topY + 0.52, 1.98], p2: [1.4, topY + 0.52, 1.98], thicknessX: 0.2, thicknessZ: 0.95 },
  );
  darkStruts.push(
    // Top central battery pack louver housing + LiDAR turret pedestal
    { p1: [0, topY + 0.48, -1.2], p2: [0, topY + 0.48, 1.2], thicknessX: 1.55, thicknessZ: 0.26 },
    { p1: [0, topY + 0.62, 0], p2: [0, topY + 0.88, 0], thicknessX: 0.44, thicknessZ: 0.44 },
  );
  // Crisp glowing cyan autonomous driving status bars across front & rear top brow
  cyanStruts.push(
    { p1: [-1.15, topY + 0.24, -2.68], p2: [1.15, topY + 0.24, -2.68], thicknessX: 0.14, thicknessZ: 0.08 },
    { p1: [-1.15, topY + 0.24, 2.68], p2: [1.15, topY + 0.24, 2.68], thicknessX: 0.14, thicknessZ: 0.08 },
  );

  root.add(buildInstancedStruts(whiteStruts, unitBoxGeom, bodyWhiteMat, true));
  root.add(buildInstancedStruts(accentStruts, unitBoxGeom, frameAccentMat, false));
  root.add(buildInstancedStruts(darkStruts, unitBoxGeom, chassisDarkMat, false));
  root.add(buildInstancedStruts(cyanStruts, unitBoxGeom, lightbarMat, false));

  // Roof 360-deg LiDAR crown sensor ring + twin pulsing amber safety beacons
  const lidarRing = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.28, 0.30, 0.14, 12)),
    lightbarMat,
  );
  lidarRing.position.set(0, topY + 0.92, 0);
  root.add(lidarRing);

  const beaconGeom = registry.track(new THREE.CylinderGeometry(0.11, 0.13, 0.18, 8));
  const beaconInst = new THREE.InstancedMesh(beaconGeom, beaconMat, 2);
  SCRATCH_QUAT.identity();
  SCRATCH_SCALE.set(1, 1, 1);
  for (let i = 0; i < 2; i++) {
    SCRATCH_POS.set(i === 0 ? -1.1 : 1.1, topY + 0.72, i === 0 ? -2.1 : 2.1);
    SCRATCH_MAT4.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE);
    beaconInst.setMatrixAt(i, SCRATCH_MAT4);
  }
  beaconInst.instanceMatrix.needsUpdate = true;
  root.add(beaconInst);

  // 8 Independent Rotating Bogie Wheels batched into 1 single InstancedMesh!
  const wheelGeom = registry.track(new THREE.CylinderGeometry(0.46, 0.46, 0.28, 12));
  wheelGeom.rotateZ(Math.PI / 2);
  const wheelOffsets: [number, number, number][] = [];
  for (const sx of [-legX, legX]) {
    for (const wz of [-2.18, -0.78, 0.78, 2.18]) {
      wheelOffsets.push([sx, 0.46, wz]);
    }
  }
  const wheelsInst = new THREE.InstancedMesh(wheelGeom, tireMat, wheelOffsets.length);
  SCRATCH_QUAT.identity();
  SCRATCH_SCALE.set(1, 1, 1);
  for (let i = 0; i < wheelOffsets.length; i++) {
    const [wx, wy, wz] = wheelOffsets[i];
    SCRATCH_POS.set(wx, wy, wz);
    SCRATCH_MAT4.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE);
    wheelsInst.setMatrixAt(i, SCRATCH_MAT4);
  }
  wheelsInst.instanceMatrix.needsUpdate = true;
  root.add(wheelsInst);

  // 4 Vertical Internal Hoist Cables connecting top winch deck (y = 4.35m) to articulated spreader
  const hoistCablesMesh = new THREE.Mesh(quadCableGeom, cableMat);
  hoistCablesMesh.position.set(0, 3.6, 0);
  root.add(hoistCablesMesh);

  // Articulated Internal Yellow Telescopic Container Spreader + Mounted 40FT ISO Container
  const spreaderGroup = new THREE.Group();
  spreaderGroup.position.set(0, 2.85, 0);
  root.add(spreaderGroup);

  const spreaderStruts: StrutEntry[] = [
    { p1: [-0.88, 0.08, -CONTAINER_LENGTH_M * 0.5], p2: [0.88, 0.08, -CONTAINER_LENGTH_M * 0.5], thicknessX: 0.28, thicknessZ: 0.34 },
    { p1: [-0.88, 0.08, CONTAINER_LENGTH_M * 0.5], p2: [0.88, 0.08, CONTAINER_LENGTH_M * 0.5], thicknessX: 0.28, thicknessZ: 0.34 },
    { p1: [-0.62, 0.1, -CONTAINER_LENGTH_M * 0.5], p2: [-0.62, 0.1, CONTAINER_LENGTH_M * 0.5], thicknessX: 0.22, thicknessZ: 0.22 },
    { p1: [0.62, 0.1, -CONTAINER_LENGTH_M * 0.5], p2: [0.62, 0.1, CONTAINER_LENGTH_M * 0.5], thicknessX: 0.22, thicknessZ: 0.22 },
  ];
  spreaderGroup.add(buildInstancedStruts(spreaderStruts, unitBoxGeom, spreaderYellowMat, false));

  const cargoBuilt = buildGlowingHeroTeuContainer(
    registry,
    cargoAccentHex,
    cargoBodyHex,
    withCargoGlow,
  );
  cargoBuilt.group.position.set(0, -(0.14 + CONTAINER_HEIGHT_M * 0.5), 0);
  spreaderGroup.add(cargoBuilt.group);

  return {
    root,
    wheelsInst,
    wheelOffsets,
    spreaderGroup,
    hoistCablesMesh,
    cargoContainer: cargoBuilt.group,
    lightbarMat,
    beaconMat,
  };
}

/**
 * Builds the Autonomous Inventory Quad-Drone with 4 shrouded spinning rotors,
 * optical LiDAR gimbal turret, volumetric downward cyan LiDAR scan beam cone,
 * animated laser sweep bar, and glowing target scan ring!
 */
function buildInventoryQuadDrone(registry: DisposableRegistry): LivingDroneRig {
  const root = new THREE.Group();
  root.name = 'PORT_AUTONOMOUS_LIDAR_QUAD_DRONE';

  const bodyWhiteMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#F8FAFC',
      emissive: '#CBD5E1',
      emissiveIntensity: 0.12,
      roughness: 0.28,
      metalness: 0.25,
    }),
  );
  const carbonMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#1E293B',
      roughness: 0.38,
      metalness: 0.68,
    }),
  );
  const orangeMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#F97316',
      emissive: '#EA580C',
      emissiveIntensity: 0.35,
      roughness: 0.32,
    }),
  );
  const cyanLedMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#22D3EE',
      emissive: '#22D3EE',
      emissiveIntensity: 1.4,
      roughness: 0.16,
    }),
  );
  const rotorDiscMat = registry.track(
    new THREE.MeshBasicMaterial({
      color: '#E0F2FE',
      transparent: true,
      opacity: 0.36,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );

  // Hexagonal industrial UAV fuselage (hero scale ~2.3m span for crisp sky/harbor readability!)
  const fuselage = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.55, 0.48, 0.28, 6)),
    carbonMat,
  );
  root.add(fuselage);

  const canopy = new THREE.Mesh(
    registry.track(new THREE.SphereGeometry(0.46, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55)),
    bodyWhiteMat,
  );
  canopy.position.y = 0.08;
  root.add(canopy);

  // Glowing cyan telemetry status ring around drone core
  const statusRing = new THREE.Mesh(
    registry.track(new THREE.TorusGeometry(0.54, 0.038, 8, 20)),
    cyanLedMat,
  );
  statusRing.rotation.x = Math.PI / 2;
  statusRing.position.y = 0.02;
  root.add(statusRing);

  // Underbelly optical + LiDAR gimbal pod
  const gimbal = new THREE.Mesh(
    registry.track(new THREE.SphereGeometry(0.22, 12, 10)),
    carbonMat,
  );
  gimbal.position.y = -0.24;
  root.add(gimbal);

  const lidarLens = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 12)),
    cyanLedMat,
  );
  lidarLens.position.y = -0.42;
  root.add(lidarLens);

  // 4 X-Frame Carbon Arms + Safety-Orange Shroud Guards + Spinning Twin Blades
  const armGeom = registry.track(new THREE.BoxGeometry(1.18, 0.09, 0.11));
  const shroudGeom = registry.track(new THREE.TorusGeometry(0.42, 0.045, 8, 18));
  shroudGeom.rotateX(Math.PI / 2);
  const bladeGeom = registry.track(new THREE.BoxGeometry(0.74, 0.02, 0.08));
  const discGeom = registry.track(new THREE.CircleGeometry(0.38, 16));
  discGeom.rotateX(-Math.PI / 2);

  const rotors: THREE.Group[] = [];
  const angles = [Math.PI * 0.25, Math.PI * 0.75, -Math.PI * 0.75, -Math.PI * 0.25];
  for (let i = 0; i < 4; i++) {
    const a = angles[i];
    const arm = new THREE.Mesh(armGeom, carbonMat);
    arm.position.set(Math.cos(a) * 0.62, 0.04, Math.sin(a) * 0.62);
    arm.rotation.y = -a;
    root.add(arm);

    const rx = Math.cos(a) * 1.15;
    const rz = Math.sin(a) * 1.15;
    const shroud = new THREE.Mesh(shroudGeom, orangeMat);
    shroud.position.set(rx, 0.12, rz);
    root.add(shroud);

    const rotorPivot = new THREE.Group();
    rotorPivot.position.set(rx, 0.14, rz);
    const b1 = new THREE.Mesh(bladeGeom, bodyWhiteMat);
    const b2 = new THREE.Mesh(bladeGeom, bodyWhiteMat);
    b2.rotation.y = Math.PI / 2;
    const blurDisc = new THREE.Mesh(discGeom, rotorDiscMat);
    rotorPivot.add(b1, b2, blurDisc);
    root.add(rotorPivot);
    rotors.push(rotorPivot);
  }

  // Downward Volumetric Cyan LiDAR Scan Cone (unit height 1.0 scaled dynamically to lidarBeamHeight!)
  const lidarBeamMat = registry.track(
    new THREE.MeshBasicMaterial({
      color: '#22D3EE',
      transparent: true,
      opacity: 0.26,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const beamGeom = registry.track(new THREE.ConeGeometry(2.55, 1.0, 20, 1, true));
  // Shift geometry so apex sits at y = 0 and wide base extends to y = -1.0
  beamGeom.translate(0, -0.5, 0);
  const lidarBeamMesh = new THREE.Mesh(beamGeom, lidarBeamMat);
  lidarBeamMesh.position.y = -0.44;
  root.add(lidarBeamMesh);

  // Glowing cyan footprint scan ring at the base of the LiDAR cone
  const lidarScanRingMat = registry.track(
    new THREE.MeshBasicMaterial({
      color: '#38BDF8',
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const ringGeom = registry.track(new THREE.RingGeometry(2.15, 2.60, 24));
  ringGeom.rotateX(-Math.PI / 2);
  const lidarScanRing = new THREE.Mesh(ringGeom, lidarScanRingMat);
  lidarScanRing.position.y = -7.0;
  root.add(lidarScanRing);

  // Animated bright horizontal cyan laser scan bar sweeping across the container tops
  const lidarSweepBarMat = registry.track(
    new THREE.MeshBasicMaterial({
      color: '#67E8F9',
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const lidarSweepBar = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(4.4, 0.08, 0.14)),
    lidarSweepBarMat,
  );
  lidarSweepBar.position.y = -6.95;
  root.add(lidarSweepBar);

  return {
    root,
    rotors,
    lidarBeamMesh,
    lidarBeamMat,
    lidarScanRing,
    lidarScanRingMat,
    lidarSweepBar,
    lidarSweepBarMat,
  };
}

/**
 * Mounts all Wave 21B Context-Authentic Automated Smart Port Actors cleanly into the
 * Cai Mep Maritime Port 3D scene with ZERO human figures, ZERO PointLights, and
 * 100% DisposableRegistry tracking.
 */
export function buildLivingPortActors(
  scene: THREE.Scene,
  world: BuiltPortWorld,
  registry: DisposableRegistry,
): LivingPortActorsRig {
  const root = new THREE.Group();
  root.name = 'CAI_MEP_AUTOMATED_SMART_PORT_ACTORS';
  scene.add(root);

  const unitBoxGeom = registry.track(new THREE.BoxGeometry(1, 1, 1));
  const hazardTex = createHazardStripeTexture(registry);
  const straddleQuadCableGeom = buildStraddleQuadCableGeometry(registry);

  // 1. Automated Optical-OCR Customs & Weighbridge Portal straddling Primary Container Lane
  const ocrPortal = buildOpticalOcrCustomsPortal(unitBoxGeom, hazardTex, registry);
  root.add(ocrPortal.root);

  // 2. Hero Glowing 40FT TEU Container attached to STS-01 crane spreader anchor
  const heroTeu = buildGlowingHeroTeuContainer(registry, '#22D3EE', '#0E7490', true);
  heroTeu.group.visible = false;
  world.cranes[0].carriedAnchor.add(heroTeu.group);

  // 3. Illuminated Cyan Autonomous AGV Transponder Guide Strips along BOTH Straddle Lanes (1 draw call!)
  const agvLaneGuideMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#22D3EE',
      emissive: '#06B6D4',
      emissiveIntensity: 0.55,
      roughness: 0.25,
    }),
  );
  const dashGeom = registry.track(new THREE.BoxGeometry(0.24, 0.03, 1.9));
  const dashesPerLane = 15;
  const dashInst = new THREE.InstancedMesh(dashGeom, agvLaneGuideMat, dashesPerLane * 2);
  SCRATCH_QUAT.identity();
  SCRATCH_SCALE.set(1, 1, 1);
  const lanes = [AGV_LANE_PRIMARY_X, AGV_LANE_YARD_X] as const;
  let dIdx = 0;
  for (let l = 0; l < lanes.length; l++) {
    for (let i = 0; i < dashesPerLane; i++) {
      SCRATCH_POS.set(lanes[l], QUAY_DECK_Y + 0.03, -29.0 + i * 3.5);
      SCRATCH_MAT4.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE);
      dashInst.setMatrixAt(dIdx++, SCRATCH_MAT4);
    }
  }
  dashInst.instanceMatrix.needsUpdate = true;
  root.add(dashInst);

  // 4. Two Articulated Unmanned Electric Autonomous Straddle-Carrier AGVs (collision-free lanes!)
  const straddle0 = buildAutonomousStraddleCarrier(
    unitBoxGeom,
    straddleQuadCableGeom,
    '#EA580C', // High-vis vermilion-orange crane-apron AutoStrad livery
    '#0E7490', // Glowing Meridian Express Cyan-Teal 40FT TEU
    '#22D3EE',
    true,
    registry,
  );
  straddle0.root.name = 'AUTONOMOUS_STRADDLE_CARRIER_01';

  const straddle1 = buildAutonomousStraddleCarrier(
    unitBoxGeom,
    straddleQuadCableGeom,
    '#0284C7', // Electric sky-blue yard AutoStrad livery
    '#F8FAFC', // High-contrast White 40FT Reefer TEU
    '#0EA5E9',
    false,
    registry,
  );
  straddle1.root.name = 'AUTONOMOUS_STRADDLE_CARRIER_02';
  root.add(straddle0.root, straddle1.root);

  // 5. Compact Autonomous Inventory Quad-Drone assisting OCR & RTG yard audit
  const drone = buildInventoryQuadDrone(registry);
  drone.root.scale.set(0.82, 0.82, 0.82);
  root.add(drone.root);

  return {
    root,
    ocrPortal,
    heroHoistContainer: heroTeu.group,
    heroHoistGlowMat: heroTeu.glowMat,
    straddles: [straddle0, straddle1],
    agvLaneGuideMat,
    drone,
  };
}

/**
 * Zero-allocation per-frame Automated Smart Port actor transform updater driven directly by
 * `PortLivingChoreographyFrame` inside StudioStageRuntime's rAF loop.
 */
export function updateLivingPortActors(
  rig: LivingPortActorsRig,
  world: BuiltPortWorld,
  frame: PortLivingChoreographyFrame,
  crane0ManualBusy: boolean,
  dtSec: number,
  stormBlend = 0,
): void {
  // 1. Automated Optical-OCR Customs & Weighbridge Portal Laser Scan Curtains + Berth Rangefinders
  const ocr = frame.ocrPortal;
  rig.ocrPortal.laserCurtainMat.opacity = ocr.laserCurtainOpacity;
  rig.ocrPortal.sweepBarMesh.position.y = ocr.sweepBarHeightY;
  rig.ocrPortal.sweepBarMat.opacity = Math.min(1, 0.35 + ocr.laserCurtainOpacity * 1.1);
  rig.ocrPortal.weighbridgeLedMat.emissiveIntensity = ocr.weighbridgeLedIntensity;
  rig.ocrPortal.signboardMat.emissiveIntensity = ocr.signboardPulse;
  rig.ocrPortal.beaconMat.emissiveIntensity = 0.75 + ocr.laserCurtainOpacity * 0.85;
  rig.ocrPortal.berthLaserMat.opacity = frame.vesselBerth.berthLaserOpacity;

  SCRATCH_COLOR.lerpColors(GATE_SCAN_COLOR, GATE_CLEAR_COLOR, ocr.gateClearProgress);
  rig.ocrPortal.gateSignalMat.color.copy(SCRATCH_COLOR);
  rig.ocrPortal.gateSignalMat.emissive.copy(SCRATCH_COLOR);
  rig.ocrPortal.gateSignalMat.emissiveIntensity = 0.95 + ocr.gateClearProgress * 0.55;
  for (let i = 0; i < rig.ocrPortal.radarPodMeshes.length; i++) {
    rig.ocrPortal.radarPodMeshes[i].rotation.y += dtSec * (i === 0 ? 3.2 : -3.2);
  }

  // 2. Live STS-01 Berth-to-Yard Crane Hoist Choreography (yields cleanly to manual user clicks!)
  const crane0Rig = world.cranes[0];
  if (!crane0ManualBusy && frame.crane0.active) {
    const c = frame.crane0;
    crane0Rig.root.position.z = c.gantryZ;
    crane0Rig.trolleyGroup.position.x = c.trolleyX;
    crane0Rig.spreaderPivot.rotation.z = c.swayRad;

    const trolleyWorldY = CRANE_BOOM_Y - 0.72;
    const dropLen = Math.max(0.8, trolleyWorldY - c.spreaderY);
    crane0Rig.spreaderBody.position.y = -dropLen;

    const cableLen = Math.max(0.4, dropLen - SPREADER_HEIGHT_M * 0.45);
    for (let i = 0; i < crane0Rig.cableMeshes.length; i++) {
      const cable = crane0Rig.cableMeshes[i];
      cable.scale.y = cableLen;
      cable.position.y = -cableLen * 0.5;
    }

    const ledMat = c.twistLockEngaged ? world.ledLockedMat : world.ledUnlockedMat;
    for (let i = 0; i < crane0Rig.twistLockLeds.length; i++) {
      crane0Rig.twistLockLeds[i].material = ledMat;
    }

    rig.heroHoistContainer.visible = c.carryingContainer;
    rig.heroHoistGlowMat.emissiveIntensity = c.containerGlowIntensity;
    if (crane0Rig.carriedMesh) {
      crane0Rig.carriedMesh.visible = false;
    }
  } else {
    rig.heroHoistContainer.visible = false;
  }

  // 3. Autonomous Straddle-Carrier AGV Fleet (2 Articulated Unmanned Carriers + 16 Spinning Bogie Wheels!)
  rig.agvLaneGuideMat.emissiveIntensity = frame.agvLaneGlow;
  SCRATCH_SCALE.set(1, 1, 1);
  for (let i = 0; i < 2; i++) {
    const sPose = frame.straddles[i];
    const sRig = rig.straddles[i];
    sRig.root.position.set(sPose.x, QUAY_DECK_Y, sPose.z);
    sRig.root.rotation.y = sPose.headingSign === 1 ? 0 : Math.PI;
    sRig.cargoContainer.visible = sPose.carryingContainer;
    sRig.lightbarMat.emissiveIntensity = 0.85 + sPose.beaconIntensity * 0.65;
    sRig.beaconMat.emissiveIntensity = 0.6 + sPose.beaconIntensity * 0.8;

    // Articulated internal hydraulic spreader lift + 4 hoist cable stretch (zero alloc!)
    const spreaderY = 1.98 + sPose.spreaderLift01 * 0.96;
    sRig.spreaderGroup.position.y = spreaderY;
    const hoistCableLen = Math.max(0.35, 4.38 - spreaderY);
    sRig.hoistCablesMesh.scale.y = hoistCableLen;
    sRig.hoistCablesMesh.position.y = 4.38 - hoistCableLen * 0.5;

    // Update all 8 rotating bogie wheel instances in 1 InstancedMesh!
    SCRATCH_EULER.set(sPose.wheelRollRad, 0, 0);
    SCRATCH_QUAT.setFromEuler(SCRATCH_EULER);
    for (let w = 0; w < sRig.wheelOffsets.length; w++) {
      const [wx, wy, wz] = sRig.wheelOffsets[w];
      SCRATCH_POS.set(wx, wy, wz);
      SCRATCH_MAT4.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE);
      sRig.wheelsInst.setMatrixAt(w, SCRATCH_MAT4);
    }
    sRig.wheelsInst.instanceMatrix.needsUpdate = true;
  }

  // 4. Articulated Harbor Azimuth-Stern-Drive (ASD) Tugboat (`world.tugboats[0]`)
  const tugPose = frame.asdTug;
  const tugRig = world.tugboats[0];
  const heaveAmp = 0.08 + stormBlend * 0.22;
  tugRig.group.position.set(
    tugPose.x,
    Math.sin(tugPose.radarSpinRad * 0.55) * heaveAmp,
    tugPose.z,
  );
  tugRig.group.rotation.set(
    tugPose.pitchRad,
    tugPose.yawRad,
    tugPose.rollRad * (1 + stormBlend * 1.4),
    'YXZ',
  );
  tugRig.radarBar.rotation.y = tugPose.radarSpinRad;
  tugRig.azimuthPods.rotation.y = tugPose.azimuthSteerRad;
  tugRig.bowFoamMesh.visible = tugPose.bowFoamOpacity > 0.04;
  tugRig.bowFoamMesh.scale.set(
    0.8 + tugPose.bowFoamScale * 0.55,
    1,
    0.65 + tugPose.bowFoamScale * 0.65,
  );
  tugRig.bowFoamMat.opacity = tugPose.bowFoamOpacity;
  tugRig.sternWakeMesh.scale.set(
    0.85 + tugPose.sternWakeScale * 0.25,
    1,
    0.75 + tugPose.sternWakeScale * 0.4,
  );
  tugRig.sternWakeMat.opacity = Math.min(0.92, 0.52 + tugPose.thrustPower * 0.28);
  tugRig.beaconMat.emissiveIntensity = 0.9 + tugPose.thrustPower * 0.55;

  // 5. Compact Autonomous Inventory Quad-Drone & Tasteful Cyan LiDAR Scan Sweep
  const d = frame.drone;
  rig.drone.root.position.set(d.x, d.y, d.z);
  rig.drone.root.rotation.set(d.pitchRad, d.yawRad, d.rollRad, 'YXZ');
  for (let i = 0; i < rig.drone.rotors.length; i++) {
    const spinDir = i % 2 === 0 ? 1 : -1;
    rig.drone.rotors[i].rotation.y = d.rotorSpinRad * spinDir;
  }

  const beamH = Math.max(2.5, d.lidarBeamHeight);
  rig.drone.lidarBeamMesh.scale.set(1, beamH, 1);
  rig.drone.lidarBeamMat.opacity = 0.06 + d.lidarIntensity * 0.16;
  rig.drone.lidarScanRing.position.y = -0.44 - beamH;
  rig.drone.lidarScanRingMat.opacity = 0.16 + d.lidarIntensity * 0.45;
  rig.drone.lidarSweepBar.position.set(0, -0.40 - beamH, d.lidarSweepOffset);
  rig.drone.lidarSweepBarMat.opacity = 0.2 + d.lidarIntensity * 0.52;
}
