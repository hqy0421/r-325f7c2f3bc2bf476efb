
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { launchChromium } from './browser.mjs';
import { startServer } from './server.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const runtime = resolve(root, '.runtime');
const port = Number(process.env.LEDGER_PORT ?? 41731);
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  throw new Error('LEDGER_PORT must be an available port number.');
}

const chromium = await launchChromium({ runtime });
let server;
let closed;
function close() {
  return closed ??= Promise.allSettled([server?.close(), chromium.close()]);
}
process.once('SIGINT', close);
process.once('SIGTERM', close);
try {
  server = await startServer({ site: root, runtime, port, capture: chromium.capture });
  console.log('ViewTransitionLedger: ' + server.origin);
  await chromium.navigate(server.origin);
  await chromium.exited;
} finally {
  await close();
}
