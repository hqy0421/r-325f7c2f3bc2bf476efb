
import { formats, paperThemes, views } from './gallery/catalog.js';
import { GalleryState, contextFromGallery, routeLabel } from './gallery/state.js';
import { GalleryRenderer } from './gallery/renderer.js';
import { getRecipe, recipes, transitionSupport } from './transition/recipes.js';
import { TransitionDirector } from './transition/native.js';
import { Recorder } from './capture/recorder.js';
import { ReviewLibrary } from './review/library.js';
import { MotionGraph } from './review/graph.js';
import {
  node, renderHistory, renderSummary, renderShots, renderComparison,
  renderFrameSelection, renderFrameFact
} from './review/panels.js';
import { summarizeTake, assessPublication } from './publish/gate.js';
import { makeSheetImages } from './publish/contact-sheet.js';
import { downloadText, formatPublication } from './publish/folio.js';
import { decodeReceipt, encodeReceipt } from './publish/receipt.js';

const byId = id => document.getElementById(id);
const viewport = byId('proof-viewport');
const library = new ReviewLibrary(localStorage);
const preferences = library.preferences;
const state = new GalleryState(preferences.gallery);
const director = new TransitionDirector();
const gallery = new GalleryRenderer({
  viewport,
  content: byId('plate-grid'),
  format: byId('proof-format'),
  summary: byId('proof-title'),
  onSelection: id => state.select(id)
});
const recipeSelect = byId('recipe');
const paperSelect = byId('paper');
const formatSelect = byId('format');
const referenceButton = byId('pin-reference');
const replayButton = byId('replay');
const printButton = byId('print-sheet');
const saveButton = byId('save-receipt');
const importInput = byId('open-receipt');
const frameSelect = byId('frame-select');
const dismissButton = byId('skip-motion');
const status = byId('run-message');
const history = byId('run-history');
const reviewContent = byId('review-content');

let frameSelection = null;
let currentReviewId = null;
let switching = false;
let printing = false;

function fillOptions(select, values, preferred) {
  for (const [id, { label }] of Object.entries(values)) {
    const option = node('option', label);
    option.value = id;
    select.append(option);
  }
  if (Object.hasOwn(values, preferred)) {
    select.value = preferred;
  }
}

function announce(words, state = 'quiet') {
  status.textContent = words;
  status.dataset.status = state;
}

function rememberSettings() {
  library.remember({ gallery: state.current, recipe: recipeSelect.value });
}

function refreshControls() {
  for (const button of document.querySelectorAll('button[data-view-target]')) {
    button.setAttribute('aria-pressed', String(state.current.view === button.dataset.viewTarget));
  }
  byId('recipe-note').textContent = getRecipe(recipeSelect.value).caption;
  dismissButton.disabled = !switching;
  printButton.disabled = printing || !library.active;
  saveButton.disabled = !library.active;
  replayButton.disabled = !library.active;
  referenceButton.disabled = !library.active;
  referenceButton.setAttribute('aria-pressed', String(Boolean(library.active && library.reference?.id === library.active.id)));
  referenceButton.textContent = referenceButton.getAttribute('aria-pressed') === 'true' ? '取消参考' : '设为参考';
}

function changeFrame(index) {
  const take = library.active;
  if (take) {
    frameSelection = index;
    paintReview(take);
  }
}

const graph = new MotionGraph(byId('timeline-graph'), changeFrame);

function paintReview(take) {
  const rows = renderFrameSelection(frameSelect, take, frameSelection);
  const selected = rows.find(row => row.index === Number(frameSelect.value));
  graph.setRows(rows, selected?.index);
  renderFrameFact(byId('frame-fact'), selected);
  renderShots(byId('exposures'), take, frameSelection);
}

function redrawLibrary() {
  const take = library.active;
  renderHistory(history, library);
  reviewContent.hidden = !take;
  refreshControls();
  if (!take) {
    currentReviewId = null;
    return;
  }
  if (take.id !== currentReviewId) {
    currentReviewId = take.id;
    frameSelection = null;
  }
  const summary = summarizeTake(take);
  byId('review-title').textContent = routeLabel(take.direction);
  renderSummary(byId('review-summary'), take, summary, assessPublication(take, summary));
  paintReview(take);
  renderComparison(byId('reference-comparison'), take, library.reference);
}

async function switchView(target) {
  if (!Object.hasOwn(views, target)) {
    return;
  }
  if (switching) {
    announce('正在记录换场，稍后再切换。', 'pending');
    return;
  }
  const before = state.current;
  if (before.view === target) {
    return;
  }
  switching = true;
  const id = crypto.randomUUID();
  const direction = { from: before.view, to: target };
  const recipe = getRecipe(recipeSelect.value);
  const context = contextFromGallery(state, recipe, viewport);
  const created = Date.now();
  const recorder = new Recorder(viewport, id);
  announce('录制中 · ' + routeLabel(direction), 'pending');
  refreshControls();
  try {
    recorder.start();
    await gallery.visibleImages();
    const result = await director.run({
      direction, recipe, recorder,
      async update() {
        state.setView(target, 'transition');
        await gallery.visibleImages();
      }
    });
    const recorded = recorder.stop();
    library.add({ ...recorded, created, direction, context, result });
    let message = result.ended === 'finished' ? '换场完成 · ' + routeLabel(direction) : '换场中断，已保留本次记录。';
    if (!library.lastSave) {
      message += ' 浏览器空间不足，报单仍可下载。';
    }
    announce(message, result.ended === 'finished' ? 'done' : 'error');
  } catch (error) {
    recorder.stop();
    announce('无法保存排练 · ' + error.message, 'error');
  } finally {
    switching = false;
    refreshControls();
  }
}

function replayCurrent() {
  if (library.active) {
    switchView(state.current.view === 'wall' ? 'index' : 'wall');
  }
}

async function downloadPublication() {
  const take = library.active;
  if (!take || printing) {
    return;
  }
  printing = true;
  refreshControls();
  try {
    const summary = summarizeTake(take);
    const verdict = assessPublication(take, summary);
    const ref = library.reference?.id === take.id ? null : library.reference;
    const images = await makeSheetImages(take, ref);
    const html = formatPublication(take, summary, verdict, images);
    downloadText(html, '换场样张-' + take.id.slice(0, 8) + '.html', 'text/html;charset=utf-8');
    announce(images.some(panel => !panel.image) ? '已下载样张，部分原图当前不可用。' : '已下载换场样张。', 'done');
  } catch (error) {
    announce('无法生成样张 · ' + error.message, 'error');
  } finally {
    printing = false;
    refreshControls();
  }
}

fillOptions(recipeSelect, recipes, preferences.recipe);
fillOptions(paperSelect, paperThemes, state.current.paper);
fillOptions(formatSelect, formats, state.current.format);
byId('enable-shared').checked = state.current.shared;
byId('engine-label').textContent = transitionSupport() ? 'Chromium 原生 View Transition' : '静态换图 · 浏览器无换场能力';
gallery.initial(state.current);

state.addEventListener('change', event => {
  gallery.update(event.detail);
  refreshControls();
  rememberSettings();
});

for (const button of document.querySelectorAll('button[data-view-target]')) {
  button.addEventListener('click', () => switchView(button.dataset.viewTarget));
}
recipeSelect.addEventListener('change', () => {
  refreshControls();
  rememberSettings();
});
paperSelect.addEventListener('change', () => state.setPaper(paperSelect.value));
formatSelect.addEventListener('change', () => state.setFormat(formatSelect.value));
byId('enable-shared').addEventListener('change', event => state.setShared(event.target.checked));
dismissButton.addEventListener('click', () => {
  if (director.skip()) {
    announce('结束动画，等待抵达截图。', 'pending');
  }
});
library.addEventListener('change', event => {
  if (event.detail !== 'preferences') {
    redrawLibrary();
  }
});
history.addEventListener('click', event => {
  const take = event.target.closest('[data-take]');
  if (take) {
    library.select(take.dataset.take);
  }
});
frameSelect.addEventListener('change', () => changeFrame(Number(frameSelect.value)));
referenceButton.addEventListener('click', () => library.toggleReference());
replayButton.addEventListener('click', replayCurrent);
printButton.addEventListener('click', downloadPublication);
saveButton.addEventListener('click', () => {
  const take = library.active;
  if (take) {
    downloadText(encodeReceipt(take), '排练-' + take.id.slice(0, 8) + '.json', 'application/json');
    announce('已下载排练报单。', 'done');
  }
});
importInput.addEventListener('change', async () => {
  const file = importInput.files[0];
  if (!file) {
    return;
  }
  try {
    if (file.size > 6 * 1024 * 1024) {
      throw new Error('排练报单超过 6 MB。');
    }
    const take = decodeReceipt(await file.text());
    library.add(take);
    announce('已打开排练 · ' + routeLabel(take.direction), 'done');
  } catch (error) {
    announce('打开报单失败 · ' + error.message, 'error');
  } finally {
    importInput.value = '';
  }
});
byId('clear-library').addEventListener('click', () => {
  if (library.takes.length && confirm('清空此浏览器里的排练索引？已下载的文件不会移除。')) {
    library.clear();
    announce('已清空排练索引。');
  }
});

redrawLibrary();
