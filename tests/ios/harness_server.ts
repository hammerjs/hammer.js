import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { rolldown } from 'rolldown';
import type { RpcEnvelope, RpcOp, RpcRequestMap, RpcResponseMap } from './harness_protocol.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const clientEntry = path.join(__dirname, 'harness_client.ts');

const HARNESS_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<title>Hammer.js iOS Safari Harness</title>
</head>
<body>
<script type="module" src="/bundle.js"></script>
</body>
</html>
`;

async function readBody(req: IncomingMessage): Promise<string> {
    const chunks: Buffer[] = [];
    for await (const chunk of req) {
        chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    }
    return Buffer.concat(chunks).toString('utf8');
}

interface PendingRpc {
    resolve: (value: unknown) => void;
    reject: (err: Error) => void;
    timer: ReturnType<typeof setTimeout>;
}

/**
 * Local zero-dependency HTTP + long-poll RPC server that bundles `harness_client.ts` via Rolldown
 * and bridges Node tests to real Mobile Safari without relying on Appium's flaky WEBVIEW debugger.
 */
export class HarnessServer {
    readonly url: string;
    readonly port: number;
    private readonly server: Server;
    private readonly bundleJs: string;
    private readonly verbose: boolean;
    private nextRpcId = 1;
    private readonly commandQueue: RpcEnvelope[] = [];
    private readonly pendingRpcs = new Map<number, PendingRpc>();
    private activePollRes: ServerResponse | null = null;
    private activePollTimer: ReturnType<typeof setTimeout> | null = null;
    private clientConnected = false;
    private clientWaiters: Array<{ resolve: () => void; reject: (err: Error) => void; timer: ReturnType<typeof setTimeout> }> = [];
    readonly browserErrors: string[] = [];

    private constructor(server: Server, port: number, bundleJs: string, verbose: boolean) {
        this.server = server;
        this.port = port;
        this.url = `http://127.0.0.1:${port}/`;
        this.bundleJs = bundleJs;
        this.verbose = verbose;
    }

    get isConnected(): boolean {
        return this.clientConnected;
    }

    static async start(host = '127.0.0.1', port = 0, options?: { verbose?: boolean }): Promise<HarnessServer> {
        const build = await rolldown({ input: clientEntry });
        const { output } = await build.generate({ format: 'esm' });
        await build.close();
        const bundleJs = output[0].code;

        const server = createServer();
        await new Promise<void>((resolve, reject) => {
            server.once('error', reject);
            server.listen(port, host, () => {
                server.off('error', reject);
                resolve();
            });
        });

        const addr = server.address() as AddressInfo;
        const instance = new HarnessServer(server, addr.port, bundleJs, options?.verbose ?? false);
        server.on('request', (req, res) => {
            void instance.handleRequest(req, res);
        });
        return instance;
    }

    private markConnected(): void {
        if (!this.clientConnected) {
            this.clientConnected = true;
            if (this.verbose) {
                console.info(`[ios-safari] Harness client connected via /next (${this.url})`);
            }
            for (const w of this.clientWaiters) {
                clearTimeout(w.timer);
                w.resolve();
            }
            this.clientWaiters = [];
        }
    }

    private flushQueue(): void {
        if (!this.activePollRes || this.commandQueue.length === 0) {
            return;
        }
        const env = this.commandQueue.shift()!;
        const res = this.activePollRes;
        this.activePollRes = null;
        if (this.activePollTimer) {
            clearTimeout(this.activePollTimer);
            this.activePollTimer = null;
        }
        const payload = JSON.stringify(env);
        res.writeHead(200, {
            'content-type': 'application/json; charset=utf-8',
            'content-length': Buffer.byteLength(payload),
            'cache-control': 'no-store',
        });
        res.end(payload);
    }

    private async handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
        const pathname = (req.url ?? '/').split('?')[0];

        if (req.method === 'GET' && pathname === '/') {
            if (this.verbose) {
                console.info(`[ios-safari] HTTP GET ${req.url ?? '/'} (UA=${req.headers['user-agent'] ?? 'unknown'})`);
            }
            res.writeHead(200, {
                'content-type': 'text/html; charset=utf-8',
                'content-length': Buffer.byteLength(HARNESS_HTML),
                'cache-control': 'no-store',
            });
            res.end(HARNESS_HTML);
            return;
        }

        if (req.method === 'GET' && pathname === '/bundle.js') {
            const byteLength = Buffer.byteLength(this.bundleJs);
            if (this.verbose) {
                console.info(`[ios-safari] HTTP GET /bundle.js (${byteLength} bytes)`);
            }
            res.writeHead(200, {
                'content-type': 'application/javascript; charset=utf-8',
                'content-length': byteLength,
                'cache-control': 'no-store',
            });
            res.end(this.bundleJs);
            return;
        }

        if (req.method === 'GET' && pathname === '/next') {
            this.markConnected();
            if (this.activePollRes) {
                this.activePollRes.writeHead(204);
                this.activePollRes.end();
                this.activePollRes = null;
            }
            if (this.activePollTimer) {
                clearTimeout(this.activePollTimer);
                this.activePollTimer = null;
            }
            this.activePollRes = res;
            req.once('close', () => {
                if (this.activePollRes === res) {
                    this.activePollRes = null;
                    if (this.activePollTimer) {
                        clearTimeout(this.activePollTimer);
                        this.activePollTimer = null;
                    }
                }
            });
            this.activePollTimer = setTimeout(() => {
                if (this.activePollRes === res) {
                    this.activePollRes = null;
                    this.activePollTimer = null;
                    res.writeHead(204);
                    res.end();
                }
            }, 25_000);
            this.flushQueue();
            return;
        }

        if (req.method === 'POST' && pathname === '/reply') {
            const body = await readBody(req);
            const payload = JSON.parse(body) as { id: number; ok: boolean; value?: unknown; error?: string };
            const pending = this.pendingRpcs.get(payload.id);
            if (pending) {
                this.pendingRpcs.delete(payload.id);
                clearTimeout(pending.timer);
                if (payload.ok) {
                    pending.resolve(payload.value);
                } else {
                    pending.reject(new Error(`iOS Safari RPC error: ${payload.error ?? 'unknown error'}`));
                }
            }
            res.writeHead(204);
            res.end();
            return;
        }

        if (req.method === 'POST' && pathname === '/error') {
            const body = await readBody(req);
            try {
                const { message } = JSON.parse(body) as { message?: string };
                if (message) {
                    this.browserErrors.push(message);
                    console.error(`[ios-safari] ${message}`);
                }
            } catch {
                // Ignore malformed error payload
            }
            res.writeHead(204);
            res.end();
            return;
        }

        res.writeHead(404);
        res.end('Not Found');
    }

    async waitForClient(timeoutMs = 30_000): Promise<void> {
        if (this.clientConnected) {
            return;
        }
        return new Promise<void>((resolve, reject) => {
            const timer = setTimeout(() => {
                this.clientWaiters = this.clientWaiters.filter((w) => w.resolve !== resolve);
                reject(new Error(`Mobile Safari did not connect to ${this.url} within ${timeoutMs}ms`));
            }, timeoutMs);
            this.clientWaiters.push({ resolve, reject, timer });
        });
    }

    async call<K extends RpcOp>(
        op: K,
        params: RpcRequestMap[K],
        timeoutMs = 15_000,
    ): Promise<RpcResponseMap[K]> {
        const id = this.nextRpcId++;
        const envelope: RpcEnvelope<K> = { id, op, params };
        return new Promise<RpcResponseMap[K]>((resolve, reject) => {
            const timer = setTimeout(() => {
                this.pendingRpcs.delete(id);
                reject(new Error(`iOS Safari RPC "${op}" timed out after ${timeoutMs}ms`));
            }, timeoutMs);
            this.pendingRpcs.set(id, {
                resolve: resolve as (value: unknown) => void,
                reject,
                timer,
            });
            this.commandQueue.push(envelope);
            this.flushQueue();
        });
    }

    async close(): Promise<void> {
        if (this.activePollTimer) {
            clearTimeout(this.activePollTimer);
            this.activePollTimer = null;
        }
        if (this.activePollRes) {
            this.activePollRes.writeHead(204);
            this.activePollRes.end();
            this.activePollRes = null;
        }
        for (const pending of this.pendingRpcs.values()) {
            clearTimeout(pending.timer);
            pending.reject(new Error('HarnessServer closed'));
        }
        this.pendingRpcs.clear();
        for (const w of this.clientWaiters) {
            clearTimeout(w.timer);
            w.reject(new Error('HarnessServer closed'));
        }
        this.clientWaiters = [];

        await new Promise<void>((resolve) => {
            this.server.close(() => resolve());
        });
    }
}
