import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  computeHarborWaveGain,
  GANTRY_CHIME_FREQUENCIES_HZ,
  isWebAudioSupported,
  MaritimeHarborFoley,
  SHIP_HORN_FREQUENCIES_HZ,
  type AudioContextConstructorLike,
} from '../maritimeAudioFoley';
import {
  createInitialGuidedTourState,
  evaluateGuidedTourCamera,
  GUIDED_TOUR_STOPS,
  GUIDED_TOUR_TOTAL_DURATION_SEC,
  setGuidedTourActive,
  stepGuidedTour,
  toggleGuidedTour,
  type GuidedTourStopId,
} from '../portActivityDirector';

const FORBIDDEN_EMOJI_OR_DINGBAT = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

function createMockAudioContextClass() {
  const stats = {
    constructed: 0,
    oscillatorsCreated: 0,
    buffersCreated: 0,
    suspended: 0,
    resumed: 0,
    closed: 0,
  };

  function makeParam(initial = 0) {
    return {
      value: initial,
      setValueAtTime: () => {},
      linearRampToValueAtTime: () => {},
      exponentialRampToValueAtTime: () => {},
      setTargetAtTime: () => {},
      cancelScheduledValues: () => {},
    };
  }

  class MockAudioContext {
    public sampleRate = 44100;
    public currentTime = 1.0;
    public state: AudioContextState = 'running';
    public destination = {};

    public constructor() {
      stats.constructed += 1;
    }

    public createGain() {
      return {
        gain: makeParam(1),
        connect: () => {},
        disconnect: () => {},
      };
    }

    public createBiquadFilter() {
      return {
        type: 'lowpass',
        frequency: makeParam(300),
        Q: makeParam(1),
        connect: () => {},
        disconnect: () => {},
      };
    }

    public createBuffer(_channels: number, length: number) {
      stats.buffersCreated += 1;
      const arr = new Float32Array(length);
      return {
        getChannelData: () => arr,
      };
    }

    public createBufferSource() {
      return {
        buffer: null,
        loop: false,
        connect: () => {},
        disconnect: () => {},
        start: () => {},
        stop: () => {},
      };
    }

    public createOscillator() {
      stats.oscillatorsCreated += 1;
      return {
        type: 'sine',
        frequency: makeParam(440),
        detune: makeParam(0),
        connect: () => {},
        disconnect: () => {},
        start: () => {},
        stop: () => {},
      };
    }

    public async suspend() {
      stats.suspended += 1;
      this.state = 'suspended';
    }

    public async resume() {
      stats.resumed += 1;
      this.state = 'running';
    }

    public async close() {
      stats.closed += 1;
      this.state = 'closed';
    }
  }

  return {
    MockAudioContext: MockAudioContext as unknown as AudioContextConstructorLike,
    stats,
  };
}

describe('Wave 19A+C Bundle/Preload Hygiene, Guided Tour Kinematics & Harbor Audio Foley', () => {
  it('1. enforces lean T=0 preload hygiene and lazy post-processing/drawer boundaries', () => {
    const root = process.cwd();
    const viteCfg = readFileSync(resolve(root, 'vite.config.ts'), 'utf-8');
    const appSrc = readFileSync(resolve(root, 'src/App.tsx'), 'utf-8');
    const runtimeSrc = readFileSync(
      resolve(root, 'src/graphics/studioStageRuntime.ts'),
      'utf-8',
    );
    const stageSrc = readFileSync(
      resolve(root, 'src/components/MaritimePort3DStage.tsx'),
      'utf-8',
    );
    const docsSrc = readFileSync(
      resolve(root, 'src/components/ProjectDocsDrawer.tsx'),
      'utf-8',
    );
    const foleySrc = readFileSync(
      resolve(root, 'src/engines/maritimeAudioFoley.ts'),
      'utf-8',
    );

    // Vite modulePreload excludes heavy 3D, post-processing, docs, QR & secondary workbench chunks
    expect(viteCfg).toContain('modulePreload');
    expect(viteCfg).toContain('resolveDependencies');
    expect(viteCfg).toContain('three-post');
    expect(viteCfg).toContain('ProjectDocsDrawer');
    expect(viteCfg).toContain('DeepStudioDrawer');
    expect(viteCfg).toContain('TradeDocStudio');
    expect(viteCfg).toContain('qrcode');

    // App.tsx keeps all heavy panels 100% lazy and avoids eager secondary imports
    expect(appSrc).toContain("lazy(() => import('./components/MaritimePort3DStage'))");
    expect(appSrc).toContain("lazy(() => import('./components/MaritimeInspectorRail'))");
    expect(appSrc).toContain("lazy(() => import('./components/DeepStudioDrawer'))");
    expect(appSrc).toContain("lazy(() => import('./components/TradeDocStudio'))");
    expect(appSrc).toContain("lazy(() => import('./components/ProjectDocsDrawer'))");
    expect(appSrc).not.toMatch(/from\s+['"]\.\/data\/i18n['"]/);
    expect(appSrc).not.toMatch(/from\s+['"]three['"]/);
    expect(appSrc).not.toMatch(/from\s+['"]qrcode['"]/);
    expect(appSrc).toContain('startTransition');

    // StudioStageRuntime removes static EffectComposer / UnrealBloomPass and avoids 2048 shadow maps
    expect(runtimeSrc).not.toMatch(/^import\s+.*EffectComposer/m);
    expect(runtimeSrc).not.toMatch(/^import\s+.*UnrealBloomPass/m);
    expect(runtimeSrc).toContain("import('three/examples/jsm/postprocessing/EffectComposer.js')");
    expect(runtimeSrc).not.toContain('shadowMapSize: 2048');
    expect(runtimeSrc).toContain('shadowMapSize: 512');

    // Zero backdrop-filter, zero UI emojis, zero unsafe HTML injection in hardened files
    for (const src of [appSrc, stageSrc, docsSrc, foleySrc]) {
      expect(FORBIDDEN_EMOJI_OR_DINGBAT.test(src)).toBe(false);
      expect(src).not.toContain('backdrop-blur');
      expect(src).not.toContain('backdrop-filter');
      expect(src).not.toContain('dangerouslySetInnerHTML');
      expect(src).not.toContain('.innerHTML');
    }
  });

  it('2. glides Guided Cinematic Camera Tour smoothly across all 4 automated Cai Mep landmarks in exact order', () => {
    expect(GUIDED_TOUR_STOPS).toHaveLength(4);
    expect(GUIDED_TOUR_STOPS.map((s) => s.id)).toEqual([
      'sts-cranes-agv',
      'tugboat-berth',
      'optical-customs',
      'smart-terminal',
    ]);

    for (const stop of GUIDED_TOUR_STOPS) {
      expect(stop.labelEn.length).toBeGreaterThan(3);
      expect(stop.labelVi.length).toBeGreaterThan(3);
      expect(stop.captionEn.length).toBeGreaterThan(10);
      expect(stop.captionVi.length).toBeGreaterThan(10);
      expect(stop.durationSec).toBeGreaterThan(4);
    }

    let state = createInitialGuidedTourState(false);
    expect(state.active).toBe(false);
    // Inactive tour ignores stepping
    expect(stepGuidedTour(state, 0.05)).toBe(state);

    // Toggle ON and step across a full tour loop
    state = toggleGuidedTour(state);
    expect(state.active).toBe(true);
    expect(state.stopIndex).toBe(0);

    const visited: GuidedTourStopId[] = [];
    let prevPose = evaluateGuidedTourCamera(state);
    visited.push(prevPose.stopId);

    const stepsNeeded = Math.ceil((GUIDED_TOUR_TOTAL_DURATION_SEC + 1.0) / 0.05);
    let maxStepJumpM = 0;

    for (let i = 0; i < stepsNeeded; i++) {
      state = stepGuidedTour(state, 0.05);
      const pose = evaluateGuidedTourCamera(state);
      for (const n of [...pose.position, ...pose.target]) {
        expect(Number.isFinite(n)).toBe(true);
      }
      const dist = Math.hypot(
        pose.position[0] - prevPose.position[0],
        pose.position[1] - prevPose.position[1],
        pose.position[2] - prevPose.position[2],
      );
      maxStepJumpM = Math.max(maxStepJumpM, dist);
      prevPose = pose;
      if (visited[visited.length - 1] !== pose.stopId) {
        visited.push(pose.stopId);
      }
      if (state.completedLoops >= 1) break;
    }

    expect(visited).toEqual([
      'sts-cranes-agv',
      'tugboat-berth',
      'optical-customs',
      'smart-terminal',
      'sts-cranes-agv',
    ]);
    expect(state.completedLoops).toBe(1);
    // Smooth interpolation ensures zero camera teleport jumps per 50ms frame
    expect(maxStepJumpM).toBeLessThan(2.5);

    // Clamps abnormal dt spikes strictly to <= 0.05s and supports clean deactivation
    const beforeSpike = state.elapsedSec;
    const afterSpike = stepGuidedTour(state, 9.5);
    expect(afterSpike.elapsedSec - beforeSpike).toBeCloseTo(0.05, 5);

    const off = setGuidedTourActive(afterSpike, false);
    expect(off.active).toBe(false);
    expect(off.completedLoops).toBe(1);
  });

  it('3. defaults Procedural Web Audio Foley to muted and degrades gracefully when Web Audio is unavailable', () => {
    expect(isWebAudioSupported(null)).toBe(false);
    expect(SHIP_HORN_FREQUENCIES_HZ.length).toBe(3);
    expect(GANTRY_CHIME_FREQUENCIES_HZ.length).toBe(2);
    expect(computeHarborWaveGain('storm')).toBeGreaterThan(computeHarborWaveGain('calm'));

    const unsupported = new MaritimeHarborFoley({
      audioContextCtor: null,
      autoAttachLifecycle: false,
    });
    expect(unsupported.supported).toBe(false);
    expect(unsupported.isEnabled).toBe(false);
    expect(unsupported.isSilenced).toBe(true);
    expect(unsupported.toggle()).toBe(false);
    expect(unsupported.triggerShipHorn(5000)).toBe(false);
    expect(unsupported.triggerGantryHoistChime(5000)).toBe(false);
    unsupported.dispose();

    // Throwing constructor degrades safely without uncaught errors
    const ThrowingCtor = function ThrowingAudioContext() {
      throw new Error('AudioContext blocked by autoplay policy');
    } as unknown as AudioContextConstructorLike;
    const blocked = new MaritimeHarborFoley({
      audioContextCtor: ThrowingCtor,
      autoAttachLifecycle: false,
    });
    expect(blocked.setEnabled(true)).toBe(false);
    expect(blocked.isEnabled).toBe(false);
    blocked.dispose();
  });

  it('4. synthesizes wave wash, berthing horn, and crane hoist chime on opt-in and auto-silences on pause/hidden', () => {
    const { MockAudioContext, stats } = createMockAudioContextClass();
    expect(isWebAudioSupported(MockAudioContext)).toBe(true);

    const foley = new MaritimeHarborFoley({
      audioContextCtor: MockAudioContext,
      autoAttachLifecycle: false,
    });

    // Muted by default: AudioContext must NOT be constructed until opt-in!
    expect(foley.isEnabled).toBe(false);
    expect(foley.isSilenced).toBe(true);
    expect(stats.constructed).toBe(0);
    expect(foley.triggerShipHorn(10_000)).toBe(false);
    expect(foley.triggerGantryHoistChime(10_000)).toBe(false);

    // Opt-in enables continuous harbor wave wash
    expect(foley.toggle()).toBe(true);
    expect(stats.constructed).toBe(1);
    expect(stats.buffersCreated).toBe(1);
    expect(foley.isEnabled).toBe(true);
    expect(foley.isSilenced).toBe(false);

    // Sea state switch + berthing horn + crane hoist chime with throttling
    foley.setSeaState('storm');
    expect(foley.triggerShipHorn(20_000)).toBe(true);
    expect(foley.triggerShipHorn(20_500)).toBe(false); // throttled within 2.2s
    expect(foley.triggerGantryHoistChime(20_000)).toBe(true);
    expect(foley.triggerGantryHoistChime(20_400)).toBe(false); // throttled within 1.1s
    expect(foley.getSnapshot().hornCount).toBe(1);
    expect(foley.getSnapshot().chimeCount).toBe(1);
    expect(stats.oscillatorsCreated).toBeGreaterThanOrEqual(7); // 1 LFO + 3 horn + 3 chime/winch

    // Auto-silence on document.hidden, Docs modal pause (tvt:pause-bg-webgl), and stage pause
    foley.setModalPaused(true);
    expect(foley.isSilenced).toBe(true);
    expect(stats.suspended).toBeGreaterThanOrEqual(1);
    expect(foley.triggerShipHorn(30_000)).toBe(false);

    foley.setModalPaused(false);
    expect(foley.isSilenced).toBe(false);
    expect(stats.resumed).toBeGreaterThanOrEqual(1);

    foley.setDocumentHidden(true);
    expect(foley.isSilenced).toBe(true);
    foley.setDocumentHidden(false);
    expect(foley.isSilenced).toBe(false);

    foley.setStagePaused(true);
    expect(foley.isSilenced).toBe(true);
    foley.setStagePaused(false);
    expect(foley.isSilenced).toBe(false);

    // Clean disposal closes AudioContext and prevents re-enabling
    foley.dispose();
    expect(stats.closed).toBe(1);
    expect(foley.isSilenced).toBe(true);
    expect(foley.setEnabled(true)).toBe(false);
  });
});
