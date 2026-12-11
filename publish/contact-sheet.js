
import { createCropCanvas, decodeImage } from '../capture/screenshot.js';
import { describeView } from '../gallery/catalog.js';

export function suitableShot(take, key) {
  const shot = take?.images[key];
  return shot?.media ? shot : null;
}

function assemblePanels(take, reference) {
  const panels = [
    { title: '离场 · ' + describeView(take.direction.from), type: 'before', owner: take.id, take, shot: suitableShot(take, 'before') },
    { title: '抵达 · ' + describeView(take.direction.to), type: 'after', owner: take.id, take, shot: suitableShot(take, 'after') }
  ];
  const middle = suitableShot(take, 'middle');
  if (middle) {
    panels.push({ title: '过渡', type: 'middle', owner: take.id, take, shot: middle });
  }
  const ref = suitableShot(reference, 'before');
  if (ref) {
    panels.push({ title: '参考排练 · 离场', type: 'reference', owner: reference.id, take: reference, shot: ref });
  }
  return panels;
}


export async function makeSheetImages(take, reference) {
  return Promise.all(assemblePanels(take, reference).map(async input => {
    const { title, type, owner, shot } = input;
    if (!shot) {
      return { title, type, owner, image: null, problem: '这端未取得截图。' };
    }
    try {
      const image = await decodeImage(shot.media.url);
      const canvas = createCropCanvas(shot, image, shot.layout.viewBox);
      return {
        title,
        type,
        owner,
        image: canvas.toDataURL('image/png'),
        width: canvas.width,
        height: canvas.height,
        capturedAt: shot.at,
        digest: shot.media.digest
      };
    } catch {
      return {
        title,
        type,
        owner,
        image: null,
        problem: '原始画面已无法在本机打开。'
      };
    }
  }));
}
