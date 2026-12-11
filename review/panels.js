
import { comparisonNotes, comparisonSummary } from '../analysis/compare.js';
import { endpointText, artworkFitText } from '../analysis/layout.js';
import { legibilityText } from '../analysis/legibility.js';
import { frameRows } from '../analysis/motion.js';
import { describePlate, formats } from '../gallery/catalog.js';
import { routeLabel } from '../gallery/state.js';
import { displayDisposition } from '../publish/gate.js';

export function node(tag, words, cls) {
  const element = document.createElement(tag);
  if (words !== undefined) {
    element.textContent = words;
  }
  if (cls) {
    element.className = cls;
  }
  return element;
}

const ms = value => value == null ? '—' : Math.round(value) + ' ms';
const alpha = value => value == null ? '—' : (value * 100).toFixed() + '%';

function listItem(take, selected, reference) {
  const button = node('button', undefined, 'history-entry');
  button.type = 'button';
  button.dataset.take = take.id;
  button.setAttribute('aria-pressed', String(take.id === selected?.id));
  const time = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(take.created);
  button.append(node('strong', routeLabel(take.direction)), node('small', describePlate(take.context.plate) + ' · ' + time));
  if (take.id === reference?.id) {
    button.append(node('span', '参考', 'archive-reference'));
  }
  return button;
}

export function renderHistory(panel, library) {
  const takes = library.takes;
  if (!takes.length) {
    panel.replaceChildren(node('p', '换场完成后，排练会出现在这里。', 'quiet'));
    return;
  }
  panel.replaceChildren(...takes.map(take => listItem(take, library.active, library.reference)));
}

function metric(label, value) {
  const wrapper = node('div', undefined, 'metric');
  wrapper.append(node('dt', label), node('dd', value));
  return wrapper;
}

export function renderSummary(panel, take, summary, verdict) {
  const info = [
    ['方向', routeLabel(take.direction)],
    ['校样版宽', formats[summary.layout.to?.format]?.label ?? '—'],
    ['离场版芯', endpointText(summary.layout.from)],
    ['抵达版芯', endpointText(summary.layout.to)],
    ['离场图稿', artworkFitText(summary.layout.from)],
    ['抵达图稿', artworkFitText(summary.layout.to)],
    ['离场题签', legibilityText(summary.legibility.before)],
    ['抵达题签', legibilityText(summary.legibility.after)],
    ['画层活动时长', ms(summary.motion.duration)],
    ['旧画面寿命', ms(summary.motion.oldStage?.duration)],
    ['旧图稿寿命', ms(summary.motion.oldArt?.duration)],
    ['帧间隔 P95', ms(summary.motion.gaps.p95)]
  ];
  const card = node('dl', undefined, 'review-metrics');
  card.append(...info.map(([key, value]) => metric(key, value)));
  const status = node('div', undefined, 'print-decision');
  status.dataset.status = verdict.state;
  status.append(node('strong', displayDisposition(verdict)));
  const items = node('ul');
  for (const item of verdict.disposition) {
    items.append(node('li', item.label + ' · ' + item.detail));
  }
  if (items.childElementCount) {
    status.append(items);
  }
  panel.replaceChildren(card, status);
}

export function renderShots(panel, take, selectedFrame) {
  const exposures = [
    ['before', '离场'],
    ['middle', '过渡'],
    ['after', '抵达']
  ];
  panel.replaceChildren(...exposures.map(([key, label]) => {
    const shot = take.images[key];
    const figure = node('figure', undefined, 'exposure-tile');
    figure.dataset.exposure = key;
    if (key === 'middle' && selectedFrame !== null) {
      figure.dataset.selected = 'true';
    }
    if (shot?.media) {
      const image = node('img');
      image.src = shot.media.url;
      image.loading = 'lazy';
      image.alt = label + '视口截图';
      image.width = shot.media.width;
      image.height = shot.media.height;
      image.addEventListener('error', () => {
        image.replaceWith(node('p', '原图目前无法打开。', 'quiet'));
      }, { once: true });
      figure.append(image);
    } else {
      figure.append(node('p', '当前排练没有这张截图。', 'quiet'));
    }
    figure.append(node('figcaption', shot?.media ? label + ' · ' + ms(shot.at) : label));
    return figure;
  }));
}

export function renderFrameSelection(select, take, current) {
  const rows = frameRows(take);
  const options = rows.map(row => {
    const option = node('option', '帧 ' + row.index + ' · ' + ms(row.at));
    option.value = String(row.index);
    return option;
  });
  select.replaceChildren(...options);
  if (options.length && current !== null) {
    select.value = String(current);
  }
  return rows;
}

export function renderFrameFact(panel, selected) {
  if (!selected) {
    panel.textContent = '等待选中一帧。';
    return;
  }
  panel.textContent = '帧 ' + selected.index + ' · 旧画面 ' + alpha(selected.oldPage) +
    ' · 新画面 ' + alpha(selected.nextPage) + ' · 旧图稿 ' + alpha(selected.oldArt) +
    ' · 新图稿 ' + alpha(selected.nextArt) + ' · ' + Math.round(selected.area.width) + ' CSS px';
}

function compareTable(rows) {
  const table = node('table');
  const caption = node('caption', '排练首段帧位对照');
  table.append(caption);
  const head = table.createTHead().insertRow();
  for (const title of ['帧位', '本次时点', '参考时点', '本次旧画面', '参考旧画面']) {
    head.append(node('th', title));
  }
  const body = table.createTBody();
  for (const row of rows.slice(0, 8)) {
    const tr = body.insertRow();
    tr.dataset.pair = String(row.index);
    for (const value of [row.index, ms(row.leftTime), ms(row.rightTime), alpha(row.leftAlpha), alpha(row.rightAlpha)]) {
      tr.insertCell().textContent = value;
    }
  }
  return table;
}

export function renderComparison(panel, take, reference) {
  const comparison = comparisonSummary(take, reference);
  if (!comparison) {
    panel.replaceChildren(node('p', '选中一条排练，将它设为参考，再打开另一条。', 'quiet'));
    return;
  }
  const flags = node('dl', undefined, 'comparison-checks');
  flags.append(...comparisonNotes(comparison).map(({ label, same }) => metric(label, same ? '相同' : '不同')));
  panel.replaceChildren(flags, compareTable(comparison.rows));
}
