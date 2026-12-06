import http from 'node:http';
import https from 'node:https';
function isWebDriverError(value) {
    return typeof value === 'object' && value !== null && typeof value.error === 'string';
}
function requestRaw(urlStr, options = {}) {
    const url = new URL(urlStr);
    const transport = url.protocol === 'https:' ? https : http;
    const method = options.method ?? 'GET';
    const body = options.body;
    const headers = { 'content-type': 'application/json; charset=utf-8' };
    if (body !== undefined) {
        headers['content-length'] = String(Buffer.byteLength(body, 'utf8'));
    }
    return new Promise((resolve, reject) => {
        const req = transport.request(url, {
            method,
            headers
        }, (res) => {
            const chunks = [];
            res.on('data', (chunk) => {
                chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
            });
            res.on('end', () => {
                resolve({
                    status: res.statusCode ?? 0,
                    text: Buffer.concat(chunks).toString('utf8')
                });
            });
            res.on('error', reject);
        });
        req.setTimeout(options.timeoutMs ?? 12e4, () => {
            req.destroy(new Error(`WebDriver ${method} ${url.pathname} timed out after ${options.timeoutMs ?? 12e4}ms`));
        });
        req.on('error', reject);
        if (body !== undefined) {
            req.write(body);
        }
        req.end();
    });
}
async function requestJson(baseUrl, pathname, options) {
    const url = `${baseUrl.replace(/\/$/, '')}${pathname}`;
    const { status, text } = await requestRaw(url, options);
    let parsed;
    try {
        parsed = text ? JSON.parse(text) : undefined;
    } catch {
        throw new Error(`WebDriver ${options?.method ?? 'GET'} ${pathname} returned non-JSON (${status}): ${text.slice(0, 300)}`);
    }
    if (status < 200 || status >= 300 || parsed && isWebDriverError(parsed.value)) {
        const detail = parsed && isWebDriverError(parsed.value) ? `${parsed.value.error}: ${parsed.value.message ?? ''}` : text.slice(0, 300);
        throw new Error(`WebDriver ${options?.method ?? 'GET'} ${pathname} failed (${status}): ${detail}`);
    }
    return parsed?.value ?? undefined;
}
/**
* Poll a WebDriver / Appium server `/status` endpoint until it reports ready.
*/
export async function waitForWebDriverReady(baseUrl, timeoutMs = 3e4) {
    const deadline = Date.now() + timeoutMs;
    let lastErr = null;
    while (Date.now() < deadline) {
        const remaining = deadline - Date.now();
        if (remaining <= 0) {
            break;
        }
        try {
            const status = await requestJson(baseUrl, '/status', { timeoutMs: Math.min(5e3, remaining) });
            if (status?.ready) {
                return;
            }
        } catch (err) {
            lastErr = err;
        }
        await new Promise((resolve) => setTimeout(resolve, Math.min(250, Math.max(0, deadline - Date.now()))));
    }
    throw new Error(`WebDriver server at ${baseUrl} did not become ready within ${timeoutMs}ms: ${String(lastErr)}`);
}
/**
* Minimal zero-dependency W3C WebDriver / Appium REST client built on Node `http`/`https`.
* Works identically against local Appium XCUITest (iOS Simulator) and remote cloud grids,
* without undici's 300s default headersTimeout interrupting cold WebDriverAgent builds.
*/
export class WebDriverClient {
    baseUrl;
    sessionId;
    constructor(baseUrl, sessionId) {
        this.baseUrl = baseUrl.replace(/\/$/, '');
        this.sessionId = sessionId;
    }
    static async create(baseUrl, alwaysMatch, timeoutMs = 6e5) {
        const value = await requestJson(baseUrl, '/session', {
            method: 'POST',
            timeoutMs,
            body: JSON.stringify({ capabilities: { alwaysMatch } })
        });
        if (!value?.sessionId) {
            throw new Error(`WebDriver /session response missing sessionId: ${JSON.stringify(value)}`);
        }
        return new WebDriverClient(baseUrl, value.sessionId);
    }
    async getWindowRect() {
        return requestJson(this.baseUrl, `/session/${this.sessionId}/window/rect`);
    }
    async performActions(actions) {
        if (actions.length === 0) {
            return;
        }
        await requestJson(this.baseUrl, `/session/${this.sessionId}/actions`, {
            method: 'POST',
            body: JSON.stringify({ actions })
        });
    }
    async executeScript(script, args = []) {
        return requestJson(this.baseUrl, `/session/${this.sessionId}/execute/sync`, {
            method: 'POST',
            body: JSON.stringify({
                script,
                args
            })
        });
    }
    async takeScreenshot() {
        const base64 = await requestJson(this.baseUrl, `/session/${this.sessionId}/screenshot`);
        return Buffer.from(base64, 'base64');
    }
    async updateSettings(settings) {
        await requestJson(this.baseUrl, `/session/${this.sessionId}/appium/settings`, {
            method: 'POST',
            body: JSON.stringify({ settings })
        });
    }
    async deleteSession() {
        await requestJson(this.baseUrl, `/session/${this.sessionId}`, { method: 'DELETE' });
    }
}
