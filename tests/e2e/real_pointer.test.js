import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { commands, page, server } from 'vitest/browser';
import {
    isChromium,
    realMouseClick,
    realMouseDoubleClick,
    realMouseDrag,
    realMousePress,
    realMouseQuickScale,
    realPenSequence,
    realTap,
    realTapDouble,
    realTouchDrag,
    realTouchQuickScale,
    realTouchSequence,
    realTouchTap,
    sleep,
} from '../helpers/realPointer.js';

function preventDrag(e) {
    e.preventDefault();
}

async function waitScrollSettled(el) {
    let stable = 0;
    let lastTop = el.scrollTop;
    let lastLeft = el.scrollLeft;
    for (let f = 0; f < 60 && stable < 4; f++) {
        await new Promise((r) => requestAnimationFrame(() => r()));
        if (el.scrollTop === lastTop && el.scrollLeft === lastLeft) {
            stable++;
        } else {
            stable = 0;
            lastTop = el.scrollTop;
            lastLeft = el.scrollLeft;
        }
    }
}

function summarize(ev) {
    return {
        type: ev.type,
        eventType: ev.eventType,
        direction: ev.direction,
        isFinal: ev.isFinal,
        isTrusted: Boolean(ev.srcEvent && ev.srcEvent.isTrusted),
        pointerType: ev.pointerType,
        center: { x: Math.round(ev.center.x), y: Math.round(ev.center.y) },
        deltaX: Math.round(ev.deltaX * 10) / 10,
        deltaTime: ev.deltaTime,
        velocityX: Math.round(ev.velocityX * 100) / 100,
        tapCount: ev.tapCount,
        scale: Math.round(ev.scale * 100) / 100,
        rotation: Math.round(ev.rotation * 10) / 10,
    };
}

describe('Real browser-trusted Pointer & Touch E2E', () => {
    let root;
    let managers;

    function track(mc) {
        managers.push(mc);
        return mc;
    }

    beforeEach(async () => {
        await page.viewport(420, 760);
        document.body.style.margin = '0';
        document.body.style.padding = '0';
        root = document.createElement('div');
        document.body.appendChild(root);
        managers = [];
    });

    afterEach(() => {
        while (managers.length) {
            managers.pop().destroy();
        }
        root.remove();
    });

    it('recognizes real browser-trusted mouse click, mouse drag, and single touch tap across all engines', async () => {
        const box = document.createElement('div');
        box.style.cssText = 'width:320px;height:320px;background:#eee;margin:16px;';
        root.appendChild(box);

        const mc = track(new Hammer(box));
        mc.get('pan').set({ direction: Hammer.DIRECTION_ALL });

        const events = [];
        mc.on('tap panstart panmove panend panright', (ev) => events.push(summarize(ev)));

        // 1. Real mouse tap
        await realMouseClick(box, 120, 120);
        await sleep(30);
        const mouseTaps = events.filter((e) => e.type === 'tap');
        expect(mouseTaps).toHaveLength(1);
        expect(mouseTaps[0].isTrusted).toBe(true);
        expect(mouseTaps[0].pointerType).toBe('mouse');
        expect(mouseTaps[0].isFinal).toBe(true);
        expect(mouseTaps[0].tapCount).toBe(1);

        // 2. Real mouse horizontal drag
        events.length = 0;
        await realMouseDrag(box, { from: [60, 160], to: [220, 160], steps: 10, settleMs: 30 });
        const panMove = events.find((e) => e.type === 'panmove');
        const panEnd = events.find((e) => e.type === 'panend');
        expect(events.some((e) => e.type === 'panstart')).toBe(true);
        expect(events.some((e) => e.type === 'panright')).toBe(true);
        expect(panMove?.direction).toBe(Hammer.DIRECTION_RIGHT);
        expect(panEnd?.isTrusted).toBe(true);
        expect(panEnd?.pointerType).toBe('mouse');
        expect(panEnd?.isFinal).toBe(true);
        expect(panEnd?.deltaX).toBeGreaterThanOrEqual(100);

        // 3. Real touch tap (Chromium, Firefox, WebKit)
        events.length = 0;
        await realTap(box, 140, 140);
        await sleep(30);
        const touchTaps = events.filter((e) => e.type === 'tap');
        expect(touchTaps).toHaveLength(1);
        expect(touchTaps[0].isTrusted).toBe(true);
        expect(touchTaps[0].pointerType).toBe('touch');
        expect(touchTaps[0].tapCount).toBe(1);
    });

    it('recognizes real Shadow DOM slotted hit-testing and composed DOM tap events across all engines', async () => {
        const host = document.createElement('div');
        host.style.cssText = 'width:260px;height:140px;margin:16px;';
        const slotted = document.createElement('div');
        slotted.style.cssText = 'width:200px;height:100px;background:#ccc;';
        slotted.textContent = 'Slotted';
        host.appendChild(slotted);
        root.appendChild(host);

        const shadow = host.attachShadow({ mode: 'open' });
        const inner = document.createElement('div');
        inner.style.cssText = 'width:100%;height:100%;background:#ddd;';
        inner.innerHTML = '<slot></slot>';
        shadow.appendChild(inner);

        const composedEvents = [];
        host.addEventListener('tap', (e) => {
            composedEvents.push({
                type: e.type,
                composed: e.composed,
                target: e.gesture?.target ?? null,
            });
        });

        const shadowEvents = [];
        const mc = track(new Hammer(inner, { domEvents: true }));
        mc.on('tap', (ev) => shadowEvents.push({ captured: summarize(ev), target: ev.target }));

        await realTap(slotted, 40, 40);
        await sleep(40);

        expect(shadowEvents).toHaveLength(1);
        expect(shadowEvents[0].captured.isTrusted).toBe(true);
        expect(shadowEvents[0].target).toBe(slotted);
        expect(composedEvents).toHaveLength(1);
        expect(composedEvents[0].composed).toBe(true);
        expect(composedEvents[0].target).toBe(slotted);
    });

    it('recognizes real mouse doubletap, press/pressup, press drag-away cancel, swipe, touch doubletap, and CSS restoration across all engines', async () => {
        const box = document.createElement('div');
        box.style.cssText = 'width:340px;height:280px;background:#eee;margin:16px;';
        box.style.userSelect = 'text';
        root.appendChild(box);

        const mc = track(new Hammer(box));
        mc.get('pan').set({ direction: Hammer.DIRECTION_ALL });
        mc.get('swipe').set({ direction: Hammer.DIRECTION_ALL, velocity: 0.2 });
        mc.get('tap').requireFailure('doubletap');

        expect(box.style.touchAction).toBe('none');

        const events = [];
        mc.on('tap doubletap press pressup swipe swiperight panstart panend', (ev) => events.push(summarize(ev)));

        // 1. Real mouse double-click suppresses single tap
        await realMouseDoubleClick(box, { at: [140, 140], gapMs: 60, settleMs: 340 });
        expect(events.filter((e) => e.type === 'doubletap')).toHaveLength(1);
        expect(events.find((e) => e.type === 'doubletap')?.isTrusted).toBe(true);
        expect(events.find((e) => e.type === 'doubletap')?.tapCount).toBe(2);
        expect(events.filter((e) => e.type === 'tap')).toHaveLength(0);

        // 2. Real mouse press + pressup
        events.length = 0;
        await realMousePress(box, { at: [150, 140], holdMs: 310, settleMs: 40 });
        expect(events.some((e) => e.type === 'press' && e.isTrusted && e.pointerType === 'mouse')).toBe(true);
        expect(events.some((e) => e.type === 'pressup' && e.isTrusted && e.isFinal)).toBe(true);

        // 3. Real mouse press followed by drag-away cancels press (no pressup)
        events.length = 0;
        await realMousePress(box, { at: [100, 140], holdMs: 310, dragAwayTo: [220, 140], settleMs: 40 });
        expect(events.some((e) => e.type === 'press' && e.isTrusted)).toBe(true);
        expect(events.some((e) => e.type === 'pressup')).toBe(false);

        // 4. Real mouse fast swipe
        events.length = 0;
        await realMouseDrag(box, { from: [40, 140], to: [280, 140], steps: 4, stepMs: 10, settleMs: 40 });
        const swipe = events.find((e) => e.type === 'swiperight');
        expect(swipe?.isTrusted).toBe(true);
        expect(swipe?.pointerType).toBe('mouse');
        expect(swipe?.velocityX).toBeGreaterThan(0.2);

        // 5. Real touch double-tap via Playwright touchscreen.tap
        events.length = 0;
        await realTapDouble(box, { at: [160, 140], gapMs: 60, settleMs: 340 });
        expect(events.filter((e) => e.type === 'doubletap')).toHaveLength(1);
        expect(events.find((e) => e.type === 'doubletap')?.pointerType).toBe('touch');
        expect(events.filter((e) => e.type === 'tap')).toHaveLength(0);

        // 6. destroy() restores original inline CSS properties & touch-action
        mc.destroy();
        expect(box.style.userSelect).toBe('text');
        expect(box.style.touchAction).toBe('');
    });

    async function verifyBuiltBundle(HammerCtor, box) {
        expect(typeof HammerCtor).toBe('function');
        expect(HammerCtor.VERSION).toBe(__PKG_VERSION__);
        expect(HammerCtor.Pan.prototype._super).toBe(HammerCtor.AttrRecognizer.prototype);

        const mc = new HammerCtor(box);
        try {
            expect(typeof mc.input.domHandler).toBe('function');
            mc.get('pan').set({ direction: HammerCtor.DIRECTION_ALL });
            mc.get('quickscale').set({ enable: true });
            mc.get('tap').requireFailure('doubletap');
            const events = [];
            mc.on('tap panend quickscalestart quickscaleend', (ev) => events.push(summarize(ev)));

            await realTap(box, 100, 100);
            await sleep(360);
            await realMouseDrag(box, { from: [40, 120], to: [190, 120], steps: 8, settleMs: 30 });
            await realMouseQuickScale(box, { at: [120, 60], deltaY: 150, steps: 8, settleMs: 30 });

            expect(events.some((e) => e.type === 'tap' && e.isTrusted)).toBe(true);
            expect(events.some((e) => e.type === 'panend' && e.isTrusted && e.deltaX >= 100)).toBe(true);
            const qsEnd = events.find((e) => e.type === 'quickscaleend');
            expect(events.some((e) => e.type === 'quickscalestart' && e.isTrusted)).toBe(true);
            expect(qsEnd?.isTrusted).toBe(true);
            expect(qsEnd?.scale).toBeGreaterThan(1.5);
        } finally {
            mc.destroy();
        }
        expect(box.style.touchAction).toBe('pan-x');
    }

    it('runs built hammer.js and hammer.min.js (UMD) cleanly across real gestures', async () => {
        for (const bundle of ['../../hammer.js', '../../hammer.min.js']) {
            const box = document.createElement('div');
            box.style.cssText = 'width:240px;height:240px;background:#eee;margin:16px;touch-action:pan-x;';
            root.appendChild(box);

            const prevHammer = window.Hammer;
            const script = document.createElement('script');
            try {
                script.src = new URL(bundle, import.meta.url).href;
                await new Promise((resolve, reject) => {
                    script.addEventListener('load', () => resolve(), { once: true });
                    script.addEventListener('error', () => reject(new Error(`Failed to load ${bundle}`)), { once: true });
                    document.head.appendChild(script);
                });
                expect(window.Hammer).not.toBe(prevHammer);
                await verifyBuiltBundle(window.Hammer, box);
            } finally {
                script.remove();
                box.remove();
                window.Hammer = prevHammer;
            }
        }
    });

    it('runs built hammer.mjs and hammer.min.mjs (ESM) cleanly across real gestures', async () => {
        const bundles = ['../../hammer.mjs', '../../hammer.min.mjs'];
        for (let i = 0; i < bundles.length; i++) {
            const box = document.createElement('div');
            box.style.cssText = 'width:240px;height:240px;background:#eee;margin:16px;touch-action:pan-x;';
            root.appendChild(box);

            const prevHammer = window.Hammer;
            const url = new URL(bundles[i], import.meta.url);
            url.searchParams.set('e2e', `${Date.now()}-${i}`);
            try {
                const mod = await import(/* @vite-ignore */ url.href);
                const EsmHammer = mod.default;
                expect(EsmHammer).not.toBe(prevHammer);
                expect(window.Hammer).toBe(EsmHammer);
                expect(mod.VERSION).toBe(__PKG_VERSION__);
                expect(mod.STATE_PENDING).toBe(64);
                const expectedKeys = ['default', ...Object.keys(EsmHammer)].sort();
                expect(Object.keys(mod).sort()).toEqual(expectedKeys);
                for (const key of Object.keys(EsmHammer)) {
                    expect(mod[key], `${bundles[i]}: named export ${key}`).toBe(EsmHammer[key]);
                }
                await verifyBuiltBundle(EsmHammer, box);
            } finally {
                box.remove();
                window.Hammer = prevHammer;
            }
        }
    });

    it('handles closed Shadow DOM (host and inner) and SVG targets across all engines', async () => {
        // 1. Closed Shadow DOM
        const host = document.createElement('div');
        host.style.cssText = 'width:260px;height:140px;margin:16px;';
        const closed = host.attachShadow({ mode: 'closed' });
        const inner = document.createElement('div');
        inner.style.cssText = 'width:100%;height:100%;padding:20px;box-sizing:border-box;background:#dbeafe;';
        const innerBtn = document.createElement('div');
        innerBtn.style.cssText = 'width:120px;height:80px;background:#93c5fd;';
        inner.appendChild(innerBtn);
        closed.appendChild(inner);
        root.appendChild(host);

        const innerTapTargets = [];
        const innerPressTargets = [];
        const hostTargets = [];
        const innerPress = new Hammer.Press({ time: 0 });
        const innerTap = new Hammer.Tap();
        innerPress.recognizeWith(innerTap);
        const innerMgr = track(new Hammer.Manager(inner));
        innerMgr.add([innerPress, innerTap, new Hammer.Pan({ direction: Hammer.DIRECTION_HORIZONTAL, threshold: 8 })]);
        const hostMgr = track(new Hammer.Manager(host, { recognizers: [[Hammer.Tap]] }));
        innerMgr.on('press', (ev) => innerPressTargets.push(ev.target));
        innerMgr.on('tap', (ev) => innerTapTargets.push(ev.target));
        const innerPans = [];
        innerMgr.on('panstart panend', (ev) => innerPans.push(ev.type));
        hostMgr.on('tap', (ev) => hostTargets.push(ev.target));

        await realMouseClick(host, 60, 60);
        expect(innerPressTargets).toEqual([innerBtn]);
        expect(innerTapTargets).toEqual([inner]);
        expect(hostTargets).toEqual([host]);

        await realMouseDrag(host, { from: [30, 70], to: [190, 70], steps: 6, settleMs: 20 });
        expect(innerPans).toEqual(['panstart', 'panend']);

        // 2. SVG container + nested <rect> target
        const svgNs = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(svgNs, 'svg');
        svg.setAttribute('width', '260');
        svg.setAttribute('height', '140');
        svg.style.cssText = 'display:block;margin:16px;background:#f1f5f9;';
        const group = document.createElementNS(svgNs, 'g');
        const rectEl = document.createElementNS(svgNs, 'rect');
        rectEl.setAttribute('x', '20');
        rectEl.setAttribute('y', '20');
        rectEl.setAttribute('width', '200');
        rectEl.setAttribute('height', '100');
        rectEl.setAttribute('fill', '#60a5fa');
        group.appendChild(rectEl);
        svg.appendChild(group);
        root.appendChild(svg);

        const svgMgr = track(new Hammer(svg));
        const svgEvents = [];
        svgMgr.on('tap panstart panend', (ev) => svgEvents.push({ type: ev.type, target: ev.target }));
        await realMouseClick(svg, 100, 70);
        await realMouseDrag(svg, { from: [40, 70], to: [190, 70], steps: 6, settleMs: 20 });
        expect(svgEvents.some((e) => e.type === 'tap' && e.target === rectEl)).toBe(true);
        expect(svgEvents.some((e) => e.type === 'panstart')).toBe(true);
        expect(svgEvents.some((e) => e.type === 'panend')).toBe(true);
    });

    it('recovers cleanly across detached targets, native draggable/img/link dragstart, right-click chords, and iframe boundaries across all engines', async () => {
        // 1. Target element removed from DOM mid-drag
        const detachBox = document.createElement('div');
        detachBox.style.cssText = 'width:260px;height:120px;background:#dcfce7;margin:16px;';
        root.appendChild(detachBox);
        const detachMgr = track(new Hammer.Manager(detachBox, {
            recognizers: [
                [Hammer.Pan, { direction: Hammer.DIRECTION_HORIZONTAL, threshold: 8 }],
                [Hammer.Tap],
            ],
        }));
        const detachLog = [];
        detachMgr.on('panstart panend pancancel tap', (ev) => {
            detachLog.push(ev.type);
            if (ev.type === 'panstart') {
                detachBox.remove();
            }
        });
        const dRect = detachBox.getBoundingClientRect();
        await commands.realMouse([
            { type: 'move', x: dRect.left + 30, y: dRect.top + 60 },
            { type: 'down', button: 'left' },
            { type: 'move', x: dRect.left + 120, y: dRect.top + 60, steps: 5 },
            { type: 'move', x: dRect.left + 180, y: dRect.top + 60, steps: 3 },
            { type: 'up', button: 'left' },
            { type: 'wait', ms: 20 },
        ]);
        expect(detachLog[0]).toBe('panstart');
        expect(detachLog[detachLog.length - 1]).toMatch(/^(panend|pancancel)$/);

        root.appendChild(detachBox);
        detachLog.length = 0;
        await realMouseClick(detachBox, 80, 60);
        expect(detachLog).toEqual(['tap']);

        // 2. Native draggable element, <img>, and <a href> dragstart + right-click chord
        const dragHost = document.createElement('div');
        dragHost.style.cssText = 'width:280px;height:120px;background:#fee2e2;margin:16px;display:flex;gap:8px;align-items:center;padding:8px;';
        const draggableDiv = document.createElement('div');
        draggableDiv.draggable = true;
        draggableDiv.style.cssText = 'width:76px;height:80px;background:#fca5a5;';
        const link = document.createElement('a');
        link.href = '#noop';
        link.textContent = 'link';
        link.style.cssText = 'display:inline-block;width:76px;height:80px;background:#fdba74;';
        link.addEventListener('click', (e) => e.preventDefault());
        const img = document.createElement('img');
        img.src = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
        img.style.cssText = 'width:76px;height:80px;display:block;';
        dragHost.append(draggableDiv, link, img);
        root.appendChild(dragHost);
        dragHost.addEventListener('contextmenu', preventDrag);
        dragHost.addEventListener('dragover', preventDrag);
        dragHost.addEventListener('drop', preventDrag);

        const dragMgr = track(new Hammer(dragHost));
        const activeLifecycles = new Set();
        const dragEvents = [];
        dragMgr.on('panstart panend pancancel tap', (ev) => {
            dragEvents.push(ev.type);
            if (ev.type === 'panstart') {
                activeLifecycles.add('pan');
            } else if (ev.type === 'panend' || ev.type === 'pancancel') {
                activeLifecycles.delete('pan');
            }
        });
        // Playwright's headless Linux WebKit crashes snapshotting an <img> drag preview
        const dragTargets = server.browser === 'webkit'
            ? [draggableDiv, link]
            : [draggableDiv, link, img];
        for (const child of dragTargets) {
            const r = child.getBoundingClientRect();
            await commands.realMouse([
                { type: 'move', x: r.left + 12, y: r.top + 40 },
                { type: 'down', button: 'left' },
                { type: 'move', x: r.left + 70, y: r.top + 40, steps: 5 },
                { type: 'up', button: 'left' },
                { type: 'wait', ms: 25 },
            ]);
            expect(activeLifecycles.size).toBe(0);

            dragEvents.length = 0;
            let sawPointerDown = false;
            const onDown = () => { sawPointerDown = true; };
            dragHost.addEventListener('pointerdown', onDown, true);
            try {
                await realMouseClick(dragHost, 250, 100);
                // Linux WebKit ends HTML5 dragend without pointerup, omitting native pointerdown
                // on the first subsequent click (only mousedown + pointerup fire); resync once.
                if (server.browser === 'webkit' && !sawPointerDown) {
                    await realMouseClick(dragHost, 250, 100);
                }
            } finally {
                dragHost.removeEventListener('pointerdown', onDown, true);
            }
            expect(sawPointerDown).toBe(true);
            expect(dragEvents).toContain('tap');
            expect(activeLifecycles.size).toBe(0);
        }

        // Preventing native dragstart keeps Hammer Pan active through completion
        draggableDiv.addEventListener('dragstart', preventDrag);
        try {
            dragEvents.length = 0;
            const r = draggableDiv.getBoundingClientRect();
            await commands.realMouse([
                { type: 'move', x: r.left + 10, y: r.top + 40 },
                { type: 'down', button: 'left' },
                { type: 'move', x: r.left + 68, y: r.top + 40, steps: 5 },
                { type: 'up', button: 'left' },
                { type: 'wait', ms: 25 },
            ]);
            expect(dragEvents).toContain('panstart');
            expect(dragEvents).toContain('panend');
            expect(dragEvents).not.toContain('pancancel');
            expect(activeLifecycles.size).toBe(0);
        } finally {
            draggableDiv.removeEventListener('dragstart', preventDrag);
        }

        // Right-click button chord during active left-button pan
        const hRect = dragHost.getBoundingClientRect();
        dragEvents.length = 0;
        await commands.realMouse([
            { type: 'move', x: hRect.left + 20, y: hRect.top + 108 },
            { type: 'down', button: 'left' },
            { type: 'move', x: hRect.left + 90, y: hRect.top + 108, steps: 4 },
            { type: 'down', button: 'right' },
            { type: 'move', x: hRect.left + 140, y: hRect.top + 108, steps: 3 },
            { type: 'up', button: 'left' },
            { type: 'up', button: 'right' },
            { type: 'wait', ms: 20 },
        ]);
        expect(dragEvents).toContain('panstart');
        expect(activeLifecycles.size).toBe(0);

        // 3. Same-origin iframe: gestures inside iframe AND parent drag crossing into iframe
        const wrap = document.createElement('div');
        wrap.style.cssText = 'display:flex;gap:8px;margin:16px;';
        const outerBox = document.createElement('div');
        outerBox.style.cssText = 'width:130px;height:110px;background:#e9d5ff;';
        const iframe = document.createElement('iframe');
        iframe.style.cssText = 'width:160px;height:110px;border:1px solid #64748b;';
        wrap.append(outerBox, iframe);
        root.appendChild(wrap);

        const iframeDoc = iframe.contentDocument;
        iframeDoc.body.style.margin = '0';
        const innerTarget = iframeDoc.createElement('div');
        innerTarget.style.cssText = 'width:160px;height:110px;background:#c7d2fe;';
        iframeDoc.body.appendChild(innerTarget);

        const outerMgr = track(new Hammer.Manager(outerBox, {
            recognizers: [[Hammer.Pan, { direction: Hammer.DIRECTION_HORIZONTAL, threshold: 8 }], [Hammer.Tap]],
        }));
        const iframeMgr = track(new Hammer.Manager(innerTarget, {
            recognizers: [[Hammer.Pan, { direction: Hammer.DIRECTION_HORIZONTAL, threshold: 8 }], [Hammer.Tap]],
        }));
        const outerLog = [];
        const iframeLog = [];
        outerMgr.on('panstart panend pancancel tap', (ev) => outerLog.push(ev.type));
        iframeMgr.on('panstart panend tap', (ev) => iframeLog.push(ev.type));

        const ifRect = iframe.getBoundingClientRect();
        await commands.realMouse([
            { type: 'click', x: ifRect.left + 40, y: ifRect.top + 55 },
            { type: 'move', x: ifRect.left + 20, y: ifRect.top + 55 },
            { type: 'down', button: 'left' },
            { type: 'move', x: ifRect.left + 130, y: ifRect.top + 55, steps: 6 },
            { type: 'up', button: 'left' },
            { type: 'wait', ms: 20 },
        ]);
        expect(iframeLog).toEqual(['tap', 'panstart', 'panend']);

        const oRect = outerBox.getBoundingClientRect();
        await commands.realMouse([
            { type: 'move', x: oRect.left + 20, y: oRect.top + 55 },
            { type: 'down', button: 'left' },
            { type: 'move', x: oRect.left + 100, y: oRect.top + 55, steps: 4 },
            { type: 'move', x: ifRect.left + 80, y: ifRect.top + 55, steps: 4 },
            { type: 'up', button: 'left' },
            { type: 'wait', ms: 20 },
        ]);
        expect(outerLog).toContain('panstart');
        outerLog.length = 0;
        await realMouseClick(outerBox, 60, 55);
        expect(outerLog).toContain('tap');
    });

    describe.runIf(isChromium())('Chromium CDP real multi-touch, native touch-action scroll, stylus/pen, and legacy drivers', () => {
        for (const [mode, expectedDriver] of [
            ['pointer-modern', 'PointerEventInput'],
            ['touch-legacy', 'TouchInput'],
            ['touchmouse-legacy', 'TouchMouseInput'],
        ]) {
            it(`passes all 9 trusted-touch scenarios against minified hammer.min.js [${expectedDriver}]`, async () => {
                const res = await commands.runMinifiedDriverE2e(mode);
                expect(res.driverName).toBe(expectedDriver);

                const taps = res.singleTap.filter((e) => e.type === 'tap');
                expect(taps).toHaveLength(1);
                expect(taps[0].isTrusted).toBe(true);
                expect(taps[0].pointerType).toBe('touch');

                expect(res.doubleTap.filter((e) => e.type === 'doubletap')).toHaveLength(1);
                expect(res.doubleTap.filter((e) => e.type === 'tap')).toHaveLength(0);

                const pressEv = res.press.find((e) => e.type === 'press');
                const pressUpEv = res.press.find((e) => e.type === 'pressup');
                expect(pressEv && pressUpEv).toBeTruthy();
                expect(pressEv.deltaTime).toBeGreaterThanOrEqual(240);
                expect(pressEv.isTrusted).toBe(true);

                const panEnd = res.pan.find((e) => e.type === 'panend');
                expect(res.pan.some((e) => e.type === 'panstart')).toBe(true);
                expect(res.pan.some((e) => e.type === 'panright')).toBe(true);
                expect(panEnd && panEnd.deltaX >= 100 && panEnd.isTrusted).toBe(true);

                const swipeEv = res.swipe.find((e) => e.type === 'swiperight');
                expect(swipeEv && swipeEv.velocityX > 0.3 && swipeEv.isTrusted).toBe(true);

                const maxScale = Math.max(
                    0,
                    ...res.pinch.filter((e) => e.type === 'pinchmove' || e.type === 'pinchend').map((e) => e.scale),
                );
                expect(maxScale).toBeGreaterThan(1.5);

                const maxRot = Math.max(
                    0,
                    ...res.rotate.filter((e) => e.type === 'rotatemove' || e.type === 'rotateend').map((e) => Math.abs(e.rotation)),
                );
                expect(maxRot).toBeGreaterThanOrEqual(65);
                expect(maxRot).toBeLessThanOrEqual(115);

                expect(res.touchAction).toContain('pan-y');
                expect(res.scrollTop).toBeGreaterThan(10);
                expect(res.scrollEvents).toContain('panright');

                expect(res.shadow.shEvs).toHaveLength(1);
                expect(res.shadow.shEvs[0].isTrusted).toBe(true);
                expect(res.shadow.domEvs).toHaveLength(1);
                expect(res.shadow.domEvs[0].composed).toBe(true);

                expect(res.pageErrors).toEqual([]);
                expect(res.consoleWarnings).toEqual([]);
            }, 30_000);
        }

        it('recognizes real 1-finger touch QuickScale zoom in/out with locked anchor and dynamic touch-action scroll handoff', async () => {
            const box = document.createElement('div');
            box.style.cssText = 'width:340px;height:360px;background:#eee;margin:16px;';
            root.appendChild(box);
            const mc = track(new Hammer(box));
            mc.get('pan').set({ direction: Hammer.DIRECTION_ALL });
            mc.get('quickscale').set({ enable: true });
            mc.get('tap').requireFailure('doubletap');
            const events = [];
            mc.on('tap doubletap panstart quickscalestart quickscalemove quickscaleend quickscalecancel', (ev) => {
                events.push(summarize(ev));
            });

            // Zoom in (drag down) locks focal point to priming tap anchor (160, 100)
            const rect = box.getBoundingClientRect();
            await realTouchQuickScale(box, { at: [160, 100], deltaY: 160, steps: 8, stepMs: 16, settleMs: 40 });
            const qsInEvents = events.filter((e) => e.type.startsWith('quickscale'));
            const qsInEnd = qsInEvents.find((e) => e.type === 'quickscaleend');
            expect(qsInEvents.some((e) => e.type === 'quickscalestart' && e.isTrusted && e.pointerType === 'touch')).toBe(true);
            expect(qsInEvents.some((e) => e.type === 'quickscalemove')).toBe(true);
            expect(qsInEnd?.isTrusted).toBe(true);
            expect(qsInEnd?.scale).toBeGreaterThan(1.7);
            expect(events.some((e) => e.type === 'panstart' || e.type === 'doubletap')).toBe(false);
            for (const ev of qsInEvents) {
                expect(Math.abs(ev.center.x - Math.round(rect.left + 160))).toBeLessThanOrEqual(2);
                expect(Math.abs(ev.center.y - Math.round(rect.top + 100))).toBeLessThanOrEqual(2);
            }

            // Zoom out (drag up) locks focal point to (160, 260)
            events.length = 0;
            await realTouchQuickScale(box, { at: [160, 260], deltaY: -160, steps: 8, stepMs: 16, settleMs: 40 });
            const qsOutEnd = events.find((e) => e.type === 'quickscaleend');
            expect(qsOutEnd?.isTrusted).toBe(true);
            expect(qsOutEnd?.scale).toBeLessThan(0.6);
            expect(qsOutEnd?.scale).toBeGreaterThan(0.35);
            expect(Math.abs((qsOutEnd?.center.y ?? 0) - Math.round(rect.top + 260))).toBeLessThanOrEqual(2);
            mc.destroy();
            box.remove();

            // Dynamic touch-action toggle on a scrollable container
            const scroller = document.createElement('div');
            scroller.style.cssText = 'width:360px;height:240px;overflow-y:auto;margin:16px;border:1px solid #999;';
            const content = document.createElement('div');
            content.style.cssText = 'width:360px;height:1400px;background:#fafafa;';
            scroller.appendChild(content);
            root.appendChild(scroller);

            const qmc = track(new Hammer.Manager(scroller, {
                recognizers: [[Hammer.QuickScale]],
            }));
            const qsEvents = [];
            qmc.on('quickscalestart quickscalemove quickscaleend quickscalecancel', (ev) => qsEvents.push(summarize(ev)));

            // 1. Idle: touch-action is 'manipulation', normal vertical drag scrolls natively
            expect(scroller.style.touchAction).toBe('manipulation');
            await realTouchDrag(scroller, {
                from: [180, 200],
                to: [180, 60],
                steps: 6,
                stepMs: 16,
                holdBeforeEndMs: 80,
                settleMs: 100,
            });
            await waitScrollSettled(scroller);
            expect(scroller.scrollTop).toBeGreaterThan(10);
            expect(qsEvents).toHaveLength(0);

            // 2. Tap + vertical drag: dynamically switches to 'none' so QuickScale scales without scrolling
            const scrollBeforeQuickScale = scroller.scrollTop;
            await realTouchQuickScale(scroller, {
                at: [180, 50],
                deltaY: 160,
                steps: 8,
                stepMs: 16,
                settleMs: 60,
            });
            const qsEnd = qsEvents.find((e) => e.type === 'quickscaleend');
            expect(qsEvents.some((e) => e.type === 'quickscalestart' && e.isTrusted)).toBe(true);
            expect(qsEnd?.isTrusted).toBe(true);
            expect(qsEnd?.scale).toBeGreaterThan(1.7);
            expect(scroller.scrollTop).toBe(scrollBeforeQuickScale);

            // 3. After release: reverts to 'manipulation' and native vertical scroll resumes
            expect(scroller.style.touchAction).toBe('manipulation');
            await realTouchDrag(scroller, {
                from: [180, 200],
                to: [180, 60],
                steps: 6,
                stepMs: 16,
                settleMs: 100,
            });
            await waitScrollSettled(scroller);
            expect(scroller.scrollTop).toBeGreaterThan(scrollBeforeQuickScale + 10);
        });

        it('recognizes real 3-finger touch tap, stylus/pen drag with chorded barrel button, and pan-x horizontal scroll', async () => {
            // 1. 3-finger touch tap
            const tap3Box = document.createElement('div');
            tap3Box.style.cssText = 'width:360px;height:160px;background:#ddd;margin:16px;';
            root.appendChild(tap3Box);
            const tap3Mgr = track(new Hammer.Manager(tap3Box, { recognizers: [[Hammer.Tap, { pointers: 3 }]] }));
            const tap3Events = [];
            tap3Mgr.on('tap', (ev) => tap3Events.push(summarize(ev)));

            await realTouchSequence(tap3Box, [
                { type: 'start', points: [{ id: 1, x: 40, y: 80 }] },
                { type: 'wait', ms: 10 },
                { type: 'start', points: [{ id: 1, x: 40, y: 80 }, { id: 2, x: 140, y: 80 }] },
                { type: 'wait', ms: 10 },
                { type: 'start', points: [{ id: 1, x: 40, y: 80 }, { id: 2, x: 140, y: 80 }, { id: 3, x: 240, y: 80 }] },
                { type: 'wait', ms: 20 },
                { type: 'end' },
                { type: 'wait', ms: 30 },
            ]);
            expect(tap3Events).toHaveLength(1);
            expect(tap3Events[0].isTrusted).toBe(true);

            // 2. Stylus/pen pan with chorded barrel button release
            const penBox = document.createElement('div');
            penBox.style.cssText = 'width:320px;height:180px;background:#eee;margin:16px;';
            root.appendChild(penBox);
            const penMgr = track(new Hammer.Manager(penBox, {
                pointerTypes: ['pen'],
                recognizers: [
                    [Hammer.Pan, { direction: Hammer.DIRECTION_ALL, threshold: 5 }],
                    [Hammer.Tap],
                ],
            }));
            const penEvents = [];
            penMgr.on('tap panstart panmove panend', (ev) => penEvents.push({ ...summarize(ev), srcType: ev.srcEvent.type }));

            // Non-pen mouse drag must be rejected when pointerTypes is ['pen']
            await realMouseDrag(penBox, { from: { x: 40, y: 90 }, to: { x: 140, y: 90 }, steps: 4, stepMs: 10 });
            expect(penEvents, 'mouse drag ignored by pointerTypes: ["pen"]').toEqual([]);

            await realPenSequence(penBox, [
                { type: 'down', x: 40, y: 90, button: 'left', buttons: 1, force: 0.6 },
                { type: 'wait', ms: 16 },
                { type: 'move', x: 90, y: 90, buttons: 3, force: 0.6 },
                { type: 'wait', ms: 16 },
                { type: 'move', x: 140, y: 90, buttons: 2, force: 0 },
                { type: 'wait', ms: 16 },
                // Move further to x=180 before releasing barrel button so deltaX proves pan ended at x=140 on pointermove
                { type: 'up', x: 180, y: 90, button: 'right', buttons: 0 },
                { type: 'wait', ms: 20 },
            ]);
            const panStart = penEvents.find((e) => e.type === 'panstart');
            const panEnds = penEvents.filter((e) => e.type === 'panend');
            expect(panStart?.isTrusted).toBe(true);
            expect(panStart?.pointerType).toBe('pen');
            expect(panEnds).toHaveLength(1);
            expect(panEnds[0].isTrusted).toBe(true);
            expect(panEnds[0].pointerType).toBe('pen');
            expect(panEnds[0].srcType, 'panend triggered on lost-primary-bit pointermove, not trailing pointerup').toBe('pointermove');
            expect(Math.round(panEnds[0].deltaX), 'panend recorded at x=140 (deltaX=100), ignoring x=180 barrel release').toBe(100);
            expect(penMgr.get('pan').state).toBe($H.STATE_ENDED);

            // 3. Native touch-action: pan-x horizontal scroll while recognizing vertical pan
            const scroller = document.createElement('div');
            scroller.style.cssText = 'width:340px;height:220px;overflow-x:auto;margin:16px;border:1px solid #999;';
            const content = document.createElement('div');
            content.style.cssText = 'width:1400px;height:220px;background:#fafafa;';
            scroller.appendChild(content);
            root.appendChild(scroller);

            const smc = track(new Hammer.Manager(scroller, {
                recognizers: [[Hammer.Pan, { direction: Hammer.DIRECTION_VERTICAL }]],
            }));
            const panEvents = [];
            smc.on('panstart pandown panend', (ev) => panEvents.push(ev.type));

            expect(scroller.style.touchAction).toContain('pan-x');
            await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));

            await realTouchDrag(scroller, {
                from: [260, 110],
                to: [80, 110],
                steps: 6,
                stepMs: 16,
                holdBeforeEndMs: 100,
                settleMs: 100,
            });
            await waitScrollSettled(scroller);
            expect(scroller.scrollLeft).toBeGreaterThan(10);
            expect(panEvents).toHaveLength(0);

            await realTouchDrag(scroller, {
                from: [160, 50],
                to: [160, 190],
                steps: 6,
                stepMs: 16,
                settleMs: 40,
            });
            expect(panEvents).toContain('panstart');
            expect(panEvents).toContain('pandown');
            expect(panEvents).toContain('panend');
        });

        it('handles real browser-trusted touchCancel mid-gesture across Pan, Press, and Pinch and recovers cleanly', async () => {
            const box = document.createElement('div');
            box.style.cssText = 'width:340px;height:280px;background:#eee;margin:16px;';
            root.appendChild(box);

            const mc = track(new Hammer.Manager(box, {
                recognizers: [
                    [Hammer.Pan, { direction: Hammer.DIRECTION_ALL, threshold: 5 }],
                    [Hammer.Press, { time: 80 }],
                    [Hammer.Pinch, { enable: true, threshold: 0.08 }],
                    [Hammer.Tap],
                ],
            }));
            const log = [];
            mc.on('panstart pancancel press pressup pinchstart pinchcancel tap', (ev) => {
                log.push({ type: ev.type, isTrusted: Boolean(ev.srcEvent && ev.srcEvent.isTrusted) });
            });

            // 1. Pan cancelled mid-drag
            await realTouchSequence(box, [
                { type: 'start', points: [{ id: 1, x: 60, y: 120 }] },
                { type: 'wait', ms: 16 },
                { type: 'move', points: [{ id: 1, x: 140, y: 120 }] },
                { type: 'wait', ms: 16 },
                { type: 'cancel' },
                { type: 'wait', ms: 30 },
            ]);
            expect(log.map((e) => e.type)).toEqual(['panstart', 'pancancel']);
            expect(log.every((e) => e.isTrusted)).toBe(true);

            // 2. Press cancelled after activating (no pressup)
            log.length = 0;
            await realTouchSequence(box, [
                { type: 'start', points: [{ id: 2, x: 140, y: 120 }] },
                { type: 'wait', ms: 120 },
                { type: 'cancel' },
                { type: 'wait', ms: 30 },
            ]);
            expect(log.map((e) => e.type)).toEqual(['press']);
            expect(mc.get('press').state).toBe($H.STATE_CANCELLED);

            // 3. 2-finger Pinch cancelled mid-pinch
            log.length = 0;
            await realTouchSequence(box, [
                { type: 'start', points: [{ id: 3, x: 130, y: 140 }] },
                { type: 'wait', ms: 16 },
                { type: 'start', points: [{ id: 3, x: 130, y: 140 }, { id: 4, x: 190, y: 140 }] },
                { type: 'wait', ms: 16 },
                { type: 'move', points: [{ id: 3, x: 90, y: 140 }, { id: 4, x: 230, y: 140 }] },
                { type: 'wait', ms: 16 },
                { type: 'cancel' },
                { type: 'wait', ms: 30 },
            ]);
            expect(log.map((e) => e.type)).toEqual(['pinchstart', 'pinchcancel']);

            // 4. Clean recovery on subsequent tap
            log.length = 0;
            await realTouchTap(box, { x: 160, y: 140, settleMs: 30 });
            expect(log.map((e) => e.type)).toEqual(['tap']);
        });

        it('recognizes real CDP gestures on scrolled/CSS-transformed targets, simultaneous pinch+rotate+pan, 2D/RTL scroll, CSS zoom, and visibilitychange cancel', async () => {
            // 1. Scrolled document + CSS-scaled target + simultaneous pinch+rotate+pan
            const spacer = document.createElement('div');
            spacer.style.cssText = 'width:100%;height:500px;';
            const scaled = document.createElement('div');
            scaled.style.cssText = 'width:220px;height:220px;background:#e0e7ff;margin:40px;transform:scale(1.2);transform-origin:top left;';
            const tail = document.createElement('div');
            tail.style.cssText = 'width:100%;height:600px;';
            root.append(spacer, scaled, tail);

            window.scrollTo(0, 480);
            await new Promise((r) => requestAnimationFrame(() => r()));

            try {
                const pan = new Hammer.Pan({ pointers: 0, threshold: 5 });
                const pinch = new Hammer.Pinch({ enable: true, threshold: 0.08 });
                const rotate = new Hammer.Rotate({ enable: true, threshold: 5 });
                pan.recognizeWith([pinch, rotate]);
                pinch.recognizeWith(rotate);
                const mc = track(new Hammer.Manager(scaled));
                mc.add([pan, pinch, rotate]);

                const simEvents = [];
                mc.on('panstart panend pinchstart pinchend rotatestart rotateend', (ev) => {
                    simEvents.push(summarize(ev));
                });

                const cx0 = 110;
                const cy0 = 110;
                const steps = 6;
                const chain = [
                    { type: 'start', points: [{ id: 1, x: cx0 - 35, y: cy0 }] },
                    { type: 'wait', ms: 16 },
                    { type: 'start', points: [{ id: 1, x: cx0 - 35, y: cy0 }, { id: 2, x: cx0 + 35, y: cy0 }] },
                ];
                for (let i = 1; i <= steps; i++) {
                    const t = i / steps;
                    const cx = cx0 + 45 * t;
                    const cy = cy0 + 25 * t;
                    const r = 35 + 45 * t;
                    const rad = (60 * t * Math.PI) / 180;
                    chain.push({ type: 'wait', ms: 16 });
                    chain.push({
                        type: 'move',
                        points: [
                            { id: 1, x: cx - r * Math.cos(rad), y: cy - r * Math.sin(rad) },
                            { id: 2, x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) },
                        ],
                    });
                }
                chain.push({ type: 'end' });
                chain.push({ type: 'wait', ms: 30 });

                await realTouchSequence(scaled, chain);
                expect(simEvents.some((e) => e.type === 'panstart' && e.isTrusted)).toBe(true);
                expect(simEvents.some((e) => e.type === 'panend')).toBe(true);
                expect(simEvents.find((e) => e.type === 'pinchend')?.scale).toBeGreaterThan(1.5);
                expect(simEvents.find((e) => e.type === 'rotateend')?.rotation).toBeGreaterThan(35);
            } finally {
                window.scrollTo(0, 0);
            }

            // 2. 2D scroll container isolates blocked scroll axes
            const scroller2d = document.createElement('div');
            scroller2d.style.cssText = 'width:320px;height:220px;overflow:auto;margin:16px;border:1px solid #999;';
            const content2d = document.createElement('div');
            content2d.style.cssText = 'width:1600px;height:1600px;background:#fafafa;';
            scroller2d.appendChild(content2d);
            root.replaceChildren(scroller2d);
            scroller2d.scrollTop = 300;
            scroller2d.scrollLeft = 300;

            const hMgr = track(new Hammer.Manager(content2d, {
                recognizers: [[Hammer.Pan, { direction: Hammer.DIRECTION_HORIZONTAL, threshold: 8 }]],
            }));
            const hLog = [];
            hMgr.on('panstart panright panend pancancel', (ev) => hLog.push(ev.type));
            expect(content2d.style.touchAction).toContain('pan-y');

            await realTouchDrag(scroller2d, { from: [160, 180], to: [160, 50], steps: 6, stepMs: 16, settleMs: 100 });
            await waitScrollSettled(scroller2d);
            expect(scroller2d.scrollTop).toBeGreaterThan(315);
            expect(hLog).toEqual([]);

            const leftBefore = scroller2d.scrollLeft;
            await realTouchDrag(scroller2d, { from: [60, 110], to: [240, 110], steps: 6, stepMs: 16, settleMs: 60 });
            expect(hLog).toContain('panstart');
            expect(hLog).toContain('panright');
            expect(hLog).toContain('panend');
            expect(Math.abs(scroller2d.scrollLeft - leftBefore)).toBeLessThanOrEqual(2);
            hMgr.destroy();

            // 3. RTL horizontal scroll container preserves native RTL scroll while recognizing vertical Pan
            const rtlScroller = document.createElement('div');
            rtlScroller.dir = 'rtl';
            rtlScroller.style.cssText = 'width:320px;height:180px;overflow-x:auto;overflow-y:hidden;margin:16px;border:1px solid #999;';
            const rtlContent = document.createElement('div');
            rtlContent.style.cssText = 'width:1400px;height:180px;background:#f5f5f5;';
            rtlScroller.appendChild(rtlContent);
            root.replaceChildren(rtlScroller);
            rtlScroller.scrollLeft = -300;
            const rtlInitialLeft = rtlScroller.scrollLeft;

            const rtlMgr = track(new Hammer.Manager(rtlContent, {
                recognizers: [[Hammer.Pan, { direction: Hammer.DIRECTION_VERTICAL, threshold: 8 }]],
            }));
            const rtlLog = [];
            rtlMgr.on('panstart pandown panend', (ev) => rtlLog.push(ev.type));
            expect(rtlContent.style.touchAction).toContain('pan-x');

            await realTouchDrag(rtlScroller, { from: [80, 90], to: [250, 90], steps: 6, stepMs: 16, settleMs: 100 });
            await waitScrollSettled(rtlScroller);
            expect(Math.abs(rtlScroller.scrollLeft - rtlInitialLeft)).toBeGreaterThan(15);
            expect(rtlLog).toEqual([]);

            const rtlBeforePan = rtlScroller.scrollLeft;
            await realTouchDrag(rtlScroller, { from: [160, 35], to: [160, 150], steps: 6, stepMs: 16, settleMs: 60 });
            expect(rtlLog).toContain('panstart');
            expect(rtlLog).toContain('pandown');
            expect(rtlLog).toContain('panend');
            expect(Math.abs(rtlScroller.scrollLeft - rtlBeforePan)).toBeLessThanOrEqual(2);
            rtlMgr.destroy();

            // 4. CSS zoom: 1.5 coordinate scaling with real touch pan
            const zoomBox = document.createElement('div');
            zoomBox.style.cssText = 'width:200px;height:140px;background:#e5e7eb;margin:16px;zoom:1.5;';
            root.replaceChildren(zoomBox);
            await new Promise((r) => requestAnimationFrame(() => r()));

            const zMgr = track(new Hammer.Manager(zoomBox, {
                recognizers: [[Hammer.Pan, { direction: Hammer.DIRECTION_HORIZONTAL, threshold: 8 }]],
            }));
            const zEvents = [];
            zMgr.on('panstart panend', (ev) => zEvents.push(summarize(ev)));

            const zRect = zoomBox.getBoundingClientRect();
            const zStartX = zRect.left + zRect.width * 0.2;
            const zEndX = zRect.left + zRect.width * 0.8;
            const zY = zRect.top + zRect.height * 0.5;
            await commands.realTouch([
                { type: 'start', points: [{ id: 1, x: zStartX, y: zY }] },
                { type: 'wait', ms: 16 },
                { type: 'move', points: [{ id: 1, x: zStartX + (zEndX - zStartX) * 0.5, y: zY }] },
                { type: 'wait', ms: 16 },
                { type: 'move', points: [{ id: 1, x: zEndX, y: zY }] },
                { type: 'wait', ms: 16 },
                { type: 'end' },
                { type: 'wait', ms: 30 },
            ]);
            expect(zEvents.some((e) => e.type === 'panstart' && e.direction === Hammer.DIRECTION_RIGHT && e.isTrusted)).toBe(true);
            const zEnd = zEvents.find((e) => e.type === 'panend');
            expect(Number.isFinite(zEnd?.deltaX)).toBe(true);
            expect(zEnd?.deltaX).toBeGreaterThan(80);
            zMgr.destroy();

            // 5. visibilitychange -> hidden cancels an active browser-trusted touch drag without blur
            const visBox = document.createElement('div');
            visBox.style.cssText = 'width:320px;height:160px;background:#eee;margin:16px;';
            root.replaceChildren(visBox);

            let visState = 'visible';
            const visSpy = vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visState);
            const visMgr = track(new Hammer.Manager(visBox, {
                recognizers: [[Hammer.Pan, { threshold: 8 }], [Hammer.Tap]],
            }));
            const visLog = [];
            visMgr.on('panstart panmove panend pancancel tap', (ev) => {
                visLog.push({ type: ev.type, srcType: ev.srcEvent.type });
                if (ev.type === 'panstart') {
                    visState = 'hidden';
                    document.dispatchEvent(new Event('visibilitychange'));
                }
            });

            try {
                const vRect = visBox.getBoundingClientRect();
                await commands.realTouch([
                    { type: 'start', points: [{ id: 1, x: vRect.left + 40, y: vRect.top + 80 }] },
                    { type: 'wait', ms: 16 },
                    { type: 'move', points: [{ id: 1, x: vRect.left + 120, y: vRect.top + 80 }] },
                    { type: 'wait', ms: 16 },
                    { type: 'move', points: [{ id: 1, x: vRect.left + 190, y: vRect.top + 80 }] },
                    { type: 'wait', ms: 16 },
                    { type: 'end' },
                    { type: 'wait', ms: 30 },
                ]);
                expect(visLog).toEqual([
                    { type: 'panstart', srcType: 'pointermove' },
                    { type: 'pancancel', srcType: 'visibilitychange' },
                ]);
                visState = 'visible';
            } finally {
                visSpy.mockRestore();
            }

            visLog.length = 0;
            await realTouchTap(visBox, { x: 120, y: 80, settleMs: 30 });
            expect(visLog.map((e) => e.type)).toEqual(['tap']);
        }, 30_000);
    });

    it('ignores standalone right/middle mouse clicks and isolates nested Hammer.Managers across bubbling and stopPropagation', async () => {
        const parent = document.createElement('div');
        parent.style.cssText = 'width:320px;height:180px;background:#eee;margin:16px;display:flex;align-items:center;justify-content:center;';
        const child = document.createElement('div');
        child.style.cssText = 'width:160px;height:100px;background:#ccc;';
        parent.appendChild(child);
        root.replaceChildren(parent);

        const preventCtx = (e) => e.preventDefault();
        parent.addEventListener('contextmenu', preventCtx);

        const parentMgr = track(new Hammer.Manager(parent, {
            recognizers: [[Hammer.Pan, { threshold: 8 }], [Hammer.Tap]],
        }));
        const childMgr = track(new Hammer.Manager(child, {
            recognizers: [[Hammer.Tap], [Hammer.Press, { time: 180 }]],
        }));
        const log = [];
        parentMgr.on('tap panstart panend', (ev) => log.push({ who: 'parent', type: ev.type, isTrusted: ev.srcEvent.isTrusted }));
        childMgr.on('tap press pressup', (ev) => log.push({ who: 'child', type: ev.type, isTrusted: ev.srcEvent.isTrusted }));

        try {
            // Standalone right-click & middle-click (and right-button drag) must be ignored
            const cr = child.getBoundingClientRect();
            const cx = Math.round(cr.left + cr.width / 2);
            const cy = Math.round(cr.top + cr.height / 2);
            await commands.realMouse([
                { type: 'move', x: cx, y: cy },
                { type: 'down', button: 'right' },
                { type: 'move', x: cx + 40, y: cy },
                { type: 'up', button: 'right' },
                { type: 'wait', ms: 20 },
                { type: 'move', x: cx, y: cy },
                { type: 'down', button: 'middle' },
                { type: 'up', button: 'middle' },
                { type: 'wait', ms: 20 },
            ]);
            expect(log, 'right-button drag and middle-click trigger zero gestures').toEqual([]);

            // Left click on child bubbles to parent (child first, then parent)
            await realMouseClick(child, 80, 50);
            expect(log).toEqual([
                { who: 'child', type: 'tap', isTrusted: true },
                { who: 'parent', type: 'tap', isTrusted: true },
            ]);

            // Drag starting on child triggers parent Pan without firing child Tap
            log.length = 0;
            await realMouseDrag(child, { from: [20, 50], to: [140, 50], steps: 5, stepMs: 12 });
            expect(log.map((e) => `${e.who}:${e.type}`)).toEqual(['parent:panstart', 'parent:panend']);

            // stopPropagation on pointerdown isolates child tap from parent
            log.length = 0;
            child.addEventListener('pointerdown', (e) => e.stopPropagation());
            await realMouseClick(child, 80, 50);
            expect(log).toEqual([{ who: 'child', type: 'tap', isTrusted: true }]);
        } finally {
            parent.removeEventListener('contextmenu', preventCtx);
        }
    });
});
