import * as THREE from 'three';
import type { DisposableRegistry } from './proceduralPbrFoundry';
import type { PortContainerKind } from '../engines/maritimePort3dEngine';

/**
 * Maritime Procedural PBR Texture Foundry (100% Self-Contained, Strict-CSP)
 * Produces rich normalMap + roughnessMap + metalnessMap + albedo Canvas/DataTextures
 * for 14,000-TEU hull plating, corrugated ISO containers, quay apron markings,
 * and lattice STS gantry steel. Zero external CDN fetches.
 */

function clampByte(v: number): number {
  const n = Math.round(v * 255);
  return n < 0 ? 0 : n > 255 ? 255 : n;
}

function buildNormalFromHeight(
  height: Float32Array,
  width: number,
  heightPx: number,
  strength: number,
): THREE.DataTexture {
  const data = new Uint8Array(new ArrayBuffer(width * heightPx * 4));
  const sample = (x: number, y: number): number => {
    const wx = ((x % width) + width) % width;
    const wy = ((y % heightPx) + heightPx) % heightPx;
    return height[wy * width + wx];
  };

  for (let y = 0; y < heightPx; y++) {
    for (let x = 0; x < width; x++) {
      const dx =
        (sample(x + 1, y - 1) +
          2 * sample(x + 1, y) +
          sample(x + 1, y + 1) -
          (sample(x - 1, y - 1) + 2 * sample(x - 1, y) + sample(x - 1, y + 1))) *
        strength;
      const dy =
        (sample(x - 1, y + 1) +
          2 * sample(x, y + 1) +
          sample(x + 1, y + 1) -
          (sample(x - 1, y - 1) + 2 * sample(x, y - 1) + sample(x + 1, y - 1))) *
        strength;
      const nx = -dx;
      const ny = -dy;
      const nz = 1.0;
      const inv = 1.0 / Math.hypot(nx, ny, nz);
      const idx = (y * width + x) * 4;
      data[idx] = clampByte(nx * inv * 0.5 + 0.5);
      data[idx + 1] = clampByte(ny * inv * 0.5 + 0.5);
      data[idx + 2] = clampByte(nz * inv * 0.5 + 0.5);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(
    data,
    width,
    heightPx,
    THREE.RGBAFormat,
    THREE.UnsignedByteType,
  );
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

export interface CorrugatedSteelPbr {
  readonly normalMap: THREE.DataTexture;
  readonly roughnessMap: THREE.DataTexture;
}

/**
 * Generates crisp ISO corrugated shipping-container steel normalMap + roughnessMap
 * shared across instanced vessel and RTG yard container stacks.
 */
export function createCorrugatedSteelPbr(
  registry: DisposableRegistry,
): CorrugatedSteelPbr {
  const size = 256;
  const height = new Float32Array(size * size);
  const roughBytes = new Uint8Array(new ArrayBuffer(size * size * 4));
  const ribs = 22;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const isTopRail = v < 0.08 || v > 0.92;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const isCornerPost = u < 0.045 || u > 0.955;
      const phase = (u * ribs) % 1;
      // Trapezoidal shipping container corrugation profile
      const rib =
        phase < 0.18
          ? phase / 0.18
          : phase < 0.52
            ? 1.0
            : phase < 0.70
              ? 1.0 - (phase - 0.52) / 0.18
              : 0.0;
      const saltWeather =
        (((x * 37 + y * 91) ^ (x * 13)) & 31) / 31 * 0.08;
      const h = isCornerPost
        ? 0.96
        : isTopRail
          ? 0.88
          : 0.25 + rib * 0.62 + saltWeather * 0.12;
      height[y * size + x] = h;

      // Painted marine corten steel: satin-matte weathering with glossy highlight crests
      const rVal = isCornerPost
        ? 0.58
        : 0.44 + (1 - rib) * 0.16 + saltWeather;
      const rb = clampByte(Math.min(0.88, rVal));
      const idx = (y * size + x) * 4;
      roughBytes[idx] = rb;
      roughBytes[idx + 1] = rb;
      roughBytes[idx + 2] = rb;
      roughBytes[idx + 3] = 255;
    }
  }

  const normalMap = buildNormalFromHeight(height, size, size, 3.8);
  const roughnessMap = new THREE.DataTexture(
    roughBytes,
    size,
    size,
    THREE.RGBAFormat,
    THREE.UnsignedByteType,
  );
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.generateMipmaps = true;
  roughnessMap.minFilter = THREE.LinearMipmapLinearFilter;
  roughnessMap.magFilter = THREE.LinearFilter;
  roughnessMap.needsUpdate = true;

  registry.track(normalMap);
  registry.track(roughnessMap);

  return { normalMap, roughnessMap };
}

/**
 * Generates crisp ISO corrugated shipping container livery map for DRY, REEFER (-18C),
 * and HAZMAT IMO-3 containers (used for onboard containers & carried crane container).
 */
export function createContainerLiveryTexture(
  kind: PortContainerKind,
  baseHex: string,
  registry: DisposableRegistry,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const fallback = new THREE.CanvasTexture(canvas);
    registry.track(fallback);
    return fallback;
  }

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, 512, 256);

  // Subtle vertical corrugation ambient occlusion
  const ribs = 24;
  const rw = 512 / ribs;
  for (let i = 0; i < ribs; i++) {
    const x = i * rw;
    ctx.fillStyle = 'rgba(0,0,0,0.14)';
    ctx.fillRect(x, 20, rw * 0.34, 216);
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.fillRect(x + rw * 0.44, 20, rw * 0.22, 216);
  }

  // ISO structural rails & corner castings
  ctx.fillStyle = 'rgba(11,22,40,0.42)';
  ctx.fillRect(0, 0, 512, 18);
  ctx.fillRect(0, 238, 512, 18);
  ctx.fillRect(0, 0, 20, 256);
  ctx.fillRect(492, 0, 20, 256);

  if (kind === 'reefer-40') {
    ctx.fillStyle = '#0284C7';
    ctx.fillRect(20, 178, 472, 24);
    ctx.fillStyle = '#0F2942';
    ctx.font = '800 30px sans-serif';
    ctx.fillText('MERIDIAN REEFER', 38, 102);
    ctx.fillStyle = '#0369A1';
    ctx.font = '700 21px monospace';
    ctx.fillText('-18.0 C  ACTIVE COLD CHAIN', 38, 140);
    // Condenser telemetry pod
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(418, 50, 52, 66);
    ctx.fillStyle = '#38BDF8';
    ctx.fillRect(426, 60, 36, 20);
    ctx.fillStyle = '#22D3EE';
    ctx.beginPath();
    ctx.arc(444, 98, 7, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === 'hazmat-imo3') {
    ctx.save();
    ctx.beginPath();
    ctx.rect(20, 188, 472, 44);
    ctx.clip();
    ctx.fillStyle = '#DC2626';
    ctx.fillRect(20, 188, 472, 44);
    ctx.fillStyle = '#1E293B';
    for (let sx = -40; sx < 540; sx += 34) {
      ctx.beginPath();
      ctx.moveTo(sx, 232);
      ctx.lineTo(sx + 16, 232);
      ctx.lineTo(sx + 38, 188);
      ctx.lineTo(sx + 22, 188);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // IMO Class 3 Diamond Placard
    ctx.save();
    ctx.translate(418, 104);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#DC2626';
    ctx.fillRect(-34, -34, 68, 68);
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 4;
    ctx.strokeRect(-28, -28, 56, 56);
    ctx.restore();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 24px monospace';
    ctx.fillText('3', 410, 112);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 30px sans-serif';
    ctx.fillText('HAZMAT IMO-3', 38, 100);
    ctx.fillStyle = '#FEF3C7';
    ctx.font = '700 19px monospace';
    ctx.fillText('VGM 31.8t  SOLAS CLASS 3', 38, 138);
  } else {
    ctx.fillStyle = 'rgba(248, 250, 252, 0.94)';
    ctx.font = '800 34px sans-serif';
    ctx.fillText('MERIDIAN', 40, 110);
    ctx.fillStyle = 'rgba(226, 232, 240, 0.80)';
    ctx.font = '600 19px monospace';
    ctx.fillText('40FT HC  VGM 26.5t', 40, 148);
    ctx.fillStyle = '#F59E0B';
    ctx.fillRect(422, 62, 46, 14);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  registry.track(tex);
  return tex;
}

/**
 * High-DPI marine steel hull livery with weld seams, Plimsoll draft marks,
 * vermilion sheer stripe, and "MERIDIAN LINE · 14,000 TEU" typography.
 */
export function createMarineHullLiveryTexture(
  registry: DisposableRegistry,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const fallback = new THREE.CanvasTexture(canvas);
    registry.track(fallback);
    return fallback;
  }

  // Deep Admiralty steel navy hull
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#0F2A47');
  grad.addColorStop(0.62, '#133558');
  grad.addColorStop(1, '#0C2138');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 256);

  // Horizontal & vertical welded plate courses
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 2;
  for (let y = 48; y < 256; y += 48) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(1024, y);
    ctx.stroke();
  }
  for (let x = 0; x < 1024; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }

  // Safety vermilion sheer ribbon
  ctx.fillStyle = '#EA580C';
  ctx.fillRect(0, 22, 1024, 14);
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 38, 1024, 4);

  // Bold white vessel hull typography
  ctx.fillStyle = '#F8FAFC';
  ctx.font = '800 62px sans-serif';
  ctx.fillText('MERIDIAN LINE', 210, 134);

  ctx.fillStyle = '#7DD3FC';
  ctx.font = '700 22px monospace';
  ctx.fillText('MV MERIDIAN VANGUARD  ·  14,000 TEU  ·  CAI MEP', 214, 174);

  // Plimsoll Load Line & Draft Marks (10m..14m)
  ctx.strokeStyle = '#F8FAFC';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(886, 206, 15, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(862, 206);
  ctx.lineTo(910, 206);
  ctx.stroke();

  ctx.fillStyle = '#E2E8F0';
  ctx.font = '700 13px monospace';
  ctx.fillText('14M', 112, 196);
  ctx.fillText('12M', 112, 218);
  ctx.fillText('10M', 112, 240);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  registry.track(tex);
  return tex;
}

/**
 * Generates welded marine steel normalMap + roughnessMap for vessel hull & cranes.
 */
export function createMarineSteelPbr(
  registry: DisposableRegistry,
): CorrugatedSteelPbr {
  const size = 256;
  const height = new Float32Array(size * size);
  const roughBytes = new Uint8Array(new ArrayBuffer(size * size * 4));

  for (let y = 0; y < size; y++) {
    const seamH = y % 64 < 3 ? 0.25 : 0.0;
    for (let x = 0; x < size; x++) {
      const seamV = x % 64 < 2 ? 0.22 : 0.0;
      const oilCan =
        Math.sin((x / 64) * Math.PI) * Math.sin((y / 64) * Math.PI) * 0.12;
      const micro = (((x * 53 + y * 131) ^ (y * 17)) & 15) / 15 * 0.06;
      height[y * size + x] = 0.65 + oilCan - seamH - seamV + micro;

      const rVal = Math.min(0.85, 0.34 + seamH * 0.5 + seamV * 0.4 + micro * 1.4);
      const rb = clampByte(rVal);
      const idx = (y * size + x) * 4;
      roughBytes[idx] = rb;
      roughBytes[idx + 1] = rb;
      roughBytes[idx + 2] = rb;
      roughBytes[idx + 3] = 255;
    }
  }

  const normalMap = buildNormalFromHeight(height, size, size, 2.2);
  const roughnessMap = new THREE.DataTexture(
    roughBytes,
    size,
    size,
    THREE.RGBAFormat,
    THREE.UnsignedByteType,
  );
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(4, 2);
  normalMap.repeat.set(4, 2);
  roughnessMap.generateMipmaps = true;
  roughnessMap.minFilter = THREE.LinearMipmapLinearFilter;
  roughnessMap.magFilter = THREE.LinearFilter;
  roughnessMap.needsUpdate = true;

  registry.track(normalMap);
  registry.track(roughnessMap);

  return { normalMap, roughnessMap };
}

/**
 * Crisp multi-deck maritime accommodation bridge texture with officer cabin portholes,
 * exterior handrails, deck overhang shadows, and warm golden interior cabin glow.
 */
export function createBridgeSuperstructureTexture(
  registry: DisposableRegistry,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const fallback = new THREE.CanvasTexture(canvas);
    registry.track(fallback);
    return fallback;
  }

  // Marine off-white painted superstructure steel
  ctx.fillStyle = '#EEF2F6';
  ctx.fillRect(0, 0, 512, 128);

  // Subtle top deck overhang shadow & bottom coaming deck line
  ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
  ctx.fillRect(0, 0, 512, 16);
  ctx.fillStyle = '#CBD5E1';
  ctx.fillRect(0, 114, 512, 14);

  // Exterior walkway handrail bars
  ctx.strokeStyle = 'rgba(71, 85, 105, 0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 96);
  ctx.lineTo(512, 96);
  ctx.moveTo(0, 106);
  ctx.lineTo(512, 106);
  ctx.stroke();

  // Crisp officer cabin windows with warm golden sunset reflections
  const winCount = 12;
  const step = 512 / winCount;
  for (let i = 0; i < winCount; i++) {
    const wx = i * step + 10;
    const warmLit = (i * 5 + 3) % 4 !== 0;
    // Recessed dark frame
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(wx - 2, 34, 24, 34);
    // Glazing interior tone
    ctx.fillStyle = warmLit ? '#E2B979' : '#25425F';
    ctx.fillRect(wx, 36, 20, 30);
    // Sky specular diagonal glint
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    ctx.fillRect(wx + 2, 38, 6, 12);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  registry.track(tex);
  return tex;
}
