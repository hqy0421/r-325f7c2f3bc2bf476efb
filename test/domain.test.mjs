
import test from 'node:test';
import assert from 'node:assert/strict';
import { GalleryState, routeLabel } from '../gallery/state.js';
import { getPlate } from '../gallery/catalog.js';
import { getRecipe } from '../transition/recipes.js';
import { intersection, proportionVisible } from '../capture/geometry.js';
import { pixelBox } from '../capture/screenshot.js';
import { artworkPlacement, layoutSummary } from '../analysis/layout.js';
import { contrastRatio, cssRGB } from '../analysis/legibility.js';
import { compareFrames } from '../analysis/compare.js';
import { assessPublication } from '../publish/gate.js';
import { decodeReceipt, encodeReceipt } from '../publish/receipt.js';
import { ReviewLibrary } from '../review/library.js';

function sample(takeId = 'e3791533-da10-4d3a-8835-4c3d60a984f1') {
  const area = { x: 2, y: 40, width: 800, height: 420 };
  const art = { x: 3, y: 45, width: 200, height: 75 };
  const caption = { x: 3, y: 122, width: 90, height: 22 };
  const context = {
    view: 'wall', plate: 'breakwater', paper: 'ivory', format: 'flow',
    shared: true, recipe: 'editorial', scroll: { left: 0, top: 0 }
  };
  const layout = {
    plate: context.plate, view: 'wall', format: context.format, window: { width: 1200, height: 800, scale: 1 },
    scroll: { x: 0, y: 0 }, art, visibleArt: art, caption, visibleCaption: caption, viewBox: area,
    titleForeground: 'rgb(22, 29, 30)', titleBackground: 'rgb(254, 253, 245)',
    fit: 'cover', intrinsic: { width: 720, height: 480 }
  };
  const digest = 'ab'.repeat(32);
  const media = { requestedAt: undefined, completedAt: undefined, digest, url: '/media/' + digest + '.png', bytes: 581, width: 1200, height: 800 };
  return {
    id: takeId,
    created: 1500000000000,
    direction: { from: 'wall', to: 'index' },
    context,
    result: { mode: 'native', ended: 'finished' },
    images: {
      before: { key: 'before', at: 2, observedThrough: undefined, error: null, layout, media },
      after: { key: 'after', at: 630, observedThrough: undefined, error: null, layout: { ...layout, view: 'index', fit: 'contain' }, media }
    },
    frames: [
      { index: 0, at: 100, gap: 16, phase: 'play', layers: { 'folio-stage': { old: { opacity: .8 } } }, layout },
      { index: 1, at: 116, gap: 16, phase: 'play', layers: { 'folio-stage': { old: { opacity: .6 } } }, layout }
    ],
    events: [{ phase: 'ready', at: 93 }, { phase: 'finished', at: 600 }],
    notes: [],
    elapsed: 680
  };
}

test('gallery validates plate and emits the prior and next states for a view switch', () => {
  const gallery = new GalleryState({ selected: 'unknown', view: 'index' });
  let change;
  gallery.addEventListener('change', event => { change = event.detail; });
  assert.equal(gallery.current.selected, 'breakwater');
  assert.equal(gallery.select('missing'), false);
  assert.equal(gallery.setView('wall'), true);
  assert.equal(change.before.view, 'index');
  assert.equal(change.after.view, 'wall');
  assert.equal(change.after.revision, 1);
  assert.equal(routeLabel({ from: 'index', to: 'wall' }), '目录 → 展墙');
  assert.equal(getPlate('marsh').group, '中游');
  assert.equal(getRecipe('retired').id, 'editorial');
});

test('clipping and pixel conversion keep distinct CSS and screenshot coordinates', () => {
  const box = { x: 10.2, y: 15, width: 110, height: 82 };
  const clipped = intersection(box, { x: 30, y: 0, width: 60, height: 40 });
  assert.deepEqual(clipped, { x: 30, y: 15, width: 60, height: 25 });
  assert.ok(proportionVisible(box, clipped) < .2);
  assert.deepEqual(pixelBox(clipped, { window: { width: 100, height: 100 } }, { width: 200, height: 300 }),
    { x: 60, y: 45, width: 120, height: 75 });
});

test('calibrates geometry, endpoint caption contrast, and the print verdict', () => {
  const take = sample();
  assert.ok(contrastRatio(cssRGB('rgb(0, 0, 0)'), cssRGB('rgb(255, 255, 255)')) > 20);
  assert.equal(cssRGB('rgba(0, 0, 0, 0.1)'), null);
  assert.equal(artworkPlacement(take.images.before.layout).source.width, 200);
  assert.equal(layoutSummary(take).samePlate, true);
  assert.equal(assessPublication(take).state, 'release');
  const clipped = { ...take.images.after.layout, visibleCaption: null };
  const withClippedTitle = { ...take, images: { ...take.images, after: { ...take.images.after, layout: clipped } } };
  assert.equal(assessPublication(withClippedTitle).state, 'revise');
  assert.ok(assessPublication(withClippedTitle).disposition.some(item => item.code === 'captions'));
});

test('comparison retains two time coordinates and pairing is bounded by both runs', () => {
  const reference = sample();
  const take = sample();
  take.frames[0].at += 5;
  take.frames.pop();
  const rows = compareFrames(take, reference);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].leftTime - rows[0].rightTime, 5);
  assert.equal(rows[0].difference, 0);
});

test('receipt round-trips captures and the library persists the reference', () => {
  let data = null;
  const storage = { getItem: () => data, setItem: (_, value) => { data = value; } };
  const one = sample();
  const two = sample('443b02ec-6990-4f04-aa7c-b534b8320b3c');
  assert.deepEqual(decodeReceipt(encodeReceipt(one)), one);
  const library = new ReviewLibrary(storage);
  library.add(one);
  library.toggleReference();
  library.add(two);
  const reopened = new ReviewLibrary(storage);
  assert.equal(reopened.active.id, two.id);
  assert.equal(reopened.reference.id, one.id);
  reopened.select(one.id);
  assert.equal(reopened.toggleReference(), false);
});
