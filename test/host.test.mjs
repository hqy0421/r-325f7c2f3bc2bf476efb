
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pngDimensions } from '../local/cdp.mjs';
import { startServer } from '../local/server.mjs';
import { root } from './session.mjs';

test('local recorder serves immutable content-addressed PNG data', async () => {
  const image = await readFile(join(root, 'art', 'estuary.png'));
  const size = pngDimensions(image);
  assert.deepEqual(size, { width: 720, height: 480 });
  const runtime = join(root, '.runtime', 'host-test');
  const { origin, close } = await startServer({
    site: root, runtime, capture: async () => ({ image, ...size, requestedAt: 10, completedAt: 20 })
  });
  try {
    assert.match(await fetch(origin).then(r => r.text()), /画册换场台账/);
    const unbound = await fetch(origin + '/api/capture', { method: 'POST' });
    assert.equal(unbound.status, 403);
    const saved = await fetch(origin + '/api/capture', {
      method: 'POST',
      headers: { Origin: origin, 'X-Ledger-Capture': 'workbench' }
    });
    assert.equal(saved.status, 201);
    const capture = await saved.json();
    assert.equal(capture.digest, createHash('sha256').update(image).digest('hex'));
    const lookup = await fetch(origin + capture.url);
    assert.deepEqual(Buffer.from(await lookup.arrayBuffer()), image);
    assert.match(lookup.headers.get('cache-control'), /immutable/);
  } finally {
    await close();
  }
});
