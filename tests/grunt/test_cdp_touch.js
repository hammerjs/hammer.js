'use strict';
/* global window, document */

var fs = require('fs');
var path = require('path');
var assert = require('assert');
var puppeteer = require('puppeteer');

function sleep(ms) {
    return new Promise(function(resolve) {
        setTimeout(resolve, ms);
    });
}

async function touchStart(cdp, points) {
    await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: points
    });
}

async function touchMove(cdp, points) {
    await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: points
    });
}

async function touchEnd(cdp, remainingPoints) {
    await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchEnd',
        touchPoints: remainingPoints || []
    });
}

async function runMode(browser, hammerMinCode, mode) {
    var consoleWarnings = [];
    var pageErrors = [];
    var page = await browser.newPage();

    try {
        await page.setViewport({
            width: 412,
            height: 915,
            deviceScaleFactor: 2,
            isMobile: true,
            hasTouch: true
        });
        await page.setUserAgent(
            'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36'
        );

        var cdp = await page.createCDPSession();
        await cdp.send('Emulation.setTouchEmulationEnabled', {
            enabled: true,
            maxTouchPoints: 5
        });

        page.on('console', function(msg) {
            if (msg.type() === 'warning' || msg.type() === 'error') {
                consoleWarnings.push('[' + msg.type() + '] ' + msg.text());
            }
        });
        page.on('pageerror', function(err) {
            pageErrors.push(err.message);
        });

        await page.setContent(
            '<!doctype html><html><head><style>' +
            'body { margin: 0; padding: 0; }' +
            '#box { width: 360px; height: 360px; background: #eee; margin: 20px; }' +
            '#scroller { width: 360px; height: 220px; overflow-y: auto; margin: 20px; border: 1px solid #999; }' +
            '#scrollContent { width: 360px; height: 1200px; background: #fafafa; }' +
            '#shadowHost { width: 360px; height: 140px; margin: 20px; }' +
            '</style></head><body>' +
            '<div id="box"></div>' +
            '<div id="scroller"><div id="scrollContent"></div></div>' +
            '<div id="shadowHost"><span id="slottedChild">Slotted</span></div>' +
            '</body></html>'
        );

        await page.addScriptTag({content: hammerMinCode});

        var driverName = await page.evaluate(function() {
            var el = document.getElementById('box');
            window.__events = [];
            var mc = new window.Hammer(el);
            mc.get('pinch').set({enable: true});
            mc.get('rotate').set({enable: true});
            mc.get('pan').set({direction: window.Hammer.DIRECTION_ALL});
            mc.get('swipe').set({direction: window.Hammer.DIRECTION_ALL});
            mc.get('tap').requireFailure('doubletap');

            var types = 'tap doubletap press pressup panstart panmove panend panright panleft swipe swipeleft swiperight pinchstart pinchmove pinchend rotatestart rotatemove rotateend';
            mc.on(types, function(ev) {
                window.__events.push({
                    type: ev.type,
                    isTrusted: !!(ev.srcEvent && ev.srcEvent.isTrusted),
                    pointerType: ev.pointerType,
                    deltaX: Math.round(ev.deltaX * 10) / 10,
                    deltaTime: ev.deltaTime,
                    velocityX: Math.round(ev.velocityX * 100) / 100,
                    scale: Math.round(ev.scale * 100) / 100,
                    rotation: Math.round(ev.rotation * 10) / 10
                });
            });

            var scroller = document.getElementById('scroller');
            window.__scrollEvents = [];
            var smc = new window.Hammer.Manager(scroller, {
                recognizers: [[window.Hammer.Pan, {direction: window.Hammer.DIRECTION_HORIZONTAL}]]
            });
            smc.on('panstart panend panright panleft', function(ev) {
                window.__scrollEvents.push(ev.type);
            });

            var host = document.getElementById('shadowHost');
            var root = host.attachShadow({mode: 'open'});
            var inner = document.createElement('div');
            inner.id = 'shadowInner';
            inner.style.cssText = 'width:100%;height:100%;background:#ddd;';
            inner.innerHTML = '<slot></slot>';
            root.appendChild(inner);
            window.__shadowEvents = [];
            window.__composedDomEvents = [];
            host.addEventListener('tap', function(e) {
                window.__composedDomEvents.push({type: e.type, composed: e.composed});
            });
            var shmc = new window.Hammer(inner, {domEvents: true});
            shmc.on('tap', function(ev) {
                window.__shadowEvents.push({
                    type: ev.type,
                    isTrusted: !!(ev.srcEvent && ev.srcEvent.isTrusted)
                });
            });

            if (mc.input instanceof window.Hammer.PointerEventInput) {
                return 'PointerEventInput';
            }
            return 'Other';
        });

        assert.strictEqual(driverName, 'PointerEventInput', 'Expected PointerEventInput, got ' + driverName);

        var clearEvents = function() {
            return page.evaluate(function() {
                window.__events.length = 0;
            });
        };
        var getEvents = function() {
            return page.evaluate(function() {
                return window.__events.slice();
            });
        };

        // 1. Single tap (isTrusted, no duplicate synthetic mouse tap)
        await clearEvents();
        await touchStart(cdp, [{x: 120, y: 120, id: 1}]);
        await sleep(25);
        await touchEnd(cdp);
        await sleep(360);
        var evs = await getEvents();
        var taps = evs.filter(function(e) { return e.type === 'tap'; });
        assert.strictEqual(taps.length, 1, mode + ': expected 1 tap, got ' + JSON.stringify(evs));
        assert.strictEqual(taps[0].isTrusted, true, mode + ': tap srcEvent must be browser-trusted');
        assert.strictEqual(taps[0].pointerType, 'touch', mode + ': pointerType must be touch');

        // 2. Double tap
        await clearEvents();
        await touchStart(cdp, [{x: 140, y: 140, id: 1}]);
        await sleep(20);
        await touchEnd(cdp);
        await sleep(60);
        await touchStart(cdp, [{x: 142, y: 141, id: 2}]);
        await sleep(20);
        await touchEnd(cdp);
        await sleep(350);
        evs = await getEvents();
        assert.strictEqual(evs.filter(function(e) { return e.type === 'doubletap'; }).length, 1, mode + ': expected 1 doubletap');
        assert.strictEqual(evs.filter(function(e) { return e.type === 'tap'; }).length, 0, mode + ': single tap should be blocked by doubletap');

        // 3. Press + Pressup
        await clearEvents();
        await touchStart(cdp, [{x: 150, y: 150, id: 1}]);
        await sleep(310);
        await touchEnd(cdp);
        await sleep(40);
        evs = await getEvents();
        var press = evs.find(function(e) { return e.type === 'press'; });
        var pressup = evs.find(function(e) { return e.type === 'pressup'; });
        assert.ok(press && pressup, mode + ': expected press + pressup, got ' + JSON.stringify(evs));
        assert.ok(press.deltaTime >= 240, mode + ': expected press.deltaTime >= 240, got ' + press.deltaTime);
        assert.strictEqual(press.isTrusted, true, mode + ': press must be browser-trusted');

        // 4. Slow horizontal pan
        await clearEvents();
        await touchStart(cdp, [{x: 80, y: 180, id: 1}]);
        for (var i = 1; i <= 8; i++) {
            await sleep(25);
            await touchMove(cdp, [{x: 80 + i * 15, y: 180, id: 1}]);
        }
        await sleep(60);
        await touchEnd(cdp);
        await sleep(30);
        evs = await getEvents();
        var panEnd = evs.find(function(e) { return e.type === 'panend'; });
        assert.ok(evs.some(function(e) { return e.type === 'panstart'; }), mode + ': panstart fired');
        assert.ok(evs.some(function(e) { return e.type === 'panright'; }), mode + ': panright fired');
        assert.ok(panEnd && panEnd.deltaX >= 100 && panEnd.isTrusted, mode + ': panend deltaX >= 100');

        // 5. Fast swipe right (recency-weighted velocity)
        await clearEvents();
        await touchStart(cdp, [{x: 60, y: 200, id: 1}]);
        await sleep(10);
        await touchMove(cdp, [{x: 130, y: 200, id: 1}]);
        await sleep(10);
        await touchMove(cdp, [{x: 220, y: 200, id: 1}]);
        await sleep(10);
        await touchEnd(cdp);
        await sleep(30);
        evs = await getEvents();
        var swipe = evs.find(function(e) { return e.type === 'swiperight'; });
        assert.ok(swipe && swipe.velocityX > 0.3 && swipe.isTrusted, mode + ': expected swiperight with velocityX > 0.3');

        // 6. 2-finger pinch out
        await clearEvents();
        await touchStart(cdp, [{x: 160, y: 200, id: 1}]);
        await sleep(16);
        await touchStart(cdp, [{x: 160, y: 200, id: 1}, {x: 220, y: 200, id: 2}]);
        for (var p = 1; p <= 6; p++) {
            await sleep(16);
            await touchMove(cdp, [
                {x: 160 - p * 12, y: 200, id: 1},
                {x: 220 + p * 12, y: 200, id: 2}
            ]);
        }
        await touchEnd(cdp, [{x: 292, y: 200, id: 2}]);
        await sleep(16);
        await touchEnd(cdp);
        await sleep(30);
        evs = await getEvents();
        var maxScale = Math.max.apply(null, [0].concat(evs.filter(function(e) {
            return e.type === 'pinchmove' || e.type === 'pinchend';
        }).map(function(e) { return e.scale; })));
        assert.ok(maxScale > 1.5, mode + ': expected pinch scale > 1.5, got ' + maxScale);

        // 7. 2-finger rotate (~90deg CW)
        await clearEvents();
        var pt = function(deg, id) {
            var rad = (deg * Math.PI) / 180;
            return {x: Math.round(200 + 70 * Math.cos(rad)), y: Math.round(200 + 70 * Math.sin(rad)), id: id};
        };
        await touchStart(cdp, [pt(0, 1)]);
        await sleep(16);
        await touchStart(cdp, [pt(0, 1), pt(180, 2)]);
        for (var deg = 15; deg <= 90; deg += 15) {
            await sleep(16);
            await touchMove(cdp, [pt(deg, 1), pt(180 + deg, 2)]);
        }
        await touchEnd(cdp, [pt(270, 2)]);
        await sleep(16);
        await touchEnd(cdp);
        await sleep(30);
        evs = await getEvents();
        var maxRot = Math.max.apply(null, [0].concat(evs.filter(function(e) {
            return e.type === 'rotatemove' || e.type === 'rotateend';
        }).map(function(e) { return Math.abs(e.rotation); })));
        assert.ok(maxRot >= 65 && maxRot <= 115, mode + ': expected rotation near 90deg, got ' + maxRot);

        // 8. Native touch-action: pan-y allows vertical browser scroll & recognizes horizontal pan
        var ta = await page.evaluate(function() {
            return document.getElementById('scroller').style.touchAction;
        });
        assert.ok(ta.indexOf('pan-y') !== -1, mode + ': expected touch-action pan-y, got ' + ta);
        await touchStart(cdp, [{x: 180, y: 520, id: 1}]);
        for (var s = 1; s <= 6; s++) {
            await sleep(16);
            await touchMove(cdp, [{x: 180, y: 520 - s * 15, id: 1}]);
        }
        await touchEnd(cdp);
        await sleep(100);
        var scrollTop = await page.evaluate(function() {
            return document.getElementById('scroller').scrollTop;
        });
        assert.ok(scrollTop > 10, mode + ': expected native vertical scroll > 10px, got ' + scrollTop);

        await touchStart(cdp, [{x: 80, y: 500, id: 2}]);
        for (var h = 1; h <= 6; h++) {
            await sleep(16);
            await touchMove(cdp, [{x: 80 + h * 18, y: 500, id: 2}]);
        }
        await touchEnd(cdp);
        await sleep(40);
        var sEvs = await page.evaluate(function() { return window.__scrollEvents.slice(); });
        assert.ok(sEvs.indexOf('panright') !== -1, mode + ': expected panright on scroller');

        // 9. Shadow DOM real hit-testing + composed DOM tap event
        var rect = await page.evaluate(function() {
            var r = document.getElementById('shadowHost').getBoundingClientRect();
            return {x: Math.round(r.left + 40), y: Math.round(r.top + 40)};
        });
        await touchStart(cdp, [{x: rect.x, y: rect.y, id: 1}]);
        await sleep(25);
        await touchEnd(cdp);
        await sleep(50);
        var shadowRes = await page.evaluate(function() {
            return {
                shEvs: window.__shadowEvents.slice(),
                domEvs: window.__composedDomEvents.slice()
            };
        });
        assert.strictEqual(shadowRes.shEvs.length, 1, mode + ': expected 1 shadow tap');
        assert.strictEqual(shadowRes.shEvs[0].isTrusted, true, mode + ': shadow tap must be browser-trusted');
        assert.strictEqual(shadowRes.domEvs.length, 1, mode + ': expected composed DOM tap event');
        assert.strictEqual(shadowRes.domEvs[0].composed, true, mode + ': DOM tap event must be composed');

        // 10. Real browser-trusted mouse tap & horizontal drag via PointerEventInput
        await clearEvents();
        await page.mouse.click(120, 120);
        await sleep(350);
        evs = await getEvents();
        var mouseTaps = evs.filter(function(e) { return e.type === 'tap'; });
        assert.strictEqual(mouseTaps.length, 1, mode + ': expected 1 mouse tap, got ' + JSON.stringify(evs));
        assert.strictEqual(mouseTaps[0].isTrusted, true, mode + ': mouse tap must be browser-trusted');
        assert.strictEqual(mouseTaps[0].pointerType, 'mouse', mode + ': mouse tap pointerType must be mouse');

        await clearEvents();
        await page.mouse.move(80, 180);
        await page.mouse.down();
        await page.mouse.move(140, 180, {steps: 5});
        await page.mouse.move(210, 180, {steps: 5});
        await page.mouse.up();
        await sleep(40);
        evs = await getEvents();
        var mousePanEnd = evs.find(function(e) { return e.type === 'panend'; });
        assert.ok(mousePanEnd && mousePanEnd.deltaX >= 100 && mousePanEnd.isTrusted && mousePanEnd.pointerType === 'mouse',
            mode + ': expected trusted mouse panend deltaX >= 100, got ' + JSON.stringify(evs));

        assert.strictEqual(pageErrors.length, 0, mode + ': page errors: ' + pageErrors.join('; '));
        assert.strictEqual(consoleWarnings.length, 0, mode + ': console warnings: ' + consoleWarnings.join('; '));

        return driverName;
    } finally {
        await page.close();
    }
}

module.exports = function(grunt) {
    grunt.registerTask('test-cdp-touch', 'Run real browser-trusted CDP Pointer Events E2E tests against hammer.min.js', function() {
        var done = this.async();
        var hammerMinPath = path.resolve(__dirname, '..', '..', 'hammer.min.js');
        var hammerMinCode = fs.readFileSync(hammerMinPath, 'utf8');
        var launchOpts = {
            headless: 'new',
            args: [
                '--no-sandbox',
                '--disable-setuid-sandbox',
                '--disable-background-timer-throttling',
                '--disable-backgrounding-occluded-windows',
                '--disable-renderer-backgrounding'
            ]
        };
        if (process.env.PUPPETEER_EXECUTABLE_PATH) {
            launchOpts.executablePath = process.env.PUPPETEER_EXECUTABLE_PATH;
        }

        (async function() {
            var browser = await puppeteer.launch(launchOpts);
            try {
                var modes = ['pointer-modern'];
                for (var i = 0; i < modes.length; i++) {
                    var driver = await runMode(browser, hammerMinCode, modes[i]);
                    grunt.log.ok('CDP trusted-pointer E2E passed [' + driver + '] (10/10 scenarios, 0 warnings, 0 errors)');
                }
            } finally {
                await browser.close();
            }
        })().then(function() {
            done();
        }, function(err) {
            grunt.log.error(err.stack || err.message || String(err));
            done(false);
        });
    });
};
