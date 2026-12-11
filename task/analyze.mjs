// Derive stage timing and exposure classification from the recorded data.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const root = '/workspace';
const data = JSON.parse(await readFile(join(root, 'task/out/record-data.json'), 'utf8'));
const ws = data.workspace;

const STAGES = [
  { key: 'old-dominant', label: '旧画面占主', test: p => p.old >= 0.6 && p.old >= p.neu },
  { key: 'coexist', label: '新旧同场', test: p => p.old > 0.12 && p.neu > 0.12 },
  { key: 'arrival-only', label: '只剩抵达', test: p => p.old <= 0.1 && p.neu >= 0.9 }
];

function analyzeTake(take, role) {
  const events = Object.fromEntries(take.events.map(e => [e.phase, e.at]));
  const readyAt = events.ready ?? null;
  const finishedAt = events.finished ?? null;
  const series = take.frames
    .filter(f => f.phase === 'play')
    .map(f => {
      const oldL = f.layers['folio-stage']?.old;
      const newL = f.layers['folio-stage']?.new;
      const oldA = f.layers['folio-art']?.old;
      const newA = f.layers['folio-art']?.new;
      return {
        frame: f.index, t: f.at, rel: readyAt == null ? f.at : Math.round((f.at - readyAt) * 10) / 10,
        old: oldL?.opacity ?? null, neu: newL?.opacity ?? null,
        oldArt: oldA?.opacity ?? null, newArt: newA?.opacity ?? null,
        oldAnim: oldL?.animation ?? null, newAnim: newL?.animation ?? null
      };
    })
    .filter(p => p.old !== null && p.neu !== null);

  const stages = {};
  for (const def of STAGES) {
    const hits = series.filter(def.test);
    if (!hits.length) { stages[def.key] = null; continue; }
    let rep;
    if (def.key === 'coexist') {
      rep = hits.reduce((best, p) => (Math.min(p.old, p.neu) > Math.min(best.old, best.neu) ? p : best), hits[0]);
    } else if (def.key === 'old-dominant') {
      rep = hits.at(-1); // latest frame still dominated by the old page
    } else {
      rep = hits[0]; // first frame that is arrival-only
    }
    stages[def.key] = {
      label: def.label,
      count: hits.length,
      firstFrame: hits[0].frame, firstRel: hits[0].rel, firstT: hits[0].t,
      lastFrame: hits.at(-1).frame, lastRel: hits.at(-1).rel, lastT: hits.at(-1).t,
      representative: rep
    };
  }

  // Correlate each real PNG exposure with the nearest sampled frame / window
  const exposures = {};
  for (const key of ['before', 'middle', 'after']) {
    const shot = take.images[key];
    if (!shot?.media) { exposures[key] = { missing: true }; continue; }
    const tA = shot.at;
    const tB = shot.observedThrough ?? shot.at;
    const mid = (tA + tB) / 2;
    const nearest = series.reduce((best, p) => Math.abs(p.t - mid) < Math.abs(best.t - mid) ? p : best, series[0]);
    const nearestEnd = series.reduce((best, p) => Math.abs(p.t - tB) < Math.abs(best.t - tB) ? p : best, series[0]);
    exposures[key] = {
      at: shot.at, observedThrough: shot.observedThrough,
      windowMs: Math.round((tB - tA) * 10) / 10,
      nearestAtMid: nearest ? { frame: nearest.frame, t: nearest.t, rel: nearest.rel, old: nearest.old, neu: nearest.neu } : null,
      nearestAtExposureEnd: nearestEnd ? { frame: nearestEnd.frame, t: nearestEnd.t, rel: nearestEnd.rel, old: nearestEnd.old, neu: nearestEnd.neu } : null,
      digest: shot.media.digest.slice(0, 16), bytes: shot.media.bytes
    };
  }
  return { role, id: take.id, recipe: take.context.recipe, direction: take.direction, plate: take.context.plate,
    paper: take.context.paper, format: take.context.format, shared: take.context.shared,
    result: take.result, events, readyAt, finishedAt, duration: finishedAt == null || readyAt == null ? null : Math.round((finishedAt - readyAt) * 10) / 10,
    playFrameCount: series.length, series, stages, exposures };
}

const A = ws.takes.find(t => t.context.recipe === 'wash');
const B = ws.takes.find(t => t.context.recipe === 'cut');
const analysis = { A: analyzeTake(A, 'A-wash-ref'), B: analyzeTake(B, 'B-cut'), pixel: data.pixel, comparisonDom: data.comparisonDom };
await writeFile(join(root, 'task/out/stage-analysis.json'), JSON.stringify(analysis, null, 2));

// Console summary
for (const tk of [analysis.A, analysis.B]) {
  console.log('\n===== ' + tk.role + ' ' + tk.recipe + ' ' + JSON.stringify(tk.direction) + ' plate=' + tk.plate + ' =====');
  console.log('events:', JSON.stringify(tk.events), 'native duration(ready->finished):', tk.duration, 'ms; play frames with layer opacity:', tk.playFrameCount);
  console.log('opacity series (frame relMs old/new):');
  console.log(tk.series.map(p => `#${p.frame}@${p.rel}:${p.old}/${p.neu}`).join('  '));
  for (const s of Object.values(tk.stages)) {
    if (!s) { console.log('STAGE: no frames matched this definition'); continue; }
    console.log(`STAGE ${s.label}: frames ${s.firstFrame}..${s.lastFrame} rel ${s.firstRel}..${s.lastRel}ms (n=${s.count}); rep #${s.representative.frame} rel=${s.representative.rel} old=${s.representative.old} new=${s.representative.neu}`);
  }
  for (const [k, e] of Object.entries(tk.exposures)) {
    if (e.missing) { console.log('SHOT', k, 'MISSING'); continue; }
    console.log(`SHOT ${k}: at=${e.at} through=${e.observedThrough} win=${e.windowMs}ms; nearestMid=`, JSON.stringify(e.nearestAtMid), '; nearestEnd=', JSON.stringify(e.nearestAtExposureEnd));
  }
}
console.log('\n===== pixel crop MAD (proof-viewport crop, lower = more similar) =====');
const cm = data.pixel.cropMad;
for (const a of Object.keys(cm)) console.log(a, JSON.stringify(cm[a]));
console.log('\n===== app comparison checks =====');
console.log(JSON.stringify(data.comparisonDom.checks, null, 0));
console.log('app table rows:');
for (const r of data.comparisonDom.rows) console.log(JSON.stringify(r));
