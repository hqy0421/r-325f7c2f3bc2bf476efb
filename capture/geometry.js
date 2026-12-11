
function measure(node) {
  if (!node) {
    return null;
  }
  const { x, y, width, height } = node.getBoundingClientRect();
  return roundRect({ x, y, width, height });
}

function roundRect(rect) {
  return Object.fromEntries(Object.entries(rect).map(([key, number]) => [key, Math.round(number * 100) / 100]));
}

export function intersection(rect, container) {
  if (!rect || !container) {
    return null;
  }
  const x = Math.max(rect.x, container.x);
  const y = Math.max(rect.y, container.y);
  const right = Math.min(rect.x + rect.width, container.x + container.width);
  const bottom = Math.min(rect.y + rect.height, container.y + container.height);
  if (right <= x || bottom <= y) {
    return null;
  }
  return roundRect({ x, y, width: right - x, height: bottom - y });
}

export function measureLayout(viewport) {
  const sheet = viewport.closest('[data-format]');
  const activePlate = viewport.querySelector('[aria-pressed="true"]');
  const art = activePlate?.querySelector('[data-art]');
  const image = art?.querySelector('img');
  const caption = activePlate?.querySelector('.plate-title');
  const style = caption && getComputedStyle(caption);
  const imageStyle = image && getComputedStyle(image);
  const viewportRect = measure(viewport);
  const artRect = measure(art);
  const captionRect = measure(caption);
  return {
    plate: activePlate?.dataset.plate ?? null,
    view: viewport.querySelector('[data-view]')?.dataset.view,
    viewBox: viewportRect,
    art: artRect,
    visibleArt: intersection(artRect, viewportRect),
    caption: captionRect,
    visibleCaption: intersection(captionRect, viewportRect),
    titleForeground: style?.color,
    titleBackground: sheet && getComputedStyle(sheet).backgroundColor,
    fontSize: parseFloat(style?.fontSize ?? '0'),
    fit: imageStyle?.objectFit,
    position: imageStyle?.objectPosition,
    intrinsic: image ? { width: image.naturalWidth, height: image.naturalHeight } : null,
    window: {
      width: innerWidth,
      height: innerHeight,
      scale: devicePixelRatio,
      visualScale: visualViewport?.scale ?? 1,
      visualTop: visualViewport?.offsetTop ?? 0,
      visualLeft: visualViewport?.offsetLeft ?? 0
    },
    scroll: { x: viewport.scrollLeft, y: viewport.scrollTop },
    format: sheet?.dataset.format,
    paper: sheet?.dataset.paper
  };
}

export function proportionVisible(full, clipped) {
  if (!full?.width || !full?.height || !clipped) {
    return 0;
  }
  return clipped.width * clipped.height / (full.width * full.height);
}

export function sameDisplay(a, b) {
  return a?.width === b?.width && a?.height === b?.height && a?.scale === b?.scale
    && a?.visualScale === b?.visualScale;
}
