
import { getRecipe } from '../transition/recipes.js';
import { layoutSummary } from '../analysis/layout.js';
import { legibilitySummary } from '../analysis/legibility.js';
import { motionSummary } from '../analysis/motion.js';

export function summarizeTake(take) {
  const recipe = getRecipe(take.context.recipe);
  return {
    recipe,
    layout: layoutSummary(take),
    legibility: legibilitySummary(take),
    motion: motionSummary(take, recipe.frameBudget)
  };
}

function issue(code, label, detail, severity = 'block') {
  return { code, label, detail, severity };
}

function endpointsAvailable(take) {
  return Boolean(take.images.before?.media && take.images.after?.media);
}

export function assessPublication(take, summary = summarizeTake(take)) {
  const { recipe, layout, motion, legibility } = summary;
  const disposition = [];
  if (take.result.ended !== 'finished') {
    disposition.push(issue('unfinished', '换场未完成', '复验完整的起止过程。'));
  }
  if (!endpointsAvailable(take)) {
    disposition.push(issue('missing-views', '缺少端点画面', '重新录制，保留离场和抵达两张实际截图。'));
  }
  if (!legibility.clear) {
    disposition.push(issue('captions', '端点题签不足', '确认两张截图中的选中题签都完整并有足够对比。'));
  }
  if (!layout.samePlate) {
    disposition.push(issue('plate', '端点选图不一致', '一次取样保留同一件版画。'));
  }
  if (!layout.commonDisplay) {
    disposition.push(issue('display', '显示环境发生变化', '尺寸对照需要相同的显示区与屏幕缩放。', 'note'));
  }
  if (motion.duration !== null && motion.duration > recipe.motionBudget) {
    disposition.push(issue('long-motion', '换场耗时超出配方', '当前配方的观察预算为 ' + recipe.motionBudget + ' ms。'));
  }
  if (motion.gaps.p95 !== null && motion.gaps.p95 > recipe.frameBudget) {
    disposition.push(issue('cadence', '部分帧间隔偏长', '发布说明将注明本机记录期间的绘制间隔。', 'note'));
  }
  return {
    state: disposition.some(entry => entry.severity === 'block') ? 'revise' : 'release',
    disposition,
    evidence: take.result.mode === 'native' ? 'motion' : 'stills'
  };
}

export function displayDisposition(verdict) {
  return verdict.state === 'release' ? '可送刊' : '需补拍';
}
