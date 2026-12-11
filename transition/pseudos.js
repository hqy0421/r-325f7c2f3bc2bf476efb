
export const layerNames = Object.freeze(['folio-stage', 'folio-art']);
export const sides = Object.freeze(['old', 'new']);

export function readCompositorStyles(root, phase) {
  if (!['update', 'ready', 'play'].includes(phase)) {
    return {};
  }
  const layers = {};
  for (const name of layerNames) {
    const entries = {};
    for (const side of sides) {
      const style = getComputedStyle(root, '::view-transition-' + side + '(' + name + ')');
      const opacity = parseFloat(style.opacity);
      if (style.animationName && style.animationName !== 'none' && Number.isFinite(opacity)) {
        entries[side] = {
          animation: style.animationName,
          opacity: Math.round(opacity * 1000) / 1000,
          mode: style.mixBlendMode
        };
      }
    }
    if (Object.keys(entries).length) {
      layers[name] = entries;
    }
  }
  return layers;
}

export function inspectAnimations(doc) {
  return doc.getAnimations().filter(animation => {
    const pseudo = animation.effect?.pseudoElement;
    return pseudo?.includes('view-transition');
  }).map(animation => {
    const timing = animation.effect.getComputedTiming();
    return {
      name: animation.animationName,
      pseudo: animation.effect.pseudoElement,
      state: animation.playState,
      localTime: typeof timing.localTime === 'number' ? timing.localTime : null,
      duration: typeof timing.activeDuration === 'number' ? timing.activeDuration : null
    };
  });
}
