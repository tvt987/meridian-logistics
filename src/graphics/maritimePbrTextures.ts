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

  // Deep Admiralty steel navy hull with subtle steel highlight + crisp red boot-top band
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#103154');
  grad.addColorStop(0.55, '#153F6B');
  grad.addColorStop(0.76, '#0E2947');
  grad.addColorStop(0.77, '#F8FAFC');
  grad.addColorStop(0.80, '#F8FAFC');
  grad.addColorStop(0.81, '#BA2B24');
  grad.addColorStop(1, '#8F1F1A');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 1024, 256);

  // Horizontal & vertical welded plate courses
  ctx.strokeStyle = 'rgba(255,255,255,0.07)';
  ctx.lineWidth = 2;
  for (let y = 44; y < 200; y += 44) {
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

  // Crisp white sheer gunwale rail & safety orange accent pin-stripe
  ctx.fillStyle = '#F8FAFC';
  ctx.fillRect(0, 12, 1024, 6);
  ctx.fillStyle = '#EA580C';
  ctx.fillRect(0, 22, 1024, 10);

  // Bold white vessel hull typography
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 58px sans-serif';
  ctx.fillText('MERIDIAN LINE', 225, 118);

  ctx.fillStyle = '#BAE6FD';
  ctx.font = '700 20px monospace';
  ctx.fillText('MV MERIDIAN VANGUARD  ·  14,000 TEU  ·  CAI MEP', 228, 154);

  // Crisp White Plimsoll Load Line & Metric Draft Marks (Bow, Midships & Stern)
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.arc(872, 192, 14, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(848, 192);
  ctx.lineTo(896, 192);
  ctx.stroke();
  // Load line ladder (TF, F, T, S, W)
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(908, 174);
  ctx.lineTo(908, 212);
  ctx.moveTo(908, 178);
  ctx.lineTo(920, 178);
  ctx.moveTo(908, 188);
  ctx.lineTo(922, 188);
  ctx.moveTo(908, 198);
  ctx.lineTo(920, 198);
  ctx.moveTo(908, 208);
  ctx.lineTo(918, 208);
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 14px monospace';
  for (const dx of [72, 944]) {
    ctx.fillText('14M', dx, 186);
    ctx.fillText('12M', dx, 212);
    ctx.fillText('10M', dx, 238);
    // Horizontal metric tick notches
    ctx.fillRect(dx - 16, 180, 10, 3);
    ctx.fillRect(dx - 16, 206, 10, 3);
    ctx.fillRect(dx - 16, 232, 10, 3);
  }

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
 * Crisp multi-deck maritime accommodation bridge texture with dark architectural
 * recessed cabin glazing, exterior steel handrails, overhang shadow AO, and cool sky glints.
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

  // Crisp bright marine white painted steel bulkheads
  ctx.fillStyle = '#F6F9FC';
  ctx.fillRect(0, 0, 512, 128);

  // Crisp top deck overhang shadow AO & lower bulkhead coaming band
  const shadowGrad = ctx.createLinearGradient(0, 0, 0, 22);
  shadowGrad.addColorStop(0, 'rgba(15, 23, 42, 0.30)');
  shadowGrad.addColorStop(1, 'rgba(15, 23, 42, 0.0)');
  ctx.fillStyle = shadowGrad;
  ctx.fillRect(0, 0, 512, 22);

  ctx.fillStyle = '#D7E2EE';
  ctx.fillRect(0, 114, 512, 14);
  ctx.fillStyle = '#94A3B8';
  ctx.fillRect(0, 112, 512, 2);

  // Subtle vertical steel panel seam lines
  ctx.strokeStyle = 'rgba(100, 116, 139, 0.16)';
  ctx.lineWidth = 1;
  for (let sx = 32; sx < 512; sx += 32) {
    ctx.beginPath();
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, 112);
    ctx.stroke();
  }

  // Exterior catwalk handrail bars & vertical stanchions
  ctx.strokeStyle = 'rgba(51, 65, 85, 0.42)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, 92);
  ctx.lineTo(512, 92);
  ctx.moveTo(0, 102);
  ctx.lineTo(512, 102);
  ctx.stroke();
  ctx.lineWidth = 1.5;
  for (let px = 16; px < 512; px += 32) {
    ctx.beginPath();
    ctx.moveTo(px, 90);
    ctx.lineTo(px, 114);
    ctx.stroke();
  }

  // Crisp dark maritime tinted cabin windows with coastal sky specular reflection
  const winCount = 10;
  const step = 512 / winCount;
  for (let i = 0; i < winCount; i++) {
    const wx = i * step + 9;
    // Recessed charcoal frame
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(wx - 2, 30, 32, 34);
    // Deep maritime dark-slate tinted glass
    const gGrad = ctx.createLinearGradient(wx, 32, wx, 62);
    gGrad.addColorStop(0, '#0C243E');
    gGrad.addColorStop(0.6, '#173E63');
    gGrad.addColorStop(1, '#091829');
    ctx.fillStyle = gGrad;
    ctx.fillRect(wx, 32, 28, 30);
    // Crisp window mullion divider
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(wx + 13, 32, 2, 30);
    // Cool cerulean daylight diagonal sky sheen
    ctx.fillStyle = 'rgba(186, 230, 253, 0.34)';
    ctx.beginPath();
    ctx.moveTo(wx + 2, 34);
    ctx.lineTo(wx + 11, 34);
    ctx.lineTo(wx + 5, 52);
    ctx.lineTo(wx + 2, 52);
    ctx.closePath();
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  registry.track(tex);
  return tex;
}

/**
 * Crisp 45-degree yellow-and-black industrial hazard chevron bumper stripes
 * for STS crane portal leg collision guards, bogie bumpers & quay safety zones.
 */
export function createHazardStripeTexture(
  registry: DisposableRegistry,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const fallback = new THREE.CanvasTexture(canvas);
    registry.track(fallback);
    return fallback;
  }

  ctx.fillStyle = '#F5B301';
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = '#111827';
  const stripeW = 32;
  for (let x = -256; x < 512; x += stripeW * 2) {
    ctx.beginPath();
    ctx.moveTo(x, 256);
    ctx.lineTo(x + stripeW, 256);
    ctx.lineTo(x + stripeW + 256, 0);
    ctx.lineTo(x + 256, 0);
    ctx.closePath();
    ctx.fill();
  }

  // Subtle industrial scuff patina
  ctx.fillStyle = 'rgba(15, 23, 42, 0.14)';
  ctx.fillRect(0, 0, 256, 12);
  ctx.fillRect(0, 240, 256, 16);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 2);
  tex.anisotropy = 4;
  registry.track(tex);
  return tex;
}

/**
 * High-DPI Deep-Water Concrete Quay Apron Texture with slab expansion seams,
 * yellow crane-rail safety borders, autonomous prime-mover lane markings & tire patina.
 */
export function createQuayApronTexture(
  registry: DisposableRegistry,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const fallback = new THREE.CanvasTexture(canvas);
    registry.track(fallback);
    return fallback;
  }

  // Sunlit architectural maritime concrete base
  ctx.fillStyle = '#C9D2DC';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle concrete slab tonal variation & expansion joints
  for (let sy = 0; sy < 8; sy++) {
    for (let sx = 0; sx < 8; sx++) {
      const shade = (((sx * 31 + sy * 17) ^ (sx * 7)) & 7) - 3;
      const v = 198 + shade * 3;
      ctx.fillStyle = `rgb(${v}, ${v + 5}, ${v + 11})`;
      ctx.fillRect(sx * 64 + 1, sy * 64 + 1, 62, 62);
    }
  }

  // Crisp dark concrete expansion joints
  ctx.strokeStyle = 'rgba(51, 65, 85, 0.24)';
  ctx.lineWidth = 2;
  for (let i = 0; i <= 512; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, 512);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(512, i);
    ctx.stroke();
  }

  // Subtle dark rubber tire wear tracks in the terminal truck transfer corridor
  ctx.fillStyle = 'rgba(30, 41, 59, 0.08)';
  ctx.fillRect(362, 0, 14, 512);
  ctx.fillRect(390, 0, 14, 512);
  ctx.fillRect(424, 0, 14, 512);
  ctx.fillRect(452, 0, 14, 512);

  // Dashed white prime-mover lane dividers (UV.x maps along quay X: -61.2 -> -5.2)
  // Waterside rail is at X=-6.8 (u ~ 0.97), landside rail at X=-15.0 (u ~ 0.825)
  ctx.fillStyle = 'rgba(248, 250, 252, 0.72)';
  for (let y = 12; y < 512; y += 64) {
    ctx.fillRect(410, y, 4, 34);
    ctx.fillRect(344, y, 4, 34);
  }

  // Crisp yellow safety border strips framing the waterside & landside STS crane rails
  ctx.fillStyle = '#F59E0B';
  ctx.fillRect(486, 0, 5, 512);
  ctx.fillRect(500, 0, 5, 512);
  ctx.fillRect(416, 0, 4, 512);
  ctx.fillRect(430, 0, 4, 512);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 5);
  tex.anisotropy = 4;
  registry.track(tex);
  return tex;
}

/**
 * Feathered translucent harbor tugboat stern propeller-wash & Kelvin V-wake alpha texture
 * (zero hard polygon edges against cerulean Gerstner harbor water!).
 */
export function createWakeFoamTexture(
  registry: DisposableRegistry,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    const fallback = new THREE.CanvasTexture(canvas);
    registry.track(fallback);
    return fallback;
  }

  ctx.clearRect(0, 0, 256, 512);

  // Central frothy stern prop-wash core fading cleanly aft
  const coreGrad = ctx.createLinearGradient(0, 0, 0, 512);
  coreGrad.addColorStop(0, 'rgba(248, 252, 255, 0.88)');
  coreGrad.addColorStop(0.28, 'rgba(232, 246, 255, 0.56)');
  coreGrad.addColorStop(0.7, 'rgba(218, 240, 252, 0.20)');
  coreGrad.addColorStop(1, 'rgba(218, 240, 252, 0.0)');
  ctx.fillStyle = coreGrad;

  // V-shaped dual Kelvin wake arms + turbulent center wash
  for (let i = 0; i < 42; i++) {
    const t = i / 41;
    const y = t * 480;
    const spread = 16 + t * 92;
    const r = 10 + t * 24;
    const alpha = Math.pow(1 - t, 1.35) * 0.42;

    // Port & starboard V-arm bubbles
    for (const side of [-1, 1]) {
      const cx = 128 + side * spread;
      const g = ctx.createRadialGradient(cx, y, 1, cx, y, r);
      g.addColorStop(0, `rgba(255,255,255,${alpha.toFixed(3)})`);
      g.addColorStop(0.55, `rgba(224,244,255,${(alpha * 0.45).toFixed(3)})`);
      g.addColorStop(1, 'rgba(224,244,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(cx, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Center turbulent propeller trail
    const cr = 14 + t * 20;
    const ca = Math.pow(1 - t, 1.55) * 0.55;
    const cg = ctx.createRadialGradient(128, y, 1, 128, y, cr);
    cg.addColorStop(0, `rgba(255,255,255,${ca.toFixed(3)})`);
    cg.addColorStop(0.6, `rgba(224,244,255,${(ca * 0.35).toFixed(3)})`);
    cg.addColorStop(1, 'rgba(224,244,255,0)');
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.arc(128, y, cr, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  registry.track(tex);
  return tex;
}
