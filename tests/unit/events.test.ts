import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DIRECTION_ALL, INPUT_CANCEL, INPUT_END, INPUT_MOVE, INPUT_START } from '../../src/constants.ts';
import { RecognizerEvent } from '../../src/event.ts';
import type { GestureDomEvent } from '../../src/event.ts';
import { Hammer } from '../../src/hammer.ts';
import { Manager } from '../../src/manager.ts';
import type { PointerFrame } from '../../src/pointer.ts';
import { PanRecognizer } from '../../src/recognizers/pan.ts';
import { PinchRecognizer } from '../../src/recognizers/pinch.ts';
import { PressRecognizer } from '../../src/recognizers/press.ts';
import { RotateRecognizer } from '../../src/recognizers/rotate.ts';
import { SwipeRecognizer } from '../../src/recognizers/swipe.ts';
import { TapRecognizer } from '../../src/recognizers/tap.ts';
import {
    cleanupHitAreas,
    createHitArea,
    createInputData,
    createSrcEvent,
    feedInput,
    feedPoint,
} from '../helpers/dom.ts';

function makeEventData(target: EventTarget = document.body, onPrevent?: () => void): PointerFrame {
    return createInputData({
        target,
        srcEvent: createSrcEvent({
            preventDefault: onPrevent ?? (() => {}),
            target,
        }),
    });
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

    it('on, off, emit, destroy lifecycle, duplicate/unregistered guards, empty buckets, and RecognizerEvent prototype preventDefault', () => {
        const ee = track(new Manager(el));
        let calls: string[] = [];
        let prevented = 0;
        const seenEvents: RecognizerEvent[] = [];
        const inputData = makeEventData(document.body, () => {
            prevented++;
        });

        const onEvent1 = () => {
            calls.push('event1');
        };
        const onEvent2 = (ev: RecognizerEvent) => {
            calls.push('event2');
            seenEvents.push(ev);
            expect(ev).toBeInstanceOf(RecognizerEvent);
            expect(ev.preventDefault).toBe(RecognizerEvent.prototype.preventDefault);
            ev.preventDefault();
            expect(ev.target).toBe(document.body);
        };
        const onEvent3 = () => {
            calls.push('event3');
        };

        ee.on('testEvent1', onEvent1);
        ee.on('testEvent1', onEvent1);
        ee.on('testEvent1 testEvent1 testEvent3', onEvent1);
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
        expect(seenEvents[0].preventDefault).toBe(seenEvents[1].preventDefault);
        expect(prevented).toBe(2);

        calls = [];
        ee.off('testEvent2');
        ee.off('testEvent3', onEvent3);
        ee.off('testEvent3', onEvent1);
        expect(ee.handlers.has('testEvent3')).toBe(false);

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

    it('on, off, and emit guard missing arguments, preserve chaining, and handle Object.prototype event names', () => {
        const hm = track(new Hammer(el, { inputTarget: document.body }));
        let called = 0;
        const handler = () => {
            called++;
        };

        expect(hm.on(undefined as unknown as string, handler)).toBe(hm);
        expect(hm.on('tap', undefined as unknown as () => void)).toBe(hm);
        expect(hm.off(undefined as unknown as string)).toBe(hm);
        expect(hm.handlers.has('tap')).toBe(false);

        hm.off(undefined as unknown as string)
            .on('tap', undefined as unknown as () => void)
            .on('tap', handler);
        expect(hm.off('swipeleft', handler)).toBe(hm);

        const data = makeEventData(hm.element!);
        hm.emit('tap', data);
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
            expect(g).toBeInstanceOf(RecognizerEvent);
            expect(g.target).toBe(el);
            expect(typeof g.preventDefault).toBe('function');
            g.preventDefault();
        };
        const onDomCustom = (ev: Event) => {
            seenTypes.push((ev as GestureDomEvent).gesture.type);
        };

        el.addEventListener('tap', onDomTap, false);
        el.addEventListener('custom', onDomCustom, false);
        try {
            const payload = createInputData({ target: el, srcEvent: srcEv });
            manager.emit('tap', payload);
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
            recognizers: [[TapRecognizer]],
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
        feedPoint(shadowMgr, INPUT_START, 20, 20, shadowExtra);
        feedPoint(shadowMgr, INPUT_END, 20, 20, shadowExtra);

        expect(hostEvents).toHaveLength(1);
        expect(outerEvents).toHaveLength(1);
        expect(outerEvents[0].composed).toBe(true);
        expect(outerEvents[0].target).toBe(shadowLeaf);
    });

    it('domEvents: true falls back to manager.element and uses target realm Event', () => {
        const manager = track(new Manager(el, { domEvents: true, recognizers: [] }));
        let received: Event | null = null;
        const onEvent = (ev: Event) => {
            received = ev;
        };

        el.addEventListener('notarget', onEvent, false);
        try {
            manager.emit('notarget', { srcEvent: createSrcEvent() } as unknown as RecognizerEvent);
            expect((received as Event | null)?.type).toBe('notarget');
        } finally {
            el.removeEventListener('notarget', onEvent, false);
        }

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
        ];
        const baseKeys = [
            'type',
            'target',
            'srcEvent',
            'phase',
            'timeStamp',
            'deltaTime',
            'pointerType',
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
            'offsetDirection',
        ];
        const baseKeySet = new Set(baseKeys);

        // 1. Pan: distinct objects per emit in the same frame (no ev.type clobbering) + clean base keys
        const panMgr = track(new Manager(el, {
            recognizers: [
                [PanRecognizer, { direction: DIRECTION_ALL, threshold: 5 }],
                [SwipeRecognizer, { direction: DIRECTION_ALL, threshold: 10, velocity: 0.3 }, ['pan']],
            ],
        }));
        const panCaptured: RecognizerEvent[] = [];
        panMgr.on('panstart pan panright panend', (ev) => panCaptured.push(ev));

        feedPoint(panMgr, INPUT_START, 10, 50, { target: el, timeStamp: 1000 });
        feedPoint(panMgr, INPUT_MOVE, 40, 50, { target: el, timeStamp: 1016 });
        feedPoint(panMgr, INPUT_END, 80, 50, { target: el, timeStamp: 1032 });

        expect(panCaptured.map((ev) => ev.type)).toEqual(['panstart', 'pan', 'panright', 'pan', 'panright', 'panend']);
        expect(new Set(panCaptured).size).toBe(panCaptured.length);
        expect(panCaptured[0].phase).toBe('move');
        expect(panCaptured[0].direction).toBe('right');
        expect(panCaptured[0].offsetDirection).toBe('right');
        expect(panCaptured[0].speed).toBeGreaterThan(0);
        expect(panCaptured[0].speed).toBeCloseTo(Math.hypot(panCaptured[0].velocityX, panCaptured[0].velocityY), 6);
        expect(panCaptured[panCaptured.length - 1].phase).toBe('end');

        for (const ev of panCaptured) {
            expect(ev).toBeInstanceOf(RecognizerEvent);
            expect(new Set(Object.keys(ev))).toEqual(baseKeySet);
            for (const key of removedKeys) {
                expect(key in ev).toBe(false);
            }
            expect('tapCount' in ev).toBe(false);
            expect('scale' in ev).toBe(false);
            expect('rotation' in ev).toBe(false);
        }

        // 2. Tap: includes tapCount, excludes scale and rotation
        const tapMgr = track(new Manager(el, { recognizers: [[TapRecognizer]] }));
        let tapEv: RecognizerEvent | null = null;
        tapMgr.on('tap', (ev) => {
            expect(ev.tapCount).toBe(1);
            tapEv = ev;
        });
        feedPoint(tapMgr, INPUT_START, 20, 20, { target: el, timeStamp: 2000 });
        feedPoint(tapMgr, INPUT_END, 20, 20, { target: el, timeStamp: 2020 });
        expect(tapEv).not.toBeNull();
        expect(tapEv!.phase).toBe('end');
        expect(tapEv!.direction).toBe('none');
        expect(tapEv!.offsetDirection).toBe('none');
        expect(new Set(Object.keys(tapEv!))).toEqual(new Set([...baseKeys, 'tapCount']));

        // 3. Pinch: includes scale, excludes rotation and tapCount
        const pinchMgr = track(new Manager(el, { recognizers: [[PinchRecognizer, { threshold: 0 }]] }));
        const pinchEvents: Array<{ type: string; scale: number; keys: Set<string> }> = [];
        pinchMgr.on('pinchstart pinch pinchout pinchend', (ev) => {
            const p = ev as RecognizerEvent & { scale: number };
            pinchEvents.push({ type: p.type, scale: p.scale, keys: new Set(Object.keys(p)) });
        });
        feedInput(pinchMgr, INPUT_START, [
            { pointerId: 1, clientX: 50, clientY: 100 },
            { pointerId: 2, clientX: 150, clientY: 100 },
        ], undefined, { target: el, timeStamp: 3000 });
        feedInput(pinchMgr, INPUT_MOVE, [
            { pointerId: 1, clientX: 0, clientY: 100 },
            { pointerId: 2, clientX: 200, clientY: 100 },
        ], undefined, { target: el, timeStamp: 3020 });
        feedInput(pinchMgr, INPUT_END, [
            { pointerId: 1, clientX: 0, clientY: 100 },
            { pointerId: 2, clientX: 200, clientY: 100 },
        ], undefined, { target: el, timeStamp: 3040 });

        expect(pinchEvents.map((e) => e.type)).toEqual(['pinchstart', 'pinch', 'pinchout', 'pinch', 'pinchout', 'pinchend']);
        for (const pe of pinchEvents) {
            expect(pe.scale).toBeCloseTo(2, 5);
            expect(pe.keys).toEqual(new Set([...baseKeys, 'scale']));
        }

        // 4. Rotate: includes rotation, excludes scale and tapCount
        const rotMgr = track(new Manager(el, { recognizers: [[RotateRecognizer, { threshold: 0 }]] }));
        const rotEvents: Array<{ type: string; rotation: number; keys: Set<string> }> = [];
        rotMgr.on('rotatestart rotate rotatecancel', (ev) => {
            const r = ev as RecognizerEvent & { rotation: number };
            rotEvents.push({ type: r.type, rotation: r.rotation, keys: new Set(Object.keys(r)) });
        });
        feedInput(rotMgr, INPUT_START, [
            { pointerId: 1, clientX: 100, clientY: 100 },
            { pointerId: 2, clientX: 200, clientY: 100 },
        ], undefined, { target: el, timeStamp: 4000 });
        feedInput(rotMgr, INPUT_MOVE, [
            { pointerId: 1, clientX: 100, clientY: 100 },
            { pointerId: 2, clientX: 100, clientY: 200 },
        ], undefined, { target: el, timeStamp: 4020 });
        feedInput(rotMgr, INPUT_CANCEL, [
            { pointerId: 1, clientX: 100, clientY: 100 },
            { pointerId: 2, clientX: 100, clientY: 200 },
        ], undefined, { target: el, timeStamp: 4040 });

        expect(rotEvents.map((e) => e.type)).toEqual(['rotatestart', 'rotate', 'rotate', 'rotatecancel']);
        for (const re of rotEvents) {
            expect(Math.round(re.rotation)).toBe(90);
            expect(re.keys).toEqual(new Set([...baseKeys, 'rotation']));
        }

        // 5. Press: clean base keys only
        const pressMgr = track(new Manager(el, { recognizers: [[PressRecognizer, { time: 0 }]] }));
        let pressEv: RecognizerEvent | null = null;
        pressMgr.on('press', (ev) => {
            pressEv = ev;
        });
        feedPoint(pressMgr, INPUT_START, 30, 30, { target: el, timeStamp: 5000 });
        expect(pressEv).not.toBeNull();
        expect(pressEv!.phase).toBe('start');
        expect(new Set(Object.keys(pressEv!))).toEqual(baseKeySet);
    });

    it('Manager.on supports { once: true } with clean off() and destroy() teardown', () => {
        const mgr = track(new Manager(el, { recognizers: [] }));
        const data = makeEventData(el);

        // 1. once: true fires exactly once per bound event name
        const onceSeen: string[] = [];
        const onceFn = (ev: RecognizerEvent) => {
            onceSeen.push(ev.type);
        };
        mgr.on('tap press', onceFn, { once: true });
        mgr.emit('tap', data);
        mgr.emit('tap', data);
        mgr.emit('press', data);
        mgr.emit('press', data);
        expect(onceSeen).toEqual(['tap', 'press']);
        expect(mgr.handlers.size).toBe(0);

        // 2. off(event, handler) removes a { once: true } listener before it fires
        let cancelledOnce = 0;
        const cancelFn = () => {
            cancelledOnce++;
        };
        mgr.on('tap', cancelFn, { once: true });
        mgr.off('tap', cancelFn);
        mgr.emit('tap', data);
        expect(cancelledOnce).toBe(0);

        // 3. Re-registering an existing listener with a different `once` flag updates it cleanly
        const order: string[] = [];
        const fnA = () => order.push('A');
        const fnB = () => order.push('B');
        mgr.on('tap', fnA, { once: true });
        mgr.on('tap', fnB);
        // Upgrade fnA from once: true -> once: false while preserving order (A before B)
        mgr.on('tap', fnA);
        mgr.emit('tap', data);
        mgr.emit('tap', data);
        expect(order).toEqual(['A', 'B', 'A', 'B']);

        // Downgrade fnA from once: false -> once: true
        order.length = 0;
        mgr.on('tap', fnA, { once: true });
        mgr.emit('tap', data);
        mgr.emit('tap', data);
        expect(order).toEqual(['A', 'B', 'B']);
    });
});
