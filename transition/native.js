
import { applyRecipe, transitionSupport } from './recipes.js';

export function afterPaint() {
  return new Promise(resolve => {
    requestAnimationFrame(() => requestAnimationFrame(time => resolve(time)));
  });
}

export class TransitionDirector {
  #document;
  #active = null;

  constructor(doc = document) {
    this.#document = doc;
  }

  get busy() {
    return this.#active !== null;
  }

  skip() {
    if (!this.#active?.transition) {
      return false;
    }
    this.#active.transition.skipTransition();
    return true;
  }

  async run({ direction, recipe, update, recorder }) {
    if (this.busy) {
      return null;
    }
    const doc = this.#document;
    const session = { transition: null };
    this.#active = session;
    applyRecipe(doc.documentElement, recipe, direction);
    let mode = 'native';
    let browserError;
    try {
      await afterPaint();
      await recorder.still('before');
      if (transitionSupport(doc)) {
        const transition = doc.startViewTransition(async () => {
          recorder.phase('update');
          await update();
        });
        session.transition = transition;
        const ready = transition.ready.then(() => {
          recorder.phase('ready');
          recorder.watchMiddle(recipe.ms);
        }, error => {
          browserError = error.name;
          recorder.note('ready', error.name);
        });
        const updated = transition.updateCallbackDone.then(() => recorder.phase('committed'));
        await Promise.all([ready, updated, transition.finished]);
      } else {
        mode = 'instant';
        recorder.phase('update');
        await update();
        recorder.phase('committed');
      }
      recorder.phase('finished');
      await recorder.waitForExposure();
      await afterPaint();
      await recorder.still('after');
      return { mode, browserError, ended: 'finished' };
    } catch (error) {
      recorder.note('run', error.message);
      return { mode, browserError: error.name, ended: 'incomplete' };
    } finally {
      this.#active = null;
    }
  }
}
