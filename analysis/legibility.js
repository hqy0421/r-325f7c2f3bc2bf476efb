
import { proportionVisible } from '../capture/geometry.js';

export function cssRGB(color) {
  const match = typeof color === 'string' && color.match(/^rgba?\((.*)\)$/);
  if (!match) {
    return null;
  }
  const values = match[1].split(/[, /]+/).map(Number);
  if (values.length < 3 || values.slice(0, 3).some(value => !Number.isFinite(value) || value < 0 || value > 255)) {
    return null;
  }
  if (values.length > 3 && values[3] !== 1) {
    return null;
  }
  return values.slice(0, 3).map(value => value / 255);
}

function linear(value) {
  return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4;
}

function light(rgb) {
  return .2126 * linear(rgb[0]) + .7152 * linear(rgb[1]) + .0722 * linear(rgb[2]);
}

export function contrastRatio(above, below) {
  if (!above || !below) {
    return null;
  }
  const valueA = light(above);
  const valueB = light(below);
  return (Math.max(valueA, valueB) + .05) / (Math.min(valueA, valueB) + .05);
}

function endpoint(shot) {
  const layout = shot?.layout;
  if (!layout) {
    return { ratio: null, visible: 0, readable: false };
  }
  const ratio = contrastRatio(cssRGB(layout.titleForeground), cssRGB(layout.titleBackground));
  const visible = proportionVisible(layout.caption, layout.visibleCaption);
  return { ratio, visible, readable: ratio !== null && ratio >= 4.5 && visible >= .95 };
}

export function legibilitySummary(take) {
  const before = endpoint(take.images.before);
  const after = endpoint(take.images.after);
  return { before, after, clear: before.readable && after.readable };
}

export function legibilityText(fact) {
  if (fact.ratio === null) {
    return '色彩证据不足';
  }
  const visible = Math.round(fact.visible * 100);
  return fact.ratio.toFixed(1) + '∶1 · 题签可见 ' + visible + '%';
}
