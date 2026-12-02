import http from 'node:http';
import https from 'node:https';
import type { W3cPointerSource } from './w3c_actions.ts';

interface WebDriverResponse<T = unknown> {
    value: T;
}

interface WebDriverErrorValue {
    error?: string;
    message?: string;
}

interface JsonRequestOptions {
    method?: string;
    body?: string;
    timeoutMs?: number;
}

function isWebDriverError(value: unknown): value is WebDriverErrorValue {
    return typeof value === 'object' && value !== null && 'error' in value;
}

function requestRaw(
    urlStr: string,
    options: JsonRequestOptions = {},
): Promise<{ status: number; text: string }> {
    const url = new URL(urlStr);
    const transport = url.protocol === 'https:' ? https : http;
    const method = options.method ?? 'GET';
    const body = options.body;
    const headers: Record<string, string> = {
        'content-type': 'application/json; charset=utf-8',
    };
    if (body !== undefined) {
        headers['content-length'] = String(Buffer.byteLength(body, 'utf8'));
    }

    return new Promise((resolve, reject) => {
        const req = transport.request(url, { method, headers }, (res) => {
            const chunks: Buffer[] = [];
            res.on('data', (chunk: Buffer | string) => {
                chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
            });
            res.on('end', () => {
                resolve({
                    status: res.statusCode ?? 0,
                    text: Buffer.concat(chunks).toString('utf8'),
                });
            });
            res.on('error', reject);
        });
        req.setTimeout(options.timeoutMs ?? 120_000, () => {
            req.destroy(new Error(`WebDriver ${method} ${url.pathname} timed out after ${options.timeoutMs ?? 120_000}ms`));
        });
        req.on('error', reject);
        if (body !== undefined) {
            req.write(body);
        }
        req.end();
    });
}

async function requestJson<T>(
    baseUrl: string,
    pathname: string,
    options?: JsonRequestOptions,
): Promise<T> {
    const url = `${baseUrl.replace(/\/$/, '')}${pathname}`;
    const { status, text } = await requestRaw(url, options);
    let parsed: WebDriverResponse<T> | undefined;
    try {
        parsed = text ? (JSON.parse(text) as WebDriverResponse<T>) : undefined;
    } catch {
        throw new Error(`WebDriver ${options?.method ?? 'GET'} ${pathname} returned non-JSON (${status}): ${text.slice(0, 300)}`);
    }
    if (status < 200 || status >= 300 || (parsed && isWebDriverError(parsed.value))) {
        const detail = parsed && isWebDriverError(parsed.value)
            ? `${parsed.value.error}: ${parsed.value.message ?? ''}`
            : text.slice(0, 300);
        throw new Error(`WebDriver ${options?.method ?? 'GET'} ${pathname} failed (${status}): ${detail}`);
    }
    return (parsed?.value ?? undefined) as T;
}

/**
 * Poll a WebDriver / Appium server `/status` endpoint until it reports ready.
 */
export async function waitForWebDriverReady(baseUrl: string, timeoutMs = 30_000): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    let lastErr: unknown = null;
    while (Date.now() < deadline) {
        try {
            const status = await requestJson<{ ready?: boolean }>(baseUrl, '/status', { timeoutMs: 5_000 });
            if (status?.ready) {
                return;
            }
        } catch (err) {
            lastErr = err;
        }
        await new Promise((resolve) => setTimeout(resolve, 250));
    }
    throw new Error(`WebDriver server at ${baseUrl} did not become ready within ${timeoutMs}ms: ${String(lastErr)}`);
}

/**
 * Minimal zero-dependency W3C WebDriver / Appium REST client built on Node `http`/`https`.
 * Works identically against local Appium XCUITest (iOS Simulator) and remote cloud grids,
 * without undici's 300s default headersTimeout interrupting cold WebDriverAgent builds.
 */
export class WebDriverClient {
    readonly baseUrl: string;
    readonly sessionId: string;

    private constructor(baseUrl: string, sessionId: string) {
        this.baseUrl = baseUrl.replace(/\/$/, '');
        this.sessionId = sessionId;
    }

    static async create(
        baseUrl: string,
        alwaysMatch: Record<string, unknown>,
        timeoutMs = 600_000,
    ): Promise<WebDriverClient> {
        const value = await requestJson<{ sessionId?: string }>(baseUrl, '/session', {
            method: 'POST',
            timeoutMs,
            body: JSON.stringify({
                capabilities: {
                    alwaysMatch,
                },
            }),
        });
        if (!value?.sessionId) {
            throw new Error(`WebDriver /session response missing sessionId: ${JSON.stringify(value)}`);
        }
        return new WebDriverClient(baseUrl, value.sessionId);
    }

    async getWindowRect(): Promise<{ x: number; y: number; width: number; height: number }> {
        return requestJson(this.baseUrl, `/session/${this.sessionId}/window/rect`);
    }

    async performActions(actions: readonly W3cPointerSource[]): Promise<void> {
        if (actions.length === 0) {
            return;
        }
        await requestJson(this.baseUrl, `/session/${this.sessionId}/actions`, {
            method: 'POST',
            body: JSON.stringify({ actions }),
        });
    }

    async releaseActions(): Promise<void> {
        await requestJson(this.baseUrl, `/session/${this.sessionId}/actions`, {
            method: 'DELETE',
        });
    }

    async executeScript<T = unknown>(script: string, args: unknown[] = []): Promise<T> {
        return requestJson<T>(this.baseUrl, `/session/${this.sessionId}/execute/sync`, {
            method: 'POST',
            body: JSON.stringify({ script, args }),
        });
    }

    async takeScreenshot(): Promise<Buffer> {
        const base64 = await requestJson<string>(this.baseUrl, `/session/${this.sessionId}/screenshot`);
        return Buffer.from(base64, 'base64');
    }

    async updateSettings(settings: Record<string, unknown>): Promise<void> {
        await requestJson(this.baseUrl, `/session/${this.sessionId}/appium/settings`, {
            method: 'POST',
            body: JSON.stringify({ settings }),
        });
    }

    async deleteSession(): Promise<void> {
        await requestJson(this.baseUrl, `/session/${this.sessionId}`, {
            method: 'DELETE',
        });
    }
}
