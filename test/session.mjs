
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { mkdir, mkdtemp } from 'node:fs/promises';
import { startServer } from '../local/server.mjs';
import { launchChromium } from '../local/browser.mjs';

export const root = fileURLToPath(new URL('../', import.meta.url));

export async function waitFor(page, expression, seconds = 12) {
  const deadline = Date.now() + seconds * 1000;
  while (Date.now() < deadline) {
    if (await page.evaluate(expression)) {
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 32));
  }
  throw new Error('Timed out waiting for ' + expression);
}

export async function openSession(options = {}) {
  const runtimeRoot = join(root, '.runtime');
  await mkdir(runtimeRoot, { recursive: true });
  const runtime = await mkdtemp(join(runtimeRoot, 'verification-'));
  const browser = await launchChromium({ runtime, headless: true, ...options });
  let server;
  try {
    server = await startServer({ site: root, runtime, capture: browser.capture });
    await browser.page.send('Emulation.setEmulatedMedia', { features: [{
      name: 'prefers-reduced-motion', value: options.reducedMotion ? 'reduce' : 'no-preference'
    }] });
    await browser.navigate(server.origin);
    await waitFor(browser.page, "document.querySelectorAll('[data-plate]').length===9");
    return {
      ...browser,
      origin: server.origin,
      runtime,
      async close() {
        await server.close();
        await browser.close();
      }
    };
  } catch (error) {
    await server?.close();
    await browser.close();
    throw error;
  }
}

export const workspace = "JSON.parse(localStorage.getItem('view-transition-ledger/session-v1'))";
export const firstTake = workspace + '?.takes[0]';
