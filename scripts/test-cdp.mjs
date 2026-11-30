import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const pkg = JSON.parse(readFileSync(path.join(rootDir, 'package.json'), 'utf8'));

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.map': 'application/json; charset=utf-8',
};

function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

function rotatePoint(deg, id) {
    const rad = (deg * Math.PI) / 180;
    return { x: Math.round(200 + 70 * Math.cos(rad)), y: Math.round(200 + 70 * Math.sin(rad)), id };
}

function startStaticServer(dir) {
    return new Promise((resolve, reject) => {
        const server = http.createServer(async (req, res) => {
            try {
                const url = new URL(req.url || '/', 'http://127.0.0.1');
                if (url.pathname === '/esm-test.html') {
                    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
                    res.end(`<!doctype html><html><head><link rel="icon" href="data:,"><style>
                        body { margin: 0; padding: 0; }
                        #esmBox { width: 320px; height: 320px; background: #eee; margin: 20px; }
                    </style></head><body>
                        <div id="esmBox"></div>
                        <script type="module">
                            import Hammer, { Manager, Pan, Tap, VERSION, DIRECTION_ALL } from '/dist/index.js';
                            window.__esmMeta = {
                                hasGlobalHammer: 'Hammer' in window,
                                version: VERSION,
                                defaultVersion: Hammer.VERSION,
                                sameManager: Manager === Hammer.Manager,
                            };
                            window.__esmEvents = [];
                            const box = document.getElementById('esmBox');
                            const mc = new Manager(box, {
                                recognizers: [
                                    [Pan, { direction: DIRECTION_ALL }],
                                    [Tap],
                                ],
                            });
                            mc.on('tap panstart panend panright', (ev) => {
                                window.__esmEvents.push({
                                    type: ev.type,
                                    isTrusted: Boolean(ev.srcEvent?.isTrusted),
                                    pointerType: ev.pointerType,
                                    deltaX: Math.round(ev.deltaX),
                                });
                            });
                            window.__esmReady = true;
                        </script>
                    </body></html>`);
                    return;
                }
                const relPath = decodeURIComponent(url.pathname).replace(/^\/+/, '');
                const filePath = path.resolve(dir, relPath);
                if (!filePath.startsWith(dir + path.sep) && filePath !== dir) {
                    res.writeHead(403);
                    res.end('Forbidden');
                    return;
                }
                const info = await stat(filePath);
                if (!info.isFile()) {
                    res.writeHead(404);
                    res.end('Not Found');
                    return;
                }
                const ext = path.extname(filePath);
                res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] || 'application/octet-stream' });
                res.end(readFileSync(filePath));
            } catch {
                res.writeHead(404);
                res.end('Not Found');
            }
        });
        server.on('error', reject);
        server.listen(0, '127.0.0.1', () => {
            const addr = server.address();
            resolve({ server, port: addr.port });
        });
    });
}

async function touchStart(cdp, points) {
    await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: points,
    });
}

async function touchMove(cdp, points) {
    await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: points,
    });
}

async function touchEnd(cdp, remainingPoints = []) {
    await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchEnd',
        touchPoints: remainingPoints,
    });
}

async function runGlobalSuite(browser, hammerMinCode) {
    const consoleWarnings = [];
    const pageErrors = [];
    const page = await browser.newPage();

    try {
        await page.setViewport({
            width: 412,
            height: 915,
            deviceScaleFactor: 2,
            isMobile: true,
            hasTouch: true,
        });
        await page.setUserAgent(
            'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36',
        );

        const cdp = await page.createCDPSession();
        await cdp.send('Emulation.setTouchEmulationEnabled', {
            enabled: true,
            maxTouchPoints: 5,
        });

        page.on('console', (msg) => {
            if (msg.type() === 'warning' || msg.type() === 'error') {
                consoleWarnings.push(`[${msg.type()}] ${msg.text()}`);
            }
        });
        page.on('pageerror', (err) => {
            pageErrors.push(err.message);
        });

        await page.setContent(`<!doctype html><html><head><style>
            body { margin: 0; padding: 0; }
            #box { width: 360px; height: 360px; background: #eee; margin: 20px; }
            #scroller { width: 360px; height: 220px; overflow-y: auto; margin: 20px; border: 1px solid #999; }
            #scrollContent { width: 360px; height: 1200px; background: #fafafa; }
            #shadowHost { width: 360px; height: 140px; margin: 20px; }
        </style></head><body>
            <div id="box"></div>
            <div id="scroller"><div id="scrollContent"></div></div>
            <div id="shadowHost"><span id="slottedChild">Slotted</span></div>
        </body></html>`);

        await page.addScriptTag({ content: hammerMinCode });

        const hasInput = await page.evaluate(() => {
            const el = document.getElementById('box');
            window.__events = [];
            const mc = new window.Hammer(el);
            mc.get('pinch').set({ enable: true });
            mc.get('rotate').set({ enable: true });
            mc.get('pan').set({ direction: window.Hammer.DIRECTION_ALL });
            mc.get('swipe').set({ direction: window.Hammer.DIRECTION_ALL });
            mc.get('tap').requireFailure('doubletap');

            const types = 'tap doubletap press pressup panstart panmove panend panright panleft swipe swipeleft swiperight pinchstart pinchmove pinchend rotatestart rotatemove rotateend';
            mc.on(types, (ev) => {
                window.__events.push({
                    type: ev.type,
                    isTrusted: Boolean(ev.srcEvent?.isTrusted),
                    pointerType: ev.pointerType,
                    deltaX: Math.round(ev.deltaX * 10) / 10,
                    deltaTime: ev.deltaTime,
                    velocityX: Math.round(ev.velocityX * 100) / 100,
                    scale: Math.round(ev.scale * 100) / 100,
                    rotation: Math.round(ev.rotation * 10) / 10,
                });
            });

            const scroller = document.getElementById('scroller');
            window.__scrollEvents = [];
            const smc = new window.Hammer.Manager(scroller, {
                recognizers: [[window.Hammer.Pan, { direction: window.Hammer.DIRECTION_HORIZONTAL }]],
            });
            smc.on('panstart panend panright panleft', (ev) => {
                window.__scrollEvents.push(ev.type);
            });

            const host = document.getElementById('shadowHost');
            const root = host.attachShadow({ mode: 'open' });
            const inner = document.createElement('div');
            inner.id = 'shadowInner';
            inner.style.cssText = 'width:100%;height:100%;background:#ddd;';
            inner.innerHTML = '<slot></slot>';
            root.appendChild(inner);
            window.__shadowEvents = [];
            window.__composedDomEvents = [];
            host.addEventListener('tap', (e) => {
                window.__composedDomEvents.push({ type: e.type, composed: e.composed });
            });
            const shmc = new window.Hammer(inner, { domEvents: true });
            shmc.on('tap', (ev) => {
                window.__shadowEvents.push({
                    type: ev.type,
                    isTrusted: Boolean(ev.srcEvent?.isTrusted),
                });
            });

            return mc.input instanceof window.Hammer.Input;
        });

        assert.equal(hasInput, true, 'Expected mc.input to be an instance of Hammer.Input');

        const clearEvents = () => page.evaluate(() => { window.__events.length = 0; });
        const getEvents = () => page.evaluate(() => window.__events.slice());

        // 1. Single tap (isTrusted, no duplicate synthetic mouse tap)
        await clearEvents();
        await touchStart(cdp, [{ x: 120, y: 120, id: 1 }]);
        await sleep(25);
        await touchEnd(cdp);
        await sleep(360);
        let evs = await getEvents();
        const taps = evs.filter((e) => e.type === 'tap');
        assert.equal(taps.length, 1, `expected 1 tap, got ${JSON.stringify(evs)}`);
        assert.equal(taps[0].isTrusted, true, 'tap srcEvent must be browser-trusted');
        assert.equal(taps[0].pointerType, 'touch', 'pointerType must be touch');

        // 2. Double tap
        await clearEvents();
        await touchStart(cdp, [{ x: 140, y: 140, id: 1 }]);
        await sleep(20);
        await touchEnd(cdp);
        await sleep(60);
        await touchStart(cdp, [{ x: 142, y: 141, id: 2 }]);
        await sleep(20);
        await touchEnd(cdp);
        await sleep(350);
        evs = await getEvents();
        assert.equal(evs.filter((e) => e.type === 'doubletap').length, 1, 'expected 1 doubletap');
        assert.equal(evs.filter((e) => e.type === 'tap').length, 0, 'single tap should be blocked by doubletap');

        // 3. Press + Pressup
        await clearEvents();
        await touchStart(cdp, [{ x: 150, y: 150, id: 1 }]);
        await sleep(310);
        await touchEnd(cdp);
        await sleep(40);
        evs = await getEvents();
        const press = evs.find((e) => e.type === 'press');
        const pressup = evs.find((e) => e.type === 'pressup');
        assert.ok(press && pressup, `expected press + pressup, got ${JSON.stringify(evs)}`);
        assert.ok(press.deltaTime >= 240, `expected press.deltaTime >= 240, got ${press.deltaTime}`);
        assert.equal(press.isTrusted, true, 'press must be browser-trusted');

        // 4. Slow horizontal pan
        await clearEvents();
        await touchStart(cdp, [{ x: 80, y: 180, id: 1 }]);
        for (let i = 1; i <= 8; i++) {
            await sleep(25);
            await touchMove(cdp, [{ x: 80 + i * 15, y: 180, id: 1 }]);
        }
        await sleep(60);
        await touchEnd(cdp);
        await sleep(30);
        evs = await getEvents();
        const panEnd = evs.find((e) => e.type === 'panend');
        assert.ok(evs.some((e) => e.type === 'panstart'), 'panstart fired');
        assert.ok(evs.some((e) => e.type === 'panright'), 'panright fired');
        assert.ok(panEnd && panEnd.deltaX >= 100 && panEnd.isTrusted, 'panend deltaX >= 100');

        // 5. Fast swipe right (recency-weighted velocity)
        await clearEvents();
        await touchStart(cdp, [{ x: 60, y: 200, id: 1 }]);
        await sleep(10);
        await touchMove(cdp, [{ x: 130, y: 200, id: 1 }]);
        await sleep(10);
        await touchMove(cdp, [{ x: 220, y: 200, id: 1 }]);
        await sleep(10);
        await touchEnd(cdp);
        await sleep(30);
        evs = await getEvents();
        const swipe = evs.find((e) => e.type === 'swiperight');
        assert.ok(swipe && swipe.velocityX > 0.3 && swipe.isTrusted, 'expected swiperight with velocityX > 0.3');

        // 6. 2-finger pinch out
        await clearEvents();
        await touchStart(cdp, [{ x: 160, y: 200, id: 1 }]);
        await sleep(16);
        await touchStart(cdp, [{ x: 160, y: 200, id: 1 }, { x: 220, y: 200, id: 2 }]);
        for (let p = 1; p <= 6; p++) {
            await sleep(16);
            await touchMove(cdp, [
                { x: 160 - p * 12, y: 200, id: 1 },
                { x: 220 + p * 12, y: 200, id: 2 },
            ]);
        }
        await touchEnd(cdp, [{ x: 292, y: 200, id: 2 }]);
        await sleep(16);
        await touchEnd(cdp);
        await sleep(30);
        evs = await getEvents();
        const maxScale = Math.max(
            0,
            ...evs.filter((e) => e.type === 'pinchmove' || e.type === 'pinchend').map((e) => e.scale),
        );
        assert.ok(maxScale > 1.5, `expected pinch scale > 1.5, got ${maxScale}`);

        // 7. 2-finger rotate (~90deg CW)
        await clearEvents();
        await touchStart(cdp, [rotatePoint(0, 1)]);
        await sleep(16);
        await touchStart(cdp, [rotatePoint(0, 1), rotatePoint(180, 2)]);
        for (let deg = 15; deg <= 90; deg += 15) {
            await sleep(16);
            await touchMove(cdp, [rotatePoint(deg, 1), rotatePoint(180 + deg, 2)]);
        }
        await touchEnd(cdp, [rotatePoint(270, 2)]);
        await sleep(16);
        await touchEnd(cdp);
        await sleep(30);
        evs = await getEvents();
        const maxRot = Math.max(
            0,
            ...evs.filter((e) => e.type === 'rotatemove' || e.type === 'rotateend').map((e) => Math.abs(e.rotation)),
        );
        assert.ok(maxRot >= 65 && maxRot <= 115, `expected rotation near 90deg, got ${maxRot}`);

        // 8. Native touch-action: pan-y allows vertical browser scroll & recognizes horizontal pan
        const ta = await page.evaluate(() => document.getElementById('scroller').style.touchAction);
        assert.ok(ta.includes('pan-y'), `expected touch-action pan-y, got ${ta}`);
        await touchStart(cdp, [{ x: 180, y: 520, id: 1 }]);
        for (let s = 1; s <= 6; s++) {
            await sleep(16);
            await touchMove(cdp, [{ x: 180, y: 520 - s * 15, id: 1 }]);
        }
        await touchEnd(cdp);
        await sleep(100);
        const scrollTop = await page.evaluate(() => document.getElementById('scroller').scrollTop);
        assert.ok(scrollTop > 10, `expected native vertical scroll > 10px, got ${scrollTop}`);

        await touchStart(cdp, [{ x: 80, y: 500, id: 2 }]);
        for (let h = 1; h <= 6; h++) {
            await sleep(16);
            await touchMove(cdp, [{ x: 80 + h * 18, y: 500, id: 2 }]);
        }
        await touchEnd(cdp);
        await sleep(40);
        const sEvs = await page.evaluate(() => window.__scrollEvents.slice());
        assert.ok(sEvs.includes('panright'), 'expected panright on scroller');

        // 9. Shadow DOM real hit-testing + composed DOM tap event
        const rect = await page.evaluate(() => {
            const r = document.getElementById('shadowHost').getBoundingClientRect();
            return { x: Math.round(r.left + 40), y: Math.round(r.top + 40) };
        });
        await touchStart(cdp, [{ x: rect.x, y: rect.y, id: 1 }]);
        await sleep(25);
        await touchEnd(cdp);
        await sleep(50);
        const shadowRes = await page.evaluate(() => ({
            shEvs: window.__shadowEvents.slice(),
            domEvs: window.__composedDomEvents.slice(),
        }));
        assert.equal(shadowRes.shEvs.length, 1, 'expected 1 shadow tap');
        assert.equal(shadowRes.shEvs[0].isTrusted, true, 'shadow tap must be browser-trusted');
        assert.equal(shadowRes.domEvs.length, 1, 'expected composed DOM tap event');
        assert.equal(shadowRes.domEvs[0].composed, true, 'DOM tap event must be composed');

        // 10. Real browser-trusted mouse tap & horizontal drag via Pointer Events
        await clearEvents();
        await page.mouse.click(120, 120);
        await sleep(350);
        evs = await getEvents();
        const mouseTaps = evs.filter((e) => e.type === 'tap');
        assert.equal(mouseTaps.length, 1, `expected 1 mouse tap, got ${JSON.stringify(evs)}`);
        assert.equal(mouseTaps[0].isTrusted, true, 'mouse tap must be browser-trusted');
        assert.equal(mouseTaps[0].pointerType, 'mouse', 'mouse tap pointerType must be mouse');

        await clearEvents();
        await page.mouse.move(80, 180);
        await page.mouse.down();
        await page.mouse.move(140, 180, { steps: 5 });
        await page.mouse.move(210, 180, { steps: 5 });
        await page.mouse.up();
        await sleep(40);
        evs = await getEvents();
        const mousePanEnd = evs.find((e) => e.type === 'panend');
        assert.ok(
            mousePanEnd && mousePanEnd.deltaX >= 100 && mousePanEnd.isTrusted && mousePanEnd.pointerType === 'mouse',
            `expected trusted mouse panend deltaX >= 100, got ${JSON.stringify(evs)}`,
        );

        assert.equal(pageErrors.length, 0, `page errors: ${pageErrors.join('; ')}`);
        assert.equal(consoleWarnings.length, 0, `console warnings: ${consoleWarnings.join('; ')}`);
    } finally {
        await page.close();
    }
}

async function runBrowserEsmSuite(browser, port) {
    const consoleWarnings = [];
    const pageErrors = [];
    const page = await browser.newPage();

    try {
        await page.setViewport({
            width: 412,
            height: 700,
            deviceScaleFactor: 2,
            isMobile: true,
            hasTouch: true,
        });
        const cdp = await page.createCDPSession();
        await cdp.send('Emulation.setTouchEmulationEnabled', {
            enabled: true,
            maxTouchPoints: 5,
        });

        page.on('console', (msg) => {
            if (msg.type() === 'warning' || msg.type() === 'error') {
                consoleWarnings.push(`[${msg.type()}] ${msg.text()}`);
            }
        });
        page.on('pageerror', (err) => {
            pageErrors.push(err.message);
        });

        await page.goto(`http://127.0.0.1:${port}/esm-test.html`, { waitUntil: 'networkidle0' });
        await page.waitForFunction(() => window.__esmReady === true);

        const meta = await page.evaluate(() => window.__esmMeta);
        assert.equal(meta.hasGlobalHammer, false, 'Browser <script type="module"> import must not pollute window.Hammer');
        assert.equal(meta.version, pkg.version, 'Browser ESM VERSION must match package.json');
        assert.equal(meta.defaultVersion, pkg.version, 'Browser ESM default Hammer.VERSION must match package.json');
        assert.equal(meta.sameManager, true, 'Browser ESM named Manager must equal Hammer.Manager');

        // 11. Real browser-trusted touch tap + horizontal pan through native ESM module
        await touchStart(cdp, [{ x: 100, y: 100, id: 1 }]);
        await sleep(25);
        await touchEnd(cdp);
        await sleep(50);

        await touchStart(cdp, [{ x: 80, y: 160, id: 2 }]);
        for (let i = 1; i <= 6; i++) {
            await sleep(20);
            await touchMove(cdp, [{ x: 80 + i * 20, y: 160, id: 2 }]);
        }
        await touchEnd(cdp);
        await sleep(40);

        const evs = await page.evaluate(() => window.__esmEvents.slice());
        assert.ok(evs.some((e) => e.type === 'tap' && e.isTrusted), `expected trusted ESM tap, got ${JSON.stringify(evs)}`);
        assert.ok(
            evs.some((e) => e.type === 'panend' && e.deltaX >= 100 && e.isTrusted),
            `expected trusted ESM panend, got ${JSON.stringify(evs)}`,
        );

        assert.equal(pageErrors.length, 0, `ESM page errors: ${pageErrors.join('; ')}`);
        assert.equal(consoleWarnings.length, 0, `ESM console warnings: ${consoleWarnings.join('; ')}`);
    } finally {
        await page.close();
    }
}

const hammerGlobalMinCode = readFileSync(path.join(rootDir, 'dist', 'hammer.global.min.js'), 'utf8');
const { server, port } = await startStaticServer(rootDir);

const launchOpts = {
    headless: 'new',
    args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-background-timer-throttling',
        '--disable-backgrounding-occluded-windows',
        '--disable-renderer-backgrounding',
    ],
};
if (process.env.PUPPETEER_EXECUTABLE_PATH) {
    launchOpts.executablePath = process.env.PUPPETEER_EXECUTABLE_PATH;
}

const browser = await puppeteer.launch(launchOpts);
try {
    await runGlobalSuite(browser, hammerGlobalMinCode);
    await runBrowserEsmSuite(browser, port);
    console.log('OK: CDP trusted-pointer E2E passed (11/11 scenarios: 10 global min + native browser ESM, 0 warnings, 0 errors)');
} finally {
    await browser.close();
    server.close();
}
