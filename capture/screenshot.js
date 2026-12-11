
export async function takeScreenshot() {
  let response;
  const t0 = performance.now();
  try {
    response = await fetch('/api/capture', {
      method: 'POST',
      headers: { 'X-Ledger-Capture': 'workbench' },
      signal: AbortSignal.timeout(5000)
    });
  } catch (error) {
    return { media: null, t0, t1: performance.now(), error: error.message };
  }
  const t1 = performance.now();
  const data = await response.json();
  if (!response.ok) {
    return { media: null, t0, t1, error: data.error };
  }
  return { media: data, t0, t1 };
}

export async function decodeImage(src) {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

export function pixelBox(bounds, layout, media) {
  if (!bounds || !layout?.window?.width || !layout.window.height || !media?.width || !media.height) {
    return null;
  }
  const scaleX = media.width / layout.window.width;
  const scaleY = media.height / layout.window.height;
  const left = Math.max(0, Math.floor(bounds.x * scaleX));
  const top = Math.max(0, Math.floor(bounds.y * scaleY));
  const right = Math.min(media.width, Math.ceil((bounds.x + bounds.width) * scaleX));
  const bottom = Math.min(media.height, Math.ceil((bounds.y + bounds.height) * scaleY));
  if (right <= left || bottom <= top) {
    return null;
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

export function createCropCanvas(shot, image, bounds, maxWidth = 900) {
  const box = pixelBox(bounds, shot.layout, shot.media);
  if (!box) {
    throw new Error('No screenshot area is available.');
  }
  const canvas = document.createElement('canvas');
  const shrink = Math.min(1, maxWidth / box.width);
  canvas.width = Math.round(box.width * shrink);
  canvas.height = Math.round(box.height * shrink);
  const context = canvas.getContext('2d');
  context.drawImage(image, box.x, box.y, box.width, box.height, 0, 0, canvas.width, canvas.height);
  return canvas;
}
