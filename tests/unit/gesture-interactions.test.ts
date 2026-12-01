import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Hammer } from '../../src/hammer.ts';
import { Manager } from '../../src/manager.ts';
import { Pan } from '../../src/recognizers/pan.ts';
import { Pinch } from '../../src/recognizers/pinch.ts';
import { Press } from '../../src/recognizers/press.ts';
import { Rotate } from '../../src/recognizers/rotate.ts';
import { Tap } from '../../src/recognizers/tap.ts';
import type { PointerType } from '../../src/pointer_tracker.ts';
import {
    cleanupHitAreas,
    createHitArea,
    createPointerEvent,
    dispatchMultiPointerEvent,
    dispatchPointerEvent,
    dispatchTap,
    feedPoint,
    onEvents,
    recordEvents,
} from '../helpers/dom.ts';

function dispatchPtr(target: EventTarget, type: string, id: number, pointerType: PointerType, x: number, y: number): void {
    target.dispatchEvent(createPointerEvent(type, x, y, id, { pointerType, isPrimary: true }));
}

function unique(list: string[]): string[] {
    return Array.from(new Set(list));
}

describe('Gesture Interactions', () => {
    let el: HTMLDivElement;
    let managers: Manager[];

    function track(mgr: Manager): Manager {
        managers.push(mgr);
        return mgr;
    }

    function pt(id: number, x: number, y: number, target?: EventTarget) {
        return { identifier: id, clientX: x, clientY: y, target: target ?? el };
    }

    beforeEach(() => {
        el = createHitArea();
        managers = [];
    });

    afterEach(() => {
        vi.useRealTimers();
        while (managers.length) {
            managers.pop()!.destroy();
        }
        cleanupHitAreas();
    });

    it('slow drag, fast flick, mid-drag reverse, and drag-then-pause on default Hammer preset', () => {
        const hammer = track(new Hammer(el));
        const events: string[] = [];
        onEvents(hammer, 'tap press panstart pan panend swipe', (ev) => {
            if (ev.type === 'pan' && ev.direction === 'none') {
                return;
            }
            const label = (ev.type === 'pan' || ev.type === 'swipe') ? `${ev.type}:${ev.direction}` : ev.type;
            if (!events.includes(label)) {
                events.push(label);
            }
        });

        const feed = (phase: 'start' | 'move' | 'end' | 'cancel', x: number, t: number) => {
            feedPoint(hammer, phase, x, 50, { target: el, timeStamp: t });
        };

        // 1. Slow drag
        feed('start', 20, 1000);
        feed('move', 35, 1150);
        feed('move', 50, 1300);
        feed('move', 65, 1450);
        feed('move', 80, 1600);
        feed('end', 80, 1610);
        expect(new Set(events)).toEqual(new Set(['panend', 'pan:right', 'panstart']));

        // 2. Fast flick
        events.length = 0;
        feed('start', 20, 2000);
        feed('move', 120, 2020);
        feed('move', 220, 2040);
        feed('end', 220, 2050);
        expect(new Set(events)).toEqual(new Set(['panend', 'pan:right', 'panstart', 'swipe:right']));
        expect(events.indexOf('panend')).toBeLessThan(events.indexOf('swipe:right'));

        // 3. Mid-drag reverse
        events.length = 0;
        feed('start', 20, 3000);
        feed('move', 60, 3016);
        feed('move', 120, 3032);
        feed('move', 100, 3052);
        feed('move', 75, 3072);
        feed('move', 50, 3092);
        feed('move', 40, 3112);
        feed('end', 40, 3120);
        expect(new Set(events)).toEqual(new Set(['panend', 'pan:left', 'pan:right', 'panstart']));

        // 4. Drag then pause before lift
        events.length = 0;
        feed('start', 20, 4000);
        feed('move', 70, 4016);
        feed('move', 130, 4032);
        feed('end', 130, 4120);
        expect(new Set(events)).toEqual(new Set(['panend', 'pan:right', 'panstart']));
    });

    it('simultaneous pan, pinch, and rotate in a single 2-finger map/photo viewer gesture', () => {
        const hammer = track(new Manager(el, { touchAction: 'none' }));
        const pan = new Pan({ pointers: 0, threshold: 5 });
        hammer.add(pan);
        const pinch = new Pinch({ enable: true, threshold: 0.1 });
        hammer.add(pinch);
        const rotate = new Rotate({ enable: true, threshold: 5 });
        hammer.add(rotate);

        pan.recognizeWith(pinch, rotate);
        pinch.recognizeWith(rotate);

        const seen: Record<string, boolean> = {};
        let maxScale = 0;
        onEvents(hammer, 'panstart panmove panend pinchstart pinchmove pinchend rotatestart rotatemove rotateend', (ev) => {
            seen[ev.type] = true;
        });
        hammer.on('pinch', (ev) => {
            maxScale = Math.max(maxScale, ev.scale);
        });

        dispatchMultiPointerEvent(el, 'start', [pt(1, 40, 100), pt(2, 80, 100)]);
        dispatchMultiPointerEvent(el, 'move', [pt(1, 70, 70), pt(2, 130, 130)]);
        const finalTouches = [pt(1, 80, 60), pt(2, 160, 140)];
        dispatchMultiPointerEvent(el, 'move', finalTouches);
        dispatchMultiPointerEvent(el, 'end', [], finalTouches);

        expect(seen.panstart && seen.panend).toBe(true);
        expect(seen.pinchstart && seen.pinchmove && seen.pinchend && maxScale > 1).toBe(true);
        expect(seen.rotatestart && seen.rotatemove && seen.rotateend).toBe(true);
        expect(pan.state).toBe('ended');
    });

    it('2-finger pinch hands off to 1-finger pan when second finger lifts mid-gesture', () => {
        const hammer = track(new Hammer(el));
        hammer.get('pinch')?.set({ enable: true, threshold: 0.1 });

        const events: string[] = [];
        onEvents(hammer, 'pinchstart pinch pinchend panstart panend', (ev) => {
            if (events[events.length - 1] !== ev.type) {
                events.push(ev.type);
            }
        });

        const f1 = pt(1, 50, 50);
        const f2Start = pt(2, 90, 50);
        const f2Spread = pt(2, 150, 50);
        dispatchMultiPointerEvent(el, 'start', [f1, f2Start]);
        dispatchMultiPointerEvent(el, 'move', [f1, f2Spread]);
        dispatchMultiPointerEvent(el, 'end', [f1], [f2Spread]);

        const f1Drag1 = pt(1, 80, 50);
        const f1Drag2 = pt(1, 120, 50);
        dispatchMultiPointerEvent(el, 'move', [f1Drag1]);
        dispatchMultiPointerEvent(el, 'move', [f1Drag2]);
        dispatchMultiPointerEvent(el, 'end', [], [f1Drag2]);

        expect(events).toEqual(['pinchstart', 'pinch', 'pinchend', 'panstart', 'panend']);
        expect(hammer.get('pan')?.state).toBe('ended');
    });

    it('long press followed by drag (press-and-drag reorder pattern) emits press then pan without pressup', () => {
        vi.useFakeTimers();

        const hammer = track(new Manager(el, {
            recognizers: [
                new Press({ time: 30, threshold: 9 }),
                new Pan({ threshold: 5 }),
            ],
        }));
        const events = recordEvents(hammer, 'press pressup panstart panend');

        dispatchPointerEvent(el, 'start', 30, 30);
        vi.advanceTimersByTime(55);
        dispatchPointerEvent(el, 'move', 50, 30);
        dispatchPointerEvent(el, 'move', 90, 30);
        dispatchPointerEvent(el, 'end', 90, 30);
        expect(events).toEqual(['press', 'panstart', 'panend']);
    });

    it('nested orthogonal containers isolate horizontal pan from vertical pan', () => {
        const outer = createHitArea();
        const inner = createHitArea(outer);
        const outerMgr = track(new Manager(outer, {
            recognizers: [new Pan({ direction: 'vertical', threshold: 10 })],
        }));
        const innerMgr = track(new Manager(inner, {
            recognizers: [new Pan({ direction: 'horizontal', threshold: 10 })],
        }));

        const outerEvents: string[] = [];
        onEvents(outerMgr, 'panstart panend', (ev) => {
            outerEvents.push(ev.type === 'panstart' ? `${ev.type}:${ev.direction}` : ev.type);
        });
        const innerEvents: string[] = [];
        onEvents(innerMgr, 'panstart panend', (ev) => {
            innerEvents.push(ev.type === 'panstart' ? `${ev.type}:${ev.direction}` : ev.type);
        });

        dispatchPointerEvent(inner, 'start', 20, 20);
        dispatchPointerEvent(inner, 'move', 60, 22);
        dispatchPointerEvent(inner, 'end', 60, 22);
        expect(unique(innerEvents)).toEqual(['panstart:right', 'panend']);
        expect(outerEvents).toEqual([]);

        innerEvents.length = 0;
        outerEvents.length = 0;
        dispatchPointerEvent(inner, 'start', 20, 20);
        dispatchPointerEvent(inner, 'move', 22, 65);
        dispatchPointerEvent(inner, 'end', 22, 65);
        expect(innerEvents).toEqual([]);
        expect(unique(outerEvents)).toEqual(['panstart:down', 'panend']);
    });

    it('Pointer Events input end-to-end handles mouse tap and mouse pan', () => {
        const hammer = track(new Manager(el, {
            recognizers: [
                new Pan({ threshold: 5 }),
                new Tap(),
            ],
        }));
        const log: string[] = [];
        onEvents(hammer, 'tap panstart panend', (ev) => {
            log.push(`${ev.type}:${ev.pointers[0]?.pointerType ?? ''}`);
        });

        dispatchPtr(el, 'pointerdown', 1, 'mouse', 20, 20);
        dispatchPtr(window, 'pointerup', 1, 'mouse', 20, 20);
        expect(log).toEqual(['tap:mouse']);

        log.length = 0;
        dispatchPtr(el, 'pointerdown', 1, 'mouse', 20, 20);
        dispatchPtr(window, 'pointermove', 1, 'mouse', 50, 20);
        dispatchPtr(window, 'pointerup', 1, 'mouse', 50, 20);
        expect(log).toEqual(['panstart:mouse', 'panend:mouse']);
    });

    it('sequential diverse gestures (tap -> pan -> pinch -> tap) and 2-finger tap coexist cleanly', () => {
        const hammer = track(new Hammer(el));
        hammer.get('pinch')?.set({ enable: true, threshold: 0.1 });
        hammer.add(new Tap({ event: 'twofingertap', pointers: 2 }));

        const log = recordEvents(hammer, 'tap twofingertap panstart panend pinchstart pinchend');

        dispatchTap(el, 30, 30);
        expect(log).toEqual(['tap']);

        log.length = 0;
        dispatchPointerEvent(el, 'start', 30, 30);
        dispatchPointerEvent(el, 'move', 80, 30);
        dispatchPointerEvent(el, 'end', 80, 30);
        expect(log).toEqual(['panstart', 'panend']);

        log.length = 0;
        const f1 = pt(1, 50, 50);
        const f2a = pt(2, 70, 50);
        const f2b = pt(2, 130, 50);
        dispatchMultiPointerEvent(el, 'start', [f1, f2a]);
        dispatchMultiPointerEvent(el, 'move', [f1, f2b]);
        dispatchMultiPointerEvent(el, 'end', [], [f1, f2b]);
        expect(log).toEqual(['pinchstart', 'pinchend']);

        log.length = 0;
        const t1 = pt(1, 40, 50);
        const t2 = pt(2, 90, 50);
        dispatchMultiPointerEvent(el, 'start', [t1, t2]);
        dispatchMultiPointerEvent(el, 'end', [], [t1, t2]);
        expect(log).toEqual(['twofingertap']);

        log.length = 0;
        dispatchTap(el, 30, 30);
        expect(log).toEqual(['tap']);
        expect(hammer.get('tap')?.state).toBe('recognized');
    });

    it('dual-thumb simultaneous gestures on independent sibling elements do not interfere', () => {
        const leftPad = createHitArea();
        const rightPad = createHitArea();
        const leftMgr = track(new Manager(leftPad, { recognizers: [new Pan({ threshold: 5 })] }));
        const rightMgr = track(new Manager(rightPad, { recognizers: [new Pan({ threshold: 5 })] }));

        const leftEvents = recordEvents(leftMgr, 'panstart panend');
        const rightEvents = recordEvents(rightMgr, 'panstart panend');

        const f1Start = pt(1, 20, 20, leftPad);
        const f1Move = pt(1, 60, 20, leftPad);
        const f2Start = pt(2, 200, 20, rightPad);
        const f2Move = pt(2, 250, 20, rightPad);

        dispatchMultiPointerEvent(leftPad, 'start', [f1Start], [f1Start]);
        dispatchMultiPointerEvent(rightPad, 'start', [f1Start, f2Start], [f2Start]);
        dispatchMultiPointerEvent(leftPad, 'move', [f1Move, f2Start], [f1Move]);
        dispatchMultiPointerEvent(rightPad, 'move', [f1Move, f2Move], [f2Move]);
        dispatchMultiPointerEvent(leftPad, 'end', [f2Move], [f1Move]);
        dispatchMultiPointerEvent(rightPad, 'end', [], [f2Move]);

        expect(leftEvents).toEqual(['panstart', 'panend']);
        expect(rightEvents).toEqual(['panstart', 'panend']);
    });

    it('mid-drag manager.stop() and OS pointercancel interrupt active gestures and recover cleanly', () => {
        vi.useFakeTimers();

        const hammer = track(new Manager(el, {
            recognizers: [
                new Pan({ threshold: 5 }),
                new Press({ time: 30 }),
                new Tap(),
            ],
        }));

        let stopOnMove = true;
        const events: string[] = [];
        onEvents(hammer, 'panstart panmove pancancel panend press tap', (ev) => {
            events.push(ev.type);
            if (stopOnMove && ev.type === 'panmove') {
                hammer.stop();
            }
        });

        dispatchPointerEvent(el, 'start', 10, 50);
        dispatchPointerEvent(el, 'move', 35, 50);
        dispatchPointerEvent(el, 'move', 65, 50);
        dispatchPointerEvent(el, 'move', 95, 50);
        dispatchPointerEvent(el, 'end', 95, 50);
        expect(events).toEqual(['panstart', 'panmove']);

        events.length = 0;
        stopOnMove = false;
        dispatchPointerEvent(el, 'start', 10, 50);
        dispatchPointerEvent(el, 'move', 35, 50);
        dispatchPointerEvent(el, 'move', 65, 50);
        dispatchPointerEvent(el, 'end', 65, 50);
        expect(events).toEqual(['panstart', 'panmove', 'panend']);

        events.length = 0;
        dispatchPointerEvent(el, 'start', 20, 20);
        dispatchPointerEvent(el, 'move', 50, 20);
        dispatchPointerEvent(el, 'cancel', 50, 20);
        expect(events).toEqual(['panstart', 'pancancel']);

        events.length = 0;
        dispatchPointerEvent(el, 'start', 20, 20);
        dispatchPointerEvent(el, 'cancel', 20, 20);

        vi.advanceTimersByTime(60);
        expect(events).toEqual([]);

        dispatchTap(el, 20, 20);
        dispatchPointerEvent(el, 'start', 20, 20);
        dispatchPointerEvent(el, 'move', 60, 20);
        dispatchPointerEvent(el, 'end', 60, 20);
        expect(events).toEqual(['tap', 'panstart', 'panend']);
    });
});
