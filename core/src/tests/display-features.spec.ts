/**
 * @jest-environment jsdom
 */

import type { DisplayFeaturesWindow } from '../../display-features';
import { initDisplayFeatures } from '../../display-features';

const win = window as DisplayFeaturesWindow;
const nav = navigator as any;
const style = () => document.documentElement.style;

const vertical = [
  { left: 420, top: 0, width: 400, height: 800 },
  { left: 0, top: 0, width: 400, height: 800 },
];

const install = (nativeState?: unknown) => {
  delete win.__osDisplayFeatures;
  delete win.__osDisplayFeaturesNative;
  if (nativeState !== undefined) {
    win.__osDisplayFeaturesNative = { getState: () => JSON.stringify(nativeState) };
  }
  initDisplayFeatures(win);
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const setVisibility = (state: 'visible' | 'hidden') => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  document.dispatchEvent(new Event('visibilitychange'));
};

describe('display features polyfill', () => {
  beforeAll(() => {
    (globalThis as any).DOMRect ??= class {
      constructor(
        public x: number,
        public y: number,
        public width: number,
        public height: number,
      ) {}
    };
  });

  beforeEach(() => {
    document.documentElement.removeAttribute('style');
    setVisibility('visible');
    install();
  });

  afterEach(flush);

  it('is a no-op when installed twice', () => {
    const posture = nav.devicePosture;
    initDisplayFeatures(win);
    expect(nav.devicePosture).toBe(posture);
  });

  it('defaults to continuous with one segment covering the viewport', () => {
    expect(nav.devicePosture.type).toBe('continuous');
    const segments = (win.viewport as any).segments;
    expect(segments).toHaveLength(1);
    expect(segments[0]).toMatchObject({ x: 0, y: 0, width: win.innerWidth, height: win.innerHeight });
    expect(style().getPropertyValue('--device-posture')).toBe('continuous');
    expect(style().getPropertyValue('--horizontal-viewport-segments')).toBe('1');
    expect(style().getPropertyValue('--vertical-viewport-segments')).toBe('1');
    expect(style().getPropertyValue('--viewport-segment-width-0-0')).toBe('');
  });

  it('reads the initial state from native and sorts segments', () => {
    install({ posture: 'folded', segments: vertical });
    expect(nav.devicePosture.type).toBe('folded');
    expect((win.viewport as any).segments.map((s: DOMRect) => s.x)).toEqual([0, 420]);
    expect(style().getPropertyValue('--horizontal-viewport-segments')).toBe('2');
    expect(style().getPropertyValue('--viewport-segment-width-1-0')).toBe('400px');
    expect(style().getPropertyValue('--viewport-segment-right-1-0')).toBe('820px');
  });

  it('falls back when native returns invalid state', () => {
    install({ posture: 'bent', segments: [{ left: 0, top: 0, width: -1, height: 10 }] });
    expect(nav.devicePosture.type).toBe('continuous');
    expect((win.viewport as any).segments[0].width).toBe(win.innerWidth);
  });

  it('indexes stacked segments on the y axis', () => {
    win.__osDisplayFeatures?.update({
      segments: [
        { left: 0, top: 420, width: 800, height: 400 },
        { left: 0, top: 0, width: 800, height: 400 },
      ],
    });
    expect(style().getPropertyValue('--vertical-viewport-segments')).toBe('2');
    expect(style().getPropertyValue('--horizontal-viewport-segments')).toBe('1');
    expect(style().getPropertyValue('--viewport-segment-top-0-1')).toBe('420px');
    expect(style().getPropertyValue('--viewport-segment-bottom-0-1')).toBe('820px');
  });

  it('removes segment variables when returning to one segment', () => {
    win.__osDisplayFeatures?.update({ segments: vertical });
    win.__osDisplayFeatures?.update({ segments: [{ left: 0, top: 0, width: 820, height: 800 }] });
    expect(style().getPropertyValue('--viewport-segment-width-0-0')).toBe('');
    expect(style().getPropertyValue('--viewport-segment-width-1-0')).toBe('');
    expect(style().getPropertyValue('--horizontal-viewport-segments')).toBe('1');
  });

  it('returns a fresh snapshot on each read', () => {
    const before = (win.viewport as any).segments;
    win.__osDisplayFeatures?.update({ segments: vertical });
    expect(before).toHaveLength(1);
    expect((win.viewport as any).segments).toHaveLength(2);
  });

  it('ignores invalid fields and keeps the rest', () => {
    win.__osDisplayFeatures?.update({ posture: 'folded', segments: 'nope' });
    expect(nav.devicePosture.type).toBe('folded');
    expect((win.viewport as any).segments).toHaveLength(1);
  });

  it('dispatches change then resize asynchronously, after state is applied', async () => {
    const events: string[] = [];
    nav.devicePosture.addEventListener('change', () =>
      events.push(`change:${nav.devicePosture.type}:${style().getPropertyValue('--device-posture')}`),
    );
    nav.devicePosture.onchange = () => events.push('onchange');
    const onResize = () => events.push(`resize:${(win.viewport as any).segments.length}`);
    win.addEventListener('resize', onResize);

    win.__osDisplayFeatures?.update({ posture: 'folded', segments: vertical });
    expect(events).toEqual([]);
    await flush();
    expect(events).toEqual(['change:folded:folded', 'onchange', 'resize:2']);
    win.removeEventListener('resize', onResize);
  });

  it('fires nothing when the values do not change', async () => {
    const listener = jest.fn();
    nav.devicePosture.addEventListener('change', listener);
    win.addEventListener('resize', listener);
    win.__osDisplayFeatures?.update({ posture: 'continuous' });
    await flush();
    expect(listener).not.toHaveBeenCalled();
    win.removeEventListener('resize', listener);
  });

  it('fires resize but not change when only segments change', async () => {
    const change = jest.fn();
    const resize = jest.fn();
    nav.devicePosture.addEventListener('change', change);
    win.addEventListener('resize', resize);
    win.__osDisplayFeatures?.update({ segments: vertical });
    await flush();
    expect(change).not.toHaveBeenCalled();
    expect(resize).toHaveBeenCalledTimes(1);
    win.removeEventListener('resize', resize);
  });

  it('reads a single segment from the live viewport, not from native', () => {
    install({ posture: 'continuous', segments: [{ left: 0, top: 0, width: 979, height: 689 }] });
    expect((win.viewport as any).segments[0]).toMatchObject({ width: win.innerWidth, height: win.innerHeight });
    win.__osDisplayFeatures?.update({ segments: [{ left: 0, top: 0, width: 500, height: 500 }] });
    expect((win.viewport as any).segments[0]).toMatchObject({ width: win.innerWidth, height: win.innerHeight });
  });

  it('does not fire resize when native reports a resized single segment', async () => {
    const resize = jest.fn();
    win.addEventListener('resize', resize);
    win.__osDisplayFeatures?.update({ segments: [{ left: 0, top: 0, width: 500, height: 500 }] });
    win.__osDisplayFeatures?.update({ segments: [{ left: 0, top: 0, width: 500, height: 300 }] });
    await flush();
    expect(resize).not.toHaveBeenCalled();
    win.removeEventListener('resize', resize);
  });

  it('fires resize when returning to one segment', async () => {
    win.__osDisplayFeatures?.update({ segments: vertical });
    await flush();
    const resize = jest.fn();
    win.addEventListener('resize', resize);
    win.__osDisplayFeatures?.update({ segments: [{ left: 0, top: 0, width: 820, height: 800 }] });
    await flush();
    expect(resize).toHaveBeenCalledTimes(1);
    expect((win.viewport as any).segments).toHaveLength(1);
    win.removeEventListener('resize', resize);
  });

  it('defers updates while hidden and applies them when visible', async () => {
    const change = jest.fn();
    nav.devicePosture.addEventListener('change', change);
    setVisibility('hidden');
    win.__osDisplayFeatures?.update({ posture: 'folded' });
    win.__osDisplayFeatures?.update({ segments: vertical });
    await flush();
    expect(nav.devicePosture.type).toBe('continuous');
    expect(change).not.toHaveBeenCalled();

    setVisibility('visible');
    expect(nav.devicePosture.type).toBe('folded');
    expect((win.viewport as any).segments).toHaveLength(2);
    await flush();
    expect(change).toHaveBeenCalledTimes(1);
  });

  it('replaces only segments on an existing viewport object', () => {
    const existing = { segments: [] as DOMRect[], other: 'kept' };
    Object.defineProperty(win, 'viewport', { configurable: true, value: existing });
    install();
    expect(win.viewport).toBe(existing);
    expect((existing as any).other).toBe('kept');
    expect(existing.segments).toHaveLength(1);
  });

  describe('in a child frame', () => {
    let iframe: HTMLIFrameElement;
    let child: DisplayFeaturesWindow;

    beforeEach(() => {
      iframe = document.createElement('iframe');
      document.body.appendChild(iframe);
      child = iframe.contentWindow as DisplayFeaturesWindow;
    });

    afterEach(() => iframe.remove());

    it('takes the posture from its parent and reports its own viewport as one segment', () => {
      win.__osDisplayFeatures?.update({ posture: 'folded', segments: vertical });
      initDisplayFeatures(child);
      expect((child.navigator as any).devicePosture.type).toBe('folded');
      const segments = (child.viewport as any).segments;
      expect(segments).toHaveLength(1);
      expect(segments[0]).toMatchObject({ x: 0, y: 0, width: child.innerWidth, height: child.innerHeight });
      const childStyle = child.document.documentElement.style;
      expect(childStyle.getPropertyValue('--horizontal-viewport-segments')).toBe('1');
      expect(childStyle.getPropertyValue('--viewport-segment-width-0-0')).toBe('');
    });

    it('receives posture changes from its parent but not segment changes', async () => {
      initDisplayFeatures(child);
      const change = jest.fn();
      const resize = jest.fn();
      (child.navigator as any).devicePosture.addEventListener('change', change);
      child.addEventListener('resize', resize);
      win.__osDisplayFeatures?.update({ posture: 'folded', segments: vertical });
      expect((child.navigator as any).devicePosture.type).toBe('folded');
      await flush();
      expect(change).toHaveBeenCalledTimes(1);
      expect(resize).not.toHaveBeenCalled();
      expect((child.viewport as any).segments).toHaveLength(1);
    });

    it('does not install when the parent has no polyfill', () => {
      const parentFeatures = win.__osDisplayFeatures;
      delete win.__osDisplayFeatures;
      initDisplayFeatures(child);
      win.__osDisplayFeatures = parentFeatures;
      expect(child.__osDisplayFeatures).toBeUndefined();
      expect((child.navigator as any).devicePosture).toBeUndefined();
    });
  });

  it('replaces a built-in navigator.devicePosture', () => {
    const builtIn = { type: 'folded' };
    Object.defineProperty(navigator, 'devicePosture', { configurable: true, value: builtIn });
    install();
    expect(nav.devicePosture).not.toBe(builtIn);
    expect(nav.devicePosture.type).toBe('continuous');
  });
});

describe('display features body class', () => {
  beforeEach(() => {
    document.body.className = '';
    setVisibility('visible');
  });

  afterEach(flush);

  it('adds no class to body for a standard device', () => {
    install({ posture: 'continuous' });
    expect(document.body.classList.contains('foldable')).toBe(false);
    expect(document.body.className).toBe('');
  });

  it('marks a foldable device on body regardless of posture', () => {
    install({ foldable: true, posture: 'continuous' });
    expect(document.body.classList.contains('foldable')).toBe(true);
    expect(win.__osDisplayFeatures?.foldable).toBe(true);
  });

  it('switches the class when native reports a fold later', async () => {
    install({ posture: 'continuous' });
    win.__osDisplayFeatures?.update({ foldable: true, posture: 'continuous' });
    await flush();
    expect(document.body.classList.contains('foldable')).toBe(true);
  });

  it('keeps foldable when an update omits it', () => {
    install({ foldable: true, posture: 'continuous' });
    win.__osDisplayFeatures?.update({ posture: 'folded', segments: vertical });
    expect(document.body.classList.contains('foldable')).toBe(true);
  });

  it('removes the class when a later update clears foldable', async () => {
    install({ foldable: true, posture: 'continuous' });
    win.__osDisplayFeatures?.update({ foldable: false });
    await flush();
    expect(document.body.classList.contains('foldable')).toBe(false);
  });

  it('holds the class back while hidden and applies it when visible', () => {
    install({ posture: 'continuous' });
    setVisibility('hidden');
    win.__osDisplayFeatures?.update({ foldable: true });
    expect(document.body.classList.contains('foldable')).toBe(false);
    setVisibility('visible');
    expect(document.body.classList.contains('foldable')).toBe(true);
  });

  it('applies the class at DOMContentLoaded when the body is not yet available', () => {
    const html = document.documentElement;
    const body = document.body;
    html.removeChild(body);
    expect(document.body).toBeNull();
    install({ foldable: true, posture: 'continuous' });
    html.appendChild(body);
    document.dispatchEvent(new Event('DOMContentLoaded'));
    expect(body.classList.contains('foldable')).toBe(true);
  });

  it('ignores a non-boolean foldable and keeps the previous value', () => {
    install({ foldable: true, posture: 'continuous' });
    win.__osDisplayFeatures?.update({ foldable: 'yes' as unknown as boolean });
    expect(win.__osDisplayFeatures?.foldable).toBe(true);
    expect(document.body.classList.contains('foldable')).toBe(true);
  });

  it('gives a child frame the class from its parent and keeps it in sync', () => {
    const iframe = document.createElement('iframe');
    document.body.appendChild(iframe);
    install({ foldable: true, posture: 'continuous' });
    initDisplayFeatures(iframe.contentWindow as DisplayFeaturesWindow);
    const childBody = iframe.contentDocument!.body;
    expect(childBody.classList.contains('foldable')).toBe(true);
    win.__osDisplayFeatures?.update({ foldable: false });
    expect(childBody.classList.contains('foldable')).toBe(false);
    iframe.remove();
  });
});
