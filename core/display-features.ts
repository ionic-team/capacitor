/**
 * Note: When making changes to this file, run `npm run build:nativebridge`
 * afterwards to build the display-features.js files to the android and iOS projects.
 */

type DevicePostureType = 'continuous' | 'folded';

interface SegmentRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface DisplayFeaturesState {
  // Device-level: true once native has seen a fold on this device, regardless of the current posture.
  foldable: boolean;
  posture: DevicePostureType;
  // Null for one segment, which is read from the live viewport: it resizes before native can report it.
  split: SegmentRect[] | null;
}

interface DisplayFeaturesUpdate {
  foldable?: unknown;
  posture?: unknown;
  segments?: unknown;
}

export interface DisplayFeaturesWindow extends Window {
  __osDisplayFeatures?: { readonly foldable: boolean; update: (update: DisplayFeaturesUpdate) => void };
  __osDisplayFeaturesNative?: { getState?: () => string | null | undefined };
  viewport?: object;
}

const isPosture = (value: unknown): value is DevicePostureType => value === 'continuous' || value === 'folded';

const isSegment = (value: any): value is SegmentRect =>
  value !== null &&
  typeof value === 'object' &&
  [value.left, value.top, value.width, value.height].every((n) => typeof n === 'number' && Number.isFinite(n)) &&
  value.left >= 0 &&
  value.top >= 0 &&
  value.width > 0 &&
  value.height > 0;

// Undefined when the value is invalid, null when it is a single segment.
const parseSplit = (value: unknown): SegmentRect[] | null | undefined => {
  if (!Array.isArray(value) || value.length < 1 || value.length > 2 || !value.every(isSegment)) {
    return undefined;
  }
  if (value.length === 1) {
    return null;
  }
  return value
    .map(({ left, top, width, height }: SegmentRect) => ({ left, top, width, height }))
    .sort((a, b) => a.left - b.left || a.top - b.top);
};

const splitsEqual = (a: SegmentRect[] | null, b: SegmentRect[] | null): boolean =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.length === b.length &&
    a.every(
      (s, i) => s.left === b[i].left && s.top === b[i].top && s.width === b[i].width && s.height === b[i].height,
    ));

const segmentIndices = (segments: SegmentRect[]): [number, number][] =>
  segments.length === 2 && segments[1].left > segments[0].left
    ? [
        [0, 0],
        [1, 0],
      ]
    : segments.map((_, i): [number, number] => [0, i]);

const cssVariables = (state: DisplayFeaturesState): Map<string, string> => {
  const vars = new Map<string, string>();
  const indices: [number, number][] = state.split ? segmentIndices(state.split) : [[0, 0]];
  vars.set('--device-posture', state.posture);
  vars.set('--horizontal-viewport-segments', String(Math.max(...indices.map(([x]) => x)) + 1));
  vars.set('--vertical-viewport-segments', String(Math.max(...indices.map(([, y]) => y)) + 1));
  if (state.split) {
    state.split.forEach((s, i) => {
      const suffix = `${indices[i][0]}-${indices[i][1]}`;
      vars.set(`--viewport-segment-top-${suffix}`, `${s.top}px`);
      vars.set(`--viewport-segment-left-${suffix}`, `${s.left}px`);
      vars.set(`--viewport-segment-bottom-${suffix}`, `${s.top + s.height}px`);
      vars.set(`--viewport-segment-right-${suffix}`, `${s.left + s.width}px`);
      vars.set(`--viewport-segment-width-${suffix}`, `${s.width}px`);
      vars.set(`--viewport-segment-height-${suffix}`, `${s.height}px`);
    });
  }
  return vars;
};

const readNativeState = (win: DisplayFeaturesWindow): DisplayFeaturesUpdate => {
  const getState = win.__osDisplayFeaturesNative?.getState;
  if (typeof getState !== 'function') {
    return {};
  }
  try {
    const json = getState.call(win.__osDisplayFeaturesNative);
    const parsed = json ? JSON.parse(json) : null;
    return parsed !== null && typeof parsed === 'object' ? parsed : {};
  } catch (e) {
    console.warn('Display Features: unable to read initial state from native', e);
    return {};
  }
};

const sameOriginParent = (win: DisplayFeaturesWindow): DisplayFeaturesWindow | null => {
  const parent = win.frameElement?.ownerDocument.defaultView as DisplayFeaturesWindow | null | undefined;
  return parent?.__osDisplayFeatures ? parent : null;
};

const initDisplayFeatures = (win: DisplayFeaturesWindow): void => {
  if (win.__osDisplayFeatures) {
    return;
  }
  const isTopFrame = win.parent === win;
  const parent = isTopFrame ? null : sameOriginParent(win);
  if (!isTopFrame && !parent) {
    return;
  }

  const viewportSegment = (): SegmentRect => ({ left: 0, top: 0, width: win.innerWidth, height: win.innerHeight });
  const initial: DisplayFeaturesUpdate = parent
    ? {
        foldable: parent.__osDisplayFeatures?.foldable,
        posture: (parent.navigator as Navigator & { devicePosture?: { type?: unknown } }).devicePosture?.type,
      }
    : readNativeState(win);
  const state: DisplayFeaturesState = {
    foldable: initial.foldable === true,
    posture: isPosture(initial.posture) ? initial.posture : 'continuous',
    split: (parent ? null : parseSplit(initial.segments)) ?? null,
  };

  class DevicePosture extends EventTarget {
    private changeHandler: ((this: DevicePosture, ev: Event) => any) | null = null;
    private changeHandlerRegistered = false;

    get type(): DevicePostureType {
      return state.posture;
    }

    get onchange(): ((this: DevicePosture, ev: Event) => any) | null {
      return this.changeHandler;
    }

    set onchange(handler: ((this: DevicePosture, ev: Event) => any) | null) {
      this.changeHandler = typeof handler === 'function' ? handler : null;
      if (this.changeHandler && !this.changeHandlerRegistered) {
        this.changeHandlerRegistered = true;
        this.addEventListener('change', (ev) => this.changeHandler?.call(this, ev));
      }
    }
  }

  const devicePosture = new DevicePosture();
  const getSegments = (): DOMRect[] =>
    (state.split ?? [viewportSegment()]).map((s) => new DOMRect(s.left, s.top, s.width, s.height));

  try {
    Object.defineProperty(win.navigator, 'devicePosture', {
      configurable: true,
      enumerable: true,
      get: () => devicePosture,
    });
    if (win.viewport && typeof win.viewport === 'object') {
      Object.defineProperty(win.viewport, 'segments', { configurable: true, enumerable: true, get: getSegments });
    } else {
      const viewport = {};
      Object.defineProperty(viewport, 'segments', { configurable: true, enumerable: true, get: getSegments });
      Object.defineProperty(win, 'viewport', { configurable: true, enumerable: true, value: viewport });
    }
  } catch (e) {
    console.warn('Display Features: unable to install the polyfill', e);
    return;
  }

  const appliedVariables = new Set<string>();
  const applyCssVariables = () => {
    const style = win.document.documentElement.style;
    const vars = cssVariables(state);
    appliedVariables.forEach((name) => {
      if (!vars.has(name)) {
        style.removeProperty(name);
        appliedVariables.delete(name);
      }
    });
    vars.forEach((value, name) => {
      style.setProperty(name, value);
      appliedVariables.add(name);
    });
  };

  let announcedPosture = state.posture;
  let resizePending = false;
  let eventsQueued = false;
  const queueEvents = () => {
    if (eventsQueued) {
      return;
    }
    eventsQueued = true;
    win.setTimeout(() => {
      eventsQueued = false;
      if (state.posture !== announcedPosture) {
        announcedPosture = state.posture;
        devicePosture.dispatchEvent(new Event('change'));
      }
      if (resizePending) {
        resizePending = false;
        win.dispatchEvent(new Event('resize'));
      }
    }, 0);
  };

  // The body is not available at document start, so the class waits for it.
  const applyBodyClass = () => {
    const body = win.document.body;
    if (!body) {
      return;
    }
    if (state.foldable) {
      body.classList.add('foldable');
    }
  };
  if (win.document.body) {
    applyBodyClass();
  } else {
    win.document.addEventListener('DOMContentLoaded', applyBodyClass, { once: true });
  }

  let pending: DisplayFeaturesState | null = null;
  const apply = (next: DisplayFeaturesState) => {
    if (win.document.visibilityState === 'hidden') {
      pending = next;
      return;
    }
    pending = null;
    const foldableChanged = next.foldable !== state.foldable;
    const postureChanged = next.posture !== state.posture;
    const splitChanged = !splitsEqual(next.split, state.split);
    if (!foldableChanged && !postureChanged && !splitChanged) {
      return;
    }
    state.foldable = next.foldable;
    state.posture = next.posture;
    state.split = next.split;
    applyBodyClass();
    applyCssVariables();
    resizePending = resizePending || splitChanged;
    queueEvents();
  };

  win.document.addEventListener('visibilitychange', () => {
    if (pending && win.document.visibilityState !== 'hidden') {
      apply(pending);
    }
  });

  const forwardToFrames = (next: DisplayFeaturesState) => {
    win.document.querySelectorAll('iframe, frame').forEach((element) => {
      const frame = (element as HTMLIFrameElement).contentDocument?.defaultView as
        DisplayFeaturesWindow | null | undefined;
      frame?.__osDisplayFeatures?.update({ foldable: next.foldable, posture: next.posture });
    });
  };

  win.__osDisplayFeatures = {
    get foldable() {
      return state.foldable;
    },
    update: (update: DisplayFeaturesUpdate) => {
      if (update === null || typeof update !== 'object') {
        return;
      }
      const base = pending ?? state;
      const split = isTopFrame ? parseSplit(update.segments) : undefined;
      const next: DisplayFeaturesState = {
        foldable: typeof update.foldable === 'boolean' ? update.foldable : base.foldable,
        posture: isPosture(update.posture) ? update.posture : base.posture,
        split: split === undefined ? base.split : split,
      };
      apply(next);
      forwardToFrames(next);
    },
  };

  if (win.document.documentElement) {
    applyCssVariables();
  } else {
    win.document.addEventListener('DOMContentLoaded', applyCssVariables, { once: true });
  }
};

if (typeof window !== 'undefined') {
  initDisplayFeatures(window as DisplayFeaturesWindow);
}

// Export only for tests
export { initDisplayFeatures };
