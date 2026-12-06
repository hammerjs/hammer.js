(function() {
    'use strict';

    const POINTER_TYPE_MAP = {
        start: 'pointerdown',
        move: 'pointermove',
        end: 'pointerup',
        cancel: 'pointercancel'
    };

    const EASINGS = {
        linear: (p) => p,
        swing: (p) => 0.5 - Math.cos(p * Math.PI) / 2,
        quad: (p) => p ** 2,
        cubic: (p) => p ** 3
    };

    let currentType = typeof window.PointerEvent === 'function' ? 'pointer' : 'touch';
    let nextPointerId = 1;

    function toArray(value) {
        if (Array.isArray(value)) {
            return value;
        }
        return value == null ? [] : [value];
    }

    function allocatePointerIds(count) {
        const ids = [];
        for (let i = 0; i < count; i++) {
            ids.push(nextPointerId++);
        }
        return ids;
    }

    function getPoints([cx, cy], elements, count, radius = 100, rotationDeg = 0) {
        const targets = toArray(elements);
        if (count === 1) {
            return [{x: cx, y: cy, target: targets[0]}];
        }

        const rotation = rotationDeg * Math.PI / 180;
        const slice = (2 * Math.PI) / count;
        const points = [];
        for (let i = 0; i < count; i++) {
            const angle = (slice * i) + rotation;
            points.push({
                x: cx + radius * Math.cos(angle),
                y: cy + radius * Math.sin(angle),
                target: targets[i % targets.length]
            });
        }
        return points;
    }

    function triggerPointer(points, type, pointerIds) {
        const eventType = POINTER_TYPE_MAP[type];
        const buttons = (type === 'end' || type === 'cancel') ? 0 : 1;
        const button = type === 'move' ? -1 : 0;

        for (let i = 0; i < points.length; i++) {
            const point = points[i];
            const x = Math.round(point.x);
            const y = Math.round(point.y);
            point.target.dispatchEvent(new PointerEvent(eventType, {
                bubbles: true,
                cancelable: true,
                composed: true,
                pointerId: pointerIds[i],
                pointerType: 'touch',
                isPrimary: i === 0,
                button,
                buttons,
                clientX: x,
                clientY: y,
                screenX: x,
                screenY: y
            }));
        }
    }

    function triggerTouch(points, type, pointerIds) {
        const eventType = 'touch' + type;
        const touchList = points.map((point, i) => ({
            identifier: pointerIds[i],
            target: point.target,
            clientX: Math.round(point.x),
            clientY: Math.round(point.y),
            screenX: Math.round(point.x),
            screenY: Math.round(point.y),
            pageX: Math.round(point.x),
            pageY: Math.round(point.y)
        }));
        const active = (type === 'end' || type === 'cancel') ? [] : touchList;
        const ev = new Event(eventType, {bubbles: true, cancelable: true, composed: true});
        ev.touches = active;
        ev.targetTouches = active;
        ev.changedTouches = touchList;
        points[0].target.dispatchEvent(ev);
    }

    function trigger(points, type, pointerIds) {
        if (currentType === 'touch' || typeof window.PointerEvent !== 'function') {
            triggerTouch(points, type, pointerIds);
            return;
        }
        triggerPointer(points, type, pointerIds);
    }

    function runGesture(elements, opts, done) {
        const options = {
            pos: [10, 10],
            duration: 250,
            touches: 1,
            deltaX: 0,
            deltaY: 0,
            radius: 100,
            scale: 1,
            rotation: 0,
            easing: 'swing',
            ...opts
        };

        const interval = 10;
        const moveSteps = Math.max(1, Math.ceil(options.duration / interval));
        const pointerIds = allocatePointerIds(options.touches);
        const easingFn = EASINGS[options.easing] || EASINGS.linear;
        let loop = 0;
        let lastPoints = null;

        function computePoints(progress) {
            const radius = options.scale !== 1
                ? options.radius - (options.radius * (1 - options.scale) * progress)
                : options.radius;
            const eased = easingFn(progress);
            const posX = options.pos[0] + (options.deltaX * eased);
            const posY = options.pos[1] + (options.deltaY * eased);
            const rotation = options.rotation * progress;
            return getPoints([posX, posY], elements, options.touches, radius, rotation);
        }

        function step() {
            if (loop === 0) {
                lastPoints = computePoints(0);
                trigger(lastPoints, 'start', pointerIds);
            } else if (loop <= moveSteps) {
                const progress = loop / moveSteps;
                lastPoints = computePoints(progress);
                trigger(lastPoints, 'move', pointerIds);
            } else {
                // Release at the exact final move coordinates (no synthetic jump on pointerup)
                trigger(lastPoints, 'end', pointerIds);
                if (done) {
                    setTimeout(done, 25);
                }
                return;
            }

            loop++;
            setTimeout(step, interval);
        }

        step();
    }

    function runHold(element, defaults, opts, done, settleDelay = 25) {
        const options = {touches: 1, radius: 100, ...defaults, ...opts};
        const pointerIds = allocatePointerIds(options.touches);
        const points = getPoints(options.pos, element, options.touches, options.radius);
        trigger(points, 'start', pointerIds);
        setTimeout(() => {
            trigger(points, 'end', pointerIds);
            if (done) {
                if (settleDelay > 0) {
                    setTimeout(done, settleDelay);
                } else {
                    done();
                }
            }
        }, options.duration);
    }

    window.Simulator = {
        type: currentType,
        setType(type) {
            if (type !== 'pointer' && type !== 'touch') {
                throw new Error(`Unsupported Simulator type: ${type}`);
            }
            currentType = type;
            window.Simulator.type = type;
        },
        events: {
            pointer: {
                fakeSupport() {}
            },
            touch: {
                fakeSupport() {
                    if (!('ontouchstart' in window)) {
                        window.ontouchstart = null;
                    }
                }
            }
        },
        easings: EASINGS,
        gestures: {
            press(element, options, done) {
                runHold(element, {pos: [10, 10], duration: 500}, options, done);
            },
            tap(element, options, done) {
                runHold(element, {pos: [10, 10], duration: 50}, options, done);
            },
            doubleTap(element, options, done) {
                const pos = options?.pos ?? [10, 10];
                const opts = {pos, pos2: [pos[0] + 1, pos[1] + 1], duration: 50, interval: 100, ...options};
                runHold(element, {pos: opts.pos, duration: opts.duration}, opts, () => {
                    setTimeout(() => {
                        runHold(element, {pos: opts.pos2, duration: opts.duration}, {...opts, pos: opts.pos2}, done);
                    }, opts.interval);
                }, 0);
            },
            pan(element, options, done) {
                runGesture(element, {pos: [10, 10], deltaX: 300, deltaY: 150, duration: 250, touches: 1, ...options}, done);
            },
            swipe(element, options, done) {
                runGesture(element, {pos: [10, 10], deltaX: 300, deltaY: 150, duration: 250, touches: 1, easing: 'cubic', ...options}, done);
            },
            pinch(elements, options, done) {
                runGesture(elements, {pos: [300, 300], scale: 2, duration: 250, radius: 100, touches: 2, ...options}, done);
            },
            rotate(elements, options, done) {
                runGesture(elements, {pos: [300, 300], rotation: 180, duration: 250, touches: 2, ...options}, done);
            },
            pinchRotate(elements, options, done) {
                runGesture(elements, {pos: [300, 300], rotation: 180, radius: 100, scale: 0.5, duration: 250, touches: 2, ...options}, done);
            }
        }
    };
})();
