// Task driver: operate the real ViewTransitionLedger workbench headlessly via its
// own CDP harness. Sequence mandated by the task card:
//   1) record 展墙 -> 目录 with recipe 叠印 (wash), pin it as reference
//   2) restore the wall starting view through the workbench's own storage
//      preferences (no extra rehearsal is recorded) and record the same
//      direction with 快换 (cut)
//   3) run the workbench's own 样张 / 报单 exports and capture their bytes
//   4) collect full frame data, real PNG exposures and in-page pixel metrics
// All rehearsal records and PNGs are produced by the app itself.
import { mkdir, writeFile, copyFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchChromium } from '../local/browser.mjs';
import { startServer } from '../local/server.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const outDir = join(root, 'task', 'out');
const mediaOut = join(root, 'deliverables', 'media');
const runtime = join(root, '.runtime', 'ledger-task');
await mkdir(outDir, { recursive: true });
await mkdir(mediaOut, { recursive: true });

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

const browser = await launchChromium({ runtime, headless: true, width: 1300, height: 900 });
const server = await startServer({ site: root, runtime, capture: browser.capture });
const page = browser.page;
const origin = server.origin;

const evalJs = expression => page.evaluate(expression);
async function waitFor(expression, timeoutMs = 45000, label = 'expression') {
  const deadline = Date.now() + timeoutMs;
  let last = 'no attempt';
  while (Date.now() < deadline) {
    try {
      const value = await evalJs(expression);
      if (value) return value;
      last = 'falsy: ' + String(value);
    } catch (error) {
      last = error.message;
    }
    await sleep(120);
  }
  throw new Error('Timed out waiting for ' + label + ' :: ' + last);
}
const click = selector => evalJs(`document.querySelector(${JSON.stringify(selector)}).click()`);
const workspace = () => evalJs("JSON.parse(localStorage.getItem('view-transition-ledger/session-v1'))");

const result = {
  startedAt: new Date().toISOString(),
  origin,
  browser: null,
  sequence: [],
  workspace: null,
  comparisonDom: null,
  downloads: {},
  media: [],
  pixel: null,
  errors: []
};

try {
  result.browser = await browser.version;
  await page.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }]
  });
  await browser.navigate(origin);
  await waitFor(`document.querySelectorAll('[data-plate]').length === 9`, 20000, 'nine plates');

  // --- Shared preconditions: identical direction target, plate, paper, format ---
  await evalJs(`(() => {
    const plate = document.querySelector('button[data-plate="breakwater"]');
    if (plate.getAttribute('aria-pressed') !== 'true') plate.click();
    const paper = document.querySelector('#paper'); paper.value = 'ivory';
    paper.dispatchEvent(new Event('change', { bubbles: true }));
    const format = document.querySelector('#format'); format.value = 'flow';
    format.dispatchEvent(new Event('change', { bubbles: true }));
    const shared = document.querySelector('#enable-shared');
    if (!shared.checked) shared.click();
    const recipe = document.querySelector('#recipe'); recipe.value = 'wash';
    recipe.dispatchEvent(new Event('change', { bubbles: true }));
    return {
      recipe: document.querySelector('#recipe').value,
      wallPressed: document.querySelector('button[data-view-target="wall"]').getAttribute('aria-pressed'),
      plate: document.querySelector('#plate-grid [aria-pressed="true"]')?.dataset.plate
    };
  })()`).then(v => result.sequence.push({ step: 'preconditions', ...v }));

  // --- Take A: reference rehearsal, 展墙 -> 目录, 叠印 wash ---
  await click('button[data-view-target="index"]');
  await waitFor(`(() => {
    const w = JSON.parse(localStorage.getItem('view-transition-ledger/session-v1'));
    const t = w.takes[0];
    return w.takes.length === 1 && t && t.result.ended === 'finished'
      && t.direction.from === 'wall' && t.direction.to === 'index'
      && t.context.recipe === 'wash' && t.images.before?.media && t.images.after?.media;
  })()`, 45000, 'wash take A finished with endpoints');
  await sleep(250);
  let ws = await workspace();
  const A = ws.takes[0];
  result.sequence.push({ step: 'take-A-wash', id: A.id, created: A.created, direction: A.direction, context: A.context,
    frameCount: A.frames.length, playFrames: A.frames.filter(f => f.phase === 'play').length,
    events: A.events, images: Object.fromEntries(Object.entries(A.images).map(([k, s]) => [k, {
      at: s.at, observedThrough: s.observedThrough, digest: s.media?.digest, bytes: s.media?.bytes
    }])) });

  // --- Pin A as reference ---
  await click('#pin-reference');
  await waitFor(`JSON.parse(localStorage.getItem('view-transition-ledger/session-v1')).reference === ${JSON.stringify(A.id)}`,
    10000, 'reference pinned to A');
  await sleep(150);
  ws = await workspace();
  result.sequence.push({ step: 'pin-reference', reference: ws.reference, button: await evalJs(`document.querySelector('#pin-reference').textContent`) });

  // --- Return the workbench to the wall start via its own persisted preferences,
  //     switching the recipe to cut, then reload (no extra rehearsal is recorded) ---
  const stored = await evalJs(`localStorage.getItem('view-transition-ledger/session-v1')`);
  const persisted = JSON.parse(stored);
  persisted.preferences = persisted.preferences || {};
  persisted.preferences.gallery = {
    view: 'wall', selected: 'breakwater', paper: 'ivory', format: 'flow', shared: true, revision: 0
  };
  persisted.preferences.recipe = 'cut';
  await evalJs(`localStorage.setItem('view-transition-ledger/session-v1', ${JSON.stringify(JSON.stringify(persisted))})`);
  await page.send('Page.reload', { ignoreCache: true });
  await waitFor(`document.querySelectorAll('[data-plate]').length === 9
    && document.querySelector('#recipe').value === 'cut'
    && document.querySelector('button[data-view-target="wall"]').getAttribute('aria-pressed') === 'true'
    && JSON.parse(localStorage.getItem('view-transition-ledger/session-v1')).reference === ${JSON.stringify(A.id)}`,
    20000, 'reload at wall with cut recipe and reference intact');
  result.sequence.push({ step: 'reload-for-cut', recipe: await evalJs(`document.querySelector('#recipe').value`) });

  // --- Take B: same direction 展墙 -> 目录, 快换 cut ---
  await click('button[data-view-target="index"]');
  await waitFor(`(() => {
    const w = JSON.parse(localStorage.getItem('view-transition-ledger/session-v1'));
    const t = w.takes[0];
    return w.takes.length === 2 && t && t.result.ended === 'finished'
      && t.direction.from === 'wall' && t.direction.to === 'index'
      && t.context.recipe === 'cut' && t.images.before?.media && t.images.middle?.media && t.images.after?.media;
  })()`, 45000, 'cut take B finished with all three exposures');
  await sleep(250);
  ws = await workspace();
  const B = ws.takes[0];
  result.sequence.push({ step: 'take-B-cut', id: B.id, created: B.created, direction: B.direction, context: B.context,
    frameCount: B.frames.length, playFrames: B.frames.filter(f => f.phase === 'play').length,
    events: B.events, images: Object.fromEntries(Object.entries(B.images).map(([k, s]) => [k, {
      at: s.at, observedThrough: s.observedThrough, digest: s.media?.digest, bytes: s.media?.bytes
    }])) });
  result.workspace = ws;

  // --- Capture the workbench's own comparison panel (first-segment frame table) ---
  await waitFor(`document.querySelector('#reference-comparison table')`, 10000, 'comparison table rendered');
  result.comparisonDom = await evalJs(`(() => {
    const panel = document.querySelector('#reference-comparison');
    return {
      text: panel.innerText,
      checks: [...panel.querySelectorAll('.comparison-checks .metric')].map(m => ({
        label: m.querySelector('dt')?.textContent, value: m.querySelector('dd')?.textContent
      })),
      rows: [...panel.querySelectorAll('table tbody tr')].map(tr => [...tr.cells].map(td => td.textContent))
    };
  })()`);

  // --- Intercept the app's own downloads (样张 HTML + 报单 JSON) ---
  await evalJs(`(() => {
    window.__capturedDownloads = {};
    const originalClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
      const name = this.download || '';
      if (name.endsWith('.html') || name.endsWith('.json')) {
        window.__capturedDownloads[name] = fetch(this.href).then(r => r.text());
        return;
      }
      return originalClick.call(this);
    };
  })()`);

  await click('#print-sheet');
  await waitFor(`Object.keys(window.__capturedDownloads).some(k => k.endsWith('.html'))`, 20000, 'folio download produced');
  await sleep(400);
  const folioKey = await evalJs(`Object.keys(window.__capturedDownloads).find(k => k.endsWith('.html'))`);
  result.downloads[folioKey] = await evalJs(`window.__capturedDownloads[${JSON.stringify(folioKey)}]`);

  await click('#save-receipt');
  await waitFor(`Object.keys(window.__capturedDownloads).some(k => k.endsWith('.json') && k.includes(${JSON.stringify(B.id.slice(0, 8))}))`,
    10000, 'B receipt download');
  const receiptBKey = await evalJs(`Object.keys(window.__capturedDownloads).find(k => k.endsWith('.json') && k.includes(${JSON.stringify(B.id.slice(0, 8))}))`);
  result.downloads[receiptBKey] = await evalJs(`window.__capturedDownloads[${JSON.stringify(receiptBKey)}]`);

  // Select A in the history and export its receipt too
  await click(`[data-take="${A.id}"]`);
  await sleep(300);
  await click('#save-receipt');
  await waitFor(`Object.keys(window.__capturedDownloads).some(k => k.endsWith('.json') && k.includes(${JSON.stringify(A.id.slice(0, 8))}))`,
    10000, 'A receipt download');
  const receiptAKey = await evalJs(`Object.keys(window.__capturedDownloads).find(k => k.endsWith('.json') && k.includes(${JSON.stringify(A.id.slice(0, 8))}))`);
  result.downloads[receiptAKey] = await evalJs(`window.__capturedDownloads[${JSON.stringify(receiptAKey)}]`);

  // --- Copy the genuine content-addressed PNG exposures beside the deliverables ---
  const roles = [[A, 'A-wash-ref'], [B, 'B-cut']];
  for (const [take, role] of roles) {
    for (const key of ['before', 'middle', 'after']) {
      const shot = take.images[key];
      if (!shot?.media) {
        result.media.push({ role, takeId: take.id, key, missing: true });
        continue;
      }
      const digest = shot.media.digest;
      const src = join(runtime, 'media', digest + '.png');
      const file = `${role}-${key}.png`;
      await copyFile(src, join(mediaOut, file));
      result.media.push({
        role, takeId: take.id, key, file: 'media/' + file, digest,
        at: shot.at, observedThrough: shot.observedThrough,
        bytes: shot.media.bytes, width: shot.media.width, height: shot.media.height,
        viewBox: shot.layout?.viewBox ?? null
      });
    }
  }

  // --- In-page pixel metrics: pairwise MAD over full frame and proof-viewport crop ---
  const shots = [];
  for (const [take, role] of roles) {
    for (const key of ['before', 'middle', 'after']) {
      const shot = take.images[key];
      if (shot?.media) shots.push({ role, key, url: origin + shot.media.url, viewBox: shot.layout?.viewBox ?? null });
    }
  }
  result.pixel = await evalJs(`(async () => {
    const spec = ${JSON.stringify(shots)};
    const load = url => new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('image load failed ' + url));
      image.src = url;
    });
    const raster = (image, width, crop) => {
      const sx = crop ? crop.x / image.naturalWidth : 0;
      const sy = crop ? crop.y / image.naturalHeight : 0;
      const sw = crop ? crop.width / image.naturalWidth : 1;
      const sh = crop ? crop.height / image.naturalHeight : 1;
      const w = width;
      const h = crop ? Math.max(1, Math.round(width * crop.height / crop.width))
        : Math.max(1, Math.round(width * image.naturalHeight / image.naturalWidth));
      const canvas = document.createElement('canvas');
      canvas.width = w; canvas.height = h;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(image, image.naturalWidth * sx, image.naturalHeight * sy,
        image.naturalWidth * sw, image.naturalHeight * sh, 0, 0, w, h);
      return ctx.getImageData(0, 0, w, h).data;
    };
    const mad = (a, b) => {
      let sum = 0, n = 0;
      for (let i = 0; i < a.length; i += 4) {
        sum += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
        n += 3;
      }
      return Math.round((sum / n) * 100) / 100;
    };
    const loaded = {};
    for (const item of spec) loaded[item.role + ':' + item.key] = await load(item.url);
    const keys = Object.keys(loaded);
    const full = {}, crop = {};
    for (const k of keys) {
      full[k] = raster(loaded[k], 325, null);
      const item = spec.find(s => s.role + ':' + s.key === k);
      crop[k] = item.viewBox ? raster(loaded[k], 260, item.viewBox) : full[k];
    }
    const matrix = grids => {
      const out = {};
      for (const a of keys) { out[a] = {}; for (const b of keys) out[a][b] = mad(grids[a], grids[b]); }
      return out;
    };
    const mean = data => { let r = 0, g = 0, b = 0, n = 0;
      for (let i = 0; i < data.length; i += 4) { r += data[i]; g += data[i+1]; b += data[i+2]; n++; }
      return { r: Math.round(r/n), g: Math.round(g/n), b: Math.round(b/n) }; };
    return {
      fullMad: matrix(full),
      cropMad: matrix(crop),
      mean: Object.fromEntries(keys.map(k => [k, mean(full[k])]))
    };
  })()`);

  await writeFile(join(outDir, 'record-data.json'), JSON.stringify(result, null, 2));
  console.log('RECORD_OK', JSON.stringify({
    A: { id: A.id, frames: A.frames.length, play: A.frames.filter(f => f.phase === 'play').length, images: result.media.filter(m => m.role === 'A-wash-ref').map(m => m.key + ':' + (m.bytes ?? 'MISSING')) },
    B: { id: B.id, frames: B.frames.length, play: B.frames.filter(f => f.phase === 'play').length, images: result.media.filter(m => m.role === 'B-cut').map(m => m.key + ':' + (m.bytes ?? 'MISSING')) },
    downloads: Object.keys(result.downloads),
    comparisonRows: result.comparisonDom.rows.length
  }, null, 2));
} catch (error) {
  result.errors.push(error.stack || error.message);
  await writeFile(join(outDir, 'record-data-error.json'), JSON.stringify(result, null, 2)).catch(() => {});
  console.error('RECORD_FAILED', error);
  process.exitCode = 1;
} finally {
  await server.close().catch(() => {});
  await browser.close().catch(() => {});
}
