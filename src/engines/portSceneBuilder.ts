import * as THREE from 'three';
import {
  buildEstuaryHeadlandTerrain,
  createArchitecturalConcretePbr,
  createAtmosphericSkyMaterial,
  createBridgeSuperstructureTexture,
  createBrushedMetalPbr,
  createContainerLiveryTexture,
  createCorrugatedSteelPbr,
  createHazardStripeTexture,
  createMarineHullLiveryTexture,
  createMarineSteelPbr,
  createQuayApronTexture,
  createVolumetricFieldMaterial,
  createWakeFoamTexture,
  createWaterFresnelMaterial,
  DisposableRegistry,
  type EstuaryHeadlandAsset,
} from '../graphics';
import {
  BAY_SPACING_M,
  COL_SPACING_M,
  CONTAINER_HEIGHT_M,
  CONTAINER_LENGTH_M,
  CONTAINER_WIDTH_M,
  CRANE_BOOM_Y,
  CRANE_HOME_Z,
  getSlotLocalPosition,
  QUAY_DECK_Y,
  QUAY_EDGE_X,
  QUAY_PICKUP_X,
  SHIP_CENTER_X,
  SHIP_DECK_Y,
  SPREADER_HEIGHT_M,
  VESSEL_BAY_COUNT,
  VESSEL_COL_COUNT,
  VESSEL_MAX_SLOTS,
  type PortContainer,
  type PortContainerKind,
  type VesselStabilityReport,
} from './maritimePort3dEngine';

export interface BuiltLatticeCraneRig {
  readonly craneIndex: number;
  readonly root: THREE.Group;
  readonly trolleyGroup: THREE.Group;
  readonly spreaderPivot: THREE.Group;
  readonly spreaderBody: THREE.Group;
  readonly cableMeshes: THREE.Mesh[];
  readonly twistLockLeds: THREE.Mesh[];
  readonly carriedAnchor: THREE.Group;
  carriedMesh: THREE.Mesh | null;
  carriedContainerId: string | null;
  readonly waitingGroup: THREE.Group;
  waitingMesh: THREE.Mesh | null;
  waitingContainerId: string | null;
}

export interface TugboatActor {
  readonly group: THREE.Group;
  readonly radarBar: THREE.Mesh;
  readonly azimuthPods: THREE.Group;
  readonly bowFoamMesh: THREE.Mesh;
  readonly bowFoamMat: THREE.MeshBasicMaterial;
  readonly sternWakeMesh: THREE.Mesh;
  readonly sternWakeMat: THREE.MeshBasicMaterial;
  readonly beaconMat: THREE.MeshStandardMaterial;
  readonly baseRadiusX: number;
  readonly baseRadiusZ: number;
  readonly centerX: number;
  readonly centerZ: number;
  readonly phaseOffset: number;
  readonly angularSpeed: number;
  readonly wakeStrength: number;
}

export interface HydrostaticXrayRig {
  readonly root: THREE.Group;
  readonly buoyancyFieldMat: THREE.ShaderMaterial;
  readonly buoyancyEnvelope: THREE.Mesh;
  readonly gmBar: THREE.Mesh;
  readonly gmBarMat: THREE.MeshStandardMaterial;
  readonly kgMarker: THREE.Mesh;
  readonly kmMarker: THREE.Mesh;
  readonly kbMarker: THREE.Mesh;
  readonly rightingArc: THREE.Mesh;
}

export interface BuiltPortWorld {
  readonly skyMat: THREE.ShaderMaterial;
  readonly waterMat: THREE.ShaderMaterial;
  readonly estuaryHeadland: EstuaryHeadlandAsset;
  readonly vesselGroup: THREE.Group;
  readonly hullMaterials: THREE.MeshStandardMaterial[];
  readonly radarBar: THREE.Mesh;
  readonly containerInstancedDry: THREE.InstancedMesh;
  readonly containerInstancedReefer: THREE.InstancedMesh;
  readonly containerInstancedHazmat: THREE.InstancedMesh;
  readonly containerMaterials: Record<PortContainerKind, THREE.MeshStandardMaterial>;
  readonly containerGeom: THREE.BoxGeometry;
  readonly bayHitMesh: THREE.Mesh;
  readonly hoverHighlightMesh: THREE.Mesh;
  readonly cranes: [BuiltLatticeCraneRig, BuiltLatticeCraneRig, BuiltLatticeCraneRig];
  readonly ledLockedMat: THREE.MeshStandardMaterial;
  readonly ledUnlockedMat: THREE.MeshStandardMaterial;
  readonly tugboats: [TugboatActor, TugboatActor];
  readonly xrayRig: HydrostaticXrayRig;
  readonly nightEmissiveMats: THREE.MeshStandardMaterial[];
}

// Module-level scratch objects (NEVER allocate inside rAF!)
const SCRATCH_MAT4 = new THREE.Matrix4();
const SCRATCH_POS = new THREE.Vector3();
const SCRATCH_QUAT = new THREE.Quaternion();
const SCRATCH_SCALE = new THREE.Vector3();
const SCRATCH_UP = new THREE.Vector3(0, 1, 0);
const SCRATCH_DIR = new THREE.Vector3();
const SCRATCH_COLOR = new THREE.Color();

interface StrutEntry {
  p1: [number, number, number];
  p2: [number, number, number];
  thicknessX: number;
  thicknessZ: number;
}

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

/**
 * Merges 4 vertical steel hoist wire ropes (at spreader corners) into a single
 * unit-height BufferGeometry so scaling `.scale.y = cableLen` drives all 4 hoist
 * cables simultaneously in 1 draw call per crane!
 */
function buildQuadHoistCableGeometry(registry: DisposableRegistry): THREE.BufferGeometry {
  const offsets: readonly [number, number][] = [
    [-0.72, -1.68],
    [0.72, -1.68],
    [-0.72, 1.68],
    [0.72, 1.68],
  ];
  const base = new THREE.CylinderGeometry(0.036, 0.036, 1.0, 5, 1, true);
  const srcPos = base.attributes.position;
  const srcNorm = base.attributes.normal;
  const srcIdx = base.index!;

  const vertPerRope = srcPos.count;
  const idxPerRope = srcIdx.count;
  const totalVerts = vertPerRope * offsets.length;
  const totalIdx = idxPerRope * offsets.length;

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const indices = new Uint16Array(totalIdx);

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
 * Builds a gracefully arched tropical palm frond blade (0 -> +Z outward arch)
 * for lush coastal windbreaks without flat cones or lollipop spheres.
 */
function buildArchedPalmFrondGeometry(registry: DisposableRegistry): THREE.BufferGeometry {
  const segs = 6;
  const positions: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const z = t * 2.85;
    // Graceful upward arc near stem, drooping gently at outer tip
    const y = Math.sin(t * Math.PI * 0.85) * 0.62 - t * t * 0.72;
    const halfW = Math.sin(Math.pow(t, 0.72) * Math.PI) * 0.54;
    const foldDrop = halfW * 0.24;

    // 3 vertices across frond cross-section: left leaflet edge, center midrib, right leaflet edge
    positions.push(-halfW, y - foldDrop, z);
    positions.push(0, y + 0.05, z);
    positions.push(halfW, y - foldDrop, z);

    if (i < segs) {
      const r0 = i * 3;
      const r1 = (i + 1) * 3;
      indices.push(r0, r1, r0 + 1, r0 + 1, r1, r1 + 1);
      indices.push(r0 + 1, r1 + 1, r0 + 2, r0 + 2, r1 + 1, r1 + 2);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  registry.track(geom);
  return geom;
}

function buildHullPlanShape(halfBeam: number, bowZ: number, sternZ: number): THREE.Shape {
  const s = new THREE.Shape();
  const shoulderZ = bowZ + 8.4;
  const transomHalf = halfBeam * 0.82;
  const runZ = sternZ - 4.0;

  s.moveTo(0, bowZ);
  s.quadraticCurveTo(halfBeam * 0.62, bowZ + 2.4, halfBeam, shoulderZ);
  s.lineTo(halfBeam, runZ);
  s.quadraticCurveTo(halfBeam, sternZ, transomHalf, sternZ);
  s.lineTo(-transomHalf, sternZ);
  s.quadraticCurveTo(-halfBeam, sternZ, -halfBeam, runZ);
  s.lineTo(-halfBeam, shoulderZ);
  s.quadraticCurveTo(-halfBeam * 0.62, bowZ + 2.4, 0, bowZ);
  return s;
}

function buildExtrudedHullSection(
  halfBeam: number,
  bowZ: number,
  sternZ: number,
  height: number,
  material: THREE.Material,
  registry: DisposableRegistry,
): THREE.Mesh {
  const shape = buildHullPlanShape(halfBeam, bowZ, sternZ);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: true,
    bevelThickness: 0.12,
    bevelSize: 0.1,
    bevelSegments: 2,
    curveSegments: 20,
  });
  geom.rotateX(Math.PI / 2);
  geom.translate(0, height, 0);
  registry.track(geom);
  const mesh = new THREE.Mesh(geom, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Builds an articulated Port of Rotterdam / Cai Mep Super-Post-Panamax Lattice STS Gantry Crane
 * with diagonal lattice steel A-frame bracing, angled back-reach boom, yellow/black hazard portal
 * bumpers, boom LED floodlights, cantilevered glass operator cabin, moving trolley bogie,
 * 4 vertical steel hoist cables, and detailed yellow telescopic container spreader.
 */
function buildLatticeStsCrane(
  craneIndex: number,
  unitBoxGeom: THREE.BoxGeometry,
  quadCableGeom: THREE.BufferGeometry,
  sharedMats: {
    vermilion: THREE.MeshStandardMaterial;
    whitePaint: THREE.MeshStandardMaterial;
    darkSteel: THREE.MeshStandardMaterial;
    hazardStripe: THREE.MeshStandardMaterial;
    spreaderYellow: THREE.MeshStandardMaterial;
    cableMat: THREE.MeshStandardMaterial;
    cabinGlass: THREE.MeshStandardMaterial;
    ledUnlocked: THREE.MeshStandardMaterial;
    floodlampEmissive: THREE.MeshStandardMaterial;
    beaconEmissive: THREE.MeshStandardMaterial;
  },
  registry: DisposableRegistry,
): BuiltLatticeCraneRig {
  const root = new THREE.Group();
  root.name = `STS-LATTICE-CRANE-0${craneIndex + 1}`;

  const landLegX = -15.0;
  const waterLegX = -6.8;
  const legSpreadZ = 2.3;
  const baseY = QUAY_DECK_Y;
  const boomY = CRANE_BOOM_Y;
  const apexY = 25.2;

  const vermilionStruts: StrutEntry[] = [];
  const accentStruts: StrutEntry[] = [];
  const steelStruts: StrutEntry[] = [];
  const hazardStruts: StrutEntry[] = [];
  const floodlightStruts: StrutEntry[] = [];

  // 1. Multi-wheel Rail Bogie Trucks + Sill Beams + Yellow/Black Hazard Collision Bumpers
  for (const lx of [landLegX, waterLegX]) {
    // Longitudinal bogie undercarriage frame
    steelStruts.push({
      p1: [lx, baseY + 0.34, -legSpreadZ - 1.35],
      p2: [lx, baseY + 0.34, legSpreadZ + 1.35],
      thicknessX: 0.72,
      thicknessZ: 0.56,
    });
    // 4 steel bogie wheel boxes per rail
    for (const wz of [-legSpreadZ - 0.85, -legSpreadZ + 0.55, legSpreadZ - 0.55, legSpreadZ + 0.85]) {
      steelStruts.push({
        p1: [lx, baseY + 0.04, wz],
        p2: [lx, baseY + 0.62, wz],
        thicknessX: 0.86,
        thicknessZ: 0.72,
      });
    }
    // High-visibility yellow/black hazard bumper caps at fore & aft ends of sill beam
    for (const bz of [-legSpreadZ - 1.35, legSpreadZ + 1.35]) {
      hazardStruts.push({
        p1: [lx, baseY + 0.22, bz],
        p2: [lx, baseY + 1.18, bz],
        thicknessX: 0.96,
        thicknessZ: 0.44,
      });
    }
    // Lower portal leg hazard collision wrap jackets (1.1m -> 3.0m above quay apron)
    for (const lz of [-legSpreadZ, legSpreadZ]) {
      hazardStruts.push({
        p1: [lx, baseY + 1.05, lz],
        p2: [lx, baseY + 2.95, lz],
        thicknessX: 0.74,
        thicknessZ: 0.74,
      });
    }
    // Vermilion sill beam tie
    vermilionStruts.push({
      p1: [lx, baseY + 0.88, -legSpreadZ - 1.05],
      p2: [lx, baseY + 0.88, legSpreadZ + 1.05],
      thicknessX: 0.78,
      thicknessZ: 0.68,
    });
  }

  // 2. Sculpted Tapered Portal Legs + Multi-Bay Diagonal Lattice Steel A-Frame Bracing
  for (const lzSign of [-1, 1]) {
    const zBot = lzSign * legSpreadZ;
    const zMid1 = lzSign * 2.02;
    const zMid2 = lzSign * 1.72;
    const zTop = lzSign * 1.38;
    const zApex = lzSign * 0.96;

    // Sleeker tapered box-girder main legs (waterside & landside)
    vermilionStruts.push(
      { p1: [landLegX, baseY + 1.1, zBot], p2: [landLegX + 0.75, boomY, zTop], thicknessX: 0.52, thicknessZ: 0.52 },
      { p1: [waterLegX, baseY + 1.1, zBot], p2: [waterLegX - 0.35, boomY, zTop], thicknessX: 0.56, thicknessZ: 0.56 },
    );

    // Mid-height portal girder (truck clearance at baseY + 7.2m) + upper portal girder (baseY + 11.2m)
    const yMid1 = baseY + 7.2;
    const yMid2 = baseY + 11.2;
    vermilionStruts.push(
      { p1: [landLegX + 0.32, yMid1, zMid1], p2: [waterLegX - 0.16, yMid1, zMid1], thicknessX: 0.42, thicknessZ: 0.42 },
      { p1: [landLegX + 0.54, yMid2, zMid2], p2: [waterLegX - 0.26, yMid2, zMid2], thicknessX: 0.34, thicknessZ: 0.34 },
    );

    // Crisp diagonal lattice X-bracing & knee-gussets across BOTH upper portal bays!
    vermilionStruts.push(
      // Lower bay diagonal K-braces (above truck clearance)
      { p1: [landLegX + 0.32, yMid1, zMid1], p2: [-10.9, yMid2, zMid2], thicknessX: 0.22, thicknessZ: 0.22 },
      { p1: [waterLegX - 0.16, yMid1, zMid1], p2: [-10.9, yMid2, zMid2], thicknessX: 0.22, thicknessZ: 0.22 },
      // Upper bay diagonal X-lattice braces between yMid2 and boomY
      { p1: [landLegX + 0.54, yMid2, zMid2], p2: [-10.9, boomY - 0.2, zTop], thicknessX: 0.22, thicknessZ: 0.22 },
      { p1: [waterLegX - 0.26, yMid2, zMid2], p2: [-10.9, boomY - 0.2, zTop], thicknessX: 0.22, thicknessZ: 0.22 },
      { p1: [landLegX + 0.72, boomY - 0.2, zTop], p2: [-10.9, yMid2, zMid2], thicknessX: 0.18, thicknessZ: 0.18 },
      { p1: [waterLegX - 0.34, boomY - 0.2, zTop], p2: [-10.9, yMid2, zMid2], thicknessX: 0.18, thicknessZ: 0.18 },
      // Portal knee diagonal braces at lower leg haunches
      { p1: [landLegX + 0.18, baseY + 4.8, zBot * 0.94], p2: [landLegX + 2.4, yMid1, zMid1], thicknessX: 0.24, thicknessZ: 0.24 },
      { p1: [waterLegX - 0.10, baseY + 4.8, zBot * 0.94], p2: [waterLegX - 2.2, yMid1, zMid1], thicknessX: 0.24, thicknessZ: 0.24 },
    );

    // Tall Sculpted A-Frame Pylon Tower to Apex Crown (25.2m!) with internal lattice X-bracing
    const yA1 = boomY + 2.9;
    const yA2 = boomY + 5.7;
    vermilionStruts.push(
      { p1: [landLegX + 0.75, boomY, zTop], p2: [-10.4, apexY, zApex], thicknessX: 0.42, thicknessZ: 0.42 },
      { p1: [waterLegX - 0.35, boomY, zTop], p2: [-10.4, apexY, zApex], thicknessX: 0.46, thicknessZ: 0.46 },
      // Horizontal A-frame lattice rungs
      { p1: [-12.95, yA1, zTop * 0.9], p2: [-8.1, yA1, zTop * 0.9], thicknessX: 0.22, thicknessZ: 0.22 },
      { p1: [-11.8, yA2, zTop * 0.8], p2: [-9.2, yA2, zTop * 0.8], thicknessX: 0.20, thicknessZ: 0.20 },
      // Internal A-frame diagonal lattice X-bracing
      { p1: [-12.95, yA1, zTop * 0.9], p2: [-9.2, yA2, zTop * 0.8], thicknessX: 0.16, thicknessZ: 0.16 },
      { p1: [-8.1, yA1, zTop * 0.9], p2: [-11.8, yA2, zTop * 0.8], thicknessX: 0.16, thicknessZ: 0.16 },
      { p1: [-11.8, yA2, zTop * 0.8], p2: [-10.4, apexY, zApex], thicknessX: 0.14, thicknessZ: 0.14 },
    );

    // Sleek High-Tensile Steel Forestay & Backstay Suspension Tie-Rods (triple forestay + double backstay!)
    steelStruts.push(
      { p1: [-10.4, apexY - 0.15, zApex], p2: [11.2, boomY + 0.86, zTop * 0.76], thicknessX: 0.12, thicknessZ: 0.12 },
      { p1: [-10.4, apexY - 0.15, zApex], p2: [4.2, boomY + 0.86, zTop * 0.76], thicknessX: 0.11, thicknessZ: 0.11 },
      { p1: [-10.4, apexY - 0.15, zApex], p2: [-1.8, boomY + 0.86, zTop * 0.76], thicknessX: 0.10, thicknessZ: 0.10 },
      // Backstay tie-rods anchoring the angled back-reach cantilever boom!
      { p1: [-10.4, apexY - 0.15, zApex], p2: [-21.4, boomY + 1.48, zTop * 0.76], thicknessX: 0.13, thicknessZ: 0.13 },
      { p1: [-10.4, apexY - 0.15, zApex], p2: [-16.8, boomY + 0.95, zTop * 0.76], thicknessX: 0.11, thicknessZ: 0.11 },
    );
  }

  // Transverse portal X-bracing between fore and aft legs along Z (adds true 3D lattice depth!)
  for (const [lx, xTop] of [[landLegX, landLegX + 0.75], [waterLegX, waterLegX - 0.35]] as const) {
    const xMid = (lx + xTop) * 0.52;
    vermilionStruts.push(
      { p1: [xMid, baseY + 7.2, -2.0], p2: [xMid, baseY + 7.2, 2.0], thicknessX: 0.34, thicknessZ: 0.34 },
      { p1: [xMid, baseY + 7.2, -1.96], p2: [xTop, boomY - 0.4, 1.36], thicknessX: 0.16, thicknessZ: 0.16 },
      { p1: [xMid, baseY + 7.2, 1.96], p2: [xTop, boomY - 0.4, -1.36], thicknessX: 0.16, thicknessZ: 0.16 },
    );
  }
  // Apex crown structural sheave beam (white painted cap + dark pulley housing)
  accentStruts.push(
    { p1: [-10.4, apexY, -1.25], p2: [-10.4, apexY, 1.25], thicknessX: 0.76, thicknessZ: 0.56 },
    { p1: [-10.4, boomY + 5.7, -1.1], p2: [-10.4, boomY + 5.7, 1.1], thicknessX: 0.28, thicknessZ: 0.28 },
  );

  // 3. Sleek Twin Cantilevered Outreach Boom + Angled Back-Reach Boom + Dense Fine Warren Lattice Webbing!
  for (const gz of [-1.14, 1.14]) {
    // Horizontal main trolley rail girder (-15.4m -> +11.8m)
    vermilionStruts.push(
      { p1: [-15.4, boomY, gz], p2: [11.8, boomY, gz], thicknessX: 0.42, thicknessZ: 0.46 },
      // Tapered upper Warren truss chord over outreach
      { p1: [-14.8, boomY + 0.96, gz], p2: [10.6, boomY + 0.82, gz], thicknessX: 0.24, thicknessZ: 0.24 },
      // ANGLED BACK-REACH BOOM (-15.4m -> -21.8m rising crisply toward the backstay anchor!)
      { p1: [-15.4, boomY, gz], p2: [-21.8, boomY + 0.75, gz], thicknessX: 0.38, thicknessZ: 0.42 },
      { p1: [-14.8, boomY + 0.96, gz], p2: [-21.5, boomY + 1.52, gz], thicknessX: 0.24, thicknessZ: 0.24 },
      { p1: [-21.8, boomY + 0.75, gz], p2: [-21.5, boomY + 1.52, gz], thicknessX: 0.26, thicknessZ: 0.26 },
    );
    // Fine Warren truss diagonal lattice along outreach boom (every 2.4m!)
    for (let bx = -14.4; bx <= 8.0; bx += 2.4) {
      const topY1 = boomY + 0.96 - ((bx + 14.8) / 25.4) * 0.14;
      vermilionStruts.push(
        { p1: [bx, boomY + 0.12, gz], p2: [bx + 1.2, topY1, gz], thicknessX: 0.13, thicknessZ: 0.13 },
        { p1: [bx + 1.2, topY1, gz], p2: [bx + 2.4, boomY + 0.12, gz], thicknessX: 0.13, thicknessZ: 0.13 },
      );
    }
    // Warren truss diagonals along the angled back-reach boom!
    for (let k = 0; k < 3; k++) {
      const x0 = -15.4 - k * 2.1;
      const xM = x0 - 1.05;
      const x1 = x0 - 2.1;
      const yB0 = boomY + k * 0.25;
      const yB1 = boomY + (k + 1) * 0.25;
      const yT = boomY + 1.02 + k * 0.18;
      vermilionStruts.push(
        { p1: [x0, yB0, gz], p2: [xM, yT, gz], thicknessX: 0.13, thicknessZ: 0.13 },
        { p1: [xM, yT, gz], p2: [x1, yB1, gz], thicknessX: 0.13, thicknessZ: 0.13 },
      );
    }
  }

  // Boom transverse cross-ties, top wind-bracing & sleek white safety outreach tip band
  for (let bx = -21.4; bx <= 10.6; bx += 3.2) {
    const yOff = bx < -15.4 ? ((-15.4 - bx) / 6.4) * 0.72 : 0;
    accentStruts.push({
      p1: [bx, boomY + 0.88 + yOff, -1.16],
      p2: [bx, boomY + 0.88 + yOff, 1.16],
      thicknessX: 0.18,
      thicknessZ: 0.18,
    });
  }
  // Crisp white safety outreach tip bumper (sleek, not blocky!)
  accentStruts.push({
    p1: [11.65, boomY + 0.22, -1.24],
    p2: [11.65, boomY + 0.22, 1.24],
    thicknessX: 0.44,
    thicknessZ: 0.54,
  });

  // 4. Stepped Architectural Winch Machinery House + Dark Louvers + Service Catwalk
  accentStruts.push(
    // Main white machinery house enclosure
    { p1: [-11.3, boomY + 0.65, 0], p2: [-11.3, boomY + 2.65, 0], thicknessX: 4.8, thicknessZ: 2.75 },
    // Stepped upper electrical switchgear penthouse
    { p1: [-10.6, boomY + 2.65, 0], p2: [-10.6, boomY + 3.25, 0], thicknessX: 2.8, thicknessZ: 2.05 },
  );
  steelStruts.push(
    // Dark steel roof trim & ventilation louver bands
    { p1: [-11.3, boomY + 2.52, 0], p2: [-11.3, boomY + 2.74, 0], thicknessX: 4.92, thicknessZ: 2.86 },
    { p1: [-11.3, boomY + 1.55, 0], p2: [-11.3, boomY + 1.98, 0], thicknessX: 4.86, thicknessZ: 2.82 },
    // Portal stair/catwalk rail landing bar
    { p1: [-14.2, baseY + 7.55, 1.98], p2: [-7.2, baseY + 7.55, 1.98], thicknessX: 0.12, thicknessZ: 0.12 },
  );

  // 5. Crane Boom LED Floodlights (downward-facing pods along outreach boom + portal work lights!)
  for (const fx of [-12.5, -5.5, 1.5, 8.2]) {
    for (const fz of [-1.22, 1.22]) {
      steelStruts.push({
        p1: [fx, boomY - 0.18, fz],
        p2: [fx, boomY - 0.36, fz],
        thicknessX: 0.56,
        thicknessZ: 0.26,
      });
      floodlightStruts.push({
        p1: [fx, boomY - 0.36, fz],
        p2: [fx, boomY - 0.45, fz],
        thicknessX: 0.48,
        thicknessZ: 0.2,
      });
    }
  }
  // Apex aviation strobe lantern mast
  steelStruts.push({
    p1: [-10.4, apexY + 0.28, 0],
    p2: [-10.4, apexY + 0.92, 0],
    thicknessX: 0.1,
    thicknessZ: 0.1,
  });

  root.add(buildInstancedStruts(vermilionStruts, unitBoxGeom, sharedMats.vermilion, true));
  root.add(buildInstancedStruts(accentStruts, unitBoxGeom, sharedMats.whitePaint, false));
  root.add(buildInstancedStruts(steelStruts, unitBoxGeom, sharedMats.darkSteel, false));
  root.add(buildInstancedStruts(hazardStruts, unitBoxGeom, sharedMats.hazardStripe, false));
  root.add(buildInstancedStruts(floodlightStruts, unitBoxGeom, sharedMats.floodlampEmissive, false));

  // Crisp red aviation warning beacon lamp atop mast
  const strobe = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.14, 0.16, 0.24, 8)),
    sharedMats.beaconEmissive,
  );
  strobe.position.set(-10.4, apexY + 1.0, 0);
  root.add(strobe);

  // 6. Articulated Moving Trolley Bogie + Cantilevered Glass Operator Cabin
  const trolleyGroup = new THREE.Group();
  trolleyGroup.position.set(-6.4, boomY - 0.52, 0);
  root.add(trolleyGroup);

  const trolleyFrame = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(2.55, 0.44, 2.65)),
    sharedMats.darkSteel,
  );
  trolleyGroup.add(trolleyFrame);

  // Cantilevered white cabin shell projecting downward with panoramic operator floor glazing
  const cabinBody = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(2.05, 1.18, 1.56)),
    sharedMats.whitePaint,
  );
  cabinBody.position.set(0.42, -0.84, 0.32);
  trolleyGroup.add(cabinBody);

  const cabinGlass = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(1.78, 0.72, 1.62)),
    sharedMats.cabinGlass,
  );
  cabinGlass.position.set(0.64, -0.94, 0.32);
  trolleyGroup.add(cabinGlass);

  // 7. Spreader Pivot & 4 Vertical Steel Hoist Wire Ropes (batched in 1 draw call!)
  const spreaderPivot = new THREE.Group();
  spreaderPivot.position.set(0, -0.18, 0);
  trolleyGroup.add(spreaderPivot);

  const quadCableMesh = new THREE.Mesh(quadCableGeom, sharedMats.cableMat);
  quadCableMesh.position.set(0, -2, 0);
  spreaderPivot.add(quadCableMesh);
  const cableMeshes: THREE.Mesh[] = [quadCableMesh];

  // 8. Detailed Hydraulic Telescopic Yellow Container Spreader + Corner Flipper Guides + Twist-Lock LED
  const spreaderBody = new THREE.Group();
  spreaderBody.position.set(0, -4.0, 0);
  spreaderPivot.add(spreaderBody);

  // Telescopic yellow twin-beam frame & end heads (batched into 1 InstancedMesh!)
  const spYellowEntries: StrutEntry[] = [
    // Central hydraulic actuator box
    { p1: [0, 0.14, -1.15], p2: [0, 0.14, 1.15], thicknessX: 1.32, thicknessZ: 0.36 },
    // Twin longitudinal telescopic arms
    { p1: [-0.62, 0.02, -(CONTAINER_LENGTH_M * 0.5 + 0.08)], p2: [-0.62, 0.02, CONTAINER_LENGTH_M * 0.5 + 0.08], thicknessX: 0.28, thicknessZ: 0.28 },
    { p1: [0.62, 0.02, -(CONTAINER_LENGTH_M * 0.5 + 0.08)], p2: [0.62, 0.02, CONTAINER_LENGTH_M * 0.5 + 0.08], thicknessX: 0.28, thicknessZ: 0.28 },
    // Fore & aft twist-lock end head beams
    { p1: [-(CONTAINER_WIDTH_M * 0.5 + 0.12), -0.02, -CONTAINER_LENGTH_M * 0.5], p2: [CONTAINER_WIDTH_M * 0.5 + 0.12, -0.02, -CONTAINER_LENGTH_M * 0.5], thicknessX: 0.34, thicknessZ: 0.38 },
    { p1: [-(CONTAINER_WIDTH_M * 0.5 + 0.12), -0.02, CONTAINER_LENGTH_M * 0.5], p2: [CONTAINER_WIDTH_M * 0.5 + 0.12, -0.02, CONTAINER_LENGTH_M * 0.5], thicknessX: 0.34, thicknessZ: 0.38 },
  ];
  const spYellowInst = buildInstancedStruts(spYellowEntries, unitBoxGeom, sharedMats.spreaderYellow, false);
  spreaderBody.add(spYellowInst);

  // Dark steel corner flipper guides & top sheave blocks
  const spSteelEntries: StrutEntry[] = [
    { p1: [-0.72, 0.26, -1.68], p2: [0.72, 0.26, -1.68], thicknessX: 0.26, thicknessZ: 0.26 },
    { p1: [-0.72, 0.26, 1.68], p2: [0.72, 0.26, 1.68], thicknessX: 0.26, thicknessZ: 0.26 },
    // 4 corner alignment flippers
    { p1: [-1.04, -0.24, -2.14], p2: [-1.04, 0.06, -2.14], thicknessX: 0.14, thicknessZ: 0.18 },
    { p1: [1.04, -0.24, -2.14], p2: [1.04, 0.06, -2.14], thicknessX: 0.14, thicknessZ: 0.18 },
    { p1: [-1.04, -0.24, 2.14], p2: [-1.04, 0.06, 2.14], thicknessX: 0.14, thicknessZ: 0.18 },
    { p1: [1.04, -0.24, 2.14], p2: [1.04, 0.06, 2.14], thicknessX: 0.14, thicknessZ: 0.18 },
  ];
  spreaderBody.add(buildInstancedStruts(spSteelEntries, unitBoxGeom, sharedMats.darkSteel, false));

  const ledBar = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(CONTAINER_WIDTH_M + 0.26, 0.16, 0.38)),
    sharedMats.ledUnlocked,
  );
  ledBar.position.set(0, 0.05, 0);
  spreaderBody.add(ledBar);
  const twistLockLeds: THREE.Mesh[] = [ledBar];

  const carriedAnchor = new THREE.Group();
  carriedAnchor.position.set(0, -(SPREADER_HEIGHT_M / 2 + CONTAINER_HEIGHT_M / 2), 0);
  spreaderBody.add(carriedAnchor);

  // Waiting Flatbed Terminal Chassis on Quay Pickup Lane
  const waitingGroup = new THREE.Group();
  waitingGroup.position.set(QUAY_PICKUP_X, QUAY_DECK_Y, 0);
  waitingGroup.visible = false;
  root.add(waitingGroup);

  const chassisBed = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(2.18, 0.24, CONTAINER_LENGTH_M + 0.65)),
    sharedMats.darkSteel,
  );
  chassisBed.position.y = 0.22;
  waitingGroup.add(chassisBed);

  return {
    craneIndex,
    root,
    trolleyGroup,
    spreaderPivot,
    spreaderBody,
    cableMeshes,
    twistLockLeds,
    carriedAnchor,
    carriedMesh: null,
    carriedContainerId: null,
    waitingGroup,
    waitingMesh: null,
    waitingContainerId: null,
  };
}

/**
 * Builds a sculpted Articulated Harbour Azimuth-Stern-Drive (ASD) Escort Tugboat
 * (flared high-freeboard hull, vermilion gunwale stripe, heavy bow pushing fender + tire fenders,
 * dark panoramic wheelhouse, twin FiFi water monitors, rotating X-band radar bar, twin angled exhaust
 * stacks, articulated twin stern ASD thruster pods, animated white bow push-foam & stern wake!).
 */
function buildHarbourTugboat(
  hullMat: THREE.Material,
  vermilionMat: THREE.Material,
  whiteMat: THREE.Material,
  deckMat: THREE.Material,
  glassMat: THREE.Material,
  rubberMat: THREE.Material,
  wakeFoamTex: THREE.Texture,
  registry: DisposableRegistry,
): {
  group: THREE.Group;
  radarBar: THREE.Mesh;
  azimuthPods: THREE.Group;
  bowFoamMesh: THREE.Mesh;
  bowFoamMat: THREE.MeshBasicMaterial;
  sternWakeMesh: THREE.Mesh;
  sternWakeMat: THREE.MeshBasicMaterial;
  beaconMat: THREE.MeshStandardMaterial;
} {
  const g = new THREE.Group();
  const unitBox = registry.track(new THREE.BoxGeometry(1, 1, 1));

  // Sculpted tug hull (high-freeboard ocean escort tug silhouette)
  const shape = new THREE.Shape();
  shape.moveTo(0, -4.1);
  shape.quadraticCurveTo(1.85, -3.0, 1.95, -0.4);
  shape.lineTo(1.8, 3.1);
  shape.quadraticCurveTo(1.5, 3.85, 0, 3.9);
  shape.quadraticCurveTo(-1.5, 3.85, -1.8, 3.1);
  shape.lineTo(-1.95, -0.4);
  shape.quadraticCurveTo(-1.85, -3.0, 0, -4.1);

  const hullGeom = new THREE.ExtrudeGeometry(shape, {
    depth: 1.42,
    bevelEnabled: true,
    bevelThickness: 0.1,
    bevelSize: 0.08,
    bevelSegments: 2,
    curveSegments: 14,
  });
  hullGeom.rotateX(Math.PI / 2);
  hullGeom.translate(0, 1.06, 0);
  registry.track(hullGeom);
  const hull = new THREE.Mesh(hullGeom, hullMat);
  g.add(hull);

  // Dark steel non-skid working deck inset & aft towing winch drum
  const tugDeck = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(3.2, 0.14, 6.1)),
    deckMat,
  );
  tugDeck.position.set(0, 1.12, 0.15);
  g.add(tugDeck);

  // Heavy cylindrical rubber bow pushing fender + 6 side rubber tire fenders!
  const fender = new THREE.Mesh(
    registry.track(new THREE.TorusGeometry(1.18, 0.28, 8, 16, Math.PI)),
    rubberMat,
  );
  fender.rotation.x = Math.PI / 2;
  fender.rotation.z = Math.PI;
  fender.position.set(0, 0.96, -2.92);
  g.add(fender);

  const sideTireGeom = registry.track(new THREE.CylinderGeometry(0.28, 0.28, 0.24, 8));
  sideTireGeom.rotateZ(Math.PI / 2);
  const sideTires = new THREE.InstancedMesh(sideTireGeom, rubberMat, 6);
  const tireCoords: readonly [number, number][] = [
    [-1.96, -1.2], [-1.96, 0.4], [-1.92, 2.0],
    [1.96, -1.2], [1.96, 0.4], [1.92, 2.0],
  ];
  for (let i = 0; i < tireCoords.length; i++) {
    SCRATCH_POS.set(tireCoords[i][0], 0.72, tireCoords[i][1]);
    SCRATCH_QUAT.identity();
    SCRATCH_SCALE.set(1, 1, 1);
    SCRATCH_MAT4.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE);
    sideTires.setMatrixAt(i, SCRATCH_MAT4);
  }
  sideTires.instanceMatrix.needsUpdate = true;
  g.add(sideTires);

  // Two-tier tug wheelhouse, deckhouse, bow bulwark shield & white radar mast batched into 1 InstancedMesh!
  const tugWhiteParts = buildInstancedStruts(
    [
      { p1: [0, 1.13, -0.35], p2: [0, 2.34, -0.35], thicknessX: 2.52, thicknessZ: 2.9 },
      { p1: [0, 2.28, -0.52], p2: [0, 3.28, -0.52], thicknessX: 2.1, thicknessZ: 1.98 },
      { p1: [0, 3.16, -0.52], p2: [0, 5.25, -0.52], thicknessX: 0.14, thicknessZ: 0.14 },
      { p1: [-0.85, 3.24, -0.78], p2: [0.85, 3.24, -0.78], thicknessX: 0.16, thicknessZ: 0.16 },
    ],
    unitBox,
    whiteMat,
    false,
  );
  g.add(tugWhiteParts);

  // Vermilion gunwale trim rails + twin firefighting (FiFi) water-monitor nozzles on bridge roof!
  const tugVermilionTrim = buildInstancedStruts(
    [
      { p1: [-1.82, 1.16, -1.8], p2: [-1.82, 1.16, 2.6], thicknessX: 0.14, thicknessZ: 0.16 },
      { p1: [1.82, 1.16, -1.8], p2: [1.82, 1.16, 2.6], thicknessX: 0.14, thicknessZ: 0.16 },
      { p1: [-0.68, 3.28, -1.25], p2: [-0.68, 3.68, -1.78], thicknessX: 0.14, thicknessZ: 0.14 },
      { p1: [0.68, 3.28, -1.25], p2: [0.68, 3.68, -1.78], thicknessX: 0.14, thicknessZ: 0.14 },
    ],
    unitBox,
    vermilionMat,
    false,
  );
  g.add(tugVermilionTrim);

  // Rotating Vermilion X-Band Harbour Radar Scanner Bar atop wheelhouse mast
  const radarBar = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(1.55, 0.12, 0.16)),
    vermilionMat,
  );
  radarBar.position.set(0, 4.78, -0.52);
  g.add(radarBar);

  // Pulsing amber towing / escort masthead strobe beacon
  const beaconMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#F59E0B',
      emissive: '#F59E0B',
      emissiveIntensity: 1.25,
      roughness: 0.2,
    }),
  );
  const beaconMesh = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.11, 0.12, 0.2, 8)),
    beaconMat,
  );
  beaconMesh.position.set(0, 5.36, -0.52);
  g.add(beaconMesh);

  // Recessed panoramic dark tinted wheelhouse wrap glazing
  const bridgeGlass = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(2.18, 0.44, 2.04)),
    glassMat,
  );
  bridgeGlass.position.set(0, 2.86, -0.52);
  g.add(bridgeGlass);

  // Twin raked vermilion exhaust funnels batched into 1 InstancedMesh!
  const stackGeom = registry.track(new THREE.CylinderGeometry(0.19, 0.24, 1.7, 10));
  const stackInst = new THREE.InstancedMesh(stackGeom, vermilionMat, 2);
  const stEuler = new THREE.Euler(0.14, 0, 0);
  SCRATCH_QUAT.setFromEuler(stEuler);
  SCRATCH_SCALE.set(1, 1, 1);
  for (let i = 0; i < 2; i++) {
    SCRATCH_POS.set(i === 0 ? -0.64 : 0.64, 2.7, 1.18);
    SCRATCH_MAT4.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE);
    stackInst.setMatrixAt(i, SCRATCH_MAT4);
  }
  stackInst.instanceMatrix.needsUpdate = true;
  g.add(stackInst);

  // Articulated Twin 360-deg Azimuth-Stern-Drive (ASD) Thruster Pods at Stern
  const azimuthPods = new THREE.Group();
  azimuthPods.position.set(0, 0.22, 3.65);
  const nozzleGeom = registry.track(new THREE.CylinderGeometry(0.32, 0.36, 0.62, 10, 1, true));
  nozzleGeom.rotateX(Math.PI / 2);
  const nozzleInst = new THREE.InstancedMesh(nozzleGeom, deckMat, 2);
  SCRATCH_QUAT.identity();
  SCRATCH_SCALE.set(1, 1, 1);
  for (let i = 0; i < 2; i++) {
    SCRATCH_POS.set(i === 0 ? -0.78 : 0.78, 0, 0);
    SCRATCH_MAT4.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE);
    nozzleInst.setMatrixAt(i, SCRATCH_MAT4);
  }
  nozzleInst.instanceMatrix.needsUpdate = true;
  azimuthPods.add(nozzleInst);
  g.add(azimuthPods);

  // Animated Frothy White Bow Push-Foam Crest + Inner High-Contrast Foam Collar (surges when pushing Panamax hull!)
  const bowFoamMat = registry.track(
    new THREE.MeshBasicMaterial({
      map: wakeFoamTex,
      color: '#FFFFFF',
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    }),
  );
  const bowFoamPlane = registry.track(new THREE.PlaneGeometry(6.8, 5.4));
  bowFoamPlane.rotateX(-Math.PI / 2);
  const bowFoamMesh = new THREE.Mesh(bowFoamPlane, bowFoamMat);
  bowFoamMesh.position.set(0, 0.2, -4.35);

  // Crisp bright white foaming bow-contact crescent collar nested inside bowFoamMesh
  const foamRingGeom = registry.track(new THREE.RingGeometry(0.95, 2.15, 20, 1, 0, Math.PI));
  foamRingGeom.rotateX(-Math.PI / 2);
  const foamRing = new THREE.Mesh(foamRingGeom, bowFoamMat);
  foamRing.position.set(0, 0.03, 0.1);
  bowFoamMesh.add(foamRing);
  g.add(bowFoamMesh);

  // Soft feathered translucent white stern azimuth propeller wake (scaled dynamically by thrust!)
  const sternWakeMat = registry.track(
    new THREE.MeshBasicMaterial({
      map: wakeFoamTex,
      color: '#FFFFFF',
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    }),
  );
  const wakePlane = registry.track(new THREE.PlaneGeometry(9.0, 15.5));
  wakePlane.rotateX(-Math.PI / 2);
  const sternWakeMesh = new THREE.Mesh(wakePlane, sternWakeMat);
  sternWakeMesh.position.set(0, 0.14, 10.6);
  g.add(sternWakeMesh);

  return {
    group: g,
    radarBar,
    azimuthPods,
    bowFoamMesh,
    bowFoamMat,
    sternWakeMesh,
    sternWakeMat,
    beaconMat,
  };
}

/**
 * Builds the complete AAA Cái Mép–Thị Vải / Port of Rotterdam Deep-Water Container Terminal 3D World.
 * Strictly obeys Wave 15 / SwiftShader 60 FPS laws:
 *  - ~54k-64k triangles
 *  - <= 110 drawCalls (~95-102 actual via InstancedMesh batching!)
 *  - 4 mounted custom GLSL shaders (WaterFresnelGLSL, AtmosphericSkyGLSL, TerrainSplatFogGLSL, VolumetricFieldGLSL)
 *  - >= 16 procedural PBR maps (zero external CDN textures, zero clearcoat, zero PointLights!)
 */
export interface PortWorldBuildOptions {
  readonly isSoftwareTier?: boolean;
}

export function buildCaiMepPortWorld(
  scene: THREE.Scene,
  registry: DisposableRegistry,
  options: PortWorldBuildOptions = {},
): BuiltPortWorld {
  const isSoftwareTier = options.isSoftwareTier === true;
  const unitBoxGeom = registry.track(new THREE.BoxGeometry(1, 1, 1));
  const quadCableGeom = buildQuadHoistCableGeometry(registry);

  // -------------------------------------------------------------------------
  // 1. Procedural PBR Stacks (18+ live PBR textures tracked in registry)
  // -------------------------------------------------------------------------
  const concretePbr = createArchitecturalConcretePbr({
    size: 512,
    seed: 204,
    repeatX: 6,
    repeatY: 16,
    registry,
  });
  const quayApronTex = createQuayApronTexture(registry);
  const hazardStripeTex = createHazardStripeTexture(registry);
  const wakeFoamTex = createWakeFoamTexture(registry);
  const brushedSteelPbr = createBrushedMetalPbr({
    preset: 'brushed-titanium',
    size: 256,
    seed: 311,
    repeatX: 2,
    repeatY: 2,
    registry,
  });
  const marineSteelPbr = createMarineSteelPbr(registry);
  const corrugatedPbr = createCorrugatedSteelPbr(registry);
  const hullLiveryTex = createMarineHullLiveryTexture(registry);
  const bridgeWindowTex = createBridgeSuperstructureTexture(registry);
  const dryLiveryTex = createContainerLiveryTexture('dry-40', '#CBD5E1', registry);
  const reeferLiveryTex = createContainerLiveryTexture('reefer-40', '#F8FAFC', registry);
  const hazmatLiveryTex = createContainerLiveryTexture('hazmat-imo3', '#D97706', registry);

  // Shared Standard PBR Materials (NO clearcoat for SwiftShader #245 parity!)
  const quayConcreteMat = registry.track(
    new THREE.MeshStandardMaterial({
      map: quayApronTex,
      normalMap: concretePbr.normalMap,
      roughnessMap: concretePbr.roughnessMap,
      roughness: 0.86,
      metalness: 0.05,
      color: new THREE.Color('#E2E8F0'),
    }),
  );
  const seawallMat = registry.track(
    new THREE.MeshStandardMaterial({
      normalMap: concretePbr.normalMap,
      roughnessMap: concretePbr.roughnessMap,
      color: new THREE.Color('#4A596B'),
      roughness: 0.9,
      metalness: 0.08,
    }),
  );
  const craneVermilionMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#D63A1A'),
      normalMap: marineSteelPbr.normalMap,
      roughnessMap: marineSteelPbr.roughnessMap,
      roughness: 0.4,
      metalness: 0.48,
    }),
  );
  const craneWhiteMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#F8FAFC'),
      roughnessMap: brushedSteelPbr.roughnessMap,
      roughness: 0.34,
      metalness: 0.24,
    }),
  );
  const darkSteelMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#1E293B'),
      normalMap: brushedSteelPbr.normalMap,
      roughnessMap: brushedSteelPbr.roughnessMap,
      metalnessMap: brushedSteelPbr.metalnessMap,
      roughness: 0.36,
      metalness: 0.78,
    }),
  );
  const hazardStripeMat = registry.track(
    new THREE.MeshStandardMaterial({
      map: hazardStripeTex,
      roughness: 0.48,
      metalness: 0.22,
    }),
  );
  const safetyYellowMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#F5B301'),
      roughness: 0.36,
      metalness: 0.32,
    }),
  );
  const cableMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#64748B'),
      roughness: 0.28,
      metalness: 0.88,
    }),
  );
  // Sleek recessed dark tinted maritime glass (cool dark navy in daylight, subtle warm glow at night!)
  const cabinGlassMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#091B2E'),
      emissive: new THREE.Color('#F59E0B'),
      emissiveIntensity: 0.04,
      roughness: 0.1,
      metalness: 0.88,
    }),
  );
  const ledUnlockedMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#F59E0B'),
      emissive: new THREE.Color('#F59E0B'),
      emissiveIntensity: 0.85,
      roughness: 0.25,
    }),
  );
  const ledLockedMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#10B981'),
      emissive: new THREE.Color('#10B981'),
      emissiveIntensity: 1.4,
      roughness: 0.2,
    }),
  );
  const beaconEmissiveMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#FF4D2E'),
      emissive: new THREE.Color('#FF3B1F'),
      emissiveIntensity: 1.4,
      roughness: 0.2,
    }),
  );
  const rubberFenderMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#111827'),
      roughness: 0.86,
      metalness: 0.08,
    }),
  );
  const floodlampEmissiveMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#F8FAFC'),
      emissive: new THREE.Color('#E0F2FE'),
      emissiveIntensity: 0.65,
      roughness: 0.18,
    }),
  );
  const nightEmissiveMats: THREE.MeshStandardMaterial[] = [
    cabinGlassMat,
    floodlampEmissiveMat,
    beaconEmissiveMat,
  ];

  // -------------------------------------------------------------------------
  // 2. Shader #1: AtmosphericSkyGLSL Dome (Crisp Morning Coastal Sky!)
  // -------------------------------------------------------------------------
  const skyMat = registry.track(createAtmosphericSkyMaterial(0.46));
  const skyDome = new THREE.Mesh(
    registry.track(new THREE.SphereGeometry(460, 32, 20)),
    skyMat,
  );
  skyDome.name = 'CAI_MEP_SKY_DOME';
  scene.add(skyDome);

  // -------------------------------------------------------------------------
  // 3. Shader #2: WaterFresnelGLSL Deep Cerulean-Teal Estuary (104x104)
  // -------------------------------------------------------------------------
  const waterMat = registry.track(
    createWaterFresnelMaterial({
      waveScale: 0.28,
      waveSpeed: 0.98,
      shorelineX: QUAY_EDGE_X,
      shorelineWidth: 2.8,
      hullBounds: [SHIP_CENTER_X, 0.2, 6.3, 17.2],
      reflectors: [
        // 3 Vermilion STS Cranes vertical reflections
        { x: -6.8, z: -7.6, width: 2.8, heightWeight: 1.0, colorHex: '#b83c20' },
        { x: -6.8, z: 0.4, width: 2.8, heightWeight: 1.0, colorHex: '#b83c20' },
        { x: -6.8, z: 8.6, width: 2.8, heightWeight: 1.0, colorHex: '#b83c20' },
        // Crisp White 8-Deck Bridge Superstructure reflection
        { x: SHIP_CENTER_X, z: 12.6, width: 5.0, heightWeight: 1.2, colorHex: '#e2f1fc' },
        // Vessel navy hull & vibrant container deck reflections
        { x: SHIP_CENTER_X, z: -5.5, width: 5.0, heightWeight: 0.55, colorHex: '#184e77' },
        { x: SHIP_CENTER_X, z: 2.2, width: 5.0, heightWeight: 0.65, colorHex: '#2c6e8f' },
        // Terminal high-mast LED floodlights
        { x: -24.0, z: -18.0, width: 2.2, heightWeight: 1.25, colorHex: '#e0f2fe' },
        { x: -24.0, z: 18.0, width: 2.2, heightWeight: 1.25, colorHex: '#e0f2fe' },
      ],
    }),
  );
  const waterGeom = registry.track(new THREE.PlaneGeometry(520, 520, 104, 104));
  waterGeom.rotateX(-Math.PI / 2);
  const waterMesh = new THREE.Mesh(waterGeom, waterMat);
  waterMesh.position.set(70, 0, 0);
  waterMesh.name = 'CAI_MEP_WATER_FRESNEL';
  scene.add(waterMesh);

  // -------------------------------------------------------------------------
  // 4. Shader #3: TerrainSplatFogGLSL Mekong Estuary Headland Hills
  // -------------------------------------------------------------------------
  const estuaryHeadland = buildEstuaryHeadlandTerrain(registry);
  scene.add(estuaryHeadland.mesh);

  // -------------------------------------------------------------------------
  // 5. Detailed Concrete Quay Apron, Yellow Crane Rails, Rubber Fenders,
  //    Autonomous Prime-Mover Container Trucks, RTG Yard Cranes & Coastal Flora
  // -------------------------------------------------------------------------
  const quayGroup = new THREE.Group();
  quayGroup.name = 'CAI_MEP_QUAY_TERMINAL';
  scene.add(quayGroup);

  const quayWidth = 56;
  const quayLen = 148;
  const quaySlab = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(quayWidth, QUAY_DECK_Y + 3.0, quayLen)),
    quayConcreteMat,
  );
  quaySlab.position.set(QUAY_EDGE_X - quayWidth / 2, QUAY_DECK_Y / 2 - 1.5, 0);
  quaySlab.receiveShadow = true;
  quayGroup.add(quaySlab);

  // Coping beam with crisp safety yellow curb + recessed dark concrete seawall apron
  const copingStripe = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(0.56, 0.16, quayLen)),
    safetyYellowMat,
  );
  copingStripe.position.set(QUAY_EDGE_X - 0.34, QUAY_DECK_Y + 0.06, 0);
  quayGroup.add(copingStripe);

  const seawall = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(1.15, 4.4, quayLen)),
    seawallMat,
  );
  seawall.position.set(QUAY_EDGE_X - 0.48, QUAY_DECK_Y - 2.25, 0);
  quayGroup.add(seawall);

  // Batched quay strut pools (merges rails, fender brackets, mooring lines, trucks, RTG cranes & warehouses into 4 draw calls!)
  const quayDarkStruts: StrutEntry[] = [];
  const quayYellowStruts: StrutEntry[] = [];
  const quayWhiteStruts: StrutEntry[] = [];
  const quayAccentStruts: StrutEntry[] = [];

  for (const rx of [-15.0, -6.8]) {
    quayDarkStruts.push({
      p1: [rx, QUAY_DECK_Y + 0.09, -(quayLen / 2 - 4)],
      p2: [rx, QUAY_DECK_Y + 0.09, quayLen / 2 - 4],
      thicknessX: 0.24,
      thicknessZ: 0.18,
    });
    // High-visibility crisp yellow crane-rail safety borders flanking each rail!
    quayYellowStruts.push(
      {
        p1: [rx - 0.42, QUAY_DECK_Y + 0.04, -(quayLen / 2 - 4)],
        p2: [rx - 0.42, QUAY_DECK_Y + 0.04, quayLen / 2 - 4],
        thicknessX: 0.16,
        thicknessZ: 0.06,
      },
      {
        p1: [rx + 0.42, QUAY_DECK_Y + 0.04, -(quayLen / 2 - 4)],
        p2: [rx + 0.42, QUAY_DECK_Y + 0.04, quayLen / 2 - 4],
        thicknessX: 0.16,
        thicknessZ: 0.06,
      },
    );
  }

  // Instanced Cylindrical Black Rubber Wharf Fenders (16 visible Yokohama fenders along seawall!)
  const fenderGeom = registry.track(new THREE.CylinderGeometry(0.54, 0.54, 2.05, 12));
  fenderGeom.rotateX(Math.PI / 2);
  const fenderInst = new THREE.InstancedMesh(fenderGeom, rubberFenderMat, 16);
  for (let i = 0; i < 16; i++) {
    const fz = -56 + i * 7.5;
    SCRATCH_POS.set(QUAY_EDGE_X + 0.42, QUAY_DECK_Y - 0.62, fz);
    SCRATCH_QUAT.identity();
    SCRATCH_SCALE.set(1, 1, 1);
    SCRATCH_MAT4.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE);
    fenderInst.setMatrixAt(i, SCRATCH_MAT4);
    quayDarkStruts.push({
      p1: [QUAY_EDGE_X - 0.05, QUAY_DECK_Y - 0.25, fz],
      p2: [QUAY_EDGE_X + 0.42, QUAY_DECK_Y - 0.62, fz],
      thicknessX: 0.22,
      thicknessZ: 0.28,
    });
  }
  fenderInst.instanceMatrix.needsUpdate = true;
  quayGroup.add(fenderInst);

  // Instanced Cast-Iron Yellow Mooring Bollards + Taut White Mooring Hawsers tying vessel to quay!
  const bollardGeom = registry.track(new THREE.CylinderGeometry(0.26, 0.36, 0.72, 8));
  const bollardInst = new THREE.InstancedMesh(bollardGeom, safetyYellowMat, 14);
  for (let i = 0; i < 14; i++) {
    SCRATCH_POS.set(QUAY_EDGE_X - 0.82, QUAY_DECK_Y + 0.36, -48 + i * 7.4);
    SCRATCH_QUAT.identity();
    SCRATCH_SCALE.set(1, 1, 1);
    SCRATCH_MAT4.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE);
    bollardInst.setMatrixAt(i, SCRATCH_MAT4);
  }
  bollardInst.instanceMatrix.needsUpdate = true;
  quayGroup.add(bollardInst);

  // Mooring lines securing bow & stern of MV Meridian Vanguard to bollards
  quayWhiteStruts.push(
    { p1: [QUAY_EDGE_X - 0.82, QUAY_DECK_Y + 0.52, -25.8], p2: [SHIP_CENTER_X - 3.6, 4.1, -15.4], thicknessX: 0.08, thicknessZ: 0.08 },
    { p1: [QUAY_EDGE_X - 0.82, QUAY_DECK_Y + 0.52, -18.4], p2: [SHIP_CENTER_X - 4.8, 3.8, -13.2], thicknessX: 0.08, thicknessZ: 0.08 },
    { p1: [QUAY_EDGE_X - 0.82, QUAY_DECK_Y + 0.52, 18.6], p2: [SHIP_CENTER_X - 5.2, 3.6, 15.0], thicknessX: 0.08, thicknessZ: 0.08 },
    { p1: [QUAY_EDGE_X - 0.82, QUAY_DECK_Y + 0.52, 26.0], p2: [SHIP_CENTER_X - 4.2, 3.6, 16.2], thicknessX: 0.08, thicknessZ: 0.08 },
  );

  // -------------------------------------------------------------------------
  // 5b. Rear Yard Prime-Mover Container Trucks (main apron kept 100% open for Straddle AGVs + OCR Portal!)
  // -------------------------------------------------------------------------
  const truckSpecs: ReadonlyArray<{ x: number; z: number; heading: 1 | -1; containerColor: string | null }> = [
    { x: -29.7, z: -34.0, heading: 1, containerColor: '#1A65A3' },
    { x: -29.7, z: -20.5, heading: 1, containerColor: '#C97A16' },
    { x: -29.7, z: 16.5, heading: -1, containerColor: '#C8421B' },
    { x: -29.7, z: 30.0, heading: -1, containerColor: '#146C53' },
  ];
  const truckBoxGeom = registry.track(
    new THREE.BoxGeometry(CONTAINER_WIDTH_M * 0.94, CONTAINER_HEIGHT_M * 0.94, CONTAINER_LENGTH_M * 0.96),
  );
  const loadedTrucks = truckSpecs.filter((t) => t.containerColor !== null);

  for (const tr of truckSpecs) {
    const dir = tr.heading;
    const cabZ = tr.z + dir * 2.95;
    quayWhiteStruts.push({
      p1: [tr.x, QUAY_DECK_Y + 0.65, cabZ],
      p2: [tr.x, QUAY_DECK_Y + 2.05, cabZ],
      thicknessX: 1.82,
      thicknessZ: 1.75,
    });
    quayAccentStruts.push({
      p1: [tr.x, QUAY_DECK_Y + 2.05, cabZ],
      p2: [tr.x, QUAY_DECK_Y + 2.26, cabZ],
      thicknessX: 1.5,
      thicknessZ: 1.25,
    });
    quayDarkStruts.push(
      {
        p1: [tr.x, QUAY_DECK_Y + 1.28, cabZ + dir * 0.25],
        p2: [tr.x, QUAY_DECK_Y + 1.84, cabZ + dir * 0.25],
        thicknessX: 1.88,
        thicknessZ: 1.42,
      },
      {
        p1: [tr.x, QUAY_DECK_Y + 0.68, tr.z - dir * 3.1],
        p2: [tr.x, QUAY_DECK_Y + 0.68, tr.z + dir * 2.3],
        thicknessX: 1.75,
        thicknessZ: 0.28,
      },
      { p1: [tr.x - 0.95, QUAY_DECK_Y + 0.36, cabZ], p2: [tr.x + 0.95, QUAY_DECK_Y + 0.36, cabZ], thicknessX: 0.68, thicknessZ: 0.68 },
      { p1: [tr.x - 0.95, QUAY_DECK_Y + 0.36, tr.z + dir * 0.8], p2: [tr.x + 0.95, QUAY_DECK_Y + 0.36, tr.z + dir * 0.8], thicknessX: 0.68, thicknessZ: 0.68 },
      { p1: [tr.x - 0.95, QUAY_DECK_Y + 0.36, tr.z - dir * 2.2], p2: [tr.x + 0.95, QUAY_DECK_Y + 0.36, tr.z - dir * 2.2], thicknessX: 0.68, thicknessZ: 0.68 },
    );
  }

  // Instanced Terminal RTG Container Yard Stacks + Truck-Mounted ISO Containers
  const yardBoxGeom = registry.track(
    new THREE.BoxGeometry(CONTAINER_WIDTH_M, CONTAINER_HEIGHT_M, CONTAINER_LENGTH_M),
  );
  const yardMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#FFFFFF'),
      normalMap: corrugatedPbr.normalMap,
      roughnessMap: corrugatedPbr.roughnessMap,
      roughness: 0.54,
      metalness: 0.3,
    }),
  );
  const yardPalette = [
    '#1A65A3',
    '#C8421B',
    '#146C53',
    '#C97A16',
    '#EEF4FA',
    '#1F4172',
    '#B43519',
    '#0E6B84',
  ];
  const yardPositions: Array<{ x: number; y: number; z: number; color: string }> = [];
  const yardXCols = [-22.2, -24.6, -27.0, -32.4, -34.8, -37.2];
  const yardZBays = [-40, -34.5, -29, -20, -14.5, -9, 2, 7.5, 13, 22, 27.5, 33, 41];
  for (let xi = 0; xi < yardXCols.length; xi++) {
    for (let zi = 0; zi < yardZBays.length; zi++) {
      const hash = ((xi * 19 + zi * 37) ^ (xi * 7)) & 7;
      const heightTiers = 1 + (hash % 3);
      for (let t = 0; t < heightTiers; t++) {
        yardPositions.push({
          x: yardXCols[xi],
          y: QUAY_DECK_Y + CONTAINER_HEIGHT_M / 2 + t * (CONTAINER_HEIGHT_M + 0.04),
          z: yardZBays[zi],
          color: yardPalette[(xi * 5 + zi * 3 + t * 2) % yardPalette.length],
        });
      }
    }
  }
  const yardInst = new THREE.InstancedMesh(yardBoxGeom, yardMat, yardPositions.length);
  yardInst.castShadow = !isSoftwareTier;
  yardInst.receiveShadow = true;
  for (let i = 0; i < yardPositions.length; i++) {
    const yp = yardPositions[i];
    SCRATCH_POS.set(yp.x, yp.y, yp.z);
    SCRATCH_QUAT.identity();
    SCRATCH_SCALE.set(1, 1, 1);
    SCRATCH_MAT4.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE);
    yardInst.setMatrixAt(i, SCRATCH_MAT4);
    SCRATCH_COLOR.set(yp.color);
    yardInst.setColorAt(i, SCRATCH_COLOR);
  }
  yardInst.instanceMatrix.needsUpdate = true;
  if (yardInst.instanceColor) yardInst.instanceColor.needsUpdate = true;
  quayGroup.add(yardInst);

  // Loaded containers atop the autonomous prime-mover trailers (1 draw call!)
  const truckContInst = new THREE.InstancedMesh(truckBoxGeom, yardMat, loadedTrucks.length);
  truckContInst.receiveShadow = true;
  for (let i = 0; i < loadedTrucks.length; i++) {
    const tr = loadedTrucks[i];
    SCRATCH_POS.set(tr.x, QUAY_DECK_Y + 0.84 + CONTAINER_HEIGHT_M * 0.47, tr.z - tr.heading * 0.65);
    SCRATCH_QUAT.identity();
    SCRATCH_SCALE.set(1, 1, 1);
    SCRATCH_MAT4.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE);
    truckContInst.setMatrixAt(i, SCRATCH_MAT4);
    SCRATCH_COLOR.set(tr.containerColor!);
    truckContInst.setColorAt(i, SCRATCH_COLOR);
  }
  truckContInst.instanceMatrix.needsUpdate = true;
  if (truckContInst.instanceColor) truckContInst.instanceColor.needsUpdate = true;
  quayGroup.add(truckContInst);

  // 5c. Three (3) Detailed Sculpted Rubber-Tired Gantry (RTG) Yard Cranes (merged into shared quay strut batches!)
  for (const [rxCenter, rzCenter, trolleyOffX] of [
    [-24.6, -14.5, -1.2],
    [-24.6, 27.5, 1.4],
    [-34.8, 7.5, 0.0],
  ] as const) {
    const rtgSpan = 4.35;
    const rtgH = 10.8;
    for (const sx of [-rtgSpan, rtgSpan]) {
      quayYellowStruts.push(
        { p1: [rxCenter + sx, QUAY_DECK_Y + 0.8, rzCenter - 1.55], p2: [rxCenter + sx * 0.94, QUAY_DECK_Y + rtgH, rzCenter - 0.95], thicknessX: 0.36, thicknessZ: 0.36 },
        { p1: [rxCenter + sx, QUAY_DECK_Y + 0.8, rzCenter + 1.55], p2: [rxCenter + sx * 0.94, QUAY_DECK_Y + rtgH, rzCenter + 0.95], thicknessX: 0.36, thicknessZ: 0.36 },
        { p1: [rxCenter + sx * 0.97, QUAY_DECK_Y + 5.8, rzCenter - 1.25], p2: [rxCenter + sx * 0.97, QUAY_DECK_Y + 5.8, rzCenter + 1.25], thicknessX: 0.24, thicknessZ: 0.24 },
        { p1: [rxCenter + sx * 0.97, QUAY_DECK_Y + 5.8, rzCenter - 1.22], p2: [rxCenter + sx * 0.94, QUAY_DECK_Y + rtgH - 0.3, rzCenter + 0.92], thicknessX: 0.16, thicknessZ: 0.16 },
        { p1: [rxCenter + sx * 0.97, QUAY_DECK_Y + 5.8, rzCenter + 1.22], p2: [rxCenter + sx * 0.94, QUAY_DECK_Y + rtgH - 0.3, rzCenter - 0.92], thicknessX: 0.16, thicknessZ: 0.16 },
        { p1: [rxCenter + sx, QUAY_DECK_Y + 0.95, rzCenter - 1.95], p2: [rxCenter + sx, QUAY_DECK_Y + 0.95, rzCenter + 1.95], thicknessX: 0.56, thicknessZ: 0.58 },
      );
      for (const tz of [-1.45, 1.45]) {
        quayDarkStruts.push({
          p1: [rxCenter + sx, QUAY_DECK_Y + 0.04, rzCenter + tz],
          p2: [rxCenter + sx, QUAY_DECK_Y + 0.88, rzCenter + tz],
          thicknessX: 0.72,
          thicknessZ: 0.82,
        });
      }
    }
    quayYellowStruts.push(
      { p1: [rxCenter - rtgSpan, QUAY_DECK_Y + rtgH, rzCenter - 0.98], p2: [rxCenter + rtgSpan, QUAY_DECK_Y + rtgH, rzCenter - 0.98], thicknessX: 0.42, thicknessZ: 0.54 },
      { p1: [rxCenter - rtgSpan, QUAY_DECK_Y + rtgH, rzCenter + 0.98], p2: [rxCenter + rtgSpan, QUAY_DECK_Y + rtgH, rzCenter + 0.98], thicknessX: 0.42, thicknessZ: 0.54 },
      { p1: [rxCenter + trolleyOffX, QUAY_DECK_Y + 6.9, rzCenter - 1.9], p2: [rxCenter + trolleyOffX, QUAY_DECK_Y + 6.9, rzCenter + 1.9], thicknessX: 1.6, thicknessZ: 0.32 },
    );
    quayDarkStruts.push(
      { p1: [rxCenter + trolleyOffX - 0.75, QUAY_DECK_Y + rtgH - 0.25, rzCenter], p2: [rxCenter + trolleyOffX + 0.75, QUAY_DECK_Y + rtgH - 0.25, rzCenter], thicknessX: 0.45, thicknessZ: 2.0 },
      { p1: [rxCenter + trolleyOffX, QUAY_DECK_Y + 7.1, rzCenter - 1.3], p2: [rxCenter + trolleyOffX, QUAY_DECK_Y + rtgH - 0.4, rzCenter - 1.3], thicknessX: 0.06, thicknessZ: 0.06 },
      { p1: [rxCenter + trolleyOffX, QUAY_DECK_Y + 7.1, rzCenter + 1.3], p2: [rxCenter + trolleyOffX, QUAY_DECK_Y + rtgH - 0.4, rzCenter + 1.3], thicknessX: 0.06, thicknessZ: 0.06 },
      { p1: [rxCenter - rtgSpan, QUAY_DECK_Y + 1.4, rzCenter], p2: [rxCenter - rtgSpan, QUAY_DECK_Y + 2.8, rzCenter], thicknessX: 0.95, thicknessZ: 1.8 },
    );
  }

  // 5d. Six Slim Tapered Galvanized-Steel High-Mast Floodlight Towers
  const mastCoords: readonly [number, number][] = [
    [-19.5, -36],
    [-19.5, -6],
    [-19.5, 24],
    [-42.0, -30],
    [-42.0, 2],
    [-42.0, 34],
  ];
  const galvanizedMastMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#94A3B8'),
      roughnessMap: brushedSteelPbr.roughnessMap,
      roughness: 0.42,
      metalness: 0.68,
    }),
  );
  const mastPoleGeom = registry.track(new THREE.CylinderGeometry(0.11, 0.24, 21.0, 8));
  const mastPoleInst = new THREE.InstancedMesh(mastPoleGeom, galvanizedMastMat, mastCoords.length);
  const mastBarGeom = registry.track(new THREE.BoxGeometry(0.45, 0.26, 2.5));
  const mastBarInst = new THREE.InstancedMesh(mastBarGeom, darkSteelMat, mastCoords.length);
  const lampHeadGeom = registry.track(new THREE.BoxGeometry(0.18, 0.28, 2.1));
  const lampHeadInst = new THREE.InstancedMesh(lampHeadGeom, floodlampEmissiveMat, mastCoords.length);
  for (let i = 0; i < mastCoords.length; i++) {
    const [mx, mz] = mastCoords[i];
    SCRATCH_QUAT.identity();
    SCRATCH_SCALE.set(1, 1, 1);

    SCRATCH_POS.set(mx, QUAY_DECK_Y + 10.5, mz);
    SCRATCH_MAT4.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE);
    mastPoleInst.setMatrixAt(i, SCRATCH_MAT4);

    SCRATCH_POS.set(mx + 0.14, QUAY_DECK_Y + 21.05, mz);
    SCRATCH_MAT4.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE);
    mastBarInst.setMatrixAt(i, SCRATCH_MAT4);

    SCRATCH_POS.set(mx + 0.38, QUAY_DECK_Y + 21.02, mz);
    SCRATCH_MAT4.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE);
    lampHeadInst.setMatrixAt(i, SCRATCH_MAT4);
  }
  mastPoleInst.instanceMatrix.needsUpdate = true;
  mastBarInst.instanceMatrix.needsUpdate = true;
  lampHeadInst.instanceMatrix.needsUpdate = true;
  quayGroup.add(mastPoleInst, mastBarInst, lampHeadInst);

  // 5e. Back Terminal Logistics Warehouses (merged into shared quay strut batches!) + Lush Palms!
  quayWhiteStruts.push(
    { p1: [-50.5, QUAY_DECK_Y, -34], p2: [-50.5, QUAY_DECK_Y + 6.4, -34], thicknessX: 9.2, thicknessZ: 24.0 },
    { p1: [-50.5, QUAY_DECK_Y, 18], p2: [-50.5, QUAY_DECK_Y + 6.8, 18], thicknessX: 9.2, thicknessZ: 28.0 },
  );
  quayDarkStruts.push(
    { p1: [-50.5, QUAY_DECK_Y + 6.3, -34], p2: [-50.5, QUAY_DECK_Y + 7.0, -34], thicknessX: 9.8, thicknessZ: 24.6 },
    { p1: [-50.5, QUAY_DECK_Y + 6.7, 18], p2: [-50.5, QUAY_DECK_Y + 7.4, 18], thicknessX: 9.8, thicknessZ: 28.6 },
  );

  // Flush all merged quay strut batches in just 4 ultra-lean draw calls!
  quayGroup.add(buildInstancedStruts(quayDarkStruts, unitBoxGeom, darkSteelMat, false));
  quayGroup.add(buildInstancedStruts(quayYellowStruts, unitBoxGeom, safetyYellowMat, true));
  quayGroup.add(buildInstancedStruts(quayWhiteStruts, unitBoxGeom, craneWhiteMat, false));
  quayGroup.add(buildInstancedStruts(quayAccentStruts, unitBoxGeom, craneVermilionMat, false));

  // Lush coastal tropical palms (graceful arched 7-frond crowns + dense coastal green hedgerow)
  const palmCoords: readonly [number, number][] = [
    [-44.2, -52], [-45.4, -46], [-43.8, -18], [-45.6, -12], [-44.0, -6],
    [-45.2, 0], [-43.9, 36], [-45.5, 42], [-44.2, 48], [-48.2, -50],
    [-48.6, -15], [-47.8, -8], [-48.4, 2], [-48.0, 39], [-47.5, 46],
    [-43.8, -56],
  ];
  const palmCount = palmCoords.length;
  const frondsPerPalm = 7;
  const trunkGeom = registry.track(new THREE.CylinderGeometry(0.16, 0.3, 6.8, 7));
  const trunkMat = registry.track(
    new THREE.MeshStandardMaterial({ color: '#645242', roughness: 0.9, metalness: 0.02 }),
  );
  const trunkInst = new THREE.InstancedMesh(trunkGeom, trunkMat, palmCount);
  const frondBladeGeom = buildArchedPalmFrondGeometry(registry);
  const frondMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#2B6E3E',
      roughness: 0.68,
      metalness: 0.04,
      side: THREE.DoubleSide,
    }),
  );
  const frondInst = new THREE.InstancedMesh(frondBladeGeom, frondMat, palmCount * frondsPerPalm);
  const palmEuler = new THREE.Euler();

  for (let i = 0; i < palmCount; i++) {
    const [px, pz] = palmCoords[i];
    const tiltX = ((i % 5) - 2) * 0.045;
    const tiltZ = (((i * 3) % 5) - 2) * 0.04;
    const hScale = 0.88 + (i % 4) * 0.14;
    palmEuler.set(tiltX, i * 0.8, tiltZ);
    SCRATCH_QUAT.setFromEuler(palmEuler);
    SCRATCH_POS.set(px, QUAY_DECK_Y + 3.3 * hScale, pz);
    SCRATCH_SCALE.set(1, hScale, 1);
    SCRATCH_MAT4.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE);
    trunkInst.setMatrixAt(i, SCRATCH_MAT4);

    // 7 radiating arched natural palm frond blades per crown!
    const crownX = px - Math.sin(tiltZ) * 3.0 * hScale;
    const crownY = QUAY_DECK_Y + 6.55 * hScale;
    const crownZ = pz + Math.sin(tiltX) * 3.0 * hScale;
    for (let f = 0; f < frondsPerPalm; f++) {
      const yaw = (f / frondsPerPalm) * Math.PI * 2 + i * 0.45;
      const pitch = f % 2 === 0 ? -0.18 : 0.12;
      palmEuler.set(pitch, yaw, 0, 'YXZ');
      SCRATCH_QUAT.setFromEuler(palmEuler);
      SCRATCH_POS.set(crownX, crownY, crownZ);
      const fScale = (0.95 + (f % 3) * 0.14) * (0.9 + (i % 3) * 0.08);
      SCRATCH_SCALE.set(fScale, fScale, fScale);
      SCRATCH_MAT4.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE);
      frondInst.setMatrixAt(i * frondsPerPalm + f, SCRATCH_MAT4);
    }
  }
  trunkInst.instanceMatrix.needsUpdate = true;
  frondInst.instanceMatrix.needsUpdate = true;
  quayGroup.add(trunkInst, frondInst);

  // Clean precast concrete port perimeter security wall + low organic coastal shrub border (zero round egg blobs!)
  const perimeterWall = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(0.45, 1.55, 118)),
    quayConcreteMat,
  );
  perimeterWall.position.set(-43.2, QUAY_DECK_Y + 0.78, -2);
  quayGroup.add(perimeterWall);

  // Low layered tropical mangrove/coastal shrubbery tucked naturally along the back perimeter
  const hedgeGeom = registry.track(new THREE.IcosahedronGeometry(1.15, 0));
  const hedgeMat = registry.track(
    new THREE.MeshStandardMaterial({ color: '#24643A', roughness: 0.84, metalness: 0.02 }),
  );
  const hedgeCount = 34;
  const hedgeInst = new THREE.InstancedMesh(hedgeGeom, hedgeMat, hedgeCount);
  for (let i = 0; i < hedgeCount; i++) {
    const hz = -56 + i * 3.35;
    const hx = -44.6 - (i % 3) * 0.9;
    SCRATCH_POS.set(hx, QUAY_DECK_Y + 0.52, hz);
    palmEuler.set(i * 0.7, i * 1.4, i * 0.3);
    SCRATCH_QUAT.setFromEuler(palmEuler);
    SCRATCH_SCALE.set(1.1 + (i % 3) * 0.25, 0.42 + (i % 3) * 0.14, 1.4 + (i % 2) * 0.35);
    SCRATCH_MAT4.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE);
    hedgeInst.setMatrixAt(i, SCRATCH_MAT4);
  }
  hedgeInst.instanceMatrix.needsUpdate = true;
  quayGroup.add(hedgeInst);

  // -------------------------------------------------------------------------
  // 6. Sculpted 14,000-TEU Neo-Panamax Vessel (MV MERIDIAN VANGUARD)
  // -------------------------------------------------------------------------
  const vesselGroup = new THREE.Group();
  vesselGroup.name = 'MV_MERIDIAN_VANGUARD_14000_TEU';
  vesselGroup.position.set(SHIP_CENTER_X, 0, 0);
  scene.add(vesselGroup);

  const hullAntifoulMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#B42822'),
      normalMap: marineSteelPbr.normalMap,
      roughnessMap: marineSteelPbr.roughnessMap,
      roughness: 0.44,
      metalness: 0.24,
    }),
  );
  const hullFreeboardMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#143B64'),
      normalMap: marineSteelPbr.normalMap,
      roughnessMap: marineSteelPbr.roughnessMap,
      roughness: 0.34,
      metalness: 0.42,
    }),
  );
  const hullLiveryMat = registry.track(
    new THREE.MeshStandardMaterial({
      map: hullLiveryTex,
      normalMap: marineSteelPbr.normalMap,
      roughnessMap: marineSteelPbr.roughnessMap,
      roughness: 0.34,
      metalness: 0.34,
    }),
  );
  const deckSteelMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#354B60'),
      normalMap: marineSteelPbr.normalMap,
      roughness: 0.64,
      metalness: 0.32,
    }),
  );
  const bridgeWhiteMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color('#F8FAFC'),
      roughness: 0.3,
      metalness: 0.12,
    }),
  );
  const bridgePortholeMat = registry.track(
    new THREE.MeshStandardMaterial({
      map: bridgeWindowTex,
      roughnessMap: brushedSteelPbr.roughnessMap,
      roughness: 0.32,
      metalness: 0.16,
    }),
  );
  const hullMaterials: THREE.MeshStandardMaterial[] = [
    hullAntifoulMat,
    hullFreeboardMat,
    hullLiveryMat,
    deckSteelMat,
    bridgeWhiteMat,
    bridgePortholeMat,
  ];

  // Visible Red Anti-Fouling Boot-Top Hull (rises cleanly to y=+0.88m above waterline!)
  const lowerHull = buildExtrudedHullSection(6.06, -18.0, 16.7, 2.48, hullAntifoulMat, registry);
  lowerHull.position.y = -1.6;
  vesselGroup.add(lowerHull);

  // Flared Dark-Navy Admiralty Freeboard Hull (0.88m -> 3.22m)
  const upperHull = buildExtrudedHullSection(6.3, -18.4, 17.0, 2.34, hullFreeboardMat, registry);
  upperHull.position.y = 0.88;
  vesselGroup.add(upperHull);

  // Sculpted LatheGeometry Bulbous Bow smoothly integrated into red anti-fouling bow stem
  const bulbPoints: THREE.Vector2[] = [
    new THREE.Vector2(0.01, -2.2),
    new THREE.Vector2(0.68, -1.85),
    new THREE.Vector2(1.14, -1.05),
    new THREE.Vector2(1.22, 0.0),
    new THREE.Vector2(1.04, 1.2),
    new THREE.Vector2(0.62, 2.1),
    new THREE.Vector2(0.01, 2.35),
  ];
  const bulbGeom = registry.track(new THREE.LatheGeometry(bulbPoints, 18));
  bulbGeom.rotateX(Math.PI / 2);
  const bulbousBow = new THREE.Mesh(bulbGeom, hullAntifoulMat);
  bulbousBow.position.set(0, -0.36, -17.95);
  vesselGroup.add(bulbousBow);

  // Port & Starboard Flush Midbody Hull Livery Panels (Navy + White Pinstripe + Red Boot-Top + Plimsoll!)
  const liveryPanelGeom = registry.track(new THREE.PlaneGeometry(19.6, 2.7));
  const stbdLivery = new THREE.Mesh(liveryPanelGeom, hullLiveryMat);
  stbdLivery.position.set(6.41, 1.78, 0.8);
  stbdLivery.rotation.y = Math.PI / 2;
  vesselGroup.add(stbdLivery);

  const portLivery = new THREE.Mesh(liveryPanelGeom, hullLiveryMat);
  portLivery.position.set(-6.41, 1.78, 0.8);
  portLivery.rotation.y = -Math.PI / 2;
  vesselGroup.add(portLivery);

  // Hatch Coaming Cargo Deck + Transverse Lashing Bridges between Bays
  const cargoDeck = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(11.8, 0.24, 21.8)),
    deckSteelMat,
  );
  cargoDeck.position.set(0, SHIP_DECK_Y - 0.12, 0);
  cargoDeck.receiveShadow = true;
  vesselGroup.add(cargoDeck);

  // Steel lashing bridges & cell-guide bulkheads separating the 4 container bays
  const lashingEntries: StrutEntry[] = [];
  for (const lz of [-9.7, -4.85, 0.0, 4.85, 9.7]) {
    lashingEntries.push(
      { p1: [-5.5, SHIP_DECK_Y + 0.1, lz], p2: [-5.5, SHIP_DECK_Y + 2.35, lz], thicknessX: 0.22, thicknessZ: 0.22 },
      { p1: [5.5, SHIP_DECK_Y + 0.1, lz], p2: [5.5, SHIP_DECK_Y + 2.35, lz], thicknessX: 0.22, thicknessZ: 0.22 },
      { p1: [-5.5, SHIP_DECK_Y + 1.8, lz], p2: [5.5, SHIP_DECK_Y + 1.8, lz], thicknessX: 0.18, thicknessZ: 0.22 },
    );
  }
  vesselGroup.add(buildInstancedStruts(lashingEntries, unitBoxGeom, deckSteelMat, false));

  // Raised Flared Forecastle Deck + Ribbed Wave Breakwater + Anchor Winches & Bulwark Rail
  const forecastle = buildExtrudedHullSection(5.5, -18.2, -10.8, 1.12, hullFreeboardMat, registry);
  forecastle.position.y = 3.18;
  vesselGroup.add(forecastle);

  const bowDetailWhite: StrutEntry[] = [
    // Angled wave breakwater shield wall + vertical stiffening ribs
    { p1: [-4.65, 4.78, -11.15], p2: [4.65, 4.78, -11.15], thicknessX: 1.2, thicknessZ: 0.32 },
    { p1: [-3.2, 4.25, -11.45], p2: [-3.2, 5.25, -11.25], thicknessX: 0.18, thicknessZ: 0.42 },
    { p1: [0, 4.25, -11.45], p2: [0, 5.25, -11.25], thicknessX: 0.18, thicknessZ: 0.42 },
    { p1: [3.2, 4.25, -11.45], p2: [3.2, 5.25, -11.25], thicknessX: 0.18, thicknessZ: 0.42 },
    // Forecastle white bow sheer coaming & forward jackstaff mast
    { p1: [0, 4.3, -17.6], p2: [0, 6.45, -17.6], thicknessX: 0.12, thicknessZ: 0.12 },
  ];
  vesselGroup.add(buildInstancedStruts(bowDetailWhite, unitBoxGeom, bridgeWhiteMat, false));

  const bowWinches: StrutEntry[] = [
    // Port & starboard anchor windlasses on forecastle deck
    { p1: [-2.1, 4.32, -14.8], p2: [-2.1, 5.02, -14.8], thicknessX: 1.35, thicknessZ: 1.15 },
    { p1: [2.1, 4.32, -14.8], p2: [2.1, 5.02, -14.8], thicknessX: 1.35, thicknessZ: 1.15 },
    // Recessed bow anchor pockets on hull sides
    { p1: [3.65, 2.55, -15.4], p2: [3.65, 2.0, -15.4], thicknessX: 0.22, thicknessZ: 0.65 },
    { p1: [-3.65, 2.55, -15.4], p2: [-3.65, 2.0, -15.4], thicknessX: 0.22, thicknessZ: 0.65 },
  ];
  vesselGroup.add(buildInstancedStruts(bowWinches, unitBoxGeom, darkSteelMat, false));

  // -------------------------------------------------------------------------
  // 6b. Sculpted 8-Deck White Accommodation Superstructure + Winged Bridge,
  //     Twin SATCOM Radar Domes, Raked Red/Navy Funnel & Orange Free-Fall Lifeboat!
  // -------------------------------------------------------------------------
  const bridgeGroup = new THREE.Group();
  bridgeGroup.position.set(0, SHIP_DECK_Y, 12.4);
  vesselGroup.add(bridgeGroup);

  // 6 Recessed Officer Cabin Decks (Decks 1..6) using crisp dark-glazing maritime porthole texture
  const cabinDecks: readonly [number, number, number, number, number][] = [
    [10.8, 1.32, 4.6, 0.72, 0.0],
    [10.2, 1.28, 4.3, 2.04, 0.06],
    [9.6, 1.24, 4.0, 3.32, 0.12],
    [9.0, 1.2, 3.7, 4.56, 0.18],
    [8.4, 1.18, 3.4, 5.76, 0.22],
    [7.8, 1.16, 3.15, 6.94, 0.24],
  ];
  const cabinDeckInst = new THREE.InstancedMesh(unitBoxGeom, bridgePortholeMat, cabinDecks.length);
  cabinDeckInst.castShadow = true;
  cabinDeckInst.receiveShadow = true;
  for (let i = 0; i < cabinDecks.length; i++) {
    const [w, h, d, y, z] = cabinDecks[i];
    SCRATCH_POS.set(0, y, z);
    SCRATCH_QUAT.identity();
    SCRATCH_SCALE.set(w, h, d);
    SCRATCH_MAT4.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE);
    cabinDeckInst.setMatrixAt(i, SCRATCH_MAT4);
  }
  cabinDeckInst.instanceMatrix.needsUpdate = true;
  bridgeGroup.add(cabinDeckInst);

  // Crisp White Architectural Overhang Balcony Slabs, Winged Navigation Bridge (Deck 7),
  // Compass Deck Penthouse (Deck 8), Bridge Wing Support Struts & Exterior Stairways (1 draw call!)
  const bridgeArchWhite: StrutEntry[] = [];
  for (let i = 0; i < cabinDecks.length; i++) {
    const [w, h, d, y, z] = cabinDecks[i];
    // Cantilevered white overhang floor slab creating crisp horizontal deck shadow grooves!
    bridgeArchWhite.push({
      p1: [0, y + h * 0.5 - 0.08, z],
      p2: [0, y + h * 0.5 + 0.14, z],
      thicknessX: w + 0.62,
      thicknessZ: d + 0.52,
    });
  }
  // Deck 7: Wide Cantilevered Winged Navigation Bridge (13.6m beam overhang with docking wings!)
  bridgeArchWhite.push(
    // Lower bridge skirt & wing floor slab
    { p1: [0, 7.56, -0.22], p2: [0, 8.02, -0.22], thicknessX: 13.8, thicknessZ: 2.65 },
    // Bridge overhanging sun-visor roof slab
    { p1: [0, 8.76, -0.3], p2: [0, 9.04, -0.3], thicknessX: 14.1, thicknessZ: 2.95 },
    // Wing structural angled support knee struts beneath port & starboard bridge wings
    { p1: [-3.9, 6.2, -0.22], p2: [-6.65, 7.65, -0.22], thicknessX: 0.28, thicknessZ: 0.55 },
    { p1: [3.9, 6.2, -0.22], p2: [6.65, 7.65, -0.22], thicknessX: 0.28, thicknessZ: 0.55 },
    // Deck 8: Compass Deck Chartroom Penthouse
    { p1: [0, 9.04, 0.12], p2: [0, 9.96, 0.12], thicknessX: 6.4, thicknessZ: 2.45 },
    { p1: [0, 9.96, 0.12], p2: [0, 10.16, 0.12], thicknessX: 6.8, thicknessZ: 2.75 },
    // Exterior accommodation zigzag stair flights on starboard & port facades
    { p1: [5.45, 0.72, -1.1], p2: [5.15, 2.04, 1.0], thicknessX: 0.2, thicknessZ: 0.22 },
    { p1: [5.15, 2.04, 1.0], p2: [4.85, 3.32, -1.0], thicknessX: 0.2, thicknessZ: 0.22 },
    { p1: [4.85, 3.32, -1.0], p2: [4.55, 4.56, 0.9], thicknessX: 0.2, thicknessZ: 0.22 },
    { p1: [4.55, 4.56, 0.9], p2: [4.25, 5.76, -0.9], thicknessX: 0.2, thicknessZ: 0.22 },
    // Twin SATCOM radome pedestals on Compass Deck
    { p1: [-2.25, 10.14, -0.15], p2: [-2.25, 10.62, -0.15], thicknessX: 0.42, thicknessZ: 0.42 },
    { p1: [2.25, 10.14, -0.15], p2: [2.25, 10.62, -0.15], thicknessX: 0.42, thicknessZ: 0.42 },
  );
  bridgeGroup.add(buildInstancedStruts(bridgeArchWhite, unitBoxGeom, bridgeWhiteMat, true));

  // Recessed Dark Tinted Navigation Bridge Panoramic Windows + Vertical Charcoal Mullions!
  const bridgeWindowBand = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(13.45, 0.74, 2.46)),
    cabinGlassMat,
  );
  bridgeWindowBand.position.set(0, 8.39, -0.22);
  bridgeGroup.add(bridgeWindowBand);

  const mullionEntries: StrutEntry[] = [];
  for (let mx = -6.4; mx <= 6.45; mx += 1.28) {
    mullionEntries.push({
      p1: [mx, 8.0, -1.47],
      p2: [mx, 8.78, -1.47],
      thicknessX: 0.1,
      thicknessZ: 0.1,
    });
  }
  bridgeGroup.add(buildInstancedStruts(mullionEntries, unitBoxGeom, darkSteelMat, false));

  // Twin White Geodesic SATCOM / Radar Radomes on Compass Deck (1 draw call!)
  const radomeGeom = registry.track(new THREE.SphereGeometry(0.56, 12, 10));
  const radomeInst = new THREE.InstancedMesh(radomeGeom, bridgeWhiteMat, 2);
  for (let i = 0; i < 2; i++) {
    SCRATCH_POS.set(i === 0 ? -2.25 : 2.25, 11.02, -0.15);
    SCRATCH_QUAT.identity();
    SCRATCH_SCALE.set(1, 1, 1);
    SCRATCH_MAT4.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE);
    radomeInst.setMatrixAt(i, SCRATCH_MAT4);
  }
  radomeInst.instanceMatrix.needsUpdate = true;
  bridgeGroup.add(radomeInst);

  // Swept Signal / Radar Mast + Rotating Vermilion X-Band Scanner Bar
  const radarMast = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.12, 0.32, 4.6, 8)),
    bridgeWhiteMat,
  );
  radarMast.position.set(0, 12.2, 0.15);
  radarMast.rotation.x = 0.08;
  bridgeGroup.add(radarMast);

  const radarBar = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(3.4, 0.16, 0.22)),
    craneVermilionMat,
  );
  radarBar.position.set(0, 13.45, 0.25);
  bridgeGroup.add(radarBar);

  // Tall Sculpted Raked Red/Navy Meridian Exhaust Funnel Stack (clearly silhouetted above bridge!)
  const funnelGroup = new THREE.Group();
  funnelGroup.position.set(0, 6.2, 2.72);
  funnelGroup.rotation.x = 0.12;
  bridgeGroup.add(funnelGroup);

  const funnelLower = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(1.18, 1.56, 4.4, 14)),
    hullFreeboardMat,
  );
  funnelLower.scale.set(0.82, 1, 1.24);
  funnelLower.position.y = 1.1;
  funnelLower.castShadow = true;
  funnelGroup.add(funnelLower);

  const funnelBand = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(1.08, 1.2, 1.45, 14)),
    craneVermilionMat,
  );
  funnelBand.scale.set(0.82, 1, 1.24);
  funnelBand.position.y = 3.95;
  funnelGroup.add(funnelBand);

  const funnelCap = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.96, 1.08, 0.72, 14)),
    darkSteelMat,
  );
  funnelCap.scale.set(0.82, 1, 1.24);
  funnelCap.position.y = 5.0;
  funnelGroup.add(funnelCap);

  // Orange Free-Fall Stern Lifeboat on Inclined Launch Skid + Port/Starboard Davit Lifeboats!
  const lifeboatGeom = registry.track(new THREE.CapsuleGeometry(0.44, 1.75, 6, 10));
  lifeboatGeom.rotateX(Math.PI / 2);
  const lifeboatInst = new THREE.InstancedMesh(lifeboatGeom, craneVermilionMat, 3);
  const lbEuler = new THREE.Euler();
  // Port & Starboard enclosed SOLAS wing lifeboats
  const lbConfigs: ReadonlyArray<[number, number, number, number]> = [
    [-5.35, 3.65, 0.85, 0],
    [5.35, 3.65, 0.85, 0],
    // Orange Free-Fall Stern Lifeboat angled on aft stern launch ramp!
    [2.1, 2.95, 3.55, 0.58],
  ];
  for (let i = 0; i < lbConfigs.length; i++) {
    const [lx, ly, lz, pitch] = lbConfigs[i];
    SCRATCH_POS.set(lx, ly, lz);
    lbEuler.set(pitch, 0, 0);
    SCRATCH_QUAT.setFromEuler(lbEuler);
    SCRATCH_SCALE.set(1, 1, 1);
    SCRATCH_MAT4.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE);
    lifeboatInst.setMatrixAt(i, SCRATCH_MAT4);
  }
  lifeboatInst.instanceMatrix.needsUpdate = true;
  bridgeGroup.add(lifeboatInst);

  // -------------------------------------------------------------------------
  // 7. Onboard Corrugated PBR Container Stacks (3 InstancedMeshes = 3 draw calls!)
  //    Preserves 100% interactive SOLAS GM / heel / container click picking!
  // -------------------------------------------------------------------------
  const containerGeom = registry.track(
    new THREE.BoxGeometry(CONTAINER_WIDTH_M, CONTAINER_HEIGHT_M, CONTAINER_LENGTH_M),
  );
  const dryMat = registry.track(
    new THREE.MeshStandardMaterial({
      map: dryLiveryTex,
      normalMap: corrugatedPbr.normalMap,
      roughnessMap: corrugatedPbr.roughnessMap,
      roughness: 0.5,
      metalness: 0.32,
    }),
  );
  const reeferMat = registry.track(
    new THREE.MeshStandardMaterial({
      map: reeferLiveryTex,
      normalMap: corrugatedPbr.normalMap,
      roughnessMap: corrugatedPbr.roughnessMap,
      roughness: 0.36,
      metalness: 0.22,
    }),
  );
  const hazmatMat = registry.track(
    new THREE.MeshStandardMaterial({
      map: hazmatLiveryTex,
      normalMap: corrugatedPbr.normalMap,
      roughnessMap: corrugatedPbr.roughnessMap,
      roughness: 0.42,
      metalness: 0.34,
    }),
  );
  const containerMaterials: Record<PortContainerKind, THREE.MeshStandardMaterial> = {
    'dry-40': dryMat,
    'reefer-40': reeferMat,
    'hazmat-imo3': hazmatMat,
  };

  const containerInstancedDry = new THREE.InstancedMesh(containerGeom, dryMat, VESSEL_MAX_SLOTS);
  const containerInstancedReefer = new THREE.InstancedMesh(containerGeom, reeferMat, VESSEL_MAX_SLOTS);
  const containerInstancedHazmat = new THREE.InstancedMesh(containerGeom, hazmatMat, VESSEL_MAX_SLOTS);
  for (const inst of [containerInstancedDry, containerInstancedReefer, containerInstancedHazmat]) {
    inst.castShadow = true;
    inst.receiveShadow = true;
    inst.count = 0;
    vesselGroup.add(inst);
  }

  // Single Raycast Hit-Box for All 20 (bay, col) Vessel Columns
  const bayHitMesh = new THREE.Mesh(
    registry.track(
      new THREE.BoxGeometry(
        VESSEL_COL_COUNT * COL_SPACING_M,
        7.6,
        VESSEL_BAY_COUNT * BAY_SPACING_M,
      ),
    ),
    registry.track(
      new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
        colorWrite: false,
      }),
    ),
  );
  bayHitMesh.position.set(0, SHIP_DECK_Y + 3.8, 0);
  vesselGroup.add(bayHitMesh);

  // Glowing Cyan Slot Hover Wireframe Highlight
  const hoverHighlightMesh = new THREE.Mesh(
    registry.track(
      new THREE.BoxGeometry(
        CONTAINER_WIDTH_M + 0.16,
        CONTAINER_HEIGHT_M + 0.12,
        CONTAINER_LENGTH_M + 0.16,
      ),
    ),
    registry.track(
      new THREE.MeshBasicMaterial({
        color: '#38BDF8',
        transparent: true,
        opacity: 0.34,
        wireframe: false,
        depthWrite: false,
      }),
    ),
  );
  hoverHighlightMesh.visible = false;
  vesselGroup.add(hoverHighlightMesh);

  // -------------------------------------------------------------------------
  // 8. Shader #4: VolumetricFieldGLSL — X-Ray GM / KG / KM Hydrostatic Stability Rig
  // -------------------------------------------------------------------------
  const xrayRoot = new THREE.Group();
  xrayRoot.name = 'SOLAS_HYDROSTATICS_VOLUMETRIC_RIG';
  vesselGroup.add(xrayRoot);

  const buoyancyFieldMat = registry.track(
    createVolumetricFieldMaterial({
      mode: 'fresnel-barrier',
      primaryColorHex: '#0EA5E9',
      accentColorHex: '#F59E0B',
      opacity: 0.14,
      additive: true,
    }),
  );

  // Waterline Buoyancy & Hydrostatic Righting Envelope (always mounted so activeCustomShaders === 4!)
  const envGeom = registry.track(new THREE.CylinderGeometry(6.8, 6.2, 2.2, 28, 1, true));
  const buoyancyEnvelope = new THREE.Mesh(envGeom, buoyancyFieldMat);
  buoyancyEnvelope.position.set(0, 1.0, 0);
  xrayRoot.add(buoyancyEnvelope);

  const gmBarMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#10B981',
      emissive: '#10B981',
      emissiveIntensity: 1.25,
      roughness: 0.2,
    }),
  );
  const gmBar = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.24, 0.24, 1.0, 12)),
    gmBarMat,
  );
  gmBar.position.set(0, 4.5, -13.5);
  gmBar.visible = false;
  xrayRoot.add(gmBar);

  const markerGeom = registry.track(new THREE.SphereGeometry(0.62, 14, 10));
  const kbMarker = new THREE.Mesh(
    markerGeom,
    registry.track(
      new THREE.MeshStandardMaterial({
        color: '#38BDF8',
        emissive: '#0284C7',
        emissiveIntensity: 1.3,
      }),
    ),
  );
  kbMarker.position.set(0, 1.2, -13.5);
  kbMarker.visible = false;
  xrayRoot.add(kbMarker);

  const kgMarker = new THREE.Mesh(
    markerGeom,
    registry.track(
      new THREE.MeshStandardMaterial({
        color: '#F59E0B',
        emissive: '#D97706',
        emissiveIntensity: 1.4,
      }),
    ),
  );
  kgMarker.position.set(0, 3.2, -13.5);
  kgMarker.visible = false;
  xrayRoot.add(kgMarker);

  const kmMarker = new THREE.Mesh(
    markerGeom,
    registry.track(
      new THREE.MeshStandardMaterial({
        color: '#10B981',
        emissive: '#059669',
        emissiveIntensity: 1.4,
      }),
    ),
  );
  kmMarker.position.set(0, 6.2, -13.5);
  kmMarker.visible = false;
  xrayRoot.add(kmMarker);

  const rightingArc = new THREE.Mesh(
    registry.track(new THREE.TorusGeometry(4.2, 0.14, 8, 32, Math.PI)),
    buoyancyFieldMat,
  );
  rightingArc.position.set(0, 3.6, -13.5);
  rightingArc.visible = false;
  xrayRoot.add(rightingArc);

  // -------------------------------------------------------------------------
  // 9. Three (3) Re-Sculpted Super-Post-Panamax Lattice STS Gantry Cranes
  // -------------------------------------------------------------------------
  const craneSharedMats = {
    vermilion: craneVermilionMat,
    whitePaint: craneWhiteMat,
    darkSteel: darkSteelMat,
    hazardStripe: hazardStripeMat,
    spreaderYellow: safetyYellowMat,
    cableMat,
    cabinGlass: cabinGlassMat,
    ledUnlocked: ledUnlockedMat,
    floodlampEmissive: floodlampEmissiveMat,
    beaconEmissive: beaconEmissiveMat,
  };
  const crane0 = buildLatticeStsCrane(0, unitBoxGeom, quadCableGeom, craneSharedMats, registry);
  const crane1 = buildLatticeStsCrane(1, unitBoxGeom, quadCableGeom, craneSharedMats, registry);
  const crane2 = buildLatticeStsCrane(2, unitBoxGeom, quadCableGeom, craneSharedMats, registry);
  crane0.root.position.z = CRANE_HOME_Z[0];
  crane1.root.position.z = CRANE_HOME_Z[1];
  crane2.root.position.z = 11.4;
  scene.add(crane0.root, crane1.root, crane2.root);

  // -------------------------------------------------------------------------
  // 10. Two Sculpted Articulated Harbour Azimuth-Stern-Drive (ASD) Tugboats
  // -------------------------------------------------------------------------
  const tug1Built = buildHarbourTugboat(
    hullFreeboardMat,
    craneVermilionMat,
    bridgeWhiteMat,
    deckSteelMat,
    cabinGlassMat,
    rubberFenderMat,
    wakeFoamTex,
    registry,
  );
  const tug2Built = buildHarbourTugboat(
    darkSteelMat,
    safetyYellowMat,
    bridgeWhiteMat,
    deckSteelMat,
    cabinGlassMat,
    rubberFenderMat,
    wakeFoamTex,
    registry,
  );
  scene.add(tug1Built.group, tug2Built.group);

  const tugboats: [TugboatActor, TugboatActor] = [
    {
      // Primary Articulated ASD Harbor Tugboat driven dynamically by portActivityDirector!
      ...tug1Built,
      centerX: 21.0,
      centerZ: -11.5,
      baseRadiusX: 6.5,
      baseRadiusZ: 12.5,
      phaseOffset: 2.35,
      angularSpeed: 0.14,
      wakeStrength: 1.0,
    },
    {
      ...tug2Built,
      centerX: 38.0,
      centerZ: 16.0,
      baseRadiusX: 14.0,
      baseRadiusZ: 24.0,
      phaseOffset: 3.1,
      angularSpeed: -0.11,
      wakeStrength: 0.9,
    },
  ];

  return {
    skyMat,
    waterMat,
    estuaryHeadland,
    vesselGroup,
    hullMaterials,
    radarBar,
    containerInstancedDry,
    containerInstancedReefer,
    containerInstancedHazmat,
    containerMaterials,
    containerGeom,
    bayHitMesh,
    hoverHighlightMesh,
    cranes: [crane0, crane1, crane2],
    ledLockedMat,
    ledUnlockedMat,
    tugboats,
    xrayRig: {
      root: xrayRoot,
      buoyancyFieldMat,
      buoyancyEnvelope,
      gmBar,
      gmBarMat,
      kgMarker,
      kmMarker,
      kbMarker,
      rightingArc,
    },
    nightEmissiveMats,
  };
}

/**
 * Synchronizes the 3 onboard container InstancedMeshes (DRY / REEFER / HAZMAT)
 * strictly outside rAF (called only when container array changes — dirty-check discipline!).
 */
export function syncVesselContainerInstances(
  world: BuiltPortWorld,
  containers: readonly PortContainer[],
): void {
  let dryIdx = 0;
  let reeferIdx = 0;
  let hazmatIdx = 0;

  for (let i = 0; i < containers.length; i++) {
    const c = containers[i];
    const p = getSlotLocalPosition(c.bay, c.col, c.tier);
    SCRATCH_POS.set(p.x, p.y, p.z);
    SCRATCH_QUAT.identity();
    SCRATCH_SCALE.set(1, 1, 1);
    SCRATCH_MAT4.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE);

    if (c.kind === 'dry-40') {
      world.containerInstancedDry.setMatrixAt(dryIdx, SCRATCH_MAT4);
      SCRATCH_COLOR.set(c.colorHex);
      world.containerInstancedDry.setColorAt(dryIdx, SCRATCH_COLOR);
      dryIdx += 1;
    } else if (c.kind === 'reefer-40') {
      world.containerInstancedReefer.setMatrixAt(reeferIdx, SCRATCH_MAT4);
      reeferIdx += 1;
    } else {
      world.containerInstancedHazmat.setMatrixAt(hazmatIdx, SCRATCH_MAT4);
      hazmatIdx += 1;
    }
  }

  world.containerInstancedDry.count = dryIdx;
  world.containerInstancedReefer.count = reeferIdx;
  world.containerInstancedHazmat.count = hazmatIdx;

  world.containerInstancedDry.instanceMatrix.needsUpdate = true;
  if (world.containerInstancedDry.instanceColor) {
    world.containerInstancedDry.instanceColor.needsUpdate = true;
  }
  world.containerInstancedReefer.instanceMatrix.needsUpdate = true;
  world.containerInstancedHazmat.instanceMatrix.needsUpdate = true;
}

/**
 * Updates the X-Ray Hydrostatic GM / KG / KM rig & hull translucency cleanly
 * outside rAF whenever stability or xrayMode changes.
 */
export function syncHydrostaticXrayVisuals(
  world: BuiltPortWorld,
  stability: VesselStabilityReport,
  xrayActive: boolean,
): void {
  const { xrayRig, hullMaterials } = world;

  for (let i = 0; i < hullMaterials.length; i++) {
    const mat = hullMaterials[i];
    mat.transparent = xrayActive;
    mat.opacity = xrayActive ? 0.28 : 1.0;
    mat.depthWrite = !xrayActive;
    mat.needsUpdate = true;
  }

  // Subtle waterline aura in normal daylight; bold holographic barrier in X-Ray GM mode!
  xrayRig.buoyancyFieldMat.uniforms.uOpacity.value = xrayActive ? 0.88 : 0.08;
  xrayRig.gmBar.visible = xrayActive;
  xrayRig.kbMarker.visible = xrayActive;
  xrayRig.kgMarker.visible = xrayActive;
  xrayRig.kmMarker.visible = xrayActive;
  xrayRig.rightingArc.visible = xrayActive;

  // Map physical KG and KM above keel into visible bow-section scale
  const kgY = Math.max(1.2, stability.cgY * 1.15);
  const kmY = Math.max(kgY + 0.3, stability.kmMeters * 1.15);
  const gmSpan = Math.max(0.25, kmY - kgY);

  xrayRig.kgMarker.position.y = kgY;
  xrayRig.kmMarker.position.y = kmY;
  xrayRig.gmBar.position.y = (kgY + kmY) * 0.5;
  xrayRig.gmBar.scale.set(1, gmSpan, 1);

  const gmHex =
    stability.verdict === 'CRITICAL'
      ? '#EF4444'
      : stability.verdict === 'ADVISORY'
        ? '#F59E0B'
        : '#10B981';
  xrayRig.gmBarMat.color.set(gmHex);
  xrayRig.gmBarMat.emissive.set(gmHex);
  (xrayRig.buoyancyFieldMat.uniforms.uPrimaryColor.value as THREE.Color).set(
    stability.verdict === 'CRITICAL' ? '#EF4444' : '#0EA5E9',
  );
  (xrayRig.buoyancyFieldMat.uniforms.uAccentColor.value as THREE.Color).set(
    stability.verdict === 'CRITICAL' ? '#F97316' : '#F59E0B',
  );

  // Sync container mesh opacity slightly in X-Ray mode so G/M vectors shine through
  for (const kind of ['dry-40', 'reefer-40', 'hazmat-imo3'] as const) {
    const m = world.containerMaterials[kind];
    m.transparent = xrayActive;
    m.opacity = xrayActive ? 0.58 : 1.0;
    m.needsUpdate = true;
  }
}

/**
 * Helper to create a carried/waiting crane container mesh reusing shared PBR materials.
 */
export function createCraneLiftContainerMesh(
  world: BuiltPortWorld,
  container: PortContainer,
): THREE.Mesh {
  const mat = world.containerMaterials[container.kind];
  const mesh = new THREE.Mesh(world.containerGeom, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
