
import { album, formats, getPlate, paperThemes, views } from './catalog.js';

function has(dictionary, value) {
  return typeof value === 'string' && Object.hasOwn(dictionary, value);
}

export class GalleryState extends EventTarget {
  #state;
  #revision = 0;

  constructor(saved = {}) {
    super();
    this.#state = {
      view: has(views, saved.view) ? saved.view : 'wall',
      selected: getPlate(saved.selected)?.id ?? album[0].id,
      paper: has(paperThemes, saved.paper) ? saved.paper : 'ivory',
      format: has(formats, saved.format) ? saved.format : 'flow',
      shared: saved.shared !== false
    };
  }

  get current() {
    return Object.freeze({ ...this.#state, revision: this.#revision });
  }

  setView(value, cause = 'operator') {
    if (!has(views, value)) {
      throw new RangeError('Unknown album view.');
    }
    return this.#set('view', value, cause);
  }

  select(id, cause = 'operator') {
    if (!getPlate(id)) {
      return false;
    }
    return this.#set('selected', id, cause);
  }

  setPaper(value) {
    return has(paperThemes, value) && this.#set('paper', value, 'paper');
  }

  setFormat(value) {
    return has(formats, value) && this.#set('format', value, 'format');
  }

  setShared(value) {
    return this.#set('shared', Boolean(value), 'overlay');
  }

  #set(key, value, cause) {
    if (this.#state[key] === value) {
      return false;
    }
    const before = this.current;
    this.#state[key] = value;
    this.#revision += 1;
    this.dispatchEvent(new CustomEvent('change', {
      detail: { cause, key, before, after: this.current }
    }));
    return true;
  }
}

export function routeLabel(direction) {
  return views[direction.from].label + ' → ' + views[direction.to].label;
}

export function contextFromGallery(state, recipe, viewport) {
  const visible = state.current;
  return {
    view: visible.view,
    plate: visible.selected,
    paper: visible.paper,
    format: visible.format,
    shared: visible.shared,
    recipe: recipe.id,
    scroll: {
      left: Math.round(viewport.scrollLeft),
      top: Math.round(viewport.scrollTop)
    }
  };
}
