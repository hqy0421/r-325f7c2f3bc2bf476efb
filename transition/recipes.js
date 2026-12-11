
export const recipes = Object.freeze({
  editorial: Object.freeze({
    id: 'editorial',
    label: '印场',
    caption: '题签和图稿在两个完整画面间过渡。',
    ms: 560,
    motionBudget: 780,
    frameBudget: 35
  }),
  wash: Object.freeze({
    id: 'wash',
    label: '叠印',
    caption: '长退场叠在抵达版面上，便于检视两层的干扰。',
    ms: 1120,
    motionBudget: 1470,
    frameBudget: 45
  }),
  cut: Object.freeze({
    id: 'cut',
    label: '快换',
    caption: '缩短换场，保留共享图稿的运动对照。',
    ms: 260,
    motionBudget: 590,
    frameBudget: 32
  })
});

export function getRecipe(id) {
  return Object.hasOwn(recipes, id) ? recipes[id] : recipes.editorial;
}

export function applyRecipe(root, recipe, direction) {
  root.dataset.recipe = recipe.id;
  root.dataset.travel = direction.to;
  root.style.setProperty('--travel-ms', recipe.ms + 'ms');
}

export function transitionSupport(doc = document) {
  return typeof doc.startViewTransition === 'function';
}
