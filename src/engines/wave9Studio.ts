export const WAVE9_STAGE_CONTROL_EVENT = 'wave9:stage-control';

export type Wave9StageControlAction = 'toggle-pause' | 'reset-camera';

export interface Wave9StageControlDetail {
  action: Wave9StageControlAction;
}

export function dispatchWave9StageControl(action: Wave9StageControlAction): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent<Wave9StageControlDetail>(WAVE9_STAGE_CONTROL_EVENT, {
      detail: { action },
    }),
  );
}

/**
 * Clamps frame delta in seconds for 60Hz/120Hz/240Hz frame-rate independence
 * and safe resume after tab suspension.
 */
export function clampFrameDelta(
  nowMs: number,
  lastMs: number,
  maxDtSec = 0.05,
): number {
  const rawDt = (nowMs - lastMs) / 1000;
  if (!Number.isFinite(rawDt) || rawDt <= 0) {
    return 0.001;
  }
  return Math.min(rawDt, maxDtSec);
}

/**
 * Frame-rate-independent exponential smoothing factor: 1 - exp(-k * dt).
 */
export function computeSmoothLerpAlpha(rate: number, dtSec: number): number {
  if (!Number.isFinite(rate) || !Number.isFinite(dtSec) || rate <= 0 || dtSec <= 0) {
    return 0;
  }
  return 1 - Math.exp(-rate * dtSec);
}

export interface AnimationLoopGate {
  tabVisible: boolean;
  inViewport: boolean;
  userPaused: boolean;
}

export function shouldRunAnimationLoop(gate: AnimationLoopGate): boolean {
  return gate.tabVisible && gate.inViewport && !gate.userPaused;
}

export function getReducedMotionScale(prefersReducedMotion: boolean): number {
  return prefersReducedMotion ? 0.12 : 1;
}

export interface FpsSample {
  fps: number;
  frameTimeMs: number;
  label: string;
}

export interface FpsTelemetryMeter {
  sample: (nowMs: number) => FpsSample | null;
  reset: (nowMs: number) => void;
  formatPaused: (lang: 'en' | 'vi') => string;
}

/**
 * Zero-allocation throttled FPS & frame-time meter (default 500ms window)
 * designed to drive direct DOM ref text updates with zero 60Hz React re-renders.
 */
export function createFpsTelemetryMeter(intervalMs = 500): FpsTelemetryMeter {
  let windowStartMs = 0;
  let frames = 0;
  let initialized = false;

  return {
    reset(nowMs: number) {
      windowStartMs = nowMs;
      frames = 0;
      initialized = true;
    },
    sample(nowMs: number): FpsSample | null {
      if (!initialized) {
        windowStartMs = nowMs;
        frames = 0;
        initialized = true;
        return null;
      }
      frames += 1;
      const spanMs = nowMs - windowStartMs;
      if (spanMs < intervalMs) {
        return null;
      }
      const safeSpan = Math.max(1, spanMs);
      const fps = Math.max(1, Math.min(240, Math.round((frames * 1000) / safeSpan)));
      const frameTimeMs = Number((safeSpan / frames).toFixed(1));
      frames = 0;
      windowStartMs = nowMs;
      return {
        fps,
        frameTimeMs,
        label: `${fps} FPS · ${frameTimeMs.toFixed(1)}ms`,
      };
    },
    formatPaused(lang: 'en' | 'vi'): string {
      return lang === 'vi' ? 'TẠM DỪNG · 0ms' : 'PAUSED · 0ms';
    },
  };
}

export interface ShortcutEventLike {
  key: string;
  code?: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  shiftKey?: boolean;
  targetTagName?: string | null;
  targetRole?: string | null;
  targetIsContentEditable?: boolean;
}

export type StudioShortcutResult =
  | { type: 'section'; index: number }
  | { type: 'toggle-pause' }
  | { type: 'reset-camera' }
  | { type: 'toggle-lang' }
  | { type: 'toggle-help' }
  | { type: 'close-help' }
  | null;

const FORM_INPUT_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);
const SPACE_INTERACTIVE_TAGS = new Set(['BUTTON', 'A', 'SUMMARY']);
const SPACE_INTERACTIVE_ROLES = new Set(['button', 'tab', 'checkbox', 'switch', 'menuitem']);

export function resolveStudioShortcut(
  ev: ShortcutEventLike,
  maxSectionIndex: number,
  helpOpen: boolean,
): StudioShortcutResult {
  if (ev.ctrlKey || ev.metaKey || ev.altKey) {
    return null;
  }

  const tag = (ev.targetTagName ?? '').toUpperCase();
  const role = (ev.targetRole ?? '').toLowerCase();
  if (ev.targetIsContentEditable || FORM_INPUT_TAGS.has(tag)) {
    return null;
  }

  if (ev.key === 'Escape' && helpOpen) {
    return { type: 'close-help' };
  }

  if (ev.key === '?') {
    return { type: 'toggle-help' };
  }

  if (ev.key === ' ' || ev.code === 'Space') {
    if (SPACE_INTERACTIVE_TAGS.has(tag) || SPACE_INTERACTIVE_ROLES.has(role)) {
      return null;
    }
    return { type: 'toggle-pause' };
  }

  const lower = ev.key.toLowerCase();
  if (lower === 'r') {
    return { type: 'reset-camera' };
  }
  if (lower === 'l') {
    return { type: 'toggle-lang' };
  }

  if (/^[1-9]$/.test(ev.key)) {
    const index = Number(ev.key);
    if (index >= 1 && index <= maxSectionIndex) {
      return { type: 'section', index };
    }
  }

  return null;
}

export function extractShortcutEventLike(e: KeyboardEvent): ShortcutEventLike {
  const target = e.target as HTMLElement | null;
  return {
    key: e.key,
    code: e.code,
    ctrlKey: e.ctrlKey,
    metaKey: e.metaKey,
    altKey: e.altKey,
    shiftKey: e.shiftKey,
    targetTagName: target?.tagName ?? null,
    targetRole: target?.getAttribute?.('role') ?? null,
    targetIsContentEditable: Boolean(target?.isContentEditable),
  };
}
