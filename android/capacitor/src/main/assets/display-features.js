
/*! Capacitor: https://capacitorjs.com/ - MIT License */
/* Generated File. Do not edit. */

var __osDisplayFeaturesPolyfill = (function (exports) {
    'use strict';

    /**
     * Note: When making changes to this file, run `npm run build:nativebridge`
     * afterwards to build the display-features.js files to the android and iOS projects.
     */
    const isPosture = (value) => value === 'continuous' || value === 'folded';
    const isSegment = (value) => value !== null &&
        typeof value === 'object' &&
        [value.left, value.top, value.width, value.height].every((n) => typeof n === 'number' && Number.isFinite(n)) &&
        value.left >= 0 &&
        value.top >= 0 &&
        value.width > 0 &&
        value.height > 0;
    // Undefined when the value is invalid, null when it is a single segment.
    const parseSplit = (value) => {
        if (!Array.isArray(value) || value.length < 1 || value.length > 2 || !value.every(isSegment)) {
            return undefined;
        }
        if (value.length === 1) {
            return null;
        }
        return value
            .map(({ left, top, width, height }) => ({ left, top, width, height }))
            .sort((a, b) => a.left - b.left || a.top - b.top);
    };
    const splitsEqual = (a, b) => a === b ||
        (a !== null &&
            b !== null &&
            a.length === b.length &&
            a.every((s, i) => s.left === b[i].left && s.top === b[i].top && s.width === b[i].width && s.height === b[i].height));
    const segmentIndices = (segments) => segments.length === 2 && segments[1].left > segments[0].left
        ? [
            [0, 0],
            [1, 0],
        ]
        : segments.map((_, i) => [0, i]);
    const cssVariables = (state) => {
        const vars = new Map();
        const indices = state.split ? segmentIndices(state.split) : [[0, 0]];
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
    const readNativeState = (win) => {
        var _a;
        const getState = (_a = win.__osDisplayFeaturesNative) === null || _a === void 0 ? void 0 : _a.getState;
        if (typeof getState !== 'function') {
            return {};
        }
        try {
            const json = getState.call(win.__osDisplayFeaturesNative);
            const parsed = json ? JSON.parse(json) : null;
            return parsed !== null && typeof parsed === 'object' ? parsed : {};
        }
        catch (e) {
            console.warn('Display Features: unable to read initial state from native', e);
            return {};
        }
    };
    const sameOriginParent = (win) => {
        var _a;
        const parent = (_a = win.frameElement) === null || _a === void 0 ? void 0 : _a.ownerDocument.defaultView;
        return (parent === null || parent === void 0 ? void 0 : parent.__osDisplayFeatures) ? parent : null;
    };
    const initDisplayFeatures = (win) => {
        var _a, _b, _c;
        if (win.__osDisplayFeatures) {
            return;
        }
        const isTopFrame = win.parent === win;
        const parent = isTopFrame ? null : sameOriginParent(win);
        if (!isTopFrame && !parent) {
            return;
        }
        const viewportSegment = () => ({ left: 0, top: 0, width: win.innerWidth, height: win.innerHeight });
        const initial = parent
            ? {
                foldable: (_a = parent.__osDisplayFeatures) === null || _a === void 0 ? void 0 : _a.foldable,
                posture: (_b = parent.navigator.devicePosture) === null || _b === void 0 ? void 0 : _b.type,
            }
            : readNativeState(win);
        const state = {
            foldable: initial.foldable === true,
            posture: isPosture(initial.posture) ? initial.posture : 'continuous',
            split: (_c = (parent ? null : parseSplit(initial.segments))) !== null && _c !== void 0 ? _c : null,
        };
        class DevicePosture extends EventTarget {
            constructor() {
                super(...arguments);
                this.changeHandler = null;
                this.changeHandlerRegistered = false;
            }
            get type() {
                return state.posture;
            }
            get onchange() {
                return this.changeHandler;
            }
            set onchange(handler) {
                this.changeHandler = typeof handler === 'function' ? handler : null;
                if (this.changeHandler && !this.changeHandlerRegistered) {
                    this.changeHandlerRegistered = true;
                    this.addEventListener('change', (ev) => { var _a; return (_a = this.changeHandler) === null || _a === void 0 ? void 0 : _a.call(this, ev); });
                }
            }
        }
        const devicePosture = new DevicePosture();
        const getSegments = () => { var _a; return ((_a = state.split) !== null && _a !== void 0 ? _a : [viewportSegment()]).map((s) => new DOMRect(s.left, s.top, s.width, s.height)); };
        try {
            Object.defineProperty(win.navigator, 'devicePosture', {
                configurable: true,
                enumerable: true,
                get: () => devicePosture,
            });
            if (win.viewport && typeof win.viewport === 'object') {
                Object.defineProperty(win.viewport, 'segments', { configurable: true, enumerable: true, get: getSegments });
            }
            else {
                const viewport = {};
                Object.defineProperty(viewport, 'segments', { configurable: true, enumerable: true, get: getSegments });
                Object.defineProperty(win, 'viewport', { configurable: true, enumerable: true, value: viewport });
            }
        }
        catch (e) {
            console.warn('Display Features: unable to install the polyfill', e);
            return;
        }
        const appliedVariables = new Set();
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
        }
        else {
            win.document.addEventListener('DOMContentLoaded', applyBodyClass, { once: true });
        }
        let pending = null;
        const apply = (next) => {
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
        const forwardToFrames = (next) => {
            win.document.querySelectorAll('iframe, frame').forEach((element) => {
                var _a, _b;
                const frame = (_a = element.contentDocument) === null || _a === void 0 ? void 0 : _a.defaultView;
                (_b = frame === null || frame === void 0 ? void 0 : frame.__osDisplayFeatures) === null || _b === void 0 ? void 0 : _b.update({ foldable: next.foldable, posture: next.posture });
            });
        };
        win.__osDisplayFeatures = {
            get foldable() {
                return state.foldable;
            },
            update: (update) => {
                if (update === null || typeof update !== 'object') {
                    return;
                }
                const base = pending !== null && pending !== void 0 ? pending : state;
                const split = isTopFrame ? parseSplit(update.segments) : undefined;
                const next = {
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
        }
        else {
            win.document.addEventListener('DOMContentLoaded', applyCssVariables, { once: true });
        }
    };
    if (typeof window !== 'undefined') {
        initDisplayFeatures(window);
    }

    exports.initDisplayFeatures = initDisplayFeatures;

    Object.defineProperty(exports, '__esModule', { value: true });

    return exports;

})({});
