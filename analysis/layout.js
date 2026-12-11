
import { proportionVisible, sameDisplay } from '../capture/geometry.js';
import { getPlate } from '../gallery/catalog.js';

function center(bounds) {
  return [bounds.x + bounds.width / 2, bounds.y + bounds.height / 2];
}

function safeRegion(plate, source) {
  if (!plate || !source) {
    return null;
  }
  const [x, y, width, height] = plate.safeArea;
  return {
    x: source.x + source.width * x,
    y: source.y + source.height * y,
    width: source.width * width,
    height: source.height * height
  };
}

export function artworkPlacement(layout) {
  if (!layout?.art || !layout.intrinsic?.width || !layout.intrinsic.height) {
    return null;
  }
  const { art, intrinsic } = layout;
  const widthScale = art.width / intrinsic.width;
  const heightScale = art.height / intrinsic.height;
  const scale = layout.fit === 'contain' ? Math.min(widthScale, heightScale) : Math.max(widthScale, heightScale);
  const width = intrinsic.width * scale;
  const height = intrinsic.height * scale;
  const source = {
    x: art.x + (art.width - width) / 2,
    y: art.y + (art.height - height) / 2,
    width,
    height
  };
  const plate = getPlate(layout.plate);
  return {
    source,
    focalPoint: plate ? {
      x: source.x + width * plate.focus[0],
      y: source.y + height * plate.focus[1]
    } : null,
    safe: safeRegion(plate, source)
  };
}

function describeEndpoint(shot) {
  const layout = shot?.layout;
  if (!layout?.viewBox) {
    return null;
  }
  return {
    plate: layout.plate,
    view: layout.view,
    scroll: layout.scroll,
    canvas: layout.viewBox,
    window: layout.window,
    fit: layout.fit,
    format: layout.format,
    art: layout.art,
    caption: layout.caption,
    shown: proportionVisible(layout.art, layout.visibleArt),
    captionShown: proportionVisible(layout.caption, layout.visibleCaption),
    drawing: artworkPlacement(layout)
  };
}

export function layoutSummary(take) {
  const from = describeEndpoint(take.images.before);
  const to = describeEndpoint(take.images.after);
  if (!from || !to) {
    return { from, to, offset: null, commonDisplay: false, samePlate: false };
  }
  let offset = null;
  if (from.art && to.art) {
    const [aX, aY] = center(from.art);
    const [bX, bY] = center(to.art);
    const x = (bX - to.canvas.x) - (aX - from.canvas.x);
    const y = (bY - to.canvas.y) - (aY - from.canvas.y);
    offset = { x, y, distance: Math.hypot(x, y) };
  }
  return {
    from,
    to,
    offset,
    commonDisplay: sameDisplay(from.window, to.window),
    samePlate: from.plate === to.plate
  };
}

export function endpointText(endpoint) {
  if (!endpoint) {
    return '未采到版芯';
  }
  const { canvas, scroll } = endpoint;
  return Math.round(canvas.width) + '×' + Math.round(canvas.height) + ' CSS px · 卷动 ' + Math.round(scroll.y) + ' px';
}

export function artworkFitText(endpoint) {
  if (!endpoint?.drawing) {
    return '未采到图稿';
  }
  const bounds = endpoint.drawing.source;
  const label = endpoint.fit === 'contain' ? '全幅' : '铺满';
  return label + ' · 原图投影 ' + Math.round(bounds.width) + '×' + Math.round(bounds.height) + ' CSS px';
}
