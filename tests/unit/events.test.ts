import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { INPUT_END, INPUT_START } from '../../src/constants.ts';
import { Hammer } from '../../src/hammer.ts';
import { Manager } from '../../src/manager.ts';
import { TapRecognizer } from '../../src/recognizers/tap.ts';
import type { HammerInput } from '../../src/types.ts';
import { cleanupHitAreas, createHitArea, createSrcEvent, feedPoint } from '../helpers/dom.ts';

interface GestureDomEvent extends Event {
    gesture?: HammerInput;
}

function makeEventData(target: EventTarget = document.body, onPrevent?: () => void): HammerInput {
    return {
        target,
        srcEvent: {
            preventDefault: onPrevent ?? (() => {}),
            target,
        },
    } as unknown as HammerInput;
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

    it('on, off, emit, destroy lifecycle, duplicate/unregistered guards, empty buckets, and preventDefault reuse', () => {
        const ee = track(new Manager(el));
        let calls: string[] = [];
        let prevented = 0;
        const inputData = makeEventData(document.body, () => {
            prevented++;
        });

        const onEvent1 = () => {
            calls.push('event1');
        };
        const onEvent2 = (ev: HammerInput) => {
            calls.push('event2');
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

        const seenPreventDefault = inputData.preventDefault;
        ee.emit('testEvent2', inputData);
        expect(inputData.preventDefault).toBe(seenPreventDefault);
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
            const g = (ev as GestureDomEvent).gesture!;
            seenTypes.push(g.type);
            expect(g.target).toBe(el);
            expect(typeof g.preventDefault).toBe('function');
            g.preventDefault();
        };
        const onDomCustom = (ev: Event) => {
            seenTypes.push((ev as GestureDomEvent).gesture!.type);
        };

        el.addEventListener('tap', onDomTap, false);
        el.addEventListener('custom', onDomCustom, false);
        try {
            const payload = { target: el, srcEvent: srcEv } as unknown as HammerInput;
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
            manager.emit('notarget', { srcEvent: createSrcEvent() } as unknown as HammerInput);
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
            iframeMgr.emit('iframetap', { target: iframeDiv, srcEvent: createSrcEvent() } as unknown as HammerInput);
            expect(iframeEvent).toBeInstanceOf(iframeWin.Event);
        } finally {
            iframe.remove();
        }
    });
});
