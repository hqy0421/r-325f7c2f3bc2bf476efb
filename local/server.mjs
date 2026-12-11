
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { MediaStore } from './media-store.mjs';

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.png': 'image/png'
};

function send(response, code, type, body, options = {}) {
  response.writeHead(code, {
    'Content-Type': type,
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': options.cache ?? 'no-store',
    'X-Content-Type-Options': 'nosniff'
  });
  response.end(options.head ? undefined : body);
}

function json(response, code, document) {
  send(response, code, 'application/json; charset=utf-8', JSON.stringify(document));
}

function staticPath(pathname) {
  if (pathname === '/') {
    return 'index.html';
  }
  if (['/theme.css', '/desk.js', '/favicon.png'].includes(pathname)) {
    return pathname.slice(1);
  }
  if (/^\/(?:gallery|transition|capture|analysis|review|publish)\/[a-z-]+\.(?:js|css)$/.test(pathname)) {
    return pathname.slice(1);
  }
  if (/^\/art\/[a-z-]+\.png$/.test(pathname)) {
    return pathname.slice(1);
  }
  return null;
}

export async function startServer({ site, runtime, capture, port = 0 }) {
  const media = new MediaStore(join(runtime, 'media'));
  let origin;
  let activeCapture;
  const server = createServer(async (request, response) => {
    if (!origin || request.headers.host !== new URL(origin).host) {
      return json(response, 421, { error: 'Use the local workbench address.' });
    }
    const url = new URL(request.url, origin);
    try {
      if (url.pathname === '/api/capture' && request.method === 'POST') {
        if (request.headers.origin !== origin || request.headers['x-ledger-capture'] !== 'workbench') {
          return json(response, 403, { error: 'Open the recorder workbench before taking a screenshot.' });
        }
        if (!capture) {
          return json(response, 503, { error: 'The live recorder is offline.' });
        }
        if (activeCapture) {
          return json(response, 409, { error: 'The browser is still exposing the preceding image.' });
        }
        activeCapture = capture(origin).then(image => media.storeCapture(image));
        try {
          return json(response, 201, await activeCapture);
        } finally {
          activeCapture = null;
        }
      }
      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return json(response, 405, { error: 'Method unavailable.' });
      }
      const options = { head: request.method === 'HEAD' };
      const mediaMatch = url.pathname.match(/^\/media\/([a-f0-9]{64})\.png$/);
      if (mediaMatch) {
        const bytes = await media.read(mediaMatch[1]);
        if (bytes) {
          return send(response, 200, mime['.png'], bytes, { ...options, cache: 'private, max-age=31536000, immutable' });
        }
      }
      const relative = staticPath(url.pathname);
      if (relative) {
        const bytes = await readFile(join(site, relative));
        return send(response, 200, mime[extname(relative)], bytes, options);
      }
      return json(response, 404, { error: 'This workbench resource is unavailable.' });
    } catch (error) {
      return json(response, error.code === 'ENOENT' ? 404 : 500, {
        error: url.pathname === '/api/capture' ? error.message : 'This workbench resource is unavailable.'
      });
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', resolve);
  });
  origin = 'http://127.0.0.1:' + server.address().port;
  return {
    origin,
    close: () => new Promise(resolve => {
      server.close(resolve);
      server.closeAllConnections();
    })
  };
}
