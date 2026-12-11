
const color = {
  baseline: '#e0e4d5',
  text: '#53685e',
  old: '#ae4d37',
  next: '#3e7776',
  art: '#615698',
  selection: '#142f34'
};

const inset = { top: 13, right: 14, bottom: 27, left: 40 };

function outline(context, geometry, maxTime) {
  const { left, right, top, bottom } = geometry;
  context.font = '11px system-ui, sans-serif';
  context.textAlign = 'right';
  context.textBaseline = 'middle';
  for (const level of [0, .25, .5, .75, 1]) {
    const y = bottom - (bottom - top) * level;
    context.strokeStyle = color.baseline;
    context.beginPath();
    context.moveTo(left, y);
    context.lineTo(right, y);
    context.stroke();
    context.fillStyle = color.text;
    context.fillText(String(Math.round(level * 100)) + '%', left - 5, y);
  }
  context.textAlign = 'center';
  for (let count = 0; count < 5; count += 1) {
    const progress = count / 4;
    const x = left + (right - left) * progress;
    context.fillText(Math.round(maxTime * progress) + ' ms', x, bottom + 14);
  }
}

function line(context, rows, property, stroke, geometry, maxTime) {
  const { left, right, top, bottom } = geometry;
  context.strokeStyle = stroke;
  context.lineWidth = 1.8;
  let previous = false;
  context.beginPath();
  for (const row of rows) {
    const value = row[property];
    if (value === null) {
      previous = false;
      continue;
    }
    const x = left + (right - left) * row.at / maxTime;
    const y = bottom - (bottom - top) * value;
    if (previous) {
      context.lineTo(x, y);
    } else {
      context.moveTo(x, y);
    }
    previous = true;
  }
  context.stroke();
}

function mark(context, selected, geometry, maxTime) {
  const { left, right, top, bottom } = geometry;
  const x = left + (right - left) * selected.at / maxTime;
  context.strokeStyle = color.selection;
  context.lineWidth = 1;
  context.setLineDash([3, 4]);
  context.beginPath();
  context.moveTo(x, top);
  context.lineTo(x, bottom);
  context.stroke();
  context.setLineDash([]);
}

export class MotionGraph {
  #canvas;
  #rows = [];
  #selection = null;
  #onSelect;

  constructor(canvas, onSelect) {
    this.#canvas = canvas;
    this.#onSelect = onSelect;
    new ResizeObserver(() => this.repaint()).observe(canvas);
    canvas.addEventListener('click', event => {
      const width = canvas.clientWidth - inset.left - inset.right;
      if (width <= 0 || !this.#rows.length) {
        return;
      }
      const x = event.clientX - canvas.getBoundingClientRect().left - inset.left;
      const at = Math.min(1, Math.max(0, x / width)) * this.#totalTime();
      const closest = this.#rows.reduce((a, b) => Math.abs(a.at - at) <= Math.abs(b.at - at) ? a : b);
      this.#onSelect(closest.index);
    });
  }

  setRows(rows, selection) {
    this.#rows = rows;
    this.#selection = selection;
    this.repaint();
  }

  #totalTime() {
    return Math.max(50, Math.ceil((this.#rows.at(-1)?.at ?? 0) / 50) * 50);
  }

  repaint() {
    const canvas = this.#canvas;
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width < 100 || height < 50) {
      return;
    }
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const context = canvas.getContext('2d');
    context.scale(ratio, ratio);
    const geometry = { left: inset.left, right: width - inset.right, top: inset.top, bottom: height - inset.bottom };
    const total = this.#totalTime();
    outline(context, geometry, total);
    line(context, this.#rows, 'oldPage', color.old, geometry, total);
    line(context, this.#rows, 'nextPage', color.next, geometry, total);
    line(context, this.#rows, 'oldArt', color.art, geometry, total);
    const row = this.#rows.find(frame => frame.index === this.#selection);
    if (row) {
      mark(context, row, geometry, total);
    }
  }
}
