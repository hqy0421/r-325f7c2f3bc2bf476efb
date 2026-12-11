
import assert from 'node:assert/strict';
import { openSession, waitFor, firstTake, workspace } from './session.mjs';

const { page, origin, version, close } = await openSession();
try {
  assert.match(version.product, /Chrome/);
  assert.equal(await page.evaluate("typeof document.startViewTransition"), 'function');
  await page.evaluate("document.querySelector('[data-view-target=index]').click()");
  await waitFor(page, firstTake + '?.result.ended==="finished" && document.querySelector("#run-message").dataset.status==="done"');
  const captured = await page.evaluate(firstTake);
  assert.equal(captured.direction.from, 'wall');
  assert.equal(captured.direction.to, 'index');
  assert.equal(captured.result.mode, 'native');
  assert.equal(captured.images.before.layout.view, 'wall');
  assert.equal(captured.images.after.layout.view, 'index');
  assert.notEqual(captured.images.before.media.digest, captured.images.after.media.digest);
  const played = captured.frames.filter(frame => frame.phase === 'play');
  assert.ok(played.length >= 5, 'At least five genuine Chromium animation-frame observations');
  const stage = played.map(frame => frame.layers['folio-stage']?.old?.opacity).filter(Number.isFinite);
  assert.ok(stage.some(value => value > .5), 'The original picture is exposed');
  assert.ok(stage.some(value => value < .1), 'The original picture fades');
  assert.ok(played.some(frame => frame.animations.some(animation => animation.pseudo.includes('folio-art'))));
  for (const key of ['before', 'middle', 'after']) {
    const media = captured.images[key]?.media;
    assert.ok(media?.bytes > 100, 'Captured ' + key);
    const image = await fetch(origin + media.url);
    assert.equal(image.status, 200);
    assert.equal(image.headers.get('content-type'), 'image/png');
    const bytes = Buffer.from(await image.arrayBuffer());
    assert.equal(bytes.length, media.bytes);
  }
  assert.equal(await page.evaluate("document.querySelector('.print-decision').dataset.status"), 'release');
  await page.evaluate(`
    (() => {
      const anchor = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function () {
        if (this.download.endsWith('.html')) {
          window.folio = fetch(this.href).then(response => response.text());
          return;
        }
        return anchor.call(this);
      };
      document.querySelector('#print-sheet').click();
    })()
  `);
  await waitFor(page, '!!window.folio');
  const output = await page.evaluate('window.folio');
  assert.match(output, /换场记录/);
  assert.match(output, /data:image\/png;base64,/);
  assert.match(output, /data-panel="middle"/);
  await page.evaluate(`
    document.querySelector('#pin-reference').click();
    document.querySelector('[data-view-target=wall]').click();
  `);
  await waitFor(page, workspace + '?.takes.length===2');
  assert.match(await page.evaluate("document.querySelector('#reference-comparison').textContent"), /不同/);
  assert.equal(await page.evaluate(workspace + '.reference'), captured.id);
  console.log(JSON.stringify({
    browser: version.product,
    userAgent: version.userAgent,
    verified: 'Native wall/index, real PNG captures, changing old/new opacities and shared pseudo animation, assessed export, and reference comparison',
    captured: Object.fromEntries(Object.entries(captured.images).map(([key, shot]) => [key, {
      bytes: shot.media.bytes,
      sha256: shot.media.digest,
      width: shot.media.width,
      height: shot.media.height
    }])),
    animationFrames: played.length
  }, null, 2));
} finally {
  await close();
}
