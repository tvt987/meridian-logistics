import { describe, expect, it } from 'vitest';
import {
  clampFrameDelta,
  computeSmoothLerpAlpha,
  createFpsTelemetryMeter,
  getReducedMotionScale,
  resolveStudioShortcut,
  shouldRunAnimationLoop,
} from '../wave9Studio';

describe('Wave 9 VIP Pro Smoothness & Studio Lifecycle Engine', () => {
  it('clamps frame delta cleanly for 60Hz, 120Hz, resume spikes, and invalid timestamps', () => {
    expect(clampFrameDelta(1016.67, 1000)).toBeCloseTo(0.01667, 4);
    expect(clampFrameDelta(1008.33, 1000)).toBeCloseTo(0.00833, 4);
    // Resume after 45s hidden tab must clamp at 0.05s
    expect(clampFrameDelta(46000, 1000)).toBe(0.05);
    // Zero or negative timestamp deltas stay positive & finite
    expect(clampFrameDelta(1000, 1000)).toBe(0.001);
    expect(clampFrameDelta(900, 1000)).toBe(0.001);
  });

  it('computes frame-rate-independent exponential smoothing identical across 60Hz and 120Hz', () => {
    const dt60 = 1 / 60;
    const dt120 = 1 / 120;
    const k = 6.0;

    // One 60Hz step from 0 toward 1
    const v60 = computeSmoothLerpAlpha(k, dt60);
    // Two 120Hz steps from 0 toward 1
    const a120 = computeSmoothLerpAlpha(k, dt120);
    const step1 = 0 + (1 - 0) * a120;
    const v120 = step1 + (1 - step1) * a120;

    expect(v120).toBeCloseTo(v60, 6);
    expect(computeSmoothLerpAlpha(k, 0)).toBe(0);
  });

  it('gates rAF lifecycle cleanly across visibilitychange, IntersectionObserver, and user pause', () => {
    expect(shouldRunAnimationLoop({ tabVisible: true, inViewport: true, userPaused: false })).toBe(true);
    expect(shouldRunAnimationLoop({ tabVisible: false, inViewport: true, userPaused: false })).toBe(false);
    expect(shouldRunAnimationLoop({ tabVisible: true, inViewport: false, userPaused: false })).toBe(false);
    expect(shouldRunAnimationLoop({ tabVisible: true, inViewport: true, userPaused: true })).toBe(false);
  });

  it('attenuates ambient motion cleanly when prefers-reduced-motion is active', () => {
    expect(getReducedMotionScale(false)).toBe(1);
    expect(getReducedMotionScale(true)).toBeLessThan(0.2);
    expect(getReducedMotionScale(true)).toBeGreaterThan(0);
  });

  it('throttles Live FPS telemetry updates to 500ms windows with clean EN/VI paused labels', () => {
    const meter = createFpsTelemetryMeter(500);
    meter.reset(1000);

    // 29 frames over ~483ms should not emit any update yet
    for (let i = 1; i <= 29; i += 1) {
      expect(meter.sample(1000 + i * 16.6)).toBeNull();
    }
    // 30th frame crosses 500ms window and emits ~60 FPS telemetry
    const sample = meter.sample(1500);
    expect(sample).not.toBeNull();
    expect(sample?.fps).toBe(60);
    expect(sample?.frameTimeMs).toBeCloseTo(16.7, 1);
    expect(sample?.label).toBe('60 FPS · 16.7ms');

    expect(meter.formatPaused('en')).toBe('PAUSED · 0ms');
    expect(meter.formatPaused('vi')).toBe('TẠM DỪNG · 0ms');
  });

  it('resolves studio keyboard shortcuts while ignoring form inputs, modifiers, and focused buttons', () => {
    expect(resolveStudioShortcut({ key: '1', targetTagName: 'BODY' }, 5, false)).toEqual({
      type: 'section',
      index: 1,
    });
    expect(resolveStudioShortcut({ key: '5', targetTagName: 'DIV' }, 5, false)).toEqual({
      type: 'section',
      index: 5,
    });
    expect(resolveStudioShortcut({ key: '6', targetTagName: 'BODY' }, 5, false)).toBeNull();
    expect(resolveStudioShortcut({ key: ' ', code: 'Space', targetTagName: 'BODY' }, 5, false)).toEqual({
      type: 'toggle-pause',
    });
    expect(resolveStudioShortcut({ key: 'r', targetTagName: 'BODY' }, 5, false)).toEqual({
      type: 'reset-camera',
    });
    expect(resolveStudioShortcut({ key: 'L', targetTagName: 'BODY' }, 5, false)).toEqual({
      type: 'toggle-lang',
    });
    expect(resolveStudioShortcut({ key: '?', shiftKey: true, targetTagName: 'BODY' }, 5, false)).toEqual({
      type: 'toggle-help',
    });
    expect(resolveStudioShortcut({ key: 'Escape', targetTagName: 'BODY' }, 5, true)).toEqual({
      type: 'close-help',
    });

    // Must ignore form inputs, contentEditable, modifier combos, and Space on focused buttons
    expect(resolveStudioShortcut({ key: 'r', targetTagName: 'INPUT' }, 5, false)).toBeNull();
    expect(resolveStudioShortcut({ key: 'l', targetTagName: 'TEXTAREA' }, 5, false)).toBeNull();
    expect(resolveStudioShortcut({ key: '1', targetTagName: 'SELECT' }, 5, false)).toBeNull();
    expect(resolveStudioShortcut({ key: '?', targetIsContentEditable: true }, 5, false)).toBeNull();
    expect(resolveStudioShortcut({ key: 'r', ctrlKey: true, targetTagName: 'BODY' }, 5, false)).toBeNull();
    expect(resolveStudioShortcut({ key: 'l', metaKey: true, targetTagName: 'BODY' }, 5, false)).toBeNull();
    expect(resolveStudioShortcut({ key: ' ', code: 'Space', targetTagName: 'BUTTON' }, 5, false)).toBeNull();
    expect(resolveStudioShortcut({ key: ' ', code: 'Space', targetTagName: 'DIV', targetRole: 'button' }, 5, false)).toBeNull();
  });
});
