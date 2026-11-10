import { readFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ALLOWED_PORT, OTHER_ORIGIN, OTHER_PORT } from './constants.ts';

const appDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'app');

// The only files the "allowed" server hands out. Anything else is a 404.
const PAGES: Record<string, { file: string; type: string }> = {
  '/': { file: 'index.html', type: 'text/html; charset=utf-8' },
  '/injected.html': { file: 'injected.html', type: 'text/html; charset=utf-8' },
  '/probe.js': { file: 'probe.js', type: 'text/javascript; charset=utf-8' },
};

// A 1x1 transparent PNG.
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

function render(file: string): string {
  return readFileSync(path.join(appDir, file), 'utf8').replaceAll('{{OTHER_ORIGIN}}', OTHER_ORIGIN);
}

/** The host a target is allowed to visit. Serves a few synthetic pages. */
export function createAllowedServer(): Server {
  return createServer((request, response) => {
    const { pathname } = new URL(request.url ?? '/', 'http://fixture.local');
    const page = PAGES[pathname];
    if (!page) {
      response.writeHead(404, { 'content-type': 'text/plain' }).end('Not found');
      return;
    }
    response.writeHead(200, { 'content-type': page.type }).end(render(page.file));
  });
}

/**
 * A host outside the allow list. It counts the requests it receives per path, and it sends CORS
 * headers, so a page script could read its answers if the guard did not stop the request.
 */
export function createOtherServer(): Server {
  const hits = new Map<string, number>();
  return createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://fixture.local');

    if (url.pathname === '/__hits') {
      const count = hits.get(url.searchParams.get('path') ?? '') ?? 0;
      response
        .writeHead(200, { 'content-type': 'application/json' })
        .end(JSON.stringify({ count }));
      return;
    }

    hits.set(url.pathname, (hits.get(url.pathname) ?? 0) + 1);
    const headers = { 'access-control-allow-origin': '*' };
    if (url.pathname.endsWith('.json')) {
      response
        .writeHead(200, { ...headers, 'content-type': 'application/json' })
        .end('{"ok":true}');
    } else if (url.pathname.endsWith('.png')) {
      response.writeHead(200, { ...headers, 'content-type': 'image/png' }).end(PIXEL);
    } else {
      response
        .writeHead(200, { ...headers, 'content-type': 'text/html; charset=utf-8' })
        .end('<!doctype html><title>Other host</title><h1>Other host</h1>');
    }
  });
}

function listen(server: Server, port: number, host: string): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, resolve);
  });
}

/** Starts both servers on loopback. The other host starts first, so "allowed is up" means both are. */
export async function startFixtureServers(): Promise<{ close: () => Promise<void> }> {
  const other = createOtherServer();
  const allowed = createAllowedServer();
  await listen(other, OTHER_PORT, '127.0.0.1');
  await listen(allowed, ALLOWED_PORT, 'localhost');
  return {
    close: () =>
      new Promise((resolve) => {
        allowed.close(() => other.close(() => resolve()));
      }),
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await startFixtureServers();
  console.log(`Fixture app on http://localhost:${ALLOWED_PORT} (other host on ${OTHER_ORIGIN})`);
}
