import type { W3cPointerSource } from './w3c_actions.ts';

interface WebDriverResponse<T = unknown> {
    value: T;
}

interface WebDriverErrorValue {
    error?: string;
    message?: string;
}

function isWebDriverError(value: unknown): value is WebDriverErrorValue {
    return typeof value === 'object' && value !== null && 'error' in value;
}

async function requestJson<T>(
    baseUrl: string,
    pathname: string,
    init?: RequestInit,
): Promise<T> {
    const url = `${baseUrl.replace(/\/$/, '')}${pathname}`;
    const res = await fetch(url, {
        ...init,
        headers: {
            'content-type': 'application/json; charset=utf-8',
            ...init?.headers,
        },
    });
    const text = await res.text();
    let parsed: WebDriverResponse<T> | undefined;
    try {
        parsed = text ? (JSON.parse(text) as WebDriverResponse<T>) : undefined;
    } catch {
        throw new Error(`WebDriver ${init?.method ?? 'GET'} ${pathname} returned non-JSON (${res.status}): ${text.slice(0, 300)}`);
    }
    if (!res.ok || (parsed && isWebDriverError(parsed.value))) {
        const detail = parsed && isWebDriverError(parsed.value)
            ? `${parsed.value.error}: ${parsed.value.message ?? ''}`
            : text.slice(0, 300);
        throw new Error(`WebDriver ${init?.method ?? 'GET'} ${pathname} failed (${res.status}): ${detail}`);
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
            const status = await requestJson<{ ready?: boolean }>(baseUrl, '/status');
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
 * Minimal zero-dependency W3C WebDriver / Appium REST client built on Node `fetch()`.
 * Works identically against local Appium XCUITest (iOS Simulator) and remote cloud grids.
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
    ): Promise<WebDriverClient> {
        const value = await requestJson<{ sessionId?: string }>(baseUrl, '/session', {
            method: 'POST',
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

    async deleteSession(): Promise<void> {
        await requestJson(this.baseUrl, `/session/${this.sessionId}`, {
            method: 'DELETE',
        });
    }
}
