
import { normalizeTake } from '../publish/receipt.js';

const key = 'view-transition-ledger/session-v1';
const capacity = 12;

function readWorkspace(storage) {
  try {
    const parsed = JSON.parse(storage.getItem(key));
    if (!parsed || !Array.isArray(parsed.takes)) {
      return { takes: [], preferences: {} };
    }
    const takes = parsed.takes.slice(0, capacity).flatMap(value => {
      try {
        return [normalizeTake(value)];
      } catch {
        return [];
      }
    });
    return {
      takes,
      selected: parsed.selected,
      reference: parsed.reference,
      preferences: parsed.preferences && typeof parsed.preferences === 'object' ? parsed.preferences : {}
    };
  } catch {
    return { takes: [], preferences: {} };
  }
}

export class ReviewLibrary extends EventTarget {
  #storage;
  #workspace;
  #lastSave = true;

  constructor(storage) {
    super();
    this.#storage = storage;
    this.#workspace = readWorkspace(storage);
  }

  get takes() {
    return this.#workspace.takes.slice();
  }

  get preferences() {
    return { ...this.#workspace.preferences };
  }

  get active() {
    return this.takes.find(take => take.id === this.#workspace.selected) ?? this.takes[0] ?? null;
  }

  get reference() {
    return this.takes.find(take => take.id === this.#workspace.reference) ?? null;
  }

  get lastSave() {
    return this.#lastSave;
  }

  add(take) {
    const collected = normalizeTake(take);
    const distinct = this.#workspace.takes.filter(entry => entry.id !== collected.id);
    this.#workspace.takes = [collected, ...distinct].slice(0, capacity);
    this.#workspace.selected = collected.id;
    this.#sync('add');
    return collected;
  }

  select(id) {
    if (!this.takes.some(take => take.id === id)) {
      return false;
    }
    this.#workspace.selected = id;
    this.#sync('select');
    return true;
  }

  toggleReference() {
    const selected = this.active;
    if (!selected) {
      return false;
    }
    this.#workspace.reference = selected.id === this.#workspace.reference ? null : selected.id;
    this.#sync('reference');
    return this.#workspace.reference !== null;
  }

  remember(preferences) {
    this.#workspace.preferences = { ...preferences };
    this.#sync('preferences');
  }

  clear() {
    this.#workspace.takes = [];
    this.#workspace.selected = null;
    this.#workspace.reference = null;
    this.#sync('clear');
  }

  #sync(reason) {
    try {
      this.#storage.setItem(key, JSON.stringify(this.#workspace));
      this.#lastSave = true;
    } catch {
      this.#lastSave = false;
    }
    this.dispatchEvent(new CustomEvent('change', { detail: reason }));
  }
}
