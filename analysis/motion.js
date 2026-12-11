
const stage = 'folio-stage';
const art = 'folio-art';

export function phaseAt(events, phase) {
  return events.find(entry => entry.phase === phase)?.at ?? null;
}

export function activeFrames(take) {
  return take.frames.filter(frame => frame.phase === 'play');
}

function percentile(numbers, proportion) {
  if (numbers.length === 0) {
    return null;
  }
  const sorted = numbers.toSorted((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * proportion) - 1];
}

function layerLifetime(frames, name, side) {
  const recorded = frames.filter(frame => frame.layers[name]?.[side]);
  if (!recorded.length) {
    return null;
  }
  const start = recorded[0].at;
  const end = recorded.at(-1).at;
  const peak = Math.max(...recorded.map(frame => frame.layers[name][side].opacity));
  return { start, end, duration: end - start, peak, samples: recorded.length };
}

function summarizeGap(gaps, budget) {
  return {
    p50: percentile(gaps, .5),
    p95: percentile(gaps, .95),
    max: gaps.length ? Math.max(...gaps) : null,
    delayed: gaps.filter(gap => gap > budget).length
  };
}

export function motionSummary(take, budget) {
  const active = activeFrames(take);
  const ready = phaseAt(take.events, 'ready');
  const finished = phaseAt(take.events, 'finished');
  const gaps = active.map(frame => frame.gap).filter(Number.isFinite);
  return {
    ready,
    finished,
    duration: ready === null || finished === null ? null : Math.max(0, finished - ready),
    paintSamples: active.length,
    gaps: summarizeGap(gaps, budget),
    oldStage: layerLifetime(active, stage, 'old'),
    newStage: layerLifetime(active, stage, 'new'),
    oldArt: layerLifetime(active, art, 'old'),
    newArt: layerLifetime(active, art, 'new')
  };
}

export function opacityAt(frame, name, side) {
  return frame.layers[name]?.[side]?.opacity ?? null;
}

export function frameRows(take) {
  const frames = activeFrames(take);
  return (frames.length ? frames : take.frames).map(frame => ({
    index: frame.index,
    at: frame.at,
    phase: frame.phase,
    gap: frame.gap,
    oldPage: opacityAt(frame, stage, 'old'),
    nextPage: opacityAt(frame, stage, 'new'),
    oldArt: opacityAt(frame, art, 'old'),
    nextArt: opacityAt(frame, art, 'new'),
    format: frame.layout.format,
    area: frame.layout.viewBox,
    plate: frame.layout.plate
  }));
}
