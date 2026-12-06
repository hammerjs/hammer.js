(function() {
    'use strict';

    const CONTINUOUS_BASES = ['pan', 'pinch', 'rotate', 'quickscale'];
    const DEFAULT_VIEWPORT_META = 'width=device-width, initial-scale=1, maximum-scale=1';
    const STATE_BEGAN = 2;
    const STATE_CHANGED = 4;
    const STATE_PENDING = 64;

    const DIR_MAP = {
        none: Hammer.DIRECTION_NONE,
        left: Hammer.DIRECTION_LEFT,
        right: Hammer.DIRECTION_RIGHT,
        up: Hammer.DIRECTION_UP,
        down: Hammer.DIRECTION_DOWN,
        horizontal: Hammer.DIRECTION_HORIZONTAL,
        vertical: Hammer.DIRECTION_VERTICAL,
        all: Hammer.DIRECTION_ALL,
    };

    function resolveDirection(opt) {
        if (typeof opt === 'number') {
            return opt;
        }
        if (Array.isArray(opt)) {
            return opt.reduce((mask, d) => mask | (DIR_MAP[d] || 0), 0);
        }
        return DIR_MAP[opt] ?? Hammer.DIRECTION_ALL;
    }

    function directionToName(dir) {
        switch (dir) {
            case Hammer.DIRECTION_LEFT: return 'left';
            case Hammer.DIRECTION_RIGHT: return 'right';
            case Hammer.DIRECTION_UP: return 'up';
            case Hammer.DIRECTION_DOWN: return 'down';
            default: return 'none';
        }
    }

    let shellEl;
    let rootEl;
    let statusEl;
    let activeTarget = null;
    let activeScroller = null;
    let activeIsPageScroll = false;
    let activeSilentStatus = false;
    let activeUseTargetRect = false;
    let activeManager = null;
    let activeChildManager = null;
    let capturedEvents = [];
    let capturedChildEvents = [];
    let violations = [];
    let activeLifecycles = new Set();
    let rawPointerCount = 0;
    let rawTrace = [];
    let rawTraceBaseTime = null;
    let detachRawTrace = null;

    let calibrationResolve = null;
    let pendingCalibrationHit = null;
    let calibrationOverlay = null;

    function setStatus(text) {
        if (!activeSilentStatus) {
            statusEl.textContent = text;
        }
    }

    function setViewportMeta(allowPinchZoom) {
        const meta = document.querySelector('meta[name="viewport"]');
        if (!meta) {
            return;
        }
        const desired = allowPinchZoom ? 'width=device-width, initial-scale=1' : DEFAULT_VIEWPORT_META;
        if (meta.content !== desired) {
            meta.content = desired;
        }
    }

    function applyPageScrollMode(enabled) {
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

    function readScrollPosition() {
        if (activeIsPageScroll) {
            return { scrollTop: window.scrollY, scrollLeft: window.scrollX };
        }
        return {
            scrollTop: activeScroller?.scrollTop ?? 0,
            scrollLeft: activeScroller?.scrollLeft ?? 0,
        };
    }

    function measureStageRect() {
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

    function nextFrames(count = 2) {
        return new Promise((resolve) => {
            const step = (remaining) => {
                if (remaining <= 0) {
                    resolve();
                } else {
                    requestAnimationFrame(() => step(remaining - 1));
                }
            };
            step(count);
        });
    }

    function sleep(ms) {
        return new Promise((resolve) => setTimeout(resolve, ms));
    }

    function cleanOpts(obj) {
        const out = {};
        for (const [k, v] of Object.entries(obj)) {
            if (v !== undefined) {
                out[k] = v;
            }
        }
        return out;
    }

    function buildRecognizer(spec) {
        switch (spec.kind) {
            case 'tap':
                return new Hammer.Tap(cleanOpts({
                    event: spec.event,
                    taps: spec.taps,
                    pointers: spec.pointers,
                    time: spec.time,
                    interval: spec.interval,
                    threshold: spec.threshold,
                    posThreshold: spec.posThreshold,
                }));
            case 'press':
                return new Hammer.Press(cleanOpts({
                    event: spec.event,
                    time: spec.time,
                    threshold: spec.threshold,
                    pointers: spec.pointers,
                }));
            case 'pan':
                return new Hammer.Pan(cleanOpts({
                    event: spec.event,
                    direction: spec.direction !== undefined ? resolveDirection(spec.direction) : undefined,
                    threshold: spec.threshold,
                    pointers: spec.pointers,
                }));
            case 'swipe':
                return new Hammer.Swipe(cleanOpts({
                    event: spec.event,
                    direction: spec.direction !== undefined ? resolveDirection(spec.direction) : undefined,
                    threshold: spec.threshold,
                    velocity: spec.velocity,
                    maxVelocity: spec.maxVelocity,
                    pointers: spec.pointers,
                }));
            case 'pinch':
                return new Hammer.Pinch(cleanOpts({
                    event: spec.event,
                    enable: spec.enable ?? true,
                    threshold: spec.threshold,
                    pointers: spec.pointers,
                }));
            case 'rotate':
                return new Hammer.Rotate(cleanOpts({
                    event: spec.event,
                    enable: spec.enable ?? true,
                    threshold: spec.threshold,
                    pointers: spec.pointers,
                }));
            case 'quickscale':
                return new Hammer.QuickScale(cleanOpts({
                    event: spec.event,
                    enable: spec.enable ?? true,
                    threshold: spec.threshold,
                    interval: spec.interval,
                    time: spec.time,
                    tapThreshold: spec.tapThreshold,
                    posThreshold: spec.posThreshold,
                    sensitivity: spec.sensitivity,
                }));
            default:
                throw new Error(`Unsupported recognizer kind: ${spec.kind}`);
        }
    }

    function checkEventInvariants(ev) {
        const label = ev.type;
        if (!ev.srcEvent?.isTrusted) {
            violations.push(`${label}: expected isTrusted=true`);
        }
        const numerics = [
            ['center.x', ev.center.x],
            ['center.y', ev.center.y],
            ['deltaX', ev.deltaX],
            ['deltaY', ev.deltaY],
            ['distance', ev.distance],
            ['deltaTime', ev.deltaTime],
            ['angle', ev.angle],
            ['velocityX', ev.velocityX],
            ['velocityY', ev.velocityY],
            ['velocity', ev.velocity],
            ['scale', ev.scale],
            ['rotation', ev.rotation],
        ];
        for (const [name, val] of numerics) {
            if (!Number.isFinite(val)) {
                violations.push(`${label}: non-finite ${name}=${String(val)}`);
            }
        }
        if (ev.distance < 0 || ev.deltaTime < 0 || ev.scale < 0) {
            violations.push(`${label}: negative value distance=${ev.distance} dt=${ev.deltaTime} scale=${ev.scale}`);
        }
        if ((ev.type === 'tap' || ev.type === 'doubletap') && (typeof ev.tapCount !== 'number' || ev.tapCount < 1)) {
            violations.push(`${label}: invalid tapCount=${String(ev.tapCount)}`);
        }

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

        if (activeManager && (ev.type === 'panstart' || ev.type === 'swipe')) {
            const rec = activeManager.get(ev.type === 'panstart' ? 'pan' : 'swipe');
            if (rec && !(rec.options.direction & ev.direction)) {
                violations.push(`${label}: direction ${ev.direction} violates allowed ${rec.options.direction}`);
            }
        }
    }

    function summarizeEvent(ev) {
        return {
            type: ev.type,
            direction: directionToName(ev.direction),
            isFinal: Boolean(ev.isFinal),
            isTrusted: Boolean(ev.srcEvent?.isTrusted),
            pointerType: ev.pointerType ?? '',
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
            ...(ev.tapCount !== undefined ? { tapCount: ev.tapCount } : {}),
            scale: Math.round(ev.scale * 1000) / 1000,
            rotation: Math.round(ev.rotation * 10) / 10,
        };
    }

    function readInlineStyles(el, props) {
        const out = {};
        for (const prop of props) {
            out[prop] = el.style.getPropertyValue(prop);
        }
        return out;
    }

    function recordRawPointer(ev) {
        if (ev.type === 'pointerdown') {
            rawPointerCount++;
        }
        if (rawTraceBaseTime === null) {
            rawTraceBaseTime = ev.timeStamp;
        }
        if (rawTrace.length < 80) {
            rawTrace.push({
                type: ev.type,
                id: ev.pointerId,
                primary: ev.isPrimary,
                x: Math.round(ev.clientX * 10) / 10,
                y: Math.round(ev.clientY * 10) / 10,
                t: Math.round((ev.timeStamp - rawTraceBaseTime) * 10) / 10,
                coalesced: ev.type === 'pointermove' ? (ev.getCoalescedEvents?.().length ?? 0) : 0,
            });
        }
    }

    function tearDownStage() {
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

    const handlers = {
        ping() {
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
                const hit = {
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
            return new Promise((resolve, reject) => {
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

        async setupStage(cfg) {
            tearDownStage();
            setViewportMeta(Boolean(cfg.allowPinchZoom));
            setStatus(`Stage: ${cfg.label}`);
            activeSilentStatus = Boolean(cfg.silentStatus);

            const container = document.createElement('div');
            const stageW = Math.min(320, Math.max(260, window.innerWidth - 64));
            const stageH = Math.min(320, Math.max(260, window.innerHeight - 120));

            let target;
            let nestedChild = null;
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

            let mc;
            if (cfg.useHammerPreset) {
                mc = new Hammer(target);
                if (cfg.presetOverrides) {
                    for (const [name, rawOpts] of Object.entries(cfg.presetOverrides)) {
                        const rec = mc.get(name);
                        if (rec) {
                            const opts = { ...rawOpts };
                            if (opts.direction !== undefined) {
                                opts.direction = resolveDirection(opts.direction);
                            }
                            rec.set(opts);
                        }
                    }
                }
                if (cfg.tapRequireDoubleTapFailure) {
                    mc.get('tap')?.requireFailure('doubletap');
                }
            } else {
                mc = new Hammer.Manager(target);
                const recs = (cfg.recognizers ?? []).map(buildRecognizer);
                if (recs.length > 0) {
                    mc.add(recs);
                }
            }
            activeManager = mc;

            if (nestedChild) {
                const childMgr = new Hammer.Manager(nestedChild, { recognizers: [[Hammer.Tap]] });
                childMgr.on('tap', (ev) => {
                    checkEventInvariants(ev);
                    capturedChildEvents.push(ev.type);
                });
                activeChildManager = childMgr;
            }

            const allEvents = [
                'tap', 'doubletap',
                'press', 'pressup',
                'panstart', 'panmove', 'panend', 'pancancel',
                'swipe',
                'pinchstart', 'pinchmove', 'pinchend', 'pinchcancel',
                'rotatestart', 'rotatemove', 'rotateend', 'rotatecancel',
                'quickscalestart', 'quickscalemove', 'quickscaleend', 'quickscalecancel',
            ].join(' ');
            mc.on(allEvents, (ev) => {
                checkEventInvariants(ev);
                capturedEvents.push(summarizeEvent(ev));
                setStatus(`${cfg.label} | ${ev.type} (#${capturedEvents.length})`);
            });

            await nextFrames(3);
            const scroll = readScrollPosition();
            return {
                rect: measureStageRect(),
                touchAction: target.style.touchAction,
                computedTouchAction: mc.touchAction.actions,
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

        async collect(params) {
            if (!activeManager || !activeTarget || !activeScroller) {
                throw new Error('collect called without an active stage');
            }
            const maxMs = params.waitQuiescentMs ?? 450;
            const deadline = performance.now() + maxMs;
            const isBusy = () =>
                activeManager.recognizers.some((r) => (
                    Boolean(r.state & (STATE_BEGAN | STATE_CHANGED | STATE_PENDING)) ||
                    Boolean(r._timer) ||
                    Boolean(r._primeTimer) ||
                    (r instanceof Hammer.QuickScale && !r.getTouchAction().includes('manipulation'))
                ));
            while (isBusy() && performance.now() < deadline) {
                await sleep(20);
            }

            if (activeLifecycles.size > 0) {
                violations.push(`Unclosed gesture lifecycles at quiescence: ${[...activeLifecycles].join(', ')}`);
            }
            if (isBusy()) {
                const stuck = activeManager.recognizers
                    .filter((r) => (
                        Boolean(r.state & (STATE_BEGAN | STATE_CHANGED | STATE_PENDING)) ||
                        Boolean(r._timer) ||
                        Boolean(r._primeTimer) ||
                        (r instanceof Hammer.QuickScale && !r.getTouchAction().includes('manipulation'))
                    ))
                    .map((r) => `${r.options.event || 'unnamed'}(state=${r.state},timer=${Boolean(r._timer)},prime=${Boolean(r._primeTimer)})`);
                violations.push(`Recognizers remained busy at quiescence after ${maxMs}ms: ${stuck.join(', ')}`);
            }

            const states = {};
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

        destroyStage(params) {
            if (!activeTarget) {
                return { inlineStyles: {}, touchAction: '' };
            }
            const target = activeTarget;
            if (activeManager) {
                activeManager.destroy();
                activeManager = null;
            }
            const props = params.inspectProps ?? DEFAULT_INSPECT_PROPS;
            const result = {
                inlineStyles: readInlineStyles(target, props),
                touchAction: target.style.touchAction,
            };
            tearDownStage();
            return result;
        },
    };

    function reportError(message) {
        void fetch('/error', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ message }),
        }).catch(() => {});
    }

    async function pollLoop() {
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
                const env = await res.json();
                try {
                    const handler = handlers[env.op];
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

    function boot() {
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
})();
