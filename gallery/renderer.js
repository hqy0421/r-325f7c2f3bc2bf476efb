
import { album, formats, getPlate, paperThemes, views } from './catalog.js';

function element(tag, className, words) {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (words) {
    node.textContent = words;
  }
  return node;
}

function artwork(plate) {
  const frame = element('div', 'plate-frame');
  frame.dataset.art = plate.id;
  const image = element('img', 'plate-image');
  image.src = plate.image;
  image.alt = plate.summary;
  image.width = plate.naturalWidth;
  image.height = plate.naturalHeight;
  image.decoding = 'async';
  frame.append(image);
  return frame;
}

function makeCaption(plate, selected) {
  const copy = element('div', 'plate-caption');
  copy.dataset.caption = plate.id;
  const title = element('span', 'plate-title', plate.title);
  const note = element('span', 'plate-summary', plate.summary);
  const desc = element('span', 'plate-ink', plate.inks);
  const mark = element('span', 'plate-group', plate.group);
  copy.append(title, note, desc, mark);
  if (selected) {
    copy.dataset.selectedCaption = 'true';
  }
  return copy;
}

function plateButton(plate, isSelected) {
  const card = element('button', 'plate-card');
  card.type = 'button';
  card.dataset.plate = plate.id;
  card.setAttribute('aria-pressed', String(isSelected));
  card.setAttribute('aria-label', plate.title + '，' + plate.group);
  const frame = artwork(plate);
  frame.dataset.activeArt = String(isSelected);
  const badge = element('span', 'plate-number', plate.number);
  badge.setAttribute('aria-hidden', 'true');
  card.append(frame, badge, makeCaption(plate, isSelected));
  return card;
}

export class GalleryRenderer {
  #viewport;
  #content;
  #format;
  #summary;
  #onSelection;

  constructor({ viewport, content, format, summary, onSelection }) {
    this.#viewport = viewport;
    this.#content = content;
    this.#format = format;
    this.#summary = summary;
    this.#onSelection = onSelection;
    content.addEventListener('click', event => {
      const hit = event.target.closest('button[data-plate]');
      if (hit && content.contains(hit)) {
        this.#onSelection(hit.dataset.plate);
      }
    });
  }

  initial(state) {
    this.#rebuild(state);
    this.#setTone(state);
    this.#setWidth(state);
  }

  update({ key, after }) {
    switch (key) {
      case 'view':
        this.#rebuild(after);
        this.#viewport.scrollTo(0, 0);
        break;
      case 'selected':
      case 'shared':
        this.#markSelection(after);
        break;
      case 'paper':
        this.#setTone(after);
        this.#updateSummary(after);
        break;
      case 'format':
        this.#setWidth(after);
        break;
    }
  }

  #setTone(state) {
    this.#format.dataset.paper = state.paper;
    this.#format.style.colorScheme = state.paper === 'ink' ? 'dark' : 'light';
  }

  #setWidth(state) {
    this.#format.dataset.format = state.format;
    const preferred = formats[state.format].preferred;
    if (preferred) {
      this.#format.style.setProperty('--proof-width', preferred + 'px');
    } else {
      this.#format.style.removeProperty('--proof-width');
    }
  }

  #rebuild(state) {
    this.#content.dataset.view = state.view;
    const fragment = document.createDocumentFragment();
    for (const plate of album) {
      fragment.append(plateButton(plate, plate.id === state.selected));
    }
    this.#content.replaceChildren(fragment);
    this.#markSelection(state);
  }

  #markSelection(state) {
    for (const button of this.#content.querySelectorAll('[data-plate]')) {
      const on = button.dataset.plate === state.selected;
      button.setAttribute('aria-pressed', String(on));
      button.querySelector('[data-art]').dataset.activeArt = String(on);
      button.querySelector('[data-art]').style.viewTransitionName = on && state.shared ? 'folio-art' : 'none';
      const caption = button.querySelector('[data-caption]');
      if (on) {
        caption.dataset.selectedCaption = 'true';
      } else {
        delete caption.dataset.selectedCaption;
      }
    }
    this.#updateSummary(state);
  }

  #updateSummary(state) {
    const plate = getPlate(state.selected);
    const view = views[state.view];
    this.#summary.textContent = view.label + ' · ' + plate.title + ' · ' + paperThemes[state.paper].contrastTone;
  }

  async visibleImages() {
    const bounds = this.#viewport.getBoundingClientRect();
    const shown = [...this.#content.querySelectorAll('img')].filter(image => {
      const rect = image.getBoundingClientRect();
      return rect.bottom > bounds.top && rect.top < bounds.bottom;
    });
    await Promise.allSettled(shown.map(image => image.decode()));
  }
}
