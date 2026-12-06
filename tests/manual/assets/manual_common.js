(function(window, document) {
    'use strict';

    var BUNDLES = {
        dev: { label: 'hammer.js', src: '../../hammer.js' },
        min: { label: 'hammer.min.js', src: '../../hammer.min.js' },
        esm: { label: 'hammer.mjs', src: '../../hammer.mjs', isModule: true },
        'esm-min': { label: 'hammer.min.mjs', src: '../../hammer.min.mjs', isModule: true }
    };

    var DRIVERS = [
        { id: 'auto', label: 'Driver: Auto' },
        { id: 'pointer', label: 'PointerEventInput' },
        { id: 'touch', label: 'TouchInput' },
        { id: 'touchmouse', label: 'TouchMouseInput' },
        { id: 'mouse', label: 'MouseInput' },
        { id: 'singletouch', label: 'SingleTouchInput' }
    ];

    var POINTER_COLORS = ['#2563eb', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#06b6d4'];

    var PAGES = [
        {
            file: 'visual.html',
            title: 'Visual Transform Sandbox',
            group: 'Core & Interactive',
            badge: 'Updated',
            desc: 'All-in-one pan, swipe, pinch, rotate, QuickScale, tap, doubletap, and press box with live finger overlay, anchor crosshair, and snap-back toggle.',
            tags: ['pan', 'pinch', 'rotate', 'quickscale', 'press']
        },
        {
            file: 'quick_scale.html',
            title: 'QuickScale & Scroll Handoff',
            group: '2.1.0 Features & Scroll',
            badge: 'New',
            desc: 'One-handed double-tap-and-drag zoom with locked anchor, STATE_PENDING countdown, dynamic touch-action scroll handoff, and document-target mode.',
            tags: ['2.1.0', 'QuickScale', 'iOS rAF', 'C1']
        },
        {
            file: 'velocity_swipe.html',
            title: 'Velocity & Swipe Lab (LSQ1)',
            group: '2.1.0 Features & Scroll',
            badge: 'New',
            desc: 'Real-time LSQ1 velocity graph, getCoalescedEvents() Hz stats, drag-then-pause (>40 ms), mid-drag reverse flicks, and maxVelocity tuning.',
            tags: ['LSQ1', 'coalesced', '120Hz', 'swipe']
        },
        {
            file: 'multitouch_edge.html',
            title: 'Multi-Touch & ±180° Unwrap',
            group: '2.1.0 Features & Scroll',
            badge: 'New',
            desc: 'Continuous rotation across ±180°/±360°, pointers: 0 with 3→2 partial liftoff continuity, 2→1 pan handoff, 2/3-finger tap, and rapid 3+ tap chain.',
            tags: ['±180°', '3→2 liftoff', 'pointers:0', 'requireFailure']
        },
        {
            file: 'touchaction.html',
            title: 'Touch-Action & Scroll Matrix',
            group: '2.1.0 Features & Scroll',
            badge: 'Updated',
            desc: 'Native vs polyfill scrolling across auto, manipulation, pan-x, pan-y, pinch-zoom, compound tokens, dynamic toggle, and passive touch listeners.',
            tags: ['scroll', 'pinch-zoom', 'passive']
        },
        {
            file: 'nested.html',
            title: 'Nested Carousels & requireFailure',
            group: 'Core & Interactive',
            badge: 'Updated',
            desc: 'Resize-safe nested horizontal/vertical panes with mode switcher: inner→outer, outer→inner (R7 active cancel), orthogonal, same-axis, and page scroll.',
            tags: ['nested', 'R7 cancel', 'directed']
        },
        {
            file: 'multiple.html',
            title: 'Dual-Zone / Multi-User Pads',
            group: 'Core & Interactive',
            badge: 'Updated',
            desc: 'Two independent pads for simultaneous dual-thumb / two-user gestures, cross-zone drag isolation, plus a sibling requireFailure comparison pad.',
            tags: ['isolation', 'multi-thumb', 'cross-pad']
        },
        {
            file: 'edge_cases.html',
            title: 'Edge Cases, Shadow DOM & Self-Check',
            group: 'Edge Cases & Lifecycle',
            badge: 'New',
            desc: 'One-tap 2.1.0 hardening self-checks, !important style restore, visibilitychange/blur/zeroed-iOS pointercancel, dragstart, open/closed Shadow DOM, SVG, iframe, RTL, and detach.',
            tags: ['shadow-dom', '!important', 'cancel', 'self-check']
        },
        {
            file: 'compute_touch_action.html',
            title: 'TouchAction Composer & CSS.supports',
            group: 'Edge Cases & Lifecycle',
            badge: 'Updated',
            desc: 'On-device composer toggling recognizers & directions to inspect computed touch-action, appliedNative, _flags, _touchFallback, and CSS.supports.',
            tags: ['CSS.supports', 'compute', 'fallback']
        },
        {
            file: 'input.html',
            title: 'Raw Input & Stylus Inspector',
            group: 'Diagnostics',
            badge: 'Updated',
            desc: 'Live pointer canvas with coalesced dots, pressure/tilt readout for Apple Pencil & S Pen, velocity arrow, pointerTypes filter, and JSON copy.',
            tags: ['raw', 'pen/stylus', 'coalesced']
        },
        {
            file: 'log.html',
            title: 'Recognizer Event Stream',
            group: 'Diagnostics',
            badge: 'Updated',
            desc: 'Filterable color-coded gesture timeline with QuickScale & domEvents toggles. Tap any event to inspect its full HammerInput payload.',
            tags: ['stream', 'domEvents', 'payload']
        },
        {
            file: 'simulator.html',
            title: 'Synthetic Gesture Simulator',
            group: 'Diagnostics',
            badge: 'Updated',
            desc: 'Play, pause, step, or trigger single synthetic gestures via pointer or touch events with adjustable playback speed.',
            tags: ['synthetic', 'autoplay', 'step']
        }
    ];

    function parseConfig() {
        var params = new URLSearchParams(window.location.search);
        var rawBundle = params.get('bundle') || 'dev';
        var bundle = Object.prototype.hasOwnProperty.call(BUNDLES, rawBundle) ? rawBundle : 'dev';
        var rawDriver = params.get('driver') || 'auto';
        var validDriver = DRIVERS.some(function(d) { return d.id === rawDriver; }) ? rawDriver : 'auto';
        return { bundle: bundle, driver: validDriver, params: params };
    }

    function buildQuery(bundle, driver) {
        var params = new URLSearchParams();
        if (bundle && bundle !== 'dev') {
            params.set('bundle', bundle);
        }
        if (driver && driver !== 'auto') {
            params.set('driver', driver);
        }
        var qs = params.toString();
        return qs ? '?' + qs : '';
    }

    function h(tag, attrs, children) {
        var node = document.createElement(tag);
        if (attrs) {
            Object.keys(attrs).forEach(function(key) {
                var val = attrs[key];
                if (val === undefined || val === null || val === false) {
                    return;
                }
                if (key === 'className') {
                    node.className = val;
                } else if (key === 'text') {
                    node.textContent = String(val);
                } else if (key === 'style' && typeof val === 'object') {
                    Object.assign(node.style, val);
                } else if (key.indexOf('on') === 0 && typeof val === 'function') {
                    node.addEventListener(key.slice(2).toLowerCase(), val);
                } else if (val === true) {
                    node.setAttribute(key, '');
                } else {
                    node.setAttribute(key, String(val));
                }
            });
        }
        if (children !== undefined && children !== null) {
            var list = Array.isArray(children) ? children : [children];
            list.forEach(function(child) {
                if (child === undefined || child === null || child === false) {
                    return;
                }
                if (typeof child === 'string' || typeof child === 'number') {
                    node.appendChild(document.createTextNode(String(child)));
                } else {
                    node.appendChild(child);
                }
            });
        }
        return node;
    }

    var toastEl = null;
    var toastTimer = null;
    function toast(msg) {
        if (!toastEl) {
            toastEl = h('div', { className: 'toast', role: 'status', 'aria-live': 'polite' });
            document.body.appendChild(toastEl);
        }
        toastEl.textContent = msg;
        toastEl.classList.add('show');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function() {
            toastEl.classList.remove('show');
        }, 1800);
    }

    function copyText(text, label) {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard.writeText(text).then(function() {
                toast((label || 'Copied') + ' copied to clipboard');
            }, function() {
                fallbackCopy(text, label);
            });
        } else {
            fallbackCopy(text, label);
        }
    }

    function fallbackCopy(text, label) {
        var ta = h('textarea', {
            style: { position: 'fixed', top: '-9999px', left: '-9999px' }
        });
        ta.value = text;
        document.body.appendChild(ta);
        ta.select();
        try {
            document.execCommand('copy');
            toast((label || 'Copied') + ' copied');
        } catch (err) {
            toast('Copy failed — check permissions');
        }
        ta.remove();
    }

    function resolveInputClass(Hammer, driverId) {
        switch (driverId) {
            case 'pointer': return Hammer.PointerEventInput;
            case 'touch': return Hammer.TouchInput;
            case 'touchmouse': return Hammer.TouchMouseInput;
            case 'mouse': return Hammer.MouseInput;
            case 'singletouch': return Hammer.SingleTouchInput;
            default: return undefined;
        }
    }

    function driverName(Hammer, input) {
        if (!input) {
            return 'none';
        }
        if (input instanceof Hammer.PointerEventInput) { return 'PointerEventInput'; }
        if (input instanceof Hammer.TouchMouseInput) { return 'TouchMouseInput'; }
        if (input instanceof Hammer.TouchInput) { return 'TouchInput'; }
        if (input instanceof Hammer.SingleTouchInput) { return 'SingleTouchInput'; }
        if (input instanceof Hammer.MouseInput) { return 'MouseInput'; }
        return 'CustomInput';
    }

    function touchActionInfo(mc) {
        var ta = mc.touchAction;
        var input = mc.input;
        var touchInput = input && (input.touch || input);
        var opts = touchInput && touchInput._touchOpts;
        var passive = opts === false ? 'false (legacy)' : (opts && opts.passive ? 'passive' : (opts ? 'non-passive' : 'n/a'));
        var style = mc.element && mc.element.style;
        return {
            actions: ta ? ta.actions : '',
            appliedNative: Boolean(ta && ta.appliedNative),
            flags: ta ? ta._flags : 0,
            passive: passive,
            pendingSync: Boolean(touchInput && touchInput._pendingTouchSync),
            fallback: Boolean(input && input._touchFallback),
            inlineValue: style ? style.getPropertyValue('touch-action') : '(no .style)',
            inlinePriority: style ? style.getPropertyPriority('touch-action') : ''
        };
    }

    function formatDir(Hammer, dir) {
        if (!dir) { return '0'; }
        if (dir === Hammer.DIRECTION_NONE) { return 'NONE'; }
        if (dir === Hammer.DIRECTION_ALL) { return 'ALL'; }
        if (dir === Hammer.DIRECTION_HORIZONTAL) { return 'HORIZONTAL'; }
        if (dir === Hammer.DIRECTION_VERTICAL) { return 'VERTICAL'; }
        var names = [];
        if (dir & Hammer.DIRECTION_LEFT) { names.push('LEFT'); }
        if (dir & Hammer.DIRECTION_RIGHT) { names.push('RIGHT'); }
        if (dir & Hammer.DIRECTION_UP) { names.push('UP'); }
        if (dir & Hammer.DIRECTION_DOWN) { names.push('DOWN'); }
        return names.join('|') || String(dir);
    }

    function formatState(Hammer, state) {
        switch (state) {
            case Hammer.STATE_POSSIBLE: return 'POSSIBLE';
            case Hammer.STATE_BEGAN: return 'BEGAN';
            case Hammer.STATE_CHANGED: return 'CHANGED';
            case Hammer.STATE_ENDED: return 'ENDED';
            case Hammer.STATE_CANCELLED: return 'CANCELLED';
            case Hammer.STATE_FAILED: return 'FAILED';
            case Hammer.STATE_PENDING: return 'PENDING';
            default: return 'STATE(' + state + ')';
        }
    }

    function formatEventType(Hammer, et) {
        switch (et) {
            case Hammer.INPUT_START: return 'START';
            case Hammer.INPUT_MOVE: return 'MOVE';
            case Hammer.INPUT_END: return 'END';
            case Hammer.INPUT_CANCEL: return 'CANCEL';
            default: return String(et);
        }
    }

    function tagClass(type) {
        if (!type) { return ''; }
        if (type.indexOf('cancel') !== -1) { return 'tag-cancel'; }
        if (type.indexOf('quickscale') === 0) { return 'tag-quickscale'; }
        if (type.indexOf('pan') === 0) { return 'tag-pan'; }
        if (type.indexOf('swipe') === 0) { return 'tag-swipe'; }
        if (type.indexOf('pinch') === 0) { return 'tag-pinch'; }
        if (type.indexOf('rotate') === 0) { return 'tag-rotate'; }
        if (type.indexOf('press') === 0) { return 'tag-press'; }
        if (type.indexOf('tap') !== -1) { return 'tag-tap'; }
        return '';
    }

    function serializeEvent(Hammer, ev) {
        var round = function(n) {
            return typeof n === 'number' && isFinite(n) ? Math.round(n * 1000) / 1000 : n;
        };
        var tgt = ev.target;
        var tgtLabel = tgt
            ? (tgt === window ? 'window' : (tgt === document ? 'document' :
                (tgt.tagName ? tgt.tagName.toLowerCase() + (tgt.id ? '#' + tgt.id : '') : String(tgt))))
            : 'null';
        var src = ev.srcEvent;
        return {
            type: ev.type,
            eventType: formatEventType(Hammer, ev.eventType) + ' (' + ev.eventType + ')',
            pointerType: ev.pointerType,
            pointers: ev.pointers ? ev.pointers.length : 0,
            changedPointers: ev.changedPointers ? ev.changedPointers.length : 0,
            maxPointers: ev.maxPointers,
            isFirst: ev.isFirst,
            isFinal: ev.isFinal,
            center: ev.center ? { x: round(ev.center.x), y: round(ev.center.y) } : null,
            deltaX: round(ev.deltaX),
            deltaY: round(ev.deltaY),
            distance: round(ev.distance),
            angle: round(ev.angle),
            deltaTime: round(ev.deltaTime),
            velocity: round(ev.velocity),
            velocityX: round(ev.velocityX),
            velocityY: round(ev.velocityY),
            overallVelocity: round(ev.overallVelocity),
            direction: formatDir(Hammer, ev.direction),
            offsetDirection: formatDir(Hammer, ev.offsetDirection),
            scale: round(ev.scale),
            rotation: round(ev.rotation),
            tapCount: ev.tapCount,
            additionalEvent: ev.additionalEvent,
            target: tgtLabel,
            srcEvent: src ? {
                type: src.type,
                isTrusted: src.isTrusted,
                timeStamp: round(src.timeStamp),
                cancelable: src.cancelable,
                defaultPrevented: src.defaultPrevented,
                buttons: src.buttons,
                pointerId: src.pointerId,
                pressure: round(src.pressure)
            } : null
        };
    }

    function formatBytes(bytes) {
        if (!bytes) { return '0 B'; }
        return (bytes / 1024).toFixed(2) + ' kB';
    }

    function renderHeader(options, cfg, Hammer) {
        var isHub = Boolean(options.isHub);
        var versionBadge = h('span', {
            className: 'pill info',
            text: Hammer ? 'v' + Hammer.VERSION : 'loading…'
        });

        var bundleSelect = h('select', {
            className: 'mh-select',
            'aria-label': 'Hammer bundle',
            onChange: function() {
                window.location.search = buildQuery(bundleSelect.value, cfg.driver);
            }
        }, Object.keys(BUNDLES).map(function(id) {
            return h('option', { value: id, selected: id === cfg.bundle, text: BUNDLES[id].label });
        }));

        var driverSelect = h('select', {
            className: 'mh-select',
            'aria-label': 'Input driver override',
            onChange: function() {
                window.location.search = buildQuery(cfg.bundle, driverSelect.value);
            }
        }, DRIVERS.map(function(d) {
            return h('option', { value: d.id, selected: d.id === cfg.driver, text: d.label });
        }));

        var controls = [bundleSelect];
        if (!options.hideDriver) {
            controls.push(driverSelect);
        }
        if (options.extraControls) {
            options.extraControls.forEach(function(node) { controls.push(node); });
        }

        var bar = h('header', { className: 'mh-bar' }, [
            !isHub ? h('a', {
                className: 'mh-back',
                href: 'index.html' + buildQuery(cfg.bundle, cfg.driver),
                text: '← Tests'
            }) : null,
            h('div', { className: 'mh-title-wrap' }, [
                h('h1', { className: 'mh-title', text: options.title || document.title }),
                versionBadge
            ]),
            h('div', { className: 'mh-controls' }, controls)
        ]);

        document.body.insertBefore(bar, document.body.firstChild);
        return { bar: bar, versionBadge: versionBadge };
    }

    function loadHammerScript(bundleId, onLoad, onError) {
        var info = BUNDLES[bundleId] || BUNDLES.dev;
        var script = document.createElement('script');
        if (info.isModule) {
            script.type = 'module';
        }
        script.src = info.src;
        script.async = false;
        script.onload = function() {
            if (!window.Hammer) {
                if (onError) { onError(info.src); }
                return;
            }
            onLoad(window.Hammer);
        };
        script.onerror = function() {
            if (onError) { onError(info.src); }
        };
        document.head.appendChild(script);
    }

    function attachPointerOverlay(container) {
        var canvas = h('canvas', { className: 'overlay-canvas', 'aria-hidden': 'true' });
        container.appendChild(canvas);
        var ctx = canvas.getContext('2d');
        var width = 0;
        var height = 0;

        function resize() {
            var rect = container.getBoundingClientRect();
            var dpr = Math.min(window.devicePixelRatio || 1, 3);
            width = rect.width;
            height = rect.height;
            canvas.width = Math.max(1, Math.round(width * dpr));
            canvas.height = Math.max(1, Math.round(height * dpr));
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        }

        resize();
        if (typeof ResizeObserver === 'function') {
            var ro = new ResizeObserver(resize);
            ro.observe(container);
        } else {
            window.addEventListener('resize', resize);
        }

        return {
            canvas: canvas,
            resize: resize,
            clear: function() {
                ctx.clearRect(0, 0, width, height);
            },
            draw: function(state) {
                ctx.clearRect(0, 0, width, height);
                var rect = container.getBoundingClientRect();
                var pointers = state.pointers || [];

                if (state.coalesced && state.coalesced.length) {
                    ctx.fillStyle = 'rgba(245, 158, 11, 0.7)';
                    for (var c = 0; c < state.coalesced.length; c++) {
                        var cp = state.coalesced[c];
                        ctx.beginPath();
                        ctx.arc(cp.x - rect.left, cp.y - rect.top, 2.5, 0, Math.PI * 2);
                        ctx.fill();
                    }
                }

                if (pointers.length >= 2) {
                    ctx.strokeStyle = 'rgba(100, 116, 139, 0.55)';
                    ctx.lineWidth = 1.5;
                    ctx.setLineDash([5, 4]);
                    ctx.beginPath();
                    ctx.moveTo(pointers[0].clientX - rect.left, pointers[0].clientY - rect.top);
                    for (var l = 1; l < pointers.length; l++) {
                        ctx.lineTo(pointers[l].clientX - rect.left, pointers[l].clientY - rect.top);
                    }
                    if (pointers.length > 2) {
                        ctx.closePath();
                    }
                    ctx.stroke();
                    ctx.setLineDash([]);
                }

                for (var i = 0; i < pointers.length; i++) {
                    var p = pointers[i];
                    var px = p.clientX - rect.left;
                    var py = p.clientY - rect.top;
                    var color = POINTER_COLORS[i % POINTER_COLORS.length];
                    var radius = 22 + (typeof p.pressure === 'number' && p.pressure > 0 ? p.pressure * 14 : 0);

                    ctx.beginPath();
                    ctx.arc(px, py, radius, 0, Math.PI * 2);
                    ctx.fillStyle = color + '26';
                    ctx.fill();
                    ctx.lineWidth = 2.5;
                    ctx.strokeStyle = color;
                    ctx.stroke();

                    var id = p.pointerId !== undefined ? p.pointerId : (p.identifier !== undefined ? p.identifier : i);
                    ctx.fillStyle = color;
                    ctx.font = '700 11px ui-monospace, SFMono-Regular, Menlo, monospace';
                    ctx.fillText('#' + id, px + radius + 4, py - 4);
                }

                if (state.center && pointers.length > 0) {
                    var cx = state.center.x - rect.left;
                    var cy = state.center.y - rect.top;
                    ctx.strokeStyle = '#ef4444';
                    ctx.lineWidth = 1.5;
                    ctx.beginPath();
                    ctx.moveTo(cx - 8, cy);
                    ctx.lineTo(cx + 8, cy);
                    ctx.moveTo(cx, cy - 8);
                    ctx.lineTo(cx, cy + 8);
                    ctx.stroke();

                    if (state.vx || state.vy) {
                        var scale = 36;
                        var tx = cx + Math.max(-140, Math.min(140, state.vx * scale));
                        var ty = cy + Math.max(-140, Math.min(140, state.vy * scale));
                        ctx.strokeStyle = '#8b5cf6';
                        ctx.lineWidth = 3;
                        ctx.beginPath();
                        ctx.moveTo(cx, cy);
                        ctx.lineTo(tx, ty);
                        ctx.stroke();
                        ctx.beginPath();
                        ctx.arc(tx, ty, 4, 0, Math.PI * 2);
                        ctx.fillStyle = '#8b5cf6';
                        ctx.fill();
                    }
                }

                if (state.anchor) {
                    var ax = state.anchor.x - rect.left;
                    var ay = state.anchor.y - rect.top;
                    ctx.strokeStyle = '#f59e0b';
                    ctx.lineWidth = 2;
                    ctx.beginPath();
                    ctx.arc(ax, ay, 14, 0, Math.PI * 2);
                    ctx.moveTo(ax - 22, ay);
                    ctx.lineTo(ax + 22, ay);
                    ctx.moveTo(ax, ay - 22);
                    ctx.lineTo(ax, ay + 22);
                    ctx.stroke();
                }
            }
        };
    }

    function ready(options, callback) {
        if (typeof options === 'function') {
            callback = options;
            options = {};
        }
        var cfg = parseConfig();
        if (options.title) {
            document.title = options.title + ' — Hammer.js Manual Tests';
        }
        var header = renderHeader(options, cfg, null);

        loadHammerScript(cfg.bundle, function(Hammer) {
            var suffix = cfg.bundle === 'dev' ? '' : ' (' + cfg.bundle + ')';
            header.versionBadge.textContent = 'v' + Hammer.VERSION + suffix;
            var inputClass = resolveInputClass(Hammer, cfg.driver);
            var helpers = {
                bundle: cfg.bundle,
                driver: cfg.driver,
                query: buildQuery(cfg.bundle, cfg.driver),
                inputClass: inputClass,
                createManager: function(el, opts) {
                    var merged = Object.assign({}, opts);
                    if (inputClass && !merged.inputClass) {
                        merged.inputClass = inputClass;
                    }
                    return new Hammer.Manager(el, merged);
                },
                createHammer: function(el, opts) {
                    var merged = Object.assign({}, opts);
                    if (inputClass && !merged.inputClass) {
                        merged.inputClass = inputClass;
                    }
                    return new Hammer(el, merged);
                },
                driverName: function(mc) {
                    return driverName(Hammer, mc && mc.input);
                },
                touchActionInfo: touchActionInfo,
                formatDir: function(dir) { return formatDir(Hammer, dir); },
                formatState: function(state) { return formatState(Hammer, state); },
                formatEventType: function(et) { return formatEventType(Hammer, et); },
                serializeEvent: function(ev) { return serializeEvent(Hammer, ev); }
            };
            callback(Hammer, helpers, header);
        }, function(src) {
            header.versionBadge.className = 'pill bad';
            header.versionBadge.textContent = 'build missing';
            var banner = h('div', { className: 'container' }, [
                h('div', { className: 'card' }, [
                    h('h2', { text: 'Could not load ' + src }),
                    h('p', {
                        className: 'hint',
                        text: 'Run "npm run test:manual" (auto-builds dist and serves on LAN) or "npm run dist" first.'
                    })
                ])
            ]);
            document.body.insertBefore(banner, header.bar.nextSibling);
        });
    }

    window.ManualHarness = {
        PAGES: PAGES,
        BUNDLES: BUNDLES,
        DRIVERS: DRIVERS,
        h: h,
        toast: toast,
        copyText: copyText,
        tagClass: tagClass,
        formatBytes: formatBytes,
        buildQuery: buildQuery,
        attachPointerOverlay: attachPointerOverlay,
        ready: ready
    };
})(window, document);
