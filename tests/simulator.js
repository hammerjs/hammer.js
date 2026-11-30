(function() {
    'use strict';

    const TYPE_MAP = {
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

    function toArray(value) {
        if (Array.isArray(value)) {
            return value;
        }
        return value == null ? [] : [value];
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

    function trigger(points, type) {
        const eventType = TYPE_MAP[type];
        const buttons = (type === 'end' || type === 'cancel') ? 0 : 1;

        for (let i = 0; i < points.length; i++) {
            const point = points[i];
            const x = Math.round(point.x);
            const y = Math.round(point.y);
            point.target.dispatchEvent(new PointerEvent(eventType, {
                bubbles: true,
                cancelable: true,
                composed: true,
                pointerId: i,
                pointerType: 'touch',
                isPrimary: i === 0,
                button: 0,
                buttons,
                clientX: x,
                clientY: y,
                screenX: x,
                screenY: y
            }));
        }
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
        const loops = Math.max(2, Math.ceil(options.duration / interval));
        let loop = 1;

        function step() {
            const progress = loop / loops;
            const radius = options.scale !== 1
                ? options.radius - (options.radius * (1 - options.scale) * progress)
                : options.radius;
            const eased = EASINGS[options.easing](progress);
            const posX = options.pos[0] + (options.deltaX * progress) * eased;
            const posY = options.pos[1] + (options.deltaY * progress) * eased;
            const rotation = options.rotation * progress;
            const points = getPoints([posX, posY], elements, options.touches, radius, rotation);

            if (loop === 1) {
                trigger(points, 'start');
            } else if (loop === loops) {
                trigger(points, 'end');
                if (done) {
                    setTimeout(done, 25);
                }
                return;
            } else {
                trigger(points, 'move');
            }

            loop++;
            setTimeout(step, interval);
        }

        step();
    }

    function runHold(element, defaults, opts, done) {
        const options = {...defaults, ...opts};
        const points = getPoints(options.pos, element, 1);
        trigger(points, 'start');
        setTimeout(() => {
            trigger(points, 'end');
            if (done) {
                setTimeout(done, 25);
            }
        }, options.duration);
    }

    window.Simulator = {
        easings: EASINGS,
        gestures: {
            press(element, options, done) {
                runHold(element, {pos: [10, 10], duration: 500}, options, done);
            },
            tap(element, options, done) {
                runHold(element, {pos: [10, 10], duration: 100}, options, done);
            },
            doubleTap(element, options, done) {
                const opts = {pos: [10, 10], pos2: [11, 11], duration: 100, interval: 200, ...options};
                window.Simulator.gestures.tap(element, opts, () => {
                    setTimeout(() => {
                        window.Simulator.gestures.tap(element, {...opts, pos: opts.pos2}, done);
                    }, opts.interval);
                });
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
