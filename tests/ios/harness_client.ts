import {
    Hammer,
    Manager,
    Pan,
    Pinch,
    Press,
    QuickScale,
    Rotate,
    Swipe,
    Tap,
} from '../../src/index.ts';
import type { Recognizer, RecognizerEvent, RecognizerState } from '../../src/index.ts';
import { matchesDirection, resolveDirection } from '../../src/geometry.ts';
import type {
    CalibrationHit,
    CapturedIosEvent,
    CollectResult,
    DestroyStageResult,
    EnvInfo,
    RawPointerTraceEntry,
    RecognizerSpec,
    RpcEnvelope,
    RpcOp,
    RpcRequestMap,
    RpcResponseMap,
    StageConfig,
    StageSetupResult,
} from './harness_protocol.ts';

type AnyGestureEvent = RecognizerEvent & {
    readonly tapCount?: number;
    readonly scale?: number;
    readonly rotation?: number;
};

const CONTINUOUS_BASES = ['pan', 'pinch', 'rotate', 'quickscale'] as const;

const DEFAULT_VIEWPORT_META = 'width=device-width, initial-scale=1, maximum-scale=1';

let shellEl: HTMLDivElement;
let rootEl: HTMLDivElement;
let statusEl: HTMLDivElement;
let activeTarget: (HTMLElement | SVGElement) | null = null;
let activeScroller: HTMLDivElement | null = null;
let activeIsPageScroll = false;
let activeSilentStatus = false;
let activeUseTargetRect = false;
let activeManager: Manager | null = null;
let activeChildManager: Manager | null = null;
let capturedEvents: CapturedIosEvent[] = [];
let capturedChildEvents: string[] = [];
let violations: string[] = [];
let activeLifecycles = new Set<string>();
let rawPointerCount = 0;
let rawTrace: RawPointerTraceEntry[] = [];
let rawTraceBaseTime: number | null = null;
let detachRawTrace: (() => void) | null = null;

let calibrationResolve: ((hit: CalibrationHit) => void) | null = null;
let pendingCalibrationHit: CalibrationHit | null = null;
let calibrationOverlay: HTMLDivElement | null = null;

function setStatus(text: string): void {
    if (!activeSilentStatus) {
        statusEl.textContent = text;
    }
}

function setViewportMeta(allowPinchZoom: boolean): void {
    const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
    if (!meta) {
        return;
    }
    const desired = allowPinchZoom ? 'width=device-width, initial-scale=1' : DEFAULT_VIEWPORT_META;
    if (meta.content !== desired) {
        meta.content = desired;
    }
}

function applyPageScrollMode(enabled: boolean): void {
    if (enabled) {
        document.documentElement.style.cssText = 'margin:0;padding:0;overflow-y:auto;overflow-x:hidden;min-height:100%;';
        document.body.style.cssText = 'margin:0;padding:0;overflow-y:auto;overflow-x:hidden;min-height:100%;font-family:-apple-system,sans-serif;background:#ffffff;';
        shellEl.style.cssText = 'position:static;min-height:100%;overflow:visible;display:block;';
        rootEl.style.cssText = 'position:relative;overflow:visible;';
        statusEl.style.display = 'none';
    } else {
        window.scrollTo(0, 0);
        document.documentElement.style.cssText = 'margin:0;padding:0;overflow:hidden;height:100%;';
        document.body.style.cssText = 'margin:0;padding:0;overflow:hidden;height:100%;font-family:-apple-system,sans-serif;background:#ffffff;';
        shellEl.style.cssText = 'position:fixed;inset:0;overflow:hidden;display:flex;flex-direction:column;';
        rootEl.style.cssText = 'flex:1;position:relative;overflow:hidden;';
        statusEl.style.display = '';
    }
}

function readScrollPosition(): { scrollTop: number; scrollLeft: number } {
    if (activeIsPageScroll) {
        return { scrollTop: window.scrollY, scrollLeft: window.scrollX };
    }
    return {
        scrollTop: activeScroller?.scrollTop ?? 0,
        scrollLeft: activeScroller?.scrollLeft ?? 0,
    };
}

function measureStageRect(): { left: number; top: number; width: number; height: number } {
    if (!activeScroller) {
        throw new Error('measureStageRect called without an active stage');
    }
    if (activeIsPageScroll) {
        const rect = activeScroller.getBoundingClientRect();
        return {
            left: rect.left,
            top: Math.max(16, rect.top),
            width: rect.width,
            height: Math.min(280, Math.max(200, window.innerHeight - 100)),
        };
    }
    const el = activeUseTargetRect && activeTarget ? activeTarget : activeScroller;
    const rect = el.getBoundingClientRect();
    return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
}

function nextFrames(count = 2): Promise<void> {
    return new Promise((resolve) => {
        const step = (remaining: number) => {
            if (remaining <= 0) {
                resolve();
            } else {
                requestAnimationFrame(() => step(remaining - 1));
            }
        };
        step(count);
    });
}

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildRecognizer(spec: RecognizerSpec): Recognizer {
    switch (spec.kind) {
        case 'tap':
            return new Tap({
                event: spec.event,
                taps: spec.taps,
                pointers: spec.pointers,
                time: spec.time,
                interval: spec.interval,
                threshold: spec.threshold,
                posThreshold: spec.posThreshold,
            });
        case 'press':
            return new Press({
                event: spec.event,
                time: spec.time,
                threshold: spec.threshold,
                pointers: spec.pointers,
            });
        case 'pan':
            return new Pan({
                event: spec.event,
                direction: spec.direction,
                threshold: spec.threshold,
                pointers: spec.pointers,
            });
        case 'swipe':
            return new Swipe({
                event: spec.event,
                direction: spec.direction,
                threshold: spec.threshold,
                velocity: spec.velocity,
                pointers: spec.pointers,
            });
        case 'pinch':
            return new Pinch({
                event: spec.event,
                enable: spec.enable ?? true,
                threshold: spec.threshold,
                pointers: spec.pointers,
            });
        case 'rotate':
            return new Rotate({
                event: spec.event,
                enable: spec.enable ?? true,
                threshold: spec.threshold,
                pointers: spec.pointers,
            });
        case 'quickscale':
            return new QuickScale({
                event: spec.event,
                enable: spec.enable ?? true,
                sensitivity: spec.sensitivity,
                interval: spec.interval,
                time: spec.time,
                threshold: spec.threshold,
            });
    }
}

function checkEventInvariants(ev: AnyGestureEvent): void {
    const label = `${ev.type}(${ev.phase})`;
    if (!ev.srcEvent?.isTrusted) {
        violations.push(`${label}: expected isTrusted=true`);
    }
    const numerics: Array<[string, number]> = [
        ['center.x', ev.center.x],
        ['center.y', ev.center.y],
        ['deltaX', ev.deltaX],
        ['deltaY', ev.deltaY],
        ['distance', ev.distance],
        ['deltaTime', ev.deltaTime],
        ['angle', ev.angle],
        ['velocityX', ev.velocityX],
        ['velocityY', ev.velocityY],
        ['speed', ev.speed],
    ];
    for (const [name, val] of numerics) {
        if (!Number.isFinite(val)) {
            violations.push(`${label}: non-finite ${name}=${String(val)}`);
        }
    }
    if (ev.distance < 0 || ev.speed < 0 || ev.deltaTime < 0) {
        violations.push(`${label}: negative magnitude distance=${ev.distance} speed=${ev.speed} dt=${ev.deltaTime}`);
    }

    // Gesture-specific field isolation
    const isPinch = ev.type.startsWith('pinch');
    const isQuickScale = ev.type.startsWith('quickscale');
    const isRotate = ev.type.startsWith('rotate');
    const isTap = ev.type === 'tap' || ev.type === 'doubletap';

    if (
        (isPinch && (typeof ev.scale !== 'number' || !Number.isFinite(ev.scale) || ev.scale < 0)) ||
        (isQuickScale && (typeof ev.scale !== 'number' || !Number.isFinite(ev.scale) || ev.scale <= 0))
    ) {
        violations.push(`${label}: invalid scale=${String(ev.scale)}`);
    }
    if (!isPinch && !isQuickScale && ev.scale !== undefined) {
        violations.push(`${label}: leaked scale=${String(ev.scale)}`);
    }
    if (isRotate && (typeof ev.rotation !== 'number' || !Number.isFinite(ev.rotation))) {
        violations.push(`${label}: invalid rotation=${String(ev.rotation)}`);
    }
    if (!isRotate && ev.rotation !== undefined) {
        violations.push(`${label}: leaked rotation=${String(ev.rotation)}`);
    }
    if (isTap && (typeof ev.tapCount !== 'number' || ev.tapCount < 1)) {
        violations.push(`${label}: invalid tapCount=${String(ev.tapCount)}`);
    }
    if (!isTap && ev.tapCount !== undefined) {
        violations.push(`${label}: leaked tapCount=${String(ev.tapCount)}`);
    }

    // Continuous lifecycle start -> move -> end/cancel pairing
    for (const base of CONTINUOUS_BASES) {
        if (ev.type === `${base}start`) {
            if (activeLifecycles.has(base)) {
                violations.push(`${label}: duplicate ${base}start while already active`);
            }
            activeLifecycles.add(base);
        } else if (ev.type === `${base}move`) {
            if (!activeLifecycles.has(base)) {
                violations.push(`${label}: ${base}move without prior ${base}start`);
            }
        } else if (ev.type === `${base}end` || ev.type === `${base}cancel`) {
            if (!activeLifecycles.has(base)) {
                violations.push(`${label}: ${ev.type} without prior ${base}start`);
            }
            activeLifecycles.delete(base);
        }
    }

    // Press lifecycle pairing
    if (ev.type === 'press') {
        if (activeLifecycles.has('press')) {
            violations.push(`${label}: duplicate press while active`);
        }
        activeLifecycles.add('press');
    } else if (ev.type === 'pressup' || ev.type === 'presscancel') {
        if (!activeLifecycles.has('press')) {
            violations.push(`${label}: ${ev.type} without prior press`);
        }
        activeLifecycles.delete('press');
    }

    // Directional constraint check on panstart / swipe
    if (activeManager && (ev.type === 'panstart' || ev.type === 'swipe')) {
        const rec = activeManager.get(ev.type === 'panstart' ? 'pan' : 'swipe') as (Pan | Swipe | null);
        if (rec) {
            const mask = resolveDirection(rec.options.direction);
            if (!matchesDirection(mask, ev.direction)) {
                violations.push(`${label}: direction ${ev.direction} violates allowed ${JSON.stringify(rec.options.direction)}`);
            }
        }
    }
}

function summarizeEvent(ev: AnyGestureEvent): CapturedIosEvent {
    return {
        type: ev.type,
        phase: ev.phase,
        direction: ev.direction,
        isTrusted: Boolean(ev.srcEvent?.isTrusted),
        pointerType: ev.pointers[0]?.pointerType ?? '',
        pointerCount: ev.pointers.length,
        center: {
            x: Math.round(ev.center.x * 10) / 10,
            y: Math.round(ev.center.y * 10) / 10,
        },
        deltaX: Math.round(ev.deltaX * 10) / 10,
        deltaY: Math.round(ev.deltaY * 10) / 10,
        distance: Math.round(ev.distance * 10) / 10,
        deltaTime: Math.round(ev.deltaTime * 10) / 10,
        velocityX: Math.round(ev.velocityX * 1000) / 1000,
        velocityY: Math.round(ev.velocityY * 1000) / 1000,
        speed: Math.round(ev.speed * 1000) / 1000,
        ...(ev.tapCount !== undefined ? { tapCount: ev.tapCount } : {}),
        ...(ev.scale !== undefined ? { scale: Math.round(ev.scale * 1000) / 1000 } : {}),
        ...(ev.rotation !== undefined ? { rotation: Math.round(ev.rotation * 10) / 10 } : {}),
    };
}

function readInlineStyles(el: HTMLElement | SVGElement, props: readonly string[]): Record<string, string> {
    const out: Record<string, string> = {};
    for (const prop of props) {
        out[prop] = el.style.getPropertyValue(prop);
    }
    return out;
}

function recordRawPointer(ev: Event): void {
    const pe = ev as PointerEvent;
    if (pe.type === 'pointerdown') {
        rawPointerCount++;
    }
    if (rawTraceBaseTime === null) {
        rawTraceBaseTime = pe.timeStamp;
    }
    if (rawTrace.length < 80) {
        rawTrace.push({
            type: pe.type,
            id: pe.pointerId,
            primary: pe.isPrimary,
            x: Math.round(pe.clientX * 10) / 10,
            y: Math.round(pe.clientY * 10) / 10,
            t: Math.round((pe.timeStamp - rawTraceBaseTime) * 10) / 10,
            coalesced: pe.type === 'pointermove' ? (pe.getCoalescedEvents?.().length ?? 0) : 0,
        });
    }
}

function tearDownStage(): void {
    if (detachRawTrace) {
        detachRawTrace();
        detachRawTrace = null;
    }
    if (activeChildManager) {
        activeChildManager.destroy();
        activeChildManager = null;
    }
    if (activeManager) {
        activeManager.destroy();
        activeManager = null;
    }
    if (calibrationOverlay) {
        calibrationOverlay.remove();
        calibrationOverlay = null;
    }
    activeTarget = null;
    activeScroller = null;
    activeSilentStatus = false;
    activeUseTargetRect = false;
    if (activeIsPageScroll) {
        activeIsPageScroll = false;
        applyPageScrollMode(false);
    }
    setViewportMeta(false);
    rootEl.replaceChildren();
    capturedEvents = [];
    capturedChildEvents = [];
    violations = [];
    activeLifecycles = new Set();
    rawPointerCount = 0;
    rawTrace = [];
    rawTraceBaseTime = null;
}

const DEFAULT_INSPECT_PROPS = [
    'touch-action',
    'user-select',
    '-webkit-user-select',
    '-webkit-touch-callout',
    '-webkit-tap-highlight-color',
];

const handlers: { [K in RpcOp]: (params: RpcRequestMap[K]) => Promise<RpcResponseMap[K]> | RpcResponseMap[K] } = {
    ping(): EnvInfo {
        return {
            userAgent: navigator.userAgent,
            maxTouchPoints: navigator.maxTouchPoints ?? 0,
            innerWidth: window.innerWidth,
            innerHeight: window.innerHeight,
            devicePixelRatio: window.devicePixelRatio,
            supportsPinchZoom: CSS.supports('touch-action', 'pinch-zoom'),
            supportsPanYPinchZoom: CSS.supports('touch-action', 'pan-y pinch-zoom'),
            supportsTouchCallout: CSS.supports('-webkit-touch-callout', 'none'),
            supportsTapHighlight: CSS.supports('-webkit-tap-highlight-color', 'rgba(0, 0, 0, 0)'),
            supportsUserSelect: CSS.supports('user-select', 'none'),
            supportsWebkitUserSelect: CSS.supports('-webkit-user-select', 'none'),
        };
    },

    async startCalibration(params) {
        tearDownStage();
        pendingCalibrationHit = null;
        calibrationResolve = null;

        const overlay = document.createElement('div');
        overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;background:#f0f9ff;touch-action:none;';
        overlay.addEventListener('pointerdown', (ev) => {
            const hit: CalibrationHit = {
                clientX: ev.clientX,
                clientY: ev.clientY,
                pointerType: ev.pointerType,
                isTrusted: ev.isTrusted,
            };
            if (calibrationResolve) {
                const fn = calibrationResolve;
                calibrationResolve = null;
                fn(hit);
            } else {
                pendingCalibrationHit = hit;
            }
        });
        document.body.appendChild(overlay);
        calibrationOverlay = overlay;
        setStatus(`Calibrating: ${params.label ?? 'tap'}`);
        await nextFrames(2);
        return { ok: true };
    },

    async readCalibration(params) {
        if (pendingCalibrationHit) {
            const hit = pendingCalibrationHit;
            pendingCalibrationHit = null;
            return hit;
        }
        const timeoutMs = params.timeoutMs ?? 10_000;
        return new Promise<CalibrationHit>((resolve, reject) => {
            const timer = setTimeout(() => {
                calibrationResolve = null;
                reject(new Error(`Timed out after ${timeoutMs}ms waiting for calibration pointerdown`));
            }, timeoutMs);
            calibrationResolve = (hit) => {
                clearTimeout(timer);
                resolve(hit);
            };
        });
    },

    async setupStage(cfg: StageConfig): Promise<StageSetupResult> {
        tearDownStage();
        setViewportMeta(Boolean(cfg.allowPinchZoom));
        setStatus(`Stage: ${cfg.label}`);
        activeSilentStatus = Boolean(cfg.silentStatus);

        const container = document.createElement('div');
        // Keep stage comfortably inside iPhone safe area and >= 30px away from left/right system edge-swipe zones
        const stageW = Math.min(320, Math.max(260, window.innerWidth - 64));
        const stageH = Math.min(320, Math.max(260, window.innerHeight - 120));

        let target: HTMLElement | SVGElement;
        let nestedChild: HTMLDivElement | null = null;
        if (cfg.stageKind === 'page-scroll') {
            activeIsPageScroll = true;
            applyPageScrollMode(true);
            container.style.cssText = `width:${stageW}px;height:2200px;margin:0 auto;border:2px solid #475569;background:repeating-linear-gradient(135deg,#f8fafc 0 24px,#e2e8f0 24px 48px);`;
            target = container;
        } else if (cfg.stageKind === 'box') {
            container.style.cssText = `width:${stageW}px;height:${stageH}px;background:#e2e8f0;border:2px solid #64748b;margin:16px auto 0;position:relative;`;
            const variant = cfg.domVariant ?? 'default';
            if (variant === 'shadow-open' || variant === 'shadow-closed') {
                const shadow = container.attachShadow({ mode: variant === 'shadow-open' ? 'open' : 'closed' });
                const shadowBox = document.createElement('div');
                shadowBox.style.cssText = 'width:100%;height:100%;background:#dbeafe;';
                shadow.appendChild(shadowBox);
                target = shadowBox;
            } else if (variant === 'svg') {
                const svgNs = 'http://www.w3.org/2000/svg';
                const svg = document.createElementNS(svgNs, 'svg');
                svg.setAttribute('width', '100%');
                svg.setAttribute('height', '100%');
                svg.style.display = 'block';
                const g = document.createElementNS(svgNs, 'g');
                const rectEl = document.createElementNS(svgNs, 'rect');
                rectEl.setAttribute('width', '100%');
                rectEl.setAttribute('height', '100%');
                rectEl.setAttribute('fill', '#e0e7ff');
                g.appendChild(rectEl);
                svg.appendChild(g);
                container.appendChild(svg);
                target = svg;
            } else if (variant === 'nested') {
                container.style.display = 'flex';
                container.style.alignItems = 'center';
                container.style.justifyContent = 'center';
                nestedChild = document.createElement('div');
                nestedChild.style.cssText = 'width:180px;height:140px;background:#cbd5e1;border:2px solid #475569;';
                container.appendChild(nestedChild);
                target = container;
            } else if (variant === 'transformed') {
                const transformed = document.createElement('div');
                transformed.style.cssText = 'width:220px;height:180px;margin:40px auto 0;background:#fde68a;border:2px solid #92400e;transform:scale(0.95) rotate(8deg);';
                container.appendChild(transformed);
                target = transformed;
                activeUseTargetRect = true;
            } else {
                target = container;
            }
        } else {
            const overflowCss = cfg.stageKind === 'scroll-y'
                ? 'overflow-y:auto;overflow-x:hidden;'
                : (cfg.stageKind === 'scroll-x' ? 'overflow-x:auto;overflow-y:hidden;' : 'overflow:auto;');
            container.style.cssText = `width:${stageW}px;height:${Math.min(280, stageH)}px;${overflowCss}border:2px solid #475569;margin:16px auto 0;`;
            const inner = document.createElement('div');
            const innerW = cfg.stageKind === 'scroll-y' ? `${stageW}px` : '1800px';
            const innerH = cfg.stageKind === 'scroll-x' ? `${Math.min(280, stageH)}px` : '1800px';
            inner.style.cssText = `width:${innerW};height:${innerH};background:repeating-linear-gradient(135deg,#f8fafc 0 24px,#e2e8f0 24px 48px);`;
            container.appendChild(inner);
            target = cfg.attachTo === 'scroller' ? container : inner;
        }

        if (cfg.initialInlineStyles) {
            for (const [prop, val] of Object.entries(cfg.initialInlineStyles)) {
                target.style.setProperty(prop, val);
            }
        }

        rootEl.appendChild(container);
        activeScroller = container;
        activeTarget = target;

        target.addEventListener('pointerdown', recordRawPointer);
        window.addEventListener('pointermove', recordRawPointer);
        window.addEventListener('pointerup', recordRawPointer);
        window.addEventListener('pointercancel', recordRawPointer);
        detachRawTrace = () => {
            target.removeEventListener('pointerdown', recordRawPointer);
            window.removeEventListener('pointermove', recordRawPointer);
            window.removeEventListener('pointerup', recordRawPointer);
            window.removeEventListener('pointercancel', recordRawPointer);
        };

        let mc: Manager;
        if (cfg.useHammerPreset) {
            mc = new Hammer(target);
            if (cfg.presetOverrides) {
                for (const [name, opts] of Object.entries(cfg.presetOverrides)) {
                    mc.get(name)?.set(opts);
                }
            }
            if (cfg.tapRequireDoubleTapFailure) {
                mc.get('tap')?.requireFailure('doubletap');
            }
        } else {
            const recs = (cfg.recognizers ?? []).map(buildRecognizer);
            mc = new Manager(target, { recognizers: recs });
        }
        activeManager = mc;

        if (nestedChild) {
            const childMgr = new Manager(nestedChild, { recognizers: [new Tap()] });
            childMgr.on('tap', (ev) => {
                checkEventInvariants(ev as AnyGestureEvent);
                capturedChildEvents.push(ev.type);
            });
            activeChildManager = childMgr;
        }

        const allEvents = [
            'tap', 'doubletap',
            'press', 'pressup', 'presscancel',
            'panstart', 'panmove', 'panend', 'pancancel',
            'swipe',
            'pinchstart', 'pinchmove', 'pinchend', 'pinchcancel',
            'rotatestart', 'rotatemove', 'rotateend', 'rotatecancel',
            'quickscalestart', 'quickscalemove', 'quickscaleend', 'quickscalecancel',
        ];
        for (const name of allEvents) {
            mc.on(name, (ev) => {
                const gestureEv = ev as AnyGestureEvent;
                checkEventInvariants(gestureEv);
                capturedEvents.push(summarizeEvent(gestureEv));
                setStatus(`${cfg.label} | ${ev.type} (#${capturedEvents.length})`);
            });
        }

        await nextFrames(3);
        const scroll = readScrollPosition();
        return {
            rect: measureStageRect(),
            touchAction: target.style.touchAction,
            computedTouchAction: mc.touchAction,
            inlineStyles: readInlineStyles(target, DEFAULT_INSPECT_PROPS),
            scrollTop: scroll.scrollTop,
            scrollLeft: scroll.scrollLeft,
        };
    },

    clearEvents() {
        capturedEvents = [];
        capturedChildEvents = [];
        violations = [];
        activeLifecycles = new Set();
        rawPointerCount = 0;
        rawTrace = [];
        rawTraceBaseTime = null;
        return { ok: true };
    },

    async resetScroll(params) {
        if (!activeTarget || !activeScroller) {
            throw new Error('resetScroll called without an active stage');
        }
        if (activeIsPageScroll) {
            window.scrollTo(params.scrollLeft ?? window.scrollX, params.scrollTop ?? window.scrollY);
        } else {
            if (params.scrollTop !== undefined) {
                activeScroller.scrollTop = params.scrollTop;
            }
            if (params.scrollLeft !== undefined) {
                activeScroller.scrollLeft = params.scrollLeft;
            }
        }
        await nextFrames(3);
        const scroll = readScrollPosition();
        return {
            scrollTop: scroll.scrollTop,
            scrollLeft: scroll.scrollLeft,
            rect: measureStageRect(),
            touchAction: activeTarget.style.touchAction,
        };
    },

    async waitScrollIdle(params) {
        if (!activeScroller) {
            throw new Error('waitScrollIdle called without an active stage');
        }
        const timeoutMs = params.timeoutMs ?? 3000;
        const deadline = performance.now() + timeoutMs;
        let stableFrames = 0;
        let last = readScrollPosition();
        // Require 18 consecutive identical rAF frames (~300ms) so iOS UIScrollView's sub-pixel deceleration tail finishes
        while (stableFrames < 18 && performance.now() < deadline) {
            await nextFrames(1);
            const cur = readScrollPosition();
            if (cur.scrollTop === last.scrollTop && cur.scrollLeft === last.scrollLeft) {
                stableFrames++;
            } else {
                stableFrames = 0;
                last = cur;
            }
        }
        return readScrollPosition();
    },

    async collect(params): Promise<CollectResult> {
        if (!activeManager || !activeTarget || !activeScroller) {
            throw new Error('collect called without an active stage');
        }
        const maxMs = params.waitQuiescentMs ?? 450;
        const deadline = performance.now() + maxMs;
        const isBusy = () =>
            activeManager!.recognizers.some(
                (r) => r.isActive() || r.state === 'pending' || (r instanceof QuickScale && !r.getTouchAction().includes('manipulation')),
            );
        while (isBusy() && performance.now() < deadline) {
            await sleep(20);
        }

        if (activeLifecycles.size > 0) {
            violations.push(`Unclosed gesture lifecycles at quiescence: ${[...activeLifecycles].join(', ')}`);
        }

        const states: Record<string, RecognizerState> = {};
        for (const rec of activeManager.recognizers) {
            if (rec.options.event) {
                states[rec.options.event] = rec.state;
            }
        }

        const scroll = readScrollPosition();
        return {
            events: capturedEvents.slice(),
            ...(activeChildManager ? { childEvents: capturedChildEvents.slice() } : {}),
            violations: violations.slice(),
            states,
            touchAction: activeTarget.style.touchAction,
            scrollTop: scroll.scrollTop,
            scrollLeft: scroll.scrollLeft,
            viewportScale: Math.round((window.visualViewport?.scale ?? 1) * 1000) / 1000,
            innerWidth: window.innerWidth,
            rawPointerCount,
            rawTrace: rawTrace.slice(),
        };
    },

    destroyStage(params): DestroyStageResult {
        if (!activeTarget) {
            return { inlineStyles: {}, touchAction: '' };
        }
        const target = activeTarget;
        if (activeManager) {
            activeManager.destroy();
            activeManager = null;
        }
        const props = params.inspectProps ?? DEFAULT_INSPECT_PROPS;
        const result: DestroyStageResult = {
            inlineStyles: readInlineStyles(target, props),
            touchAction: target.style.touchAction,
        };
        tearDownStage();
        return result;
    },
};

function reportError(message: string): void {
    void fetch('/error', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message }),
    }).catch(() => {});
}

async function pollLoop(): Promise<void> {
    while (true) {
        try {
            const res = await fetch('/next', { cache: 'no-store' });
            if (res.status === 204) {
                continue;
            }
            if (!res.ok) {
                await sleep(100);
                continue;
            }
            const env = (await res.json()) as RpcEnvelope;
            try {
                const handler = handlers[env.op] as (p: unknown) => Promise<unknown> | unknown;
                const value = await handler(env.params);
                await fetch('/reply', {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ id: env.id, ok: true, value }),
                });
            } catch (err) {
                const msg = err instanceof Error ? (err.stack || err.message) : String(err);
                await fetch('/reply', {
                    method: 'POST',
                    headers: { 'content-type': 'application/json' },
                    body: JSON.stringify({ id: env.id, ok: false, error: msg }),
                });
            }
        } catch {
            await sleep(100);
        }
    }
}

function boot(): void {
    shellEl = document.createElement('div');
    rootEl = document.createElement('div');

    statusEl = document.createElement('div');
    statusEl.style.cssText = 'padding:6px 10px;font-size:12px;background:#0f172a;color:#e2e8f0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
    statusEl.textContent = 'Hammer.js iOS Safari Harness Ready';

    applyPageScrollMode(false);
    shellEl.append(rootEl, statusEl);
    document.body.appendChild(shellEl);

    window.addEventListener('error', (ev) => reportError(`window.error: ${ev.message}`));
    window.addEventListener('unhandledrejection', (ev) => reportError(`unhandledrejection: ${String(ev.reason)}`));

    void pollLoop();
}

boot();
