'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { WebSocketServer, WebSocket } = require('ws');

const { loadEnvFile } = require('./src/env');
const { BrowserController } = require('./src/browser');
const { Agent } = require('./src/agent');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');

const CONTENT_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function json(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function safeEqual(a, b) {
  const left = Buffer.from(String(a));
  const right = Buffer.from(String(b));
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

/** Optional HTTP basic auth, enabled by ACCESS_PASSWORD. */
function isAuthorized(req) {
  const password = process.env.ACCESS_PASSWORD;
  if (!password) return true;
  const header = req.headers.authorization || '';
  if (!header.startsWith('Basic ')) return false;
  const decoded = Buffer.from(header.slice(6), 'base64').toString('utf8');
  const separator = decoded.indexOf(':');
  const supplied = separator >= 0 ? decoded.slice(separator + 1) : decoded;
  return safeEqual(supplied, password);
}

function serveStatic(req, res, pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    res.writeHead(400);
    res.end('Bad request');
    return;
  }
  const relative = decoded === '/' ? 'index.html' : decoded.replace(/^\/+/, '');
  const file = path.resolve(PUBLIC_DIR, relative);
  if (file !== PUBLIC_DIR && !file.startsWith(`${PUBLIC_DIR}${path.sep}`)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.readFile(file, (error, content) => {
    if (error) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': CONTENT_TYPES[path.extname(file)] || 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    if (req.method === 'HEAD') res.end();
    else res.end(content);
  });
}

async function main() {
  loadEnvFile();

  const clients = new Set();
  const emit = (event) => {
    const payload = JSON.stringify(event);
    for (const ws of clients) {
      if (ws.readyState === WebSocket.OPEN) ws.send(payload);
    }
  };

  let browserState = { url: 'about:blank', title: 'New tab' };
  let lastFrame = null;
  const browser = new BrowserController({
    headless: process.env.HEADLESS !== 'false',
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
    onFrame: (frame) => {
      lastFrame = frame;
      emit({ type: 'frame', data: frame.data, width: frame.width, height: frame.height });
    },
    onState: (state) => {
      browserState = state;
      emit({ type: 'browser', url: state.url, title: state.title });
    },
  });

  const config = {
    baseUrl: process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
    apiKey: process.env.OPENAI_API_KEY || '',
    model: process.env.OPENAI_MODEL || 'gpt-4o-mini',
  };
  const agent = new Agent({ browser, emit, config });

  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url || '/', 'http://localhost').pathname;
    if (!isAuthorized(req)) {
      res.writeHead(401, { 'WWW-Authenticate': 'Basic realm="Browser Agent", charset="UTF-8"' });
      res.end('Authentication required');
      return;
    }
    if (pathname === '/healthz') return json(res, 200, { ok: true });
    if (pathname === '/api/config') {
      return json(res, 200, {
        model: config.model,
        configured: Boolean(config.apiKey),
        headless: process.env.HEADLESS !== 'false',
      });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return json(res, 405, { error: 'Method not allowed' });
    }
    return serveStatic(req, res, pathname);
  });

  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (req, socket, head) => {
    const pathname = new URL(req.url || '/', 'http://localhost').pathname;
    if (pathname !== '/ws' || !isAuthorized(req)) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  });

  wss.on('connection', (ws) => {
    clients.add(ws);
    ws.send(
      JSON.stringify({
        type: 'hello',
        config: { model: config.model, configured: Boolean(config.apiKey) },
        state: browserState,
        busy: agent.busy,
        display: agent.display,
      }),
    );
    if (lastFrame) {
      ws.send(
        JSON.stringify({
          type: 'frame',
          data: lastFrame.data,
          width: lastFrame.width,
          height: lastFrame.height,
        }),
      );
    }

    ws.on('message', (raw) => {
      let message;
      try {
        message = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (message.type === 'chat') {
        const text = typeof message.text === 'string' ? message.text.trim() : '';
        if (!text) return;
        if (!config.apiKey) {
          emit({ type: 'error', message: 'OPENAI_API_KEY is not configured on the server.' });
          return;
        }
        if (agent.busy) {
          emit({ type: 'error', message: 'The agent is already working.' });
          return;
        }
        agent.chat(text).catch(() => {});
      } else if (message.type === 'stop') {
        agent.stop();
      } else if (message.type === 'new_chat') {
        try {
          agent.reset();
          emit({ type: 'reset' });
        } catch (error) {
          emit({ type: 'error', message: error.message });
        }
      } else if (message.type === 'navigate') {
        browser.goto(message.url).catch((error) => emit({ type: 'error', message: error.message }));
      }
    });
    ws.on('close', () => clients.delete(ws));
    ws.on('error', () => clients.delete(ws));
  });

  await browser.launch();

  const port = Number(process.env.PORT) || 4173;
  const host = process.env.HOST || '0.0.0.0';
  server.listen(port, host, () => {
    console.log(`[browser-agent] Listening on http://${host}:${port}`);
  });

  let closing = false;
  const shutdown = async () => {
    if (closing) return;
    closing = true;
    for (const ws of clients) ws.close();
    wss.close();
    server.close();
    await browser.close().catch(() => {});
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`[browser-agent] ${error.stack || error.message}`);
    process.exit(1);
  });
}

module.exports = { main, isAuthorized };
