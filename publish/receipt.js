
import { getPlate, formats, paperThemes, views } from '../gallery/catalog.js';
import { recipes } from '../transition/recipes.js';

const receiptKind = 'view-transition-ledger/take';
const currentSchema = 1;
const shotNames = ['before', 'middle', 'after'];
const knownPhases = new Set(['preparing', 'update', 'ready', 'committed', 'play', 'finished']);
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const sha256 = /^[a-f0-9]{64}$/;

function object(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function anyValue(dictionary, key) {
  return typeof key === 'string' && Object.hasOwn(dictionary, key);
}

function layoutPresent(layout) {
  return object(layout) && object(layout.window) && object(layout.viewBox) && object(layout.scroll) &&
    Number.isFinite(layout.viewBox.width) && Number.isFinite(layout.viewBox.height);
}

function readMedia(attachment) {
  if (attachment === null || attachment === undefined) {
    return null;
  }
  if (!object(attachment) || !sha256.test(attachment.digest) || !(attachment.width > 0) ||
    !(attachment.height > 0) || !Number.isFinite(attachment.bytes)) {
    throw new Error('报单内的截图索引不完整。');
  }
  const path = '/media/' + attachment.digest + '.png';
  if (attachment.url !== path) {
    throw new Error('报单引用了工作台以外的图片。');
  }
  return {
    url: path,
    digest: attachment.digest,
    width: attachment.width,
    height: attachment.height,
    bytes: attachment.bytes,
    requestedAt: attachment.requestedAt,
    completedAt: attachment.completedAt
  };
}

function readImages(source) {
  if (!object(source)) {
    throw new Error('报单缺少画面索引。');
  }
  const shots = {};
  for (const key of shotNames) {
    const shot = source[key];
    if (!shot) {
      continue;
    }
    if (shot.key !== key || !Number.isFinite(shot.at) || !layoutPresent(shot.layout)) {
      throw new Error('报单内的画面与版芯信息不完整。');
    }
    shots[key] = {
      key,
      at: shot.at,
      observedThrough: shot.observedThrough,
      layout: shot.layout,
      media: readMedia(shot.media),
      error: typeof shot.error === 'string' ? shot.error.slice(0, 300) : null
    };
  }
  return shots;
}

export function normalizeTake(take) {
  if (!object(take) || !uuid.test(take.id) || !Number.isFinite(take.created) || take.created < 0 ||
    take.created > 8640000000000000 || !object(take.context) || !object(take.direction) || !object(take.result)) {
    throw new Error('报单没有有效的排练身份。');
  }
  const { direction, context, result } = take;
  if (!anyValue(views, direction.from) || !anyValue(views, direction.to) || direction.from === direction.to ||
    !anyValue(views, context.view) || !getPlate(context.plate) || !anyValue(paperThemes, context.paper) ||
    !anyValue(formats, context.format) || !anyValue(recipes, context.recipe) || !object(context.scroll)) {
    throw new Error('报单内的图册、方向或出样配方无效。');
  }
  if (!['native', 'instant'].includes(result.mode) || !['finished', 'incomplete'].includes(result.ended)) {
    throw new Error('报单内的换场状态无效。');
  }
  if (!Array.isArray(take.frames) || take.frames.length > 5000 ||
    !take.frames.every(frame => object(frame) && knownPhases.has(frame.phase) &&
      Number.isFinite(frame.at) && Number.isInteger(frame.index) && layoutPresent(frame.layout) && object(frame.layers))) {
    throw new Error('报单内的帧记录无效。');
  }
  if (!Array.isArray(take.events) || take.events.length > 100 ||
    !take.events.every(event => object(event) && knownPhases.has(event.phase) && Number.isFinite(event.at))) {
    throw new Error('报单内的时点无效。');
  }
  return {
    id: take.id,
    created: take.created,
    direction: { from: direction.from, to: direction.to },
    context,
    result,
    images: readImages(take.images),
    frames: take.frames,
    events: take.events,
    notes: Array.isArray(take.notes) ? take.notes.slice(0, 100) : [],
    elapsed: Number.isFinite(take.elapsed) ? take.elapsed : null
  };
}

export function encodeReceipt(take) {
  return JSON.stringify({
    kind: receiptKind,
    version: currentSchema,
    take: normalizeTake(take)
  }, null, 2);
}

export function decodeReceipt(raw) {
  const parsed = JSON.parse(raw);
  if (parsed?.kind !== receiptKind || parsed.version !== currentSchema) {
    throw new Error('请使用本工作台导出的排练报单。');
  }
  return normalizeTake(parsed.take);
}
