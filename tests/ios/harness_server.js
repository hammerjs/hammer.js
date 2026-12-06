import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..');
const hammerMinPath = path.join(rootDir, 'hammer.min.js');
const clientPath = path.join(__dirname, 'harness_client.js');

const HARNESS_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1">
<title>Hammer.js iOS Safari Harness</title>
</head>
<body>
<script src="/hammer.min.js"></script>
<script src="/harness_client.js"></script>
</body>
</html>
`;

async function readBody(req) {
    const chunks = [];
    for await (const chunk of req) {
        chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    }
    return Buffer.concat(chunks).toString('utf8');
}

/**
 * Local zero-dependency HTTP + long-poll RPC server that serves built `hammer.min.js`
 * and `harness_client.js` directly to real Mobile Safari without relying on a bundler
 * or Appium's flaky WEBVIEW debugger.
 */
export class HarnessServer {
    constructor(server, port, hammerJs, clientJs, verbose) {
        this.server = server;
        this.port = port;
        this.url = `http://127.0.0.1:${port}/`;
        this.hammerJs = hammerJs;
        this.clientJs = clientJs;
        this.verbose = verbose;
        this.nextRpcId = 1;
        this.commandQueue = [];
        this.pendingRpcs = new Map();
        this.activePollRes = null;
        this.activePollTimer = null;
        this.clientConnected = false;
        this.clientWaiters = [];
        this.browserErrors = [];
    }

    get isConnected() {
        return this.clientConnected;
    }

    static async start(host = '127.0.0.1', port = 0, options) {
        const hammerJs = readFileSync(hammerMinPath, 'utf8');
        const clientJs = readFileSync(clientPath, 'utf8');

        const server = createServer();
        await new Promise((resolve, reject) => {
            server.once('error', reject);
            server.listen(port, host, () => {
                server.off('error', reject);
                resolve();
            });
        });

        const addr = server.address();
        const instance = new HarnessServer(server, addr.port, hammerJs, clientJs, options?.verbose ?? false);
        server.on('request', (req, res) => {
            instance.handleRequest(req, res).catch((err) => {
                if (!res.headersSent) {
                    res.writeHead(500);
                }
                if (!res.writableEnded) {
                    res.end(String(err?.message ?? err));
                }
            });
        });
        return instance;
    }

    markConnected() {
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

    flushQueue() {
        if (!this.activePollRes || this.commandQueue.length === 0) {
            return;
        }
        const env = this.commandQueue.shift();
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

    async handleRequest(req, res) {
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

        if (req.method === 'GET' && pathname === '/hammer.min.js') {
            const byteLength = Buffer.byteLength(this.hammerJs);
            res.writeHead(200, {
                'content-type': 'application/javascript; charset=utf-8',
                'content-length': byteLength,
                'cache-control': 'no-store',
            });
            res.end(this.hammerJs);
            return;
        }

        if (req.method === 'GET' && pathname === '/harness_client.js') {
            const byteLength = Buffer.byteLength(this.clientJs);
            res.writeHead(200, {
                'content-type': 'application/javascript; charset=utf-8',
                'content-length': byteLength,
                'cache-control': 'no-store',
            });
            res.end(this.clientJs);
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
            let payload;
            try {
                payload = JSON.parse(body);
            } catch {
                res.writeHead(400);
                res.end('invalid JSON');
                return;
            }
            if (!payload || typeof payload !== 'object') {
                res.writeHead(400);
                res.end('invalid reply payload');
                return;
            }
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
                const { message } = JSON.parse(body);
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

    async waitForClient(timeoutMs = 30_000) {
        if (this.clientConnected) {
            return;
        }
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                this.clientWaiters = this.clientWaiters.filter((w) => w.resolve !== resolve);
                reject(new Error(`Mobile Safari did not connect to ${this.url} within ${timeoutMs}ms`));
            }, timeoutMs);
            this.clientWaiters.push({ resolve, reject, timer });
        });
    }

    async call(op, params, timeoutMs = 15_000) {
        const id = this.nextRpcId++;
        const envelope = { id, op, params };
        return new Promise((resolve, reject) => {
            const timer = setTimeout(() => {
                this.pendingRpcs.delete(id);
                const qIdx = this.commandQueue.indexOf(envelope);
                if (qIdx !== -1) {
                    this.commandQueue.splice(qIdx, 1);
                }
                reject(new Error(`iOS Safari RPC "${op}" timed out after ${timeoutMs}ms`));
            }, timeoutMs);
            this.pendingRpcs.set(id, { resolve, reject, timer });
            this.commandQueue.push(envelope);
            this.flushQueue();
        });
    }

    async close() {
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

        await new Promise((resolve) => {
            this.server.close(() => resolve());
            if (typeof this.server.closeAllConnections === 'function') {
                this.server.closeAllConnections();
            }
        });
    }
}
