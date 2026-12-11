// Render the generated HTML deliverables in headless Chromium: verify images/tabs
// and save full-page PNG previews next to the deliverables.
import { writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { launchChromium } from '../local/browser.mjs';
import { pngDimensions } from '../local/cdp.mjs';

const root = '/workspace';
const D = join(root, 'deliverables');
const runtime = join(root, '.runtime', 'ledger-preview');
await mkdir(runtime, { recursive: true });
const browser = await launchChromium({ runtime, headless: true, width: 1280, height: 1000 });
const page = browser.page;
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function render(file, outPng) {
  const url = 'file://' + join(D, file);
  await page.send('Page.navigate', { url });
  await sleep(800);
  await page.evaluate(`(async () => {
    await Promise.all([...document.images].map(img => img.complete ? Promise.resolve() : new Promise(res => { img.onload = img.onerror = res; })));
  })()`);
  const checks = await page.evaluate(`(() => ({
    title: document.title,
    images: [...document.images].map(img => ({ src: img.getAttribute('src').slice(0, 60), ok: img.naturalWidth > 0, w: img.naturalWidth })),
    tabs: document.querySelectorAll('[data-tab]').length,
    panes: document.querySelectorAll('.stage-pane').length,
    rows: document.querySelectorAll('table tbody tr').length,
    bodyHeight: document.body.scrollHeight
  }))()`);
  // exercise every stage tab on the comparison page
  if (file.includes('对照表')) {
    for (const key of ['coexist', 'arrival', 'old']) {
      await page.evaluate(`document.querySelector('[data-tab="${key}"]').click()`);
      await sleep(120);
      const active = await page.evaluate(`document.querySelector('.stage-pane.active')?.dataset.stage`);
      if (active !== key) throw new Error('tab did not activate ' + key + ' got ' + active);
    }
    await page.evaluate(`document.querySelector('[data-tab="old"]').click()`);
    await sleep(200);
  }
  const shot = await page.send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: true });
  const buf = Buffer.from(shot.data, 'base64');
  const dims = pngDimensions(buf);
  await writeFile(join(D, outPng), buf);
  console.log('RENDER', file, '->', outPng, dims.width + 'x' + dims.height, buf.length, 'bytes');
  console.log('  images:', checks.images.length, 'allOk=', checks.images.every(i => i.ok), checks.images.filter(i => !i.ok));
  console.log('  tabs/panes/rows:', checks.tabs, checks.panes, checks.rows, 'bodyHeight', checks.bodyHeight);
  return checks;
}

try {
  await render('对照表.html', 'preview-对照表.png');
  await render('刊样.html', 'preview-刊样.png');
  console.log('PREVIEW_OK');
} catch (e) {
  console.error('PREVIEW_FAIL', e);
  process.exitCode = 1;
} finally {
  await browser.close();
}
