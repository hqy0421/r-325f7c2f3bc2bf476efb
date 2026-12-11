
const plates = [
  ['breakwater', '潮汐标线', '北岸', '航道与潮间线', '灰青 / 矿蓝', [0.29, 0.53], [0.12, 0.31, 0.54, 0.44]],
  ['floodplain', '河汊分岔', '中游', '湿地及季节性浅滩', '深蓝 / 苔绿', [0.52, 0.42], [0.32, 0.24, 0.37, 0.35]],
  ['estuary', '河口瞭望', '北岸', '引航点及下游水线', '松石 / 铁灰', [0.65, 0.53], [0.39, 0.29, 0.47, 0.34]],
  ['headland', '海岬地形', '外海', '高程与退潮礁脊', '陶红 / 海蓝', [0.72, 0.42], [0.48, 0.21, 0.39, 0.47]],
  ['silt-bank', '沙脊矢线', '中游', '支流携沙形成的长岸', '土黄 / 深棕', [0.42, 0.62], [0.24, 0.43, 0.39, 0.40]],
  ['harbor', '内港风向', '北岸', '转向点和码头外堤', '珊瑚 / 夜蓝', [0.76, 0.54], [0.58, 0.31, 0.28, 0.44]],
  ['channel', '暗流槽线', '外海', '主航道水下坡度', '靛蓝 / 银绿', [0.34, 0.51], [0.19, 0.27, 0.37, 0.46]],
  ['spit', '沙嘴回弯', '外海', '潮差与沿岸滩缘', '橄榄 / 陶金', [0.68, 0.34], [0.49, 0.18, 0.34, 0.39]],
  ['marsh', '苇泽潮沟', '中游', '周期性淹没的苇泽', '暗绿 / 白蜡', [0.51, 0.72], [0.26, 0.47, 0.49, 0.39]]
];

export const album = Object.freeze(plates.map(([id, title, group, summary, inks, focus, safeArea], index) => Object.freeze({
  id,
  title,
  group,
  summary,
  inks,
  focus: Object.freeze(focus),
  safeArea: Object.freeze(safeArea),
  number: String(index + 1).padStart(2, '0'),
  image: '/art/' + id + '.png',
  naturalWidth: 720,
  naturalHeight: 480
})));

const byId = new Map(album.map(plate => [plate.id, plate]));

export function getPlate(id) {
  return byId.get(id) ?? null;
}

export const views = Object.freeze({
  wall: Object.freeze({
    id: 'wall',
    label: '展墙',
    artFit: 'cover'
  }),
  index: Object.freeze({
    id: 'index',
    label: '目录',
    artFit: 'contain'
  })
});

export const paperThemes = Object.freeze({
  ivory: { label: '纸本', contrastTone: '浅色纸面' },
  ink: { label: '夜览', contrastTone: '深色纸面' }
});

export const formats = Object.freeze({
  flow: { label: '流式', preferred: null },
  proof: { label: '校样宽', preferred: 735 },
  narrow: { label: '窄版', preferred: 462 }
});

export function describeView(view) {
  return views[view]?.label ?? '未知版式';
}

export function describePlate(id) {
  const plate = getPlate(id);
  return plate ? plate.number + ' · ' + plate.title : '未选图';
}
