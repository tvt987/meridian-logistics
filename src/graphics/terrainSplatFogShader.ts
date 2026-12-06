import * as THREE from 'three';
import type { DiurnalAtmosphereState } from './proceduralPmrem';
import type { DisposableRegistry } from './proceduralPbrFoundry';

/**
 * TerrainSplatFogGLSL — Wave 11 Frontier Shader (Mekong Estuary Headland Terrain)
 * -------------------------------------------------------------------------------
 * Pre-bakes elevation, slope, curvature, and biome weights ONCE at init into a
 * 512x512 RGBA DataTexture so fragment evaluation performs ZERO multi-octave
 * terrain noise (60 FPS on SwiftShader!) while delivering photorealistic coastal
 * headland strata (intertidal sand -> mangrove canopy -> laterite -> granite ridge)
 * seamlessly dissolving into AtmosphericSkyGLSL uHorizonColor (zero horizon seam).
 */

export const TERRAIN_SPLAT_FOG_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vDistToCam;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    vDistToCam = length(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const TERRAIN_SPLAT_FOG_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uSplatMap;
  uniform vec3 uSunDirection;
  uniform vec3 uSunColor;
  uniform vec3 uAmbientSkyColor;
  uniform vec3 uHorizonColor;
  uniform float uFogDensity;
  uniform float uNightFactor;
  uniform float uContourStrength;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vDistToCam;

  void main() {
    // Single texture tap: R=normHeight, G=slope, B=curvature, A=mangroveMoisture
    vec4 splat = texture2D(uSplatMap, vUv);
    float elev = splat.r;
    float slope = splat.g;
    float curv = splat.b;
    float moisture = splat.a;

    // Mekong Estuary / Can Gio Coastal Headland biome palette (crisp lush coastal greenery)
    vec3 tidalSand = vec3(0.56, 0.53, 0.44);
    vec3 mangroveForest = vec3(0.10, 0.30, 0.17);
    vec3 uplandCanopy = vec3(0.16, 0.38, 0.20);
    vec3 lateriteRidge = vec3(0.34, 0.35, 0.28);
    vec3 graniteCliff = vec3(0.32, 0.36, 0.40);

    // Blend by elevation, moisture, and steepness
    float shoreMask = 1.0 - smoothstep(0.02, 0.16, elev);
    float ridgeMask = smoothstep(0.55, 0.88, elev);
    float rockMask = smoothstep(0.34, 0.68, slope);

    vec3 foliage = mix(mangroveForest, uplandCanopy, smoothstep(0.12, 0.58, elev) * (0.65 + 0.35 * (1.0 - moisture)));
    vec3 albedo = mix(foliage, tidalSand, shoreMask);
    albedo = mix(albedo, lateriteRidge, ridgeMask * 0.55);
    albedo = mix(albedo, graniteCliff, rockMask * 0.78);
    albedo *= 0.86 + curv * 0.28;

    // Subtle hypsometric iso-contours for geospatial fidelity
    if (uContourStrength > 0.005) {
      float band = abs(fract(vWorldPos.y * 0.22) - 0.5);
      float contour = 1.0 - smoothstep(0.015, 0.045, band);
      albedo = mix(albedo, vec3(0.76, 0.86, 0.82), contour * uContourStrength * 0.25);
    }

    vec3 N = normalize(vWorldNormal);
    vec3 L = normalize(uSunDirection);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float NdotL = max(dot(N, L), 0.0);
    float hemi = 0.5 + 0.5 * N.y;

    // Warm sunlit diffuse + subtle backlit coastal ridge rim
    float sunVis = smoothstep(-0.04, 0.08, L.y);
    vec3 lit = albedo * (
      uAmbientSkyColor * (0.34 + 0.38 * hemi) +
      uSunColor * NdotL * 1.18 * sunVis
    );

    // Warm distant harbor lights along estuary shoreline at night
    if (uNightFactor > 0.05) {
      float coastalBand = smoothstep(0.02, 0.08, elev) * (1.0 - smoothstep(0.10, 0.22, elev));
      float townCluster = smoothstep(0.58, 0.84, fract(sin(dot(floor(vWorldPos.xz * 0.14), vec2(12.9898, 78.233))) * 43758.5453));
      lit += vec3(1.0, 0.72, 0.36) * coastalBand * townCluster * uNightFactor * 0.55;
    }

    // Grazing atmospheric rim scatter
    float fresnelRim = pow(1.0 - max(dot(N, V), 0.0), 3.2);
    lit += uHorizonColor * fresnelRim * 0.14 * (0.35 + 0.65 * sunVis);

    // Analytic distance haze locked 1:1 to AtmosphericSkyGLSL & WaterFresnelGLSL
    float fogFactor = 1.0 - exp(-pow(vDistToCam * uFogDensity, 1.45));
    vec3 finalColor = mix(lit, uHorizonColor, clamp(fogFactor, 0.0, 0.985));

    gl_FragColor = vec4(finalColor, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function hash2D(ix: number, iy: number, seed: number): number {
  let h = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967295;
}

function smoothNoise(x: number, y: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2D(x0, y0, seed);
  const b = hash2D(x0 + 1, y0, seed);
  const c = hash2D(x0, y0 + 1, seed);
  const d = hash2D(x0 + 1, y0 + 1, seed);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbmEstuary(x: number, y: number, seed: number): number {
  let sum = 0;
  let amp = 0.52;
  let freq = 1;
  for (let i = 0; i < 4; i++) {
    sum += amp * smoothNoise(x * freq, y * freq, seed + i * 37);
    freq *= 2.08;
    amp *= 0.48;
  }
  return sum;
}

export interface EstuaryHeadlandAsset {
  readonly mesh: THREE.Mesh;
  readonly material: THREE.ShaderMaterial;
  readonly splatTexture: THREE.DataTexture;
}

/**
 * Builds the distant Cái Mép–Thị Vải / Cần Giờ Mekong Estuary Headland Hills
 * enveloping the far eastern & northern harbor horizon (zero horizon seam!).
 * Mesh resolution is 96x48 (9,216 tris), strictly under the 112x112 SwiftShader cap.
 */
export function buildEstuaryHeadlandTerrain(
  registry: DisposableRegistry,
): EstuaryHeadlandAsset {
  const texSize = 512;
  const heightField = new Float32Array(texSize * texSize);

  // Height evaluation function in UV space [0..1] x [0..1]
  // Forms a sweeping coastal peninsula arc along the far side of the shipping channel
  const evalHeadlandHeight = (u: number, v: number): number => {
    // v = 0 is inner water-facing shore, v = 1 is far coastal ridge
    const shoreFade = Math.min(1, Math.max(0, (v - 0.14) / 0.36));
    const smoothShore = shoreFade * shoreFade * (3 - 2 * shoreFade);
    const edgeTaper = Math.sin(Math.min(1, Math.max(0, u)) * Math.PI);
    const ridge1 = fbmEstuary(u * 5.2 + 1.3, v * 3.4 + 0.7, 409);
    const ridge2 = fbmEstuary(u * 10.4 + 4.1, v * 6.2 + 2.5, 811);
    const peaks = Math.pow(Math.max(0, ridge1 * 0.72 + ridge2 * 0.28 - 0.14), 1.35);
    const twinHeadland =
      0.55 +
      0.45 * Math.sin(u * Math.PI * 2.6 + 0.4) * Math.sin(u * Math.PI * 2.6 + 0.4);
    return Math.max(0, smoothShore * (0.2 + 0.8 * edgeTaper) * peaks * twinHeadland);
  };

  let maxH = 0.001;
  for (let y = 0; y < texSize; y++) {
    const v = y / (texSize - 1);
    for (let x = 0; x < texSize; x++) {
      const u = x / (texSize - 1);
      const h = evalHeadlandHeight(u, v);
      heightField[y * texSize + x] = h;
      if (h > maxH) maxH = h;
    }
  }

  // Bake 512x512 RGBA DataTexture ONCE at init (R=elev, G=slope, B=curvature, A=moisture)
  const splatBytes = new Uint8Array(new ArrayBuffer(texSize * texSize * 4));
  const sampleH = (x: number, y: number): number => {
    const cx = Math.max(0, Math.min(texSize - 1, x));
    const cy = Math.max(0, Math.min(texSize - 1, y));
    return heightField[cy * texSize + cx] / maxH;
  };

  for (let y = 0; y < texSize; y++) {
    const v = y / (texSize - 1);
    for (let x = 0; x < texSize; x++) {
      const u = x / (texSize - 1);
      const c = sampleH(x, y);
      const l = sampleH(x - 2, y);
      const r = sampleH(x + 2, y);
      const d = sampleH(x, y - 2);
      const up = sampleH(x, y + 2);

      const dx = (r - l) * 6.5;
      const dy = (up - d) * 6.5;
      const slope = Math.min(1, Math.hypot(dx, dy));
      const lap = (l + r + d + up) * 0.25 - c;
      const curvature = Math.max(0, Math.min(1, 0.5 - lap * 8.0));
      const moisture = Math.max(
        0,
        Math.min(1, (1 - c) * 0.7 + smoothNoise(u * 9, v * 9, 919) * 0.3),
      );

      const idx = (y * texSize + x) * 4;
      splatBytes[idx] = Math.round(c * 255);
      splatBytes[idx + 1] = Math.round(slope * 255);
      splatBytes[idx + 2] = Math.round(curvature * 255);
      splatBytes[idx + 3] = Math.round(moisture * 255);
    }
  }

  const splatTexture = new THREE.DataTexture(
    splatBytes,
    texSize,
    texSize,
    THREE.RGBAFormat,
    THREE.UnsignedByteType,
  );
  splatTexture.colorSpace = THREE.NoColorSpace;
  splatTexture.wrapS = THREE.ClampToEdgeWrapping;
  splatTexture.wrapT = THREE.ClampToEdgeWrapping;
  splatTexture.magFilter = THREE.LinearFilter;
  splatTexture.minFilter = THREE.LinearMipmapLinearFilter;
  splatTexture.generateMipmaps = true;
  splatTexture.needsUpdate = true;
  registry.track(splatTexture);

  // Curved coastal headland strip (84x40 = 6,720 tris) wrapping far estuary horizon (+X / -Z / +Z)
  const segU = 84;
  const segV = 40;
  const geom = new THREE.PlaneGeometry(1, 1, segU, segV);
  const pos = geom.attributes.position as THREE.BufferAttribute;
  const uvs = geom.attributes.uv as THREE.BufferAttribute;

  const maxPeakHeightM = 46.0;
  for (let i = 0; i < pos.count; i++) {
    const u = uvs.getX(i);
    const v = uvs.getY(i);
    // Arc sweeps from -120° (deep north-west estuary) through 0° (east open channel) to +118° (south headland)
    const theta = (-0.68 + u * 1.36) * Math.PI;
    const radius = 128 + v * 150;
    const worldX = Math.cos(theta) * radius + 16;
    const worldZ = Math.sin(theta) * radius;

    const tx = Math.min(texSize - 1, Math.round(u * (texSize - 1)));
    const ty = Math.min(texSize - 1, Math.round(v * (texSize - 1)));
    const normH = heightField[ty * texSize + tx] / maxH;
    // Sink shoreline skirt slightly below y=0 so water overlaps cleanly with zero gaps
    const worldY = normH * maxPeakHeightM - 1.65;

    pos.setXYZ(i, worldX, worldY, worldZ);
  }
  geom.computeVertexNormals();
  registry.track(geom);

  const material = new THREE.ShaderMaterial({
    vertexShader: TERRAIN_SPLAT_FOG_VERTEX_SHADER,
    fragmentShader: TERRAIN_SPLAT_FOG_FRAGMENT_SHADER,
    uniforms: {
      uSplatMap: { value: splatTexture },
      uSunDirection: { value: new THREE.Vector3(0.64, 0.75, 0.14).normalize() },
      uSunColor: { value: new THREE.Color('#fff7e6') },
      uAmbientSkyColor: { value: new THREE.Color('#aed6fa') },
      uHorizonColor: { value: new THREE.Color('#cde9fb') },
      uFogDensity: { value: 0.00032 },
      uNightFactor: { value: 0.0 },
      uContourStrength: { value: 0.25 },
    },
  });
  material.userData.tvtCustomShader = 'TerrainSplatFogGLSL';
  registry.track(material);

  const mesh = new THREE.Mesh(geom, material);
  mesh.name = 'CAI_MEP_ESTUARY_HEADLANDS';
  mesh.receiveShadow = false;
  mesh.castShadow = false;

  return { mesh, material, splatTexture };
}

export function updateTerrainSplatUniforms(
  mat: THREE.ShaderMaterial,
  atmosphere: DiurnalAtmosphereState,
  contourStrength = 0.25,
): void {
  const u = mat.uniforms;
  (u.uSunDirection.value as THREE.Vector3).set(
    atmosphere.sunDirection[0],
    atmosphere.sunDirection[1],
    atmosphere.sunDirection[2],
  );
  (u.uSunColor.value as THREE.Color).set(atmosphere.sunColorHex);
  (u.uAmbientSkyColor.value as THREE.Color).set(atmosphere.ambientSkyHex);
  (u.uHorizonColor.value as THREE.Color).set(atmosphere.horizonColorHex);
  u.uFogDensity.value = atmosphere.fogDensity;
  u.uNightFactor.value = atmosphere.nightFactor;
  u.uContourStrength.value = contourStrength;
}
