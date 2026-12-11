
import { activeFrames, opacityAt } from './motion.js';

export function compareFrames(left, right) {
  const earlier = activeFrames(left);
  const later = activeFrames(right);
  const count = Math.min(earlier.length, later.length);
  return Array.from({ length: count }, (_, index) => {
    const a = earlier[index];
    const b = later[index];
    const leftAlpha = opacityAt(a, 'folio-stage', 'old');
    const rightAlpha = opacityAt(b, 'folio-stage', 'old');
    return {
      index,
      leftIndex: a.index,
      rightIndex: b.index,
      leftTime: a.at,
      rightTime: b.at,
      leftAlpha,
      rightAlpha,
      difference: leftAlpha === null || rightAlpha === null ? null : leftAlpha - rightAlpha
    };
  });
}

function sameDirection(current, reference) {
  return current.direction.from === reference.direction.from && current.direction.to === reference.direction.to;
}

function sameSetting(current, reference, key) {
  return current.context[key] === reference.context[key];
}

export function comparisonSummary(current, reference) {
  if (!current || !reference || current.id === reference.id) {
    return null;
  }
  const rows = compareFrames(current, reference);
  let furthest = null;
  for (const row of rows) {
    if (row.difference !== null && (!furthest || Math.abs(row.difference) > Math.abs(furthest.difference))) {
      furthest = row;
    }
  }
  return {
    rows,
    furthest,
    sameDirection: sameDirection(current, reference),
    samePlate: sameSetting(current, reference, 'plate'),
    samePaper: sameSetting(current, reference, 'paper'),
    sameRecipe: sameSetting(current, reference, 'recipe'),
    sameFormat: sameSetting(current, reference, 'format')
  };
}

export function comparisonNotes(summary) {
  if (!summary) {
    return [];
  }
  const readings = [
    ['sameDirection', '换场方向'],
    ['samePlate', '选中图稿'],
    ['samePaper', '纸面'],
    ['sameRecipe', '配方'],
    ['sameFormat', '校样版宽']
  ];
  return readings.map(([key, label]) => ({ label, same: summary[key] }));
}
