import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createRecognizerEvent } from '../../src/recognizer_event.ts';
import type { GestureDomEvent, RecognizerEvent } from '../../src/recognizer_event.ts';
import { Hammer } from '../../src/hammer.ts';
import { Manager } from '../../src/manager.ts';
import { Pan } from '../../src/recognizers/pan.ts';
import { Pinch } from '../../src/recognizers/pinch.ts';
import { Press } from '../../src/recognizers/press.ts';
import { Rotate } from '../../src/recognizers/rotate.ts';
import { Swipe } from '../../src/recognizers/swipe.ts';
import { Tap } from '../../src/recognizers/tap.ts';
import {
    cleanupHitAreas,
    createHitArea,
    createInputData,
    createSrcEvent,
    feedInput,
    feedPoint,
} from '../helpers/dom.ts';

function makeEventData(target: EventTarget = document.body, type = 'test'): RecognizerEvent {
    return createRecognizerEvent(type, createInputData({
        target,
        srcEvent: createSrcEvent({ target }),
    }));
}

function unregisteredHandler(): void {}

describe('EventEmitter & DOM Events', () => {
    let el: HTMLDivElement;
    let managers: Manager[];

    function track(mgr: Manager): Manager {
        managers.push(mgr);
        return mgr;
    }

    beforeEach(() => {
        el = createHitArea();
        managers = [];
    });

    afterEach(() => {
        while (managers.length) {
            managers.pop()!.destroy();
        }
        cleanupHitAreas();
    });

    it('on, off, emit, destroy lifecycle, duplicate/unregistered guards, empty buckets, and distinct RecognizerEvent instances', () => {
        const ee = track(new Manager(el));
        let calls: string[] = [];
        const seenEvents: RecognizerEvent[] = [];
        const inputData = makeEventData(document.body);

        const onEvent1 = () => {
            calls.push('event1');
        };
        const onEvent2 = (ev: RecognizerEvent) => {
            calls.push('event2');
            seenEvents.push(ev);
            expect(Object.getPrototypeOf(ev)).toBe(Object.prototype);
            expect(ev.target).toBe(document.body);
        };
        const onEvent3 = () => {
            calls.push('event3');
        };

        ee.on('testEvent1', onEvent1);
        ee.on('testEvent1', onEvent1);
        ee.on('testEvent3', onEvent1);
        ee.on('testEvent2', onEvent2);
        ee.on('testEvent3', onEvent3);

        ee.off('testEvent3', unregisteredHandler);

        ee.emit('testEvent1', inputData);
        ee.emit('testEvent2', inputData);
        ee.emit('testEvent3', inputData);
        expect(calls).toEqual(['event1', 'event2', 'event1', 'event3']);

        ee.emit('testEvent2', inputData);
        expect(seenEvents).toHaveLength(2);
        expect(seenEvents[0]).not.toBe(seenEvents[1]);

        calls = [];
        ee.off('testEvent2');
        ee.off('testEvent3', onEvent3);
        ee.off('testEvent3', onEvent1);

        ee.emit('testEvent1', inputData);
        ee.emit('testEvent2', inputData);
        ee.emit('testEvent3', inputData);
        expect(calls).toEqual(['event1']);

        calls = [];
        ee.destroy();
        ee.emit('testEvent1', inputData);
        ee.emit('testEvent2', inputData);
        ee.emit('testEvent3', inputData);
        expect(calls).toEqual([]);
    });

    it('on, off, and emit preserve chaining and handle Object.prototype event names', () => {
        const hm = track(new Hammer(el, { inputTarget: document.body }));
        let called = 0;
        const handler = () => {
            called++;
        };

        expect(hm.on('tap', handler)).toBe(hm);
        expect(hm.off('swipe', handler)).toBe(hm);

        const data = makeEventData(hm.element!);
        hm.emit('tap', { ...data, tapCount: 1 });
        expect(called).toBe(1);
        expect(hm.off('tap', handler)).toBe(hm);

        let protoCalls = 0;
        const protoFn = () => {
            protoCalls++;
        };
        hm.on('constructor', protoFn);
        hm.emit('constructor', data);
        expect(protoCalls).toBe(1);

        expect(() => hm.emit('toString', data)).not.toThrow();

        hm.off('constructor', protoFn);
        hm.emit('constructor', data);
        expect(protoCalls).toBe(1);
    });

    it('domEvents: true populates gesture payload and composes across Shadow DOM boundaries', () => {
        const manager = track(new Manager(el, { domEvents: true, recognizers: [] }));

        const srcEv = createSrcEvent();
        const seenTypes: string[] = [];
        const onDomTap = (ev: Event) => {
            const g = (ev as GestureDomEvent).gesture;
            seenTypes.push(g.type);
            expect(Object.getPrototypeOf(g)).toBe(Object.prototype);
            expect(g.target).toBe(el);
            g.srcEvent.preventDefault();
        };
        const onDomCustom = (ev: Event) => {
            seenTypes.push((ev as GestureDomEvent).gesture.type);
        };

        el.addEventListener('tap', onDomTap, false);
        el.addEventListener('custom', onDomCustom, false);
        try {
            const payload = createRecognizerEvent('tap', createInputData({ target: el, srcEvent: srcEv }));
            manager.emit('tap', { ...payload, tapCount: 1 });
            manager.emit('custom', payload);

            expect(seenTypes).toEqual(['tap', 'custom']);
            expect(srcEv.prevented).toBe(true);
        } finally {
            el.removeEventListener('tap', onDomTap, false);
            el.removeEventListener('custom', onDomCustom, false);
        }

        const outer = document.createElement('div');
        const host = document.createElement('div');
        outer.appendChild(host);
        el.appendChild(outer);

        const shadow = host.attachShadow({ mode: 'open' });
        const shadowLeaf = document.createElement('button');
        shadow.appendChild(shadowLeaf);

        const shadowMgr = track(new Manager(outer, {
            domEvents: true,
            recognizers: [new Tap()],
        }));

        const hostEvents: Array<{ composed: boolean; target?: EventTarget }> = [];
        const outerEvents: Array<{ composed: boolean; target?: EventTarget }> = [];
        host.addEventListener('tap', (ev) => {
            hostEvents.push({ composed: ev.composed, target: (ev as GestureDomEvent).gesture?.target });
        });
        outer.addEventListener('tap', (ev) => {
            outerEvents.push({ composed: ev.composed, target: (ev as GestureDomEvent).gesture?.target });
        });

        const shadowExtra = {
            target: host,
            composedPath: () => [shadowLeaf, shadow, host, outer],
        };
        feedPoint(shadowMgr, 'start', 20, 20, shadowExtra);
        feedPoint(shadowMgr, 'end', 20, 20, shadowExtra);

        expect(hostEvents).toHaveLength(1);
        expect(outerEvents).toHaveLength(1);
        expect(outerEvents[0].composed).toBe(true);
        expect(outerEvents[0].target).toBe(shadowLeaf);
    });

    it('domEvents: true uses target realm Event constructor across iframes', () => {
        const iframe = document.createElement('iframe');
        document.body.appendChild(iframe);
        try {
            const iframeDoc = iframe.contentDocument!;
            const iframeWin = iframe.contentWindow! as Window & { Event: typeof Event };
            const iframeDiv = iframeDoc.createElement('div');
            iframeDoc.body.appendChild(iframeDiv);

            const iframeMgr = track(new Manager(iframeDiv, { domEvents: true, recognizers: [] }));
            let iframeEvent: Event | null = null;
            iframeDiv.addEventListener('iframetap', (ev) => {
                iframeEvent = ev;
            }, false);
            iframeMgr.emit('iframetap', { target: iframeDiv, srcEvent: createSrcEvent() } as unknown as RecognizerEvent);
            expect(iframeEvent).toBeInstanceOf(iframeWin.Event);
        } finally {
            iframe.remove();
        }
    });

    it('delivers distinct immutable-per-emit snapshots with clean base fields and gesture-specific extras', () => {
        const removedKeys = [
            'eventType',
            'isFirst',
            'isFinal',
            'changedPointers',
            'maxPointers',
            'overallVelocity',
            'overallVelocityX',
            'overallVelocityY',
            'additionalEvent',
            'velocity',
            'pointerType',
            'offsetDirection',
        ];
        const baseKeys = [
            'type',
            'target',
            'srcEvent',
            'phase',
            'timeStamp',
            'deltaTime',
            'pointers',
            'center',
            'deltaX',
            'deltaY',
            'distance',
            'angle',
            'velocityX',
            'velocityY',
            'speed',
            'direction',
        ];
        const baseKeySet = new Set(baseKeys);

        // 1. Pan: distinct objects per emit in the same frame (no ev.type clobbering) + clean base keys
        const pan = new Pan({ direction: 'all', threshold: 5 });
        const swipe = new Swipe({ direction: 'all', threshold: 10, velocity: 0.3 });
        swipe.recognizeWith(pan);
        const panMgr = track(new Manager(el, {
            recognizers: [pan, swipe],
        }));
        const panCaptured: RecognizerEvent[] = [];
        for (const name of ['panstart', 'pan', 'panend'] as const) {
            panMgr.on(name, (ev) => panCaptured.push(ev));
        }

        feedPoint(panMgr, 'start', 10, 50, { target: el, timeStamp: 1000 });
        feedPoint(panMgr, 'move', 40, 50, { target: el, timeStamp: 1016 });
        feedPoint(panMgr, 'end', 80, 50, { target: el, timeStamp: 1032 });

        expect(panCaptured.map((ev) => ev.type)).toEqual(['panstart', 'pan', 'pan', 'panend']);
        expect(new Set(panCaptured).size).toBe(panCaptured.length);
        expect(panCaptured[0].phase).toBe('start');
        expect(panCaptured[1].phase).toBe('start');
        expect(panCaptured[0].direction).toBe('right');
        expect(panCaptured[0].speed).toBeGreaterThan(0);
        expect(panCaptured[0].speed).toBeCloseTo(Math.hypot(panCaptured[0].velocityX, panCaptured[0].velocityY), 6);
        expect(panCaptured[panCaptured.length - 1].phase).toBe('end');

        // Gesture lifecycle phase stays accurate even when underlying DOM pointer phase differs:
        // - 2nd pointer down cancels 1-finger Pan -> 'cancel' (not 'start')
        // - staggered liftoff on pointers: 0 Pan continues moving -> 'move' (not 'end')
        const cancelMgr = track(new Manager(el, { recognizers: [new Pan({ threshold: 5, pointers: 1 })] }));
        const cancelPhases: string[] = [];
        cancelMgr.on('pan', (ev) => cancelPhases.push(`${ev.type}:${ev.phase}`));
        cancelMgr.on('pancancel', (ev) => cancelPhases.push(`${ev.type}:${ev.phase}`));
        const fp1 = { pointerId: 1, clientX: 10, clientY: 50 };
        const fp1m = { pointerId: 1, clientX: 30, clientY: 50 };
        const fp2 = { pointerId: 2, clientX: 80, clientY: 50 };
        feedInput(cancelMgr, 'start', [fp1], [fp1], { target: el, timeStamp: 1100 });
        feedInput(cancelMgr, 'move', [fp1m], [fp1m], { target: el, timeStamp: 1110 });
        feedInput(cancelMgr, 'start', [fp1m, fp2], [fp2], { target: el, timeStamp: 1120 });
        expect(cancelPhases).toEqual(['pan:start', 'pan:cancel', 'pancancel:cancel']);

        const anyPanMgr = track(new Manager(el, { recognizers: [new Pan({ threshold: 5, pointers: 0 })] }));
        const anyPhases: string[] = [];
        anyPanMgr.on('pan', (ev) => anyPhases.push(ev.phase));
        const ap1 = { pointerId: 1, clientX: 10, clientY: 50 };
        const ap2 = { pointerId: 2, clientX: 50, clientY: 50 };
        const ap1m = { pointerId: 1, clientX: 40, clientY: 50 };
        const ap2m = { pointerId: 2, clientX: 80, clientY: 50 };
        feedInput(anyPanMgr, 'start', [ap1, ap2], [ap1, ap2], { target: el, timeStamp: 1200 });
        feedInput(anyPanMgr, 'move', [ap1m, ap2m], [ap1m, ap2m], { target: el, timeStamp: 1210 });
        feedInput(anyPanMgr, 'end', [ap1m, ap2m], [ap2m], { target: el, timeStamp: 1220 });
        feedInput(anyPanMgr, 'end', [ap1m], [ap1m], { target: el, timeStamp: 1230 });
        expect(anyPhases).toEqual(['start', 'move', 'move', 'end']);

        for (const ev of panCaptured) {
            expect(Object.getPrototypeOf(ev)).toBe(Object.prototype);
            expect(new Set(Object.keys(ev))).toEqual(baseKeySet);
            for (const key of removedKeys) {
                expect(key in ev).toBe(false);
            }
            expect('tapCount' in ev).toBe(false);
            expect('scale' in ev).toBe(false);
            expect('rotation' in ev).toBe(false);
        }

        // 2. Tap: includes tapCount, excludes scale and rotation; re-emitting under another type preserves tapCount
        const tapMgr = track(new Manager(el, { recognizers: [new Tap()] }));
        let tapEv: RecognizerEvent | null = null;
        tapMgr.on('tap', (ev) => {
            expect(ev.tapCount).toBe(1);
            tapEv = ev;
        });
        feedPoint(tapMgr, 'start', 20, 20, { target: el, timeStamp: 2000 });
        feedPoint(tapMgr, 'end', 20, 20, { target: el, timeStamp: 2020 });
        expect(tapEv).not.toBeNull();
        expect(tapEv!.phase).toBe('end');
        expect(tapEv!.direction).toBe('none');
        expect(new Set(Object.keys(tapEv!))).toEqual(new Set([...baseKeys, 'tapCount']));

        let reemittedTap: RecognizerEvent | null = null;
        tapMgr.on('customtap', (ev) => {
            reemittedTap = ev;
        });
        tapMgr.emit('customtap', tapEv!);
        expect(reemittedTap).not.toBeNull();
        expect(reemittedTap).not.toBe(tapEv);
        expect(reemittedTap!.type).toBe('customtap');
        expect((reemittedTap! as RecognizerEvent & { tapCount?: number }).tapCount).toBe(1);
        expect(new Set(Object.keys(reemittedTap!))).toEqual(new Set([...baseKeys, 'tapCount']));

        // 3. Pinch: includes scale, excludes rotation and tapCount
        const pinchMgr = track(new Manager(el, { recognizers: [new Pinch({ threshold: 0 })] }));
        const pinchEvents: Array<{ type: string; scale: number; keys: Set<string> }> = [];
        for (const name of ['pinchstart', 'pinch', 'pinchend'] as const) {
            pinchMgr.on(name, (ev) => {
                pinchEvents.push({ type: ev.type, scale: ev.scale, keys: new Set(Object.keys(ev)) });
            });
        }
        feedInput(pinchMgr, 'start', [
            { pointerId: 1, clientX: 50, clientY: 100 },
            { pointerId: 2, clientX: 150, clientY: 100 },
        ], undefined, { target: el, timeStamp: 3000 });
        feedInput(pinchMgr, 'move', [
            { pointerId: 1, clientX: 50, clientY: 100 },
            { pointerId: 2, clientX: 250, clientY: 100 },
        ], [{ pointerId: 2, clientX: 250, clientY: 100 }], { target: el, timeStamp: 3020 });
        feedInput(pinchMgr, 'end', [
            { pointerId: 1, clientX: 50, clientY: 100 },
            { pointerId: 2, clientX: 250, clientY: 100 },
        ], undefined, { target: el, timeStamp: 3040 });

        expect(pinchEvents.map((e) => e.type)).toEqual(['pinchstart', 'pinch', 'pinch', 'pinchend']);
        for (const pe of pinchEvents) {
            expect(pe.scale).toBeCloseTo(2, 5);
            expect(pe.keys).toEqual(new Set([...baseKeys, 'scale']));
        }

        // 4. Rotate: includes rotation, excludes scale and tapCount
        const rotMgr = track(new Manager(el, { recognizers: [new Rotate({ threshold: 0 })] }));
        const rotEvents: Array<{ type: string; rotation: number; keys: Set<string> }> = [];
        for (const name of ['rotatestart', 'rotate', 'rotatecancel'] as const) {
            rotMgr.on(name, (ev) => {
                rotEvents.push({ type: ev.type, rotation: ev.rotation, keys: new Set(Object.keys(ev)) });
            });
        }
        feedInput(rotMgr, 'start', [
            { pointerId: 1, clientX: 100, clientY: 100 },
            { pointerId: 2, clientX: 200, clientY: 100 },
        ], undefined, { target: el, timeStamp: 4000 });
        feedInput(rotMgr, 'move', [
            { pointerId: 1, clientX: 100, clientY: 100 },
            { pointerId: 2, clientX: 100, clientY: 200 },
        ], undefined, { target: el, timeStamp: 4020 });
        feedInput(rotMgr, 'cancel', [
            { pointerId: 1, clientX: 100, clientY: 100 },
            { pointerId: 2, clientX: 100, clientY: 200 },
        ], undefined, { target: el, timeStamp: 4040 });

        expect(rotEvents.map((e) => e.type)).toEqual(['rotatestart', 'rotate', 'rotate', 'rotatecancel']);
        for (const re of rotEvents) {
            expect(Math.round(re.rotation)).toBe(90);
            expect(re.keys).toEqual(new Set([...baseKeys, 'rotation']));
        }

        // 5. Press: clean base keys only
        const pressMgr = track(new Manager(el, { recognizers: [new Press({ time: 0 })] }));
        let pressEv: RecognizerEvent | null = null;
        pressMgr.on('press', (ev) => {
            pressEv = ev;
        });
        feedPoint(pressMgr, 'start', 30, 30, { target: el, timeStamp: 5000 });
        expect(pressEv).not.toBeNull();
        expect(pressEv!.phase).toBe('start');
        expect(new Set(Object.keys(pressEv!))).toEqual(baseKeySet);
    });

    it('Manager.on supports { once: true } with clean off() and destroy() teardown', () => {
        const mgr = track(new Manager(el, { recognizers: [] }));
        const data = makeEventData(el);
        const tapData = { ...data, tapCount: 1 };

        // 1. once: true fires exactly once per bound event name
        const onceSeen: string[] = [];
        const onceFn = (ev: RecognizerEvent) => {
            onceSeen.push(ev.type);
        };
        mgr.on('tap', onceFn, { once: true });
        mgr.on('press', onceFn, { once: true });
        mgr.emit('tap', tapData);
        mgr.emit('tap', tapData);
        mgr.emit('press', data);
        mgr.emit('press', data);
        expect(onceSeen).toEqual(['tap', 'press']);

        // 2. off(event, handler) removes a { once: true } listener before it fires
        let cancelledOnce = 0;
        const cancelFn = () => {
            cancelledOnce++;
        };
        mgr.on('tap', cancelFn, { once: true });
        mgr.off('tap', cancelFn);
        mgr.emit('tap', tapData);
        expect(cancelledOnce).toBe(0);

        // 3. Re-registering an existing listener with a different `once` flag updates it cleanly
        const order: string[] = [];
        const fnA = () => order.push('A');
        const fnB = () => order.push('B');
        mgr.on('tap', fnA, { once: true });
        mgr.on('tap', fnB);
        // Upgrade fnA from once: true -> once: false while preserving order (A before B)
        mgr.on('tap', fnA);
        mgr.emit('tap', tapData);
        mgr.emit('tap', tapData);
        expect(order).toEqual(['A', 'B', 'A', 'B']);

        // Downgrade fnA from once: false -> once: true
        order.length = 0;
        mgr.on('tap', fnA, { once: true });
        mgr.emit('tap', tapData);
        mgr.emit('tap', tapData);
        expect(order).toEqual(['A', 'B', 'B']);

        // 4. Re-entrant off(), on(), nested emit() with once, and 3->2->1 listener transitions
        const reentrant: string[] = [];
        const fnC = () => reentrant.push('C');
        const fn2 = () => reentrant.push('2');
        const fn1 = () => {
            reentrant.push('1');
            mgr.off('retest', fn2);
            mgr.on('retest', fnC);
        };
        mgr.on('retest', fn1);
        mgr.on('retest', fn2);
        mgr.emit('retest', data);
        // fn2 was removed mid-emit and fnC was added mid-emit (snapshot semantics)
        expect(reentrant).toEqual(['1']);
        // Next emit fires fn1 and fnC
        reentrant.length = 0;
        mgr.emit('retest', data);
        expect(reentrant).toEqual(['1', 'C']);

        // Nested re-entrant emit must not double-fire a { once: true } listener
        const nested: string[] = [];
        let recursed = false;
        const n1 = () => {
            nested.push('n1');
            if (!recursed) {
                recursed = true;
                mgr.emit('nested', data);
            }
        };
        const n2 = () => nested.push('n2');
        mgr.on('nested', n1);
        mgr.on('nested', n2, { once: true });
        mgr.emit('nested', data);
        expect(nested).toEqual(['n1', 'n1', 'n2']);
    });
});
