import * as THREE from 'three';
import { DisposableRegistry } from '../graphics';
import {
  CONTAINER_HEIGHT_M,
  CONTAINER_LENGTH_M,
  CONTAINER_WIDTH_M,
  CRANE_BOOM_Y,
  QUAY_DECK_Y,
  SPREADER_HEIGHT_M,
} from './maritimePort3dEngine';
import type { BuiltPortWorld } from './portSceneBuilder';
import {
  AGV_LANE_PRIMARY_X,
  type PortLivingChoreographyFrame,
} from './portActivityDirector';

export interface LivingCommanderRig {
  readonly root: THREE.Group;
  readonly torsoGroup: THREE.Group;
  readonly headGroup: THREE.Group;
  readonly leftArmPivot: THREE.Group;
  readonly leftForearmPivot: THREE.Group;
  readonly rightArmPivot: THREE.Group;
  readonly rightForearmPivot: THREE.Group;
  readonly tabletScreenMat: THREE.MeshStandardMaterial;
  readonly consoleGlowMat: THREE.MeshStandardMaterial;
  readonly beaconMat: THREE.MeshStandardMaterial;
  readonly roofBeaconMesh: THREE.Mesh;
}

export interface LivingAgvRig {
  readonly root: THREE.Group;
  readonly wheels: THREE.Group[];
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
  readonly balconyGroup: THREE.Group;
  readonly commander: LivingCommanderRig;
  readonly berthLaserMat: THREE.MeshBasicMaterial;
  readonly heroHoistContainer: THREE.Group;
  readonly heroHoistGlowMat: THREE.MeshStandardMaterial;
  readonly agvs: readonly [LivingAgvRig, LivingAgvRig, LivingAgvRig];
  readonly agvLaneGuideMat: THREE.MeshStandardMaterial;
  readonly drone: LivingDroneRig;
}

// Pre-allocated scratch helpers (zero per-frame allocations!)
const SCRATCH_MAT4 = new THREE.Matrix4();
const SCRATCH_POS = new THREE.Vector3();
const SCRATCH_QUAT = new THREE.Quaternion();
const SCRATCH_SCALE = new THREE.Vector3();

function createDispatchConsoleTexture(registry: DisposableRegistry): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#061526';
    ctx.fillRect(0, 0, 512, 256);

    // Subtle telemetry grid
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= 512; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 256);
      ctx.stroke();
    }
    for (let y = 0; y <= 256; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
    }

    // Header bar
    ctx.fillStyle = '#0EA5E9';
    ctx.fillRect(14, 14, 484, 28);
    ctx.fillStyle = '#041220';
    ctx.font = 'bold 16px monospace';
    ctx.fillText('VNCMT CM-04  LIVE PORT DISPATCH  STS / AGV / LIDAR', 24, 34);

    // Left panel: vessel container bay map
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 2;
    ctx.strokeRect(18, 56, 210, 180);
    const colors = ['#38BDF8', '#10B981', '#F59E0B', '#E2E8F0'];
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 6; c++) {
        ctx.fillStyle = colors[(r * 3 + c) % colors.length];
        ctx.fillRect(28 + c * 31, 70 + r * 28, 25, 20);
      }
    }

    // Right panel: radar & crane telemetry sine wave
    ctx.strokeStyle = '#22D3EE';
    ctx.strokeRect(244, 56, 250, 180);
    ctx.beginPath();
    ctx.strokeStyle = '#10B981';
    ctx.lineWidth = 3;
    for (let i = 0; i <= 40; i++) {
      const px = 258 + i * 5.5;
      const py = 148 + Math.sin(i * 0.45) * 42 * Math.cos(i * 0.14);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();

    // Radar sweep circles
    ctx.strokeStyle = 'rgba(34, 211, 238, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(432, 118, 34, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(432, 118, 18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#38BDF8';
    ctx.fillRect(260, 206, 218, 14);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  registry.track(tex);
  return tex;
}

/**
 * Builds an expressive, proportionally sculpted 3D Human Port Operations Commander:
 * - Strictly open, bright front face (+Z): hair dome tilted cleanly backward, white hard hat
 *   perched cleanly above the forehead, distinct 3D eyes (sclera + dark iris + white catchlight),
 *   arched eyebrows, nose, warm smiling mouth, and radio comms headset.
 * - High-visibility lime-yellow safety vest with reflective bands over navy uniform shirt.
 * - Articulated head, torso, shoulders, forearms, and illuminated manifest tablet.
 */
function buildPortCommander(registry: DisposableRegistry): LivingCommanderRig {
  const root = new THREE.Group();
  root.name = 'PORT_OPERATIONS_COMMANDER';

  // Materials (Zero PointLights — subtle balanced emissive keeps face & vest bright!)
  const skinMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#F2C9A8',
      emissive: '#59331C',
      emissiveIntensity: 0.18,
      roughness: 0.56,
      metalness: 0.02,
    }),
  );
  const hairMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#221A17',
      roughness: 0.82,
      metalness: 0.04,
    }),
  );
  const hardHatMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#F8FAFC',
      emissive: '#CBD5E1',
      emissiveIntensity: 0.12,
      roughness: 0.28,
      metalness: 0.14,
    }),
  );
  const hatStripeMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#0EA5E9',
      emissive: '#38BDF8',
      emissiveIntensity: 0.55,
      roughness: 0.25,
    }),
  );
  const vestMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#D4F52C',
      emissive: '#9AB810',
      emissiveIntensity: 0.26,
      roughness: 0.45,
      metalness: 0.06,
    }),
  );
  const reflectiveMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#F8FAFC',
      emissive: '#E2E8F0',
      emissiveIntensity: 0.42,
      roughness: 0.22,
      metalness: 0.45,
    }),
  );
  const uniformNavyMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#173657',
      roughness: 0.62,
      metalness: 0.08,
    }),
  );
  const trouserMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#112236',
      roughness: 0.72,
      metalness: 0.06,
    }),
  );
  const bootMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#0F172A',
      roughness: 0.65,
      metalness: 0.18,
    }),
  );
  const scleraMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      emissive: '#F1F5F9',
      emissiveIntensity: 0.22,
      roughness: 0.2,
    }),
  );
  const irisMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#0F172A',
      roughness: 0.18,
      metalness: 0.1,
    }),
  );
  const catchlightMat = registry.track(
    new THREE.MeshBasicMaterial({ color: '#FFFFFF' }),
  );
  const lipMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#B56358',
      roughness: 0.55,
    }),
  );
  const headsetMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#1E293B',
      roughness: 0.35,
      metalness: 0.58,
    }),
  );
  const tabletBodyMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#0F172A',
      roughness: 0.32,
      metalness: 0.6,
    }),
  );
  const tabletScreenMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#38BDF8',
      emissive: '#22D3EE',
      emissiveIntensity: 0.75,
      roughness: 0.18,
    }),
  );
  const consoleGlowMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#22D3EE',
      emissive: '#0EA5E9',
      emissiveIntensity: 0.9,
      roughness: 0.2,
    }),
  );
  const beaconMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#F59E0B',
      emissive: '#F59E0B',
      emissiveIntensity: 1.2,
      roughness: 0.22,
    }),
  );

  // Lower body: legs & boots grounded squarely at y = 0
  const legGeom = registry.track(new THREE.CapsuleGeometry(0.11, 0.72, 6, 10));
  const bootGeom = registry.track(new THREE.BoxGeometry(0.2, 0.14, 0.32));
  for (const sx of [-0.15, 0.15]) {
    const leg = new THREE.Mesh(legGeom, trouserMat);
    leg.position.set(sx, 0.52, 0);
    root.add(leg);

    const boot = new THREE.Mesh(bootGeom, bootMat);
    boot.position.set(sx, 0.07, 0.04);
    root.add(boot);
  }

  // Pelvis & Belt
  const pelvis = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(0.52, 0.22, 0.3)),
    trouserMat,
  );
  pelvis.position.set(0, 0.96, 0);
  root.add(pelvis);

  // Articulated Torso Group (breathing & lean)
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 1.04, 0);
  root.add(torsoGroup);

  // Navy shirt inner torso + High-Vis Safety Vest shell
  const shirtChest = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(0.56, 0.68, 0.32)),
    uniformNavyMat,
  );
  shirtChest.position.set(0, 0.36, 0);
  torsoGroup.add(shirtChest);

  const safetyVest = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(0.60, 0.62, 0.35)),
    vestMat,
  );
  safetyVest.position.set(0, 0.34, 0.005);
  torsoGroup.add(safetyVest);

  // Crisp silver-white horizontal & vertical reflective vest stripes
  const stripeHGeom = registry.track(new THREE.BoxGeometry(0.62, 0.065, 0.37));
  for (const sy of [0.16, 0.34]) {
    const sh = new THREE.Mesh(stripeHGeom, reflectiveMat);
    sh.position.set(0, sy, 0.005);
    torsoGroup.add(sh);
  }
  const stripeVGeom = registry.track(new THREE.BoxGeometry(0.065, 0.58, 0.37));
  for (const sx of [-0.17, 0.17]) {
    const sv = new THREE.Mesh(stripeVGeom, reflectiveMat);
    sv.position.set(sx, 0.36, 0.005);
    torsoGroup.add(sv);
  }

  // Radio clipped to chest vest
  const chestRadio = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(0.08, 0.14, 0.06)),
    headsetMat,
  );
  chestRadio.position.set(0.18, 0.52, 0.20);
  torsoGroup.add(chestRadio);

  // Neck
  const neck = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.095, 0.11, 0.18, 12)),
    skinMat,
  );
  neck.position.set(0, 0.76, 0.01);
  torsoGroup.add(neck);

  // Articulated Head Group (open, bright, expressive +Z front face!)
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.02, 0.02);
  torsoGroup.add(headGroup);

  const headMesh = new THREE.Mesh(
    registry.track(new THREE.SphereGeometry(0.27, 20, 16)),
    skinMat,
  );
  headMesh.scale.set(0.95, 1.07, 0.96);
  headGroup.add(headMesh);

  // Back-tilted hair dome strictly BEHIND forehead (NEVER covers +Z face!)
  const hairDome = new THREE.Mesh(
    registry.track(new THREE.SphereGeometry(0.285, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.46)),
    hairMat,
  );
  hairDome.position.set(0, 0.04, -0.09);
  hairDome.rotation.x = -0.64;
  headGroup.add(hairDome);

  // White Port Safety Hard Hat perched cleanly above forehead + cyan stripe + top crest
  const hatGroup = new THREE.Group();
  hatGroup.position.set(0, 0.11, -0.02);
  hatGroup.rotation.x = -0.18;
  headGroup.add(hatGroup);

  const hatShell = new THREE.Mesh(
    registry.track(new THREE.SphereGeometry(0.30, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.48)),
    hardHatMat,
  );
  hatGroup.add(hatShell);

  const hatRidge = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(0.11, 0.08, 0.42)),
    hardHatMat,
  );
  hatRidge.position.set(0, 0.27, 0.02);
  hatGroup.add(hatRidge);

  const hatStripe = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.302, 0.305, 0.042, 18, 1, true)),
    hatStripeMat,
  );
  hatStripe.position.set(0, 0.055, 0);
  hatGroup.add(hatStripe);

  // Forward sun peak brim clearly ABOVE brow line so eyes & forehead stay 100% open
  const hatBrim = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.31, 0.33, 0.03, 18, 1, false, -Math.PI * 0.38, Math.PI * 0.76)),
    hardHatMat,
  );
  hatBrim.position.set(0, 0.03, 0.07);
  hatBrim.rotation.x = -0.1;
  hatGroup.add(hatBrim);

  // Distinct 3D Eyes: White Sclera + Dark Iris + Bright Specular Catchlight
  const scleraGeom = registry.track(new THREE.SphereGeometry(0.045, 10, 8));
  const irisGeom = registry.track(new THREE.SphereGeometry(0.026, 10, 8));
  const catchGeom = registry.track(new THREE.SphereGeometry(0.011, 6, 6));
  const browGeom = registry.track(new THREE.BoxGeometry(0.095, 0.024, 0.026));

  for (const side of [-1, 1] as const) {
    const ex = side * 0.092;
    const sclera = new THREE.Mesh(scleraGeom, scleraMat);
    sclera.position.set(ex, 0.018, 0.228);
    headGroup.add(sclera);

    const iris = new THREE.Mesh(irisGeom, irisMat);
    iris.position.set(ex, 0.018, 0.260);
    headGroup.add(iris);

    const catchlight = new THREE.Mesh(catchGeom, catchlightMat);
    catchlight.position.set(ex + 0.012, 0.032, 0.277);
    headGroup.add(catchlight);

    const brow = new THREE.Mesh(browGeom, hairMat);
    brow.position.set(ex, 0.088, 0.236);
    brow.rotation.z = -side * 0.14;
    headGroup.add(brow);
  }

  // Sculpted 3D Nose
  const nose = new THREE.Mesh(
    registry.track(new THREE.CapsuleGeometry(0.024, 0.048, 4, 8)),
    skinMat,
  );
  nose.position.set(0, -0.025, 0.258);
  nose.rotation.x = -0.22;
  headGroup.add(nose);

  // Warm Smiling Mouth (upward arc)
  const smile = new THREE.Mesh(
    registry.track(new THREE.TorusGeometry(0.056, 0.014, 6, 12, Math.PI)),
    lipMat,
  );
  smile.position.set(0, -0.092, 0.232);
  smile.rotation.z = Math.PI;
  headGroup.add(smile);

  // Ears + Comms Radio Headset + Side Boom Mic
  const earGeom = registry.track(new THREE.SphereGeometry(0.048, 8, 8));
  const muffGeom = registry.track(new THREE.CylinderGeometry(0.068, 0.068, 0.045, 12));
  muffGeom.rotateZ(Math.PI / 2);
  for (const side of [-1, 1] as const) {
    const ear = new THREE.Mesh(earGeom, skinMat);
    ear.position.set(side * 0.245, -0.01, 0.0);
    headGroup.add(ear);

    const muff = new THREE.Mesh(muffGeom, headsetMat);
    muff.position.set(side * 0.272, -0.005, -0.01);
    headGroup.add(muff);
  }
  const headsetLed = new THREE.Mesh(
    registry.track(new THREE.TorusGeometry(0.045, 0.008, 6, 12)),
    hatStripeMat,
  );
  headsetLed.rotation.y = Math.PI / 2;
  headsetLed.position.set(-0.296, -0.005, -0.01);
  headGroup.add(headsetLed);

  const boomMic = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.009, 0.009, 0.24, 6)),
    headsetMat,
  );
  boomMic.position.set(-0.21, -0.075, 0.11);
  boomMic.rotation.set(Math.PI / 2 - 0.35, 0, -0.45);
  headGroup.add(boomMic);

  // Articulated Left & Right Arms + Forearms + Hands
  const upperArmGeom = registry.track(new THREE.CapsuleGeometry(0.078, 0.28, 6, 8));
  const forearmGeom = registry.track(new THREE.CapsuleGeometry(0.066, 0.26, 6, 8));
  const handGeom = registry.track(new THREE.SphereGeometry(0.068, 8, 8));

  const leftArmPivot = new THREE.Group();
  leftArmPivot.position.set(0.36, 0.56, 0);
  torsoGroup.add(leftArmPivot);
  const leftUpper = new THREE.Mesh(upperArmGeom, uniformNavyMat);
  leftUpper.position.set(0, -0.18, 0);
  leftArmPivot.add(leftUpper);

  const leftForearmPivot = new THREE.Group();
  leftForearmPivot.position.set(0, -0.36, 0);
  leftArmPivot.add(leftForearmPivot);
  const leftForearm = new THREE.Mesh(forearmGeom, skinMat);
  leftForearm.position.set(0, -0.16, 0);
  leftForearmPivot.add(leftForearm);
  const leftHand = new THREE.Mesh(handGeom, skinMat);
  leftHand.position.set(0, -0.33, 0.02);
  leftForearmPivot.add(leftHand);

  // Illuminated Manifest Tablet held in left hand
  const tabletGroup = new THREE.Group();
  tabletGroup.position.set(-0.04, -0.34, 0.12);
  tabletGroup.rotation.set(-0.55, 0.18, 0.12);
  leftForearmPivot.add(tabletGroup);

  const tabletFrame = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(0.28, 0.36, 0.03)),
    tabletBodyMat,
  );
  tabletGroup.add(tabletFrame);
  const tabletScreen = new THREE.Mesh(
    registry.track(new THREE.PlaneGeometry(0.24, 0.31)),
    tabletScreenMat,
  );
  tabletScreen.position.z = 0.018;
  tabletGroup.add(tabletScreen);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.position.set(-0.36, 0.56, 0);
  torsoGroup.add(rightArmPivot);
  const rightUpper = new THREE.Mesh(upperArmGeom, uniformNavyMat);
  rightUpper.position.set(0, -0.18, 0);
  rightArmPivot.add(rightUpper);

  const rightForearmPivot = new THREE.Group();
  rightForearmPivot.position.set(0, -0.36, 0);
  rightArmPivot.add(rightForearmPivot);
  const rightForearm = new THREE.Mesh(forearmGeom, skinMat);
  rightForearm.position.set(0, -0.16, 0);
  rightForearmPivot.add(rightForearm);
  const rightHand = new THREE.Mesh(handGeom, skinMat);
  rightHand.position.set(0, -0.33, 0.02);
  rightForearmPivot.add(rightHand);

  // Placeholder reference filled when balcony roof beacon is attached
  const roofBeaconMesh = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.16, 0.18, 0.24, 10)),
    beaconMat,
  );

  return {
    root,
    torsoGroup,
    headGroup,
    leftArmPivot,
    leftForearmPivot,
    rightArmPivot,
    rightForearmPivot,
    tabletScreenMat,
    consoleGlowMat,
    beaconMat,
    roofBeaconMesh,
  };
}

/**
 * Builds the Elevated Glass Port Operations Control Balcony perched cleanly at the
 * forward head of Berth CM-04 (x = -7.2, z = -15.6, balcony floor y = 8.4m),
 * angled 3/4 toward the harbor bow & hero overview camera with transparent panoramic glazing,
 * glowing 3-screen maritime dispatch console, and the expressive 3D Port Operations Commander!
 */
function buildElevatedControlBalcony(
  registry: DisposableRegistry,
): {
  balconyGroup: THREE.Group;
  commander: LivingCommanderRig;
  berthLaserMat: THREE.MeshBasicMaterial;
} {
  const balconyGroup = new THREE.Group();
  balconyGroup.name = 'CAI_MEP_ELEVATED_CONTROL_BALCONY';
  balconyGroup.position.set(-7.2, QUAY_DECK_Y, -15.6);

  const whiteArchMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#F1F5F9',
      roughness: 0.34,
      metalness: 0.22,
    }),
  );
  const darkSteelMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#1E293B',
      roughness: 0.4,
      metalness: 0.72,
    }),
  );
  const navyTrimMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#0F2942',
      roughness: 0.42,
      metalness: 0.38,
    }),
  );
  const glassMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#BAE6FD',
      emissive: '#0284C7',
      emissiveIntensity: 0.14,
      transparent: true,
      opacity: 0.20,
      roughness: 0.08,
      metalness: 0.2,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const consoleTex = createDispatchConsoleTexture(registry);
  const screenMat = registry.track(
    new THREE.MeshStandardMaterial({
      map: consoleTex,
      emissiveMap: consoleTex,
      emissive: '#38BDF8',
      emissiveIntensity: 0.95,
      roughness: 0.2,
    }),
  );

  // 1. Sleek Architectural Twin-Pier Pedestal Shaft (y = 0..6.2m above quay -> deck at world y = 8.4m)
  const deckLocalY = 6.2;
  const plinth = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(2.8, 0.55, 3.6)),
    darkSteelMat,
  );
  plinth.position.set(-0.3, 0.275, 0);
  balconyGroup.add(plinth);

  const shaft = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(2.1, deckLocalY - 0.5, 2.7)),
    whiteArchMat,
  );
  shaft.position.set(-0.3, 0.5 + (deckLocalY - 0.5) * 0.5, 0);
  shaft.castShadow = true;
  shaft.receiveShadow = true;
  balconyGroup.add(shaft);

  // Navy architectural accent band wrapping shaft
  const shaftBand = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(2.22, 0.75, 2.82)),
    navyTrimMat,
  );
  shaftBand.position.set(-0.3, 3.4, 0);
  balconyGroup.add(shaftBand);

  // Diagonal waterside cantilever steel support knee-struts
  const strutGeom = registry.track(new THREE.BoxGeometry(0.24, 2.9, 0.24));
  for (const sz of [-1.45, 1.45]) {
    const strut = new THREE.Mesh(strutGeom, darkSteelMat);
    strut.position.set(1.25, deckLocalY - 0.95, sz);
    strut.rotation.z = -0.58;
    balconyGroup.add(strut);
  }

  // 2. Rotated Panoramic Observation Balcony Deck (oriented toward harbor bow & hero camera!)
  // Local +Z faces yaw = 1.92 rad -> (+0.94, 0, -0.34), looking right over MV Meridian Vanguard & into camera!
  const deckGroup = new THREE.Group();
  deckGroup.position.set(0.45, deckLocalY, 0.0);
  deckGroup.rotation.y = 1.92;
  balconyGroup.add(deckGroup);

  const commander = buildPortCommander(registry);

  // Balcony structural floor slab (4.8m wide x 4.1m deep)
  const deckFloor = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(4.8, 0.34, 4.1)),
    whiteArchMat,
  );
  deckFloor.position.set(0, -0.17, 0);
  deckFloor.castShadow = true;
  deckFloor.receiveShadow = true;
  deckGroup.add(deckFloor);

  // Glowing cyan perimeter LED accent trim strip along outer balcony fascia
  const fasciaStrip = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(4.88, 0.10, 4.18)),
    commander.consoleGlowMat,
  );
  fasciaStrip.position.set(0, -0.02, 0);
  deckGroup.add(fasciaStrip);

  // Dark slate interior floor deck
  const interiorPad = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(4.45, 0.04, 3.75)),
    navyTrimMat,
  );
  interiorPad.position.set(0, 0.02, 0);
  deckGroup.add(interiorPad);

  // Crisp Dark-Steel Corner Mullion Pillars (strictly at the 4 corners — ZERO center post blocking face!)
  const pillarGeom = registry.track(new THREE.BoxGeometry(0.16, 3.55, 0.16));
  const corners: readonly [number, number][] = [
    [-2.25, -1.9],
    [2.25, -1.9],
    [-2.25, 1.9],
    [2.25, 1.9],
  ];
  for (const [cx, cz] of corners) {
    const pillar = new THREE.Mesh(pillarGeom, darkSteelMat);
    pillar.position.set(cx, 1.78, cz);
    deckGroup.add(pillar);
  }

  // Low transparent glass safety balustrade along front & sides (height 1.1m — chest/face 100% clear!)
  const frontGlass = new THREE.Mesh(
    registry.track(new THREE.PlaneGeometry(4.36, 1.08)),
    glassMat,
  );
  frontGlass.position.set(0, 0.56, 1.92);
  deckGroup.add(frontGlass);

  const sideGlassGeom = registry.track(new THREE.PlaneGeometry(3.66, 3.38));
  for (const side of [-1, 1] as const) {
    const sg = new THREE.Mesh(sideGlassGeom, glassMat);
    sg.position.set(side * 2.26, 1.72, 0);
    sg.rotation.y = Math.PI / 2;
    deckGroup.add(sg);
  }

  // Solid architectural rear backdrop wall (warm bright slate-navy so Commander silhouette pops vividly!)
  const rearWall = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(4.48, 3.5, 0.24)),
    navyTrimMat,
  );
  rearWall.position.set(0, 1.75, -1.92);
  deckGroup.add(rearWall);

  // Illuminated wide telemetry wall display mounted on the rear bulkhead behind the commander
  const wallBoard = new THREE.Mesh(
    registry.track(new THREE.PlaneGeometry(3.75, 1.45)),
    screenMat,
  );
  wallBoard.position.set(0, 2.22, -1.78);
  deckGroup.add(wallBoard);

  // Upper horizontal safety handrail atop front balustrade
  const handrail = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(4.52, 0.07, 0.09)),
    darkSteelMat,
  );
  handrail.position.set(0, 1.12, 1.92);
  deckGroup.add(handrail);

  // Cantilevered Aerodynamic Roof Canopy (y = 3.6m above balcony floor -> world y = 12.0m)
  const roofSlab = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(5.3, 0.28, 4.7)),
    whiteArchMat,
  );
  roofSlab.position.set(0, 3.62, 0.15);
  roofSlab.castShadow = true;
  deckGroup.add(roofSlab);

  const roofAccent = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(4.9, 0.09, 0.14)),
    commander.consoleGlowMat,
  );
  roofAccent.position.set(0, 3.55, 2.48);
  deckGroup.add(roofAccent);

  // Roof communications mast + amber operations strobe beacon
  const vhfMast = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.05, 0.08, 2.2, 8)),
    darkSteelMat,
  );
  vhfMast.position.set(-1.5, 4.85, -0.8);
  deckGroup.add(vhfMast);

  commander.roofBeaconMesh.position.set(1.5, 3.88, 0.8);
  deckGroup.add(commander.roofBeaconMesh);

  // 3. Illuminated Port Dispatch Console (waist-high curved desk right in front of Commander!)
  const consoleGroup = new THREE.Group();
  consoleGroup.position.set(0, 0.04, 0.82);
  deckGroup.add(consoleGroup);

  const deskBase = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(2.75, 0.82, 0.72)),
    darkSteelMat,
  );
  deskBase.position.set(0, 0.41, 0);
  consoleGroup.add(deskBase);

  const deskGlowEdge = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(2.8, 0.07, 0.76)),
    commander.consoleGlowMat,
  );
  deskGlowEdge.position.set(0, 0.82, 0);
  consoleGroup.add(deskGlowEdge);

  // Angled left & right wing telemetry monitors (angled neatly to the sides so Commander's chest & face are 100% open!)
  const monFrameGeom = registry.track(new THREE.BoxGeometry(0.76, 0.48, 0.05));
  const monFaceGeom = registry.track(new THREE.PlaneGeometry(0.70, 0.42));
  for (const side of [-1, 1] as const) {
    const mon = new THREE.Group();
    mon.position.set(side * 0.98, 1.06, -0.04);
    mon.rotation.set(-0.28, -side * 0.35, 0);
    const frame = new THREE.Mesh(monFrameGeom, darkSteelMat);
    const face = new THREE.Mesh(monFaceGeom, screenMat);
    face.position.z = -0.03;
    face.rotation.y = Math.PI;
    // Also show crisp telemetry glow outward on back side for exterior readability
    const outFace = new THREE.Mesh(monFaceGeom, screenMat);
    outFace.position.z = 0.03;
    mon.add(frame, face, outFace);
    consoleGroup.add(mon);
  }

  // Center holographic console pad tilted flat on desk surface
  const centerPad = new THREE.Mesh(
    registry.track(new THREE.PlaneGeometry(0.92, 0.46)),
    screenMat,
  );
  centerPad.position.set(0, 0.865, 0);
  centerPad.rotation.x = -Math.PI / 2 + 0.18;
  consoleGroup.add(centerPad);

  // 4. Mount Expressive 3D Human Commander (scaled 1.15x architectural diorama hero scale -> ~2.65m tall!)
  commander.root.position.set(0, 0.04, -0.14);
  commander.root.scale.set(1.16, 1.16, 1.16);
  deckGroup.add(commander.root);

  // 5. Berth Alignment Laser Guide Beams projecting from balcony toward ship port bow
  const berthLaserMat = registry.track(
    new THREE.MeshBasicMaterial({
      color: '#22D3EE',
      transparent: true,
      opacity: 0.48,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const laserGeom = registry.track(new THREE.CylinderGeometry(0.045, 0.08, 6.2, 8, 1, true));
  laserGeom.rotateZ(Math.PI / 2);
  for (const lz of [-0.9, 0.9]) {
    const beam = new THREE.Mesh(laserGeom, berthLaserMat);
    beam.position.set(3.4, deckLocalY - 1.2, lz);
    beam.rotation.z = -0.32;
    balconyGroup.add(beam);
  }

  return { balconyGroup, commander, berthLaserMat };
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
 * Builds a sleek driverless Electric Autonomous Terminal AGV Prime-Mover
 * with front/rear LiDAR bumpers, glowing cyan autonomous status bars, 8 rotating wheels,
 * amber safety beacon, and a mounted corrugated 40FT container!
 */
function buildAutonomousAgv(
  cargoBodyHex: string,
  cargoAccentHex: string,
  withCargoGlow: boolean,
  registry: DisposableRegistry,
): LivingAgvRig {
  const root = new THREE.Group();

  const bodyWhiteMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#F1F5F9',
      roughness: 0.34,
      metalness: 0.28,
    }),
  );
  const chassisDarkMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#1E293B',
      roughness: 0.48,
      metalness: 0.65,
    }),
  );
  const orangeTrimMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#EA580C',
      roughness: 0.38,
      metalness: 0.24,
    }),
  );
  const tireMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#0F172A',
      roughness: 0.85,
      metalness: 0.08,
    }),
  );
  const rimMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#CBD5E1',
      roughness: 0.32,
      metalness: 0.72,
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

  // Heavy flatbed steel deck (sits at y = 0.72m above quay)
  const deck = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(2.04, 0.26, 6.1)),
    chassisDarkMat,
  );
  deck.position.set(0, 0.74, 0);
  deck.castShadow = true;
  deck.receiveShadow = true;
  root.add(deck);

  // Sculpted white autonomous battery skirts along port & starboard flanks
  const skirtGeom = registry.track(new THREE.BoxGeometry(2.12, 0.44, 3.2));
  const skirt = new THREE.Mesh(skirtGeom, bodyWhiteMat);
  skirt.position.set(0, 0.52, 0);
  root.add(skirt);

  // Front & rear sculpted autonomous sensor noses (low-profile driverless AGV styling!)
  const noseGeom = registry.track(new THREE.BoxGeometry(2.08, 0.56, 0.88));
  const bumperGeom = registry.track(new THREE.BoxGeometry(2.14, 0.16, 0.94));
  const ledGeom = registry.track(new THREE.BoxGeometry(1.72, 0.12, 0.10));
  for (const dir of [-1, 1] as const) {
    const nose = new THREE.Mesh(noseGeom, bodyWhiteMat);
    nose.position.set(0, 0.66, dir * 2.75);
    root.add(nose);

    const bumper = new THREE.Mesh(bumperGeom, orangeTrimMat);
    bumper.position.set(0, 0.40, dir * 2.78);
    root.add(bumper);

    const led = new THREE.Mesh(ledGeom, lightbarMat);
    led.position.set(0, 0.78, dir * 3.20);
    root.add(led);
  }

  // Front autonomous navigation LiDAR dome & amber status strobe on low bow turret
  const lidarTurret = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.18, 0.22, 0.24, 10)),
    chassisDarkMat,
  );
  lidarTurret.position.set(0, 1.06, 2.72);
  root.add(lidarTurret);

  const strobe = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.11, 0.12, 0.14, 8)),
    beaconMat,
  );
  strobe.position.set(0, 1.24, 2.72);
  root.add(strobe);

  // 4 axles / 8 rotating wheels
  const wheelGeom = registry.track(new THREE.CylinderGeometry(0.42, 0.42, 0.28, 12));
  wheelGeom.rotateZ(Math.PI / 2);
  const hubGeom = registry.track(new THREE.CylinderGeometry(0.20, 0.20, 0.30, 8));
  hubGeom.rotateZ(Math.PI / 2);
  const wheels: THREE.Group[] = [];
  for (const wz of [-2.05, -0.85, 0.85, 2.05]) {
    const axle = new THREE.Group();
    axle.position.set(0, 0.42, wz);
    for (const wx of [-0.98, 0.98]) {
      const tire = new THREE.Mesh(wheelGeom, tireMat);
      tire.position.x = wx;
      const hub = new THREE.Mesh(hubGeom, rimMat);
      hub.position.x = wx;
      axle.add(tire, hub);
    }
    root.add(axle);
    wheels.push(axle);
  }

  // Deck-mounted 40FT ISO container (toggled cleanly for AGV-01 hoist handoff!)
  const cargoBuilt = buildGlowingHeroTeuContainer(
    registry,
    cargoAccentHex,
    cargoBodyHex,
    withCargoGlow,
  );
  cargoBuilt.group.position.set(0, 0.88 + CONTAINER_HEIGHT_M * 0.5, -0.12);
  root.add(cargoBuilt.group);

  return {
    root,
    wheels,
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
 * Mounts all Wave 18 Living World & Interactive Actors cleanly into the existing
 * Cái Mép Maritime Port 3D scene with ZERO PointLights and 100% DisposableRegistry tracking.
 */
export function buildLivingPortActors(
  scene: THREE.Scene,
  world: BuiltPortWorld,
  registry: DisposableRegistry,
): LivingPortActorsRig {
  const root = new THREE.Group();
  root.name = 'CAI_MEP_LIVING_WORLD_ACTORS';
  scene.add(root);

  // 1. Elevated Glass Port Operations Control Balcony + Expressive 3D Human Commander
  const { balconyGroup, commander, berthLaserMat } = buildElevatedControlBalcony(registry);
  root.add(balconyGroup);

  // 2. Hero Glowing 40FT TEU Container attached to STS-01 crane spreader anchor
  const heroTeu = buildGlowingHeroTeuContainer(registry, '#22D3EE', '#0E7490', true);
  heroTeu.group.visible = false;
  world.cranes[0].carriedAnchor.add(heroTeu.group);

  // 3. Illuminated Cyan Autonomous AGV Transponder Guide Lane (14 dashes in 1 InstancedMesh!)
  const agvLaneGuideMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: '#22D3EE',
      emissive: '#06B6D4',
      emissiveIntensity: 0.55,
      roughness: 0.25,
    }),
  );
  const dashGeom = registry.track(new THREE.BoxGeometry(0.24, 0.03, 1.85));
  const dashCount = 14;
  const dashInst = new THREE.InstancedMesh(dashGeom, agvLaneGuideMat, dashCount);
  SCRATCH_QUAT.identity();
  SCRATCH_SCALE.set(1, 1, 1);
  for (let i = 0; i < dashCount; i++) {
    SCRATCH_POS.set(AGV_LANE_PRIMARY_X, QUAY_DECK_Y + 0.03, -22 + i * 3.4);
    SCRATCH_MAT4.compose(SCRATCH_POS, SCRATCH_QUAT, SCRATCH_SCALE);
    dashInst.setMatrixAt(i, SCRATCH_MAT4);
  }
  dashInst.instanceMatrix.needsUpdate = true;
  root.add(dashInst);

  // 4. Three Animated Autonomous Terminal AGV Trucks (collision-free dedicated lanes!)
  const agv0 = buildAutonomousAgv('#0E7490', '#22D3EE', true, registry);
  const agv1 = buildAutonomousAgv('#F8FAFC', '#0EA5E9', false, registry);
  const agv2 = buildAutonomousAgv('#C8421B', '#F59E0B', false, registry);
  root.add(agv0.root, agv1.root, agv2.root);

  // 5. Autonomous Inventory Quad-Drone with Spinning Rotors & Cyan LiDAR Scan Beam
  const drone = buildInventoryQuadDrone(registry);
  root.add(drone.root);

  return {
    root,
    balconyGroup,
    commander,
    berthLaserMat,
    heroHoistContainer: heroTeu.group,
    heroHoistGlowMat: heroTeu.glowMat,
    agvs: [agv0, agv1, agv2],
    agvLaneGuideMat,
    drone,
  };
}

/**
 * Zero-allocation per-frame Living World actor transform updater driven directly by
 * `PortLivingChoreographyFrame` inside StudioStageRuntime's rAF loop.
 */
export function updateLivingPortActors(
  rig: LivingPortActorsRig,
  world: BuiltPortWorld,
  frame: PortLivingChoreographyFrame,
  crane0ManualBusy: boolean,
  dtSec: number,
): void {
  // 1. Port Operations Commander Expressive Animations & Control Balcony Telemetry
  const cmd = frame.commander;
  rig.commander.torsoGroup.position.y = 1.04 + cmd.torsoBreathY;
  rig.commander.torsoGroup.rotation.x = cmd.torsoLeanX;
  rig.commander.headGroup.rotation.y = cmd.headYawRad;
  rig.commander.headGroup.rotation.x = cmd.headPitchRad;
  rig.commander.leftArmPivot.rotation.set(cmd.leftShoulderX, 0, cmd.leftShoulderZ);
  rig.commander.leftForearmPivot.rotation.x = cmd.leftElbowX;
  rig.commander.rightArmPivot.rotation.set(cmd.rightShoulderX, 0, cmd.rightShoulderZ);
  rig.commander.rightForearmPivot.rotation.x = cmd.rightElbowX;
  rig.commander.tabletScreenMat.emissiveIntensity = cmd.tabletHighlight;
  rig.commander.consoleGlowMat.emissiveIntensity = cmd.consolePulse;
  rig.commander.roofBeaconMesh.rotation.y += dtSec * 3.8;
  rig.berthLaserMat.opacity = frame.vesselBerth.berthLaserOpacity;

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

  // 3. Autonomous Terminal AGV Fleet & Illuminated Quay Guide Strip
  rig.agvLaneGuideMat.emissiveIntensity = frame.agvLaneGlow;
  for (let i = 0; i < 3; i++) {
    const agvPose = frame.agvs[i];
    const agvRig = rig.agvs[i];
    agvRig.root.position.set(agvPose.x, QUAY_DECK_Y, agvPose.z);
    agvRig.root.rotation.y = agvPose.headingSign === 1 ? 0 : Math.PI;
    agvRig.cargoContainer.visible = agvPose.carryingContainer;
    agvRig.lightbarMat.emissiveIntensity = 0.8 + agvPose.beaconIntensity * 0.6;
    agvRig.beaconMat.emissiveIntensity = 0.55 + agvPose.beaconIntensity * 0.75;
    for (let w = 0; w < agvRig.wheels.length; w++) {
      agvRig.wheels[w].rotation.x = agvPose.wheelRollRad;
    }
  }

  // 4. Autonomous Inventory Quad-Drone & Volumetric Cyan LiDAR Scan Beam
  const d = frame.drone;
  rig.drone.root.position.set(d.x, d.y, d.z);
  rig.drone.root.rotation.set(d.pitchRad, d.yawRad, d.rollRad, 'YXZ');
  for (let i = 0; i < rig.drone.rotors.length; i++) {
    const spinDir = i % 2 === 0 ? 1 : -1;
    rig.drone.rotors[i].rotation.y = d.rotorSpinRad * spinDir;
  }

  const beamH = Math.max(2.5, d.lidarBeamHeight);
  rig.drone.lidarBeamMesh.scale.set(1, beamH, 1);
  rig.drone.lidarBeamMat.opacity = 0.14 + d.lidarIntensity * 0.24;
  rig.drone.lidarScanRing.position.y = -0.44 - beamH;
  rig.drone.lidarScanRingMat.opacity = 0.28 + d.lidarIntensity * 0.55;
  rig.drone.lidarSweepBar.position.set(0, -0.40 - beamH, d.lidarSweepOffset);
  rig.drone.lidarSweepBarMat.opacity = 0.35 + d.lidarIntensity * 0.6;
}
