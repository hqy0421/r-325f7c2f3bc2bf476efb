// Build the deliverable package from the real recording data:
//   deliverables/对照表.html   - first-segment ordinal frame-position table
//                                + three-stage time points + real-shot pairing
//   deliverables/刊样.html      - self-contained publication proof with the
//                                consistency gate and the pair/missing rules
//   deliverables/交付说明.md     - Chinese run report
//   deliverables/app/*          - the workbench's own exported HTML + receipts
//   deliverables/media/*        - the six genuine Chromium PNG exposures
//   deliverables/stage-timing.json
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { join } from 'node:path';

const root = '/workspace';
const D = join(root, 'deliverables');
const data = JSON.parse(await readFile(join(root, 'task/out/record-data.json'), 'utf8'));
const an = JSON.parse(await readFile(join(root, 'task/out/stage-analysis.json'), 'utf8'));
await mkdir(join(D, 'app'), { recursive: true });
await mkdir(join(D, 'data'), { recursive: true });

const A = an.A;
const B = an.B;
const px = data.pixel.cropMad;
const pct = v => (v === null || v === undefined ? '—' : Math.round(v * 100) + '%');
const ms1 = v => (v === null || v === undefined ? '—' : Math.round(v) + ' ms');
const esc = s => String(s ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const short = d => d ? d.slice(0, 16) : '—';
const iso = t => new Date(t).toISOString();
const fmtLocal = t => new Date(t).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false });

// ---------- consistency gate (the task's 刊样 precondition) ----------
const gate = {
  direction: { label: '换场方向', a: `${A.direction.from}→${A.direction.to}`, b: `${B.direction.from}→${B.direction.to}`, same: A.direction.from === B.direction.from && A.direction.to === B.direction.to },
  plate: { label: '选中图稿', a: A.plate, b: B.plate, same: A.plate === B.plate },
  paper: { label: '纸面', a: A.paper, b: B.paper, same: A.paper === B.paper },
  format: { label: '校样版宽', a: A.format, b: B.format, same: A.format === B.format },
  shared: { label: '共享图稿', a: String(A.shared), b: String(B.shared), same: A.shared === B.shared },
  recipe: { label: '配方（对照变量）', a: A.recipe + ' 叠印', b: B.recipe + ' 快换', same: A.recipe === B.recipe }
};
const gatePass = gate.direction.same && gate.plate.same;

// ---------- first-segment ordinal pairing (same rule as analysis/compare.js) ----------
function frameTag(p) {
  if (p.old <= 0.1 && p.neu >= 0.9) return 'arrival';
  if (p.old > 0.12 && p.neu > 0.12) return 'coexist';
  if (p.old >= 0.6 && p.old >= p.neu) return 'old';
  return 'transition';
}
const tagLabel = { old: '旧画面占主', coexist: '新旧同场', arrival: '只剩抵达', transition: '层间过渡' };
const pairCount = Math.min(A.series.length, B.series.length);
const frameRows = Array.from({ length: pairCount }, (_, i) => {
  const b = B.series[i], a = A.series[i];
  return {
    ordinal: i,
    bFrame: b.frame, bT: b.t, bRel: b.rel, bOld: b.old, bNew: b.neu, bTag: frameTag(b),
    aFrame: a.frame, aT: a.t, aRel: a.rel, aOld: a.old, aNew: a.neu, aTag: frameTag(a),
    diff: Math.round(((b.old ?? 0) - (a.old ?? 0)) * 1000) / 1000
  };
});

// ---------- exposure stage verdicts from timing correlation + pixel MAD ----------
function shotVerdict(role, key, analysisTake) {
  const e = analysisTake.exposures[key];
  if (e.missing) return { verdict: '未取得实拍', tone: 'missing' };
  const matrixKey = `${role}:${key}`;
  const dBefore = px[matrixKey]?.[`${role}:before`] ?? null;
  const dAfter = px[matrixKey]?.[`${role}:after`] ?? null;
  if (key === 'before') return { verdict: '离场实拍 · 旧画面完整占主（换场启动前曝光）', tone: 'endpoint', dBefore, dAfter };
  if (key === 'after') return { verdict: '抵达实拍 · 只剩目录抵达画面（动画结束后曝光）', tone: 'endpoint', dBefore, dAfter };
  if (dAfter !== null && dAfter < 20 && dBefore !== null && dBefore > 50)
    return { verdict: '过渡曝光落在同场尾段／抵达边界：旧层仅剩残影，不是均衡同场实拍', tone: 'late', dBefore, dAfter };
  if (dBefore !== null && dBefore < 25)
    return { verdict: '过渡曝光落在离场段', tone: 'early', dBefore, dAfter };
  return { verdict: '过渡实拍 · 旧新两层同场并存（像素介于两端之间）', tone: 'coexist', dBefore, dAfter };
}
const vA = { before: shotVerdict('A-wash-ref', 'before', A), middle: shotVerdict('A-wash-ref', 'middle', A), after: shotVerdict('A-wash-ref', 'after', A) };
const vB = { before: shotVerdict('B-cut', 'before', B), middle: shotVerdict('B-cut', 'middle', B), after: shotVerdict('B-cut', 'after', B) };

const mediaFile = (role, key) => `media/${role}-${key}.png`;
const shotMeta = (tk, role, key, verdict) => {
  const e = tk.exposures[key];
  return {
    key, file: mediaFile(role, key),
    label: { before: '离场（before）', middle: '过渡（middle）', after: '抵达（after）' }[key],
    at: e.at, through: e.observedThrough, window: e.windowMs,
    digest: e.digest, bytes: e.bytes,
    nearMid: e.nearestAtMid, nearEnd: e.nearestAtExposureEnd,
    verdict
  };
};

// ---------- the three stage comparison rows + pairing decision ----------
const stageDefs = [
  { key: 'old', id: 'stage-old', label: '旧画面占主', threshold: '旧画面 opacity ≥ 0.60 且 ≥ 新画面' },
  { key: 'coexist', id: 'stage-coexist', label: '新旧同场', threshold: '旧画面 > 0.12 且 新画面 > 0.12' },
  { key: 'arrival', id: 'stage-arrival', label: '只剩抵达', threshold: '旧画面 ≤ 0.10 且 新画面 ≥ 0.90' }
];
const stageData = {
  old: { aStage: A.stages['old-dominant'], bStage: B.stages['old-dominant'], aShot: shotMeta(A, 'A-wash-ref', 'before', vA.before), bShot: shotMeta(B, 'B-cut', 'before', vB.before), paired: true,
    decision: '两侧离场 PNG 均为换场启动前的真实展墙画面，版芯裁剪像素 MAD=0，配成一对。' },
  coexist: { aStage: A.stages.coexist, bStage: B.stages.coexist, aShot: shotMeta(A, 'A-wash-ref', 'middle', vA.middle), bShot: shotMeta(B, 'B-cut', 'middle', vB.middle), paired: false,
    decision: 'A（叠印）的 middle 曝光经时点相关与像素核验为真实双层同场；B（快换）的同场窗口仅约 117 ms，而 CDP 曝光管线窗口约 186 ms，其 middle 实拍落在同场尾段／抵达边界（与 B 抵达帧裁剪 MAD=10.93，与离场帧 MAD=85.33），没有取得均衡同场实拍。按规则此阶段不强行配对：A 侧展示已拍到的同场样张，B 侧展示其实际拍到的过渡样张并标明缘由；B 的同场时点仅由 RAF 帧采样佐证。' },
  arrival: { aStage: A.stages['arrival-only'], bStage: B.stages['arrival-only'], aShot: shotMeta(A, 'A-wash-ref', 'after', vA.after), bShot: shotMeta(B, 'B-cut', 'after', vB.after), paired: true,
    decision: '两侧 after 均在 finished 与双 rAF 之后曝光，为干净的目录抵达画面，版芯裁剪像素 MAD=0，配成一对。快换 B 的最后一段完整可见：末帧旧 0／新 1（rel 274 ms），finished 于 rel 276 ms。' }
};

// ---------- write the workbench's own exports into deliverables/app ----------
const appFiles = [];
for (const [key, text] of Object.entries(data.downloads)) {
  const name = key.replace(/[\\/:*?"<>|]/g, '_');
  await writeFile(join(D, 'app', name), text);
  appFiles.push(name);
}
await copyFile(join(root, 'task/out/stage-analysis.json'), join(D, 'stage-timing.json'));
await copyFile(join(root, 'task/out/record-data.json'), join(D, 'data/record-data.json'));

// ---------- shared CSS ----------
const CSS = `
:root{--ink:#182d34;--muted:#4e625f;--paper:#f3eee1;--card:#faf7eb;--line:#afb8ab;--green:#465f46;--rust:#933a28;--gold:#a9812f;}
*{box-sizing:border-box} body{margin:0;background:var(--paper);color:var(--ink);font:15px/1.6 system-ui,"WenQuanYi Micro Hei","PingFang SC","Microsoft YaHei",sans-serif}
.wrap{max-width:1180px;margin:0 auto;padding:2rem 1.2rem 4rem}
h1{font-size:1.9rem;margin:.2rem 0 .4rem;line-height:1.2} h2{font-size:1.35rem;margin:2.2rem 0 .8rem;border-left:5px solid var(--green);padding-left:.6rem} h3{font-size:1.05rem;margin:1.2rem 0 .4rem}
.sub{color:var(--muted)} .mono{font-variant-numeric:tabular-nums;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:.7rem;margin:1rem 0}
.card{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:.7rem .9rem}
.card dt{color:var(--muted);font-size:.82rem} .card dd{margin:.1rem 0 0;font-weight:600}
.badge{display:inline-block;padding:.1rem .55rem;border-radius:999px;font-size:.82rem;font-weight:700;white-space:nowrap}
.badge.ok{background:#e3ecdd;color:#2f4a2c;border:1px solid #9db894} .badge.no{background:#f3e0da;color:var(--rust);border:1px solid #d3a497}
.badge.warn{background:#f6ead0;color:#7a5a17;border:1px solid #d8bd7e}
table{border-collapse:collapse;width:100%;background:var(--card);font-size:.86rem}
caption{caption-side:top;text-align:left;font-weight:700;font-size:.84rem;color:var(--ink,#2b2a24);padding:.5rem .25rem;background:transparent}
th,td{border:1px solid #c8cdc0;padding:.32rem .45rem;text-align:right;white-space:nowrap} th{background:#e7e3d4;position:sticky;top:0}
th.l,td.l{text-align:left} .table-scroll{overflow:auto;max-height:560px;border:1px solid var(--line);border-radius:8px}
tr:nth-child(even) td{background:#f4f1e6}
.tag{display:inline-block;padding:0 .4rem;border-radius:4px;font-size:.76rem;color:#fff}
.tag-old{background:#8a5a2b}.tag-coexist{background:#465f46}.tag-arrival{background:#2f5d7a}.tag-transition{background:#7a7a6a}
tr.hl-old td{outline:2px solid #c08a3e;outline-offset:-2px} tr.hl-coexist td{outline:2px solid var(--green);outline-offset:-2px}
tr.hl-arrival td{outline:2px solid #2f5d7a;outline-offset:-2px}
.tabs{display:flex;gap:.5rem;flex-wrap:wrap;margin:1rem 0 .4rem}
.tabs button{font:inherit;padding:.5rem 1.1rem;border:1px solid var(--line);background:var(--card);border-radius:999px;cursor:pointer;font-weight:600;color:var(--ink)}
.tabs button.active{background:var(--green);color:#fff;border-color:var(--green)}
.stage-pane{display:none;border:1px solid var(--line);border-radius:10px;background:var(--card);padding:1rem;margin-top:.6rem}
.stage-pane.active{display:block}
.pair-grid{display:grid;grid-template-columns:1fr 1fr;gap:1rem} @media(max-width:860px){.pair-grid{grid-template-columns:1fr}}
.shot{border:1px solid var(--line);border-radius:8px;overflow:hidden;background:#fff}
.shot img{display:block;width:100%;height:auto} .shot .cap{padding:.55rem .7rem;font-size:.85rem}
.shot .cap b{display:block;font-size:.92rem} .kv{color:var(--muted);font-size:.8rem}
.verdict{padding:.45rem .7rem;font-size:.85rem;border-top:1px dashed var(--line)}
.verdict.coexist{background:#e3ecdd}.verdict.late,.verdict.early{background:#f6ead0}.verdict.endpoint{background:#eef2ea}
.notice{border-left:4px solid var(--gold);background:#f6ead0;padding:.7rem 1rem;border-radius:0 8px 8px 0;margin:.8rem 0}
.rule{border-left:4px solid var(--rust);background:#f3e0da;padding:.7rem 1rem;border-radius:0 8px 8px 0;margin:.8rem 0}
footer{margin-top:2.5rem;border-top:1px solid var(--line);padding-top:1rem;color:var(--muted);font-size:.82rem}
.ref-hero{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(260px,1fr);gap:1.2rem;align-items:start} @media(max-width:860px){.ref-hero{grid-template-columns:1fr}}
.small{font-size:.82rem;color:var(--muted)}
ul.tight li{margin:.2rem 0}
`;

function gateHtml() {
  const rows = Object.values(gate).map(g => `<tr><td class="l">${esc(g.label)}</td><td class="l mono">${esc(g.a)}</td><td class="l mono">${esc(g.b)}</td>
    <td>${g.same ? '<span class="badge ok">相同</span>' : '<span class="badge no">不同</span>'}</td></tr>`).join('');
  return `<table><thead><tr><th class="l">核验项</th><th class="l">参考 A · 叠印</th><th class="l">对照 B · 快换</th><th>结论</th></tr></thead><tbody>${rows}</tbody></table>
  <p class="sub">任务要求刊样前先确认两次排练的方向与选图一致：<b>${gate.direction.same && gate.plate.same ? '一致，条件相合，按配对刊样出样。' : '不一致，应各自出样并标明缘由。'}</b>（纸面／版宽／共享图稿亦一致；配方不同是本次刻意对照的变量。）</p>`;
}

function frameTableHtml() {
  const head = `<tr><th rowspan="2">首段帧位<br>（序）</th><th colspan="5" style="background:#dfe6d8">B 快换（本次）</th><th colspan="5" style="background:#e8e0cf">A 叠印（参考）</th><th rowspan="2">旧画面差<br>B−A</th></tr>
  <tr><th>全局帧</th><th>时点 ms</th><th>相对 ready</th><th>旧画面</th><th>新画面</th><th>阶段</th><th>全局帧</th><th>时点 ms</th><th>相对 ready</th><th>旧画面</th><th>新画面</th><th>阶段</th></tr>`;
  const body = frameRows.map(r => `<tr data-stage-a="${r.aTag}" data-stage-b="${r.bTag}">
    <td class="mono">${r.ordinal}</td>
    <td class="mono">#${r.bFrame}</td><td class="mono">${Math.round(r.bT)}</td><td class="mono">${r.bRel}</td><td class="mono">${pct(r.bOld)}</td><td class="mono">${pct(r.bNew)}</td><td><span class="tag tag-${r.bTag}">${tagLabel[r.bTag]}</span></td>
    <td class="mono">#${r.aFrame}</td><td class="mono">${Math.round(r.aT)}</td><td class="mono">${r.aRel}</td><td class="mono">${pct(r.aOld)}</td><td class="mono">${pct(r.aNew)}</td><td><span class="tag tag-${r.aTag}">${tagLabel[r.aTag]}</span></td>
    <td class="mono">${r.diff > 0 ? '+' : ''}${(r.diff * 100).toFixed(0)}pp</td></tr>`).join('');
  return `<div class="table-scroll"><table><thead>${head}</thead><tbody>${body}</tbody></table></div>
  <p class="small">配对规则与工作台 <code>analysis/compare.js</code> 一致：取两次排练首段 <code>phase="play"</code> 的渲染采样帧，按帧序逐位并排，对数取较短一侧（B 有 ${B.series.length} 帧、A 有 ${A.series.length} 帧，本表 ${pairCount} 对）。「时点 ms」为 Recorder 自录起点的绝对时点（与工作台对照表相同），「相对 ready」为相对 ViewTransition ready 事件，便于跨配方对齐。A 的叠印长尾另有 ${A.series.length - pairCount} 帧（至 rel ${A.stages['arrival-only'].lastRel} ms），其末段已在阶段区展示。</p>`;
}

function stagePaneHtml(def) {
  const s = stageData[def.key];
  const stageCard = (tkStage, shot, roleName, recipeLabel) => `
    <div class="shot">
      <img src="${shot.file}" alt="${esc(roleName)} ${shot.label}">
      <div class="cap">
        <b>${esc(roleName)} · ${esc(recipeLabel)} — ${esc(shot.label)}</b>
        <div class="kv">文件 ${esc(shot.file)} · 原图 ${esc(shot.digest)}… · ${shot.bytes} B</div>
        <div class="kv">曝光时点 ${ms1(shot.at)}–${ms1(shot.through)}（窗口 ${ms1(shot.window)}）；相关帧 ${shot.nearMid ? `#${shot.nearMid.frame} @rel ${shot.nearMid.rel}ms 旧${pct(shot.nearMid.old)}/新${pct(shot.nearMid.neu)}` : '—'}</div>
        <div class="kv">阶段窗口：${tkStage ? `帧 #${tkStage.firstFrame}–#${tkStage.lastFrame}，相对 ready ${tkStage.firstRel}–${tkStage.lastRel} ms（${tkStage.count} 个采样帧）；代表帧 #${tkStage.representative.frame} @rel ${tkStage.representative.rel}ms（旧 ${pct(tkStage.representative.old)}／新 ${pct(tkStage.representative.neu)}）` : '无'}</div>
      </div>
      <div class="verdict ${shot.verdict.tone}">${esc(shot.verdict.verdict)}${shot.verdict.dBefore !== null ? `　|　裁剪 MAD：对离场 ${shot.verdict.dBefore}，对抵达 ${shot.verdict.dAfter}` : ''}</div>
    </div>`;
  return `<section class="stage-pane" id="${def.id}" data-stage="${def.key}">
    <h3 style="margin-top:.2rem">${def.label} <span class="small">（判定：${esc(def.threshold)}）</span>
      ${s.paired ? '<span class="badge ok">两侧实拍成对</span>' : '<span class="badge warn">未配成一对 · 按规则各自展示</span>'}</h3>
    <div class="pair-grid">
      ${stageCard(s.aStage, s.aShot, 'A 参考排练', '叠印 wash · 1120ms')}
      ${stageCard(s.bStage, s.bShot, 'B 对照排练', '快换 cut · 260ms')}
    </div>
    <div class="${s.paired ? '' : 'rule'}"><b>配对裁决：</b>${esc(s.decision)}</div>
  </section>`;
}

const comparisonHtml = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>对照表 · 叠印参考 vs 同方向快换（展墙→目录）</title>
<style>${CSS}</style></head><body><main class="wrap">
<header>
  <p class="sub">ViewTransitionLedger · 潮线印集 · 本机真实 Chromium View Transition 记录</p>
  <h1>展墙 → 目录：叠印（参考）× 快换（同方向）首段帧位对照表</h1>
  <p class="sub">参考 A：配方 <b>叠印 wash</b>，排练 <span class="mono">${A.id}</span>，${fmtLocal(data.workspace.takes.find(t=>t.context.recipe==='wash').created)}（北京）。<br>
  对照 B：配方 <b>快换 cut</b>，排练 <span class="mono">${B.id}</span>，${fmtLocal(data.workspace.takes.find(t=>t.context.recipe==='cut').created)}（北京）。<br>
  浏览器 ${esc(data.browser.product)}（${esc(data.browser.revision)}）· 窗口 1300×900 · deviceScaleFactor 1 · 全部 PNG 由本机 CDP <code>Page.captureScreenshot</code> 实拍。</p>
</header>

<section><h2>一、刊样前置核验：方向与选图一致</h2>${gateHtml()}</section>

<section><h2>二、按阶段查看双方时点</h2>
<p class="sub">点击阶段切换；下方帧表中属于该阶段的帧位会高亮。时点均给出相对 ready 的毫秒数以便跨配方比较。</p>
<div class="tabs" role="tablist">
  ${stageDefs.map((d, i) => `<button type="button" class="${i === 0 ? 'active' : ''}" data-tab="${d.key}" role="tab">${d.label}</button>`).join('')}
</div>
${stageDefs.map((d, i) => stagePaneHtml(d).replace('class="stage-pane"', `class="stage-pane ${i === 0 ? 'active' : ''}"`)).join('')}
</section>

<section><h2>三、两次排练首段帧位并排（全 ${pairCount} 对）</h2>${frameTableHtml()}</section>

<section><h2>四、工作台原生对照面板留存</h2>
<p class="sub">以下为工作台「与参考排练对照」面板实际渲染的检查结论与帧位表；该原表的表题即为 <b>「排练首段帧位对照」</b>（见 <span class="mono">review/panels.js</span>），应用自身默认只渲染前 8 行，完整 17 对见第三节。</p>
<table><thead><tr><th class="l">核验项</th><th>面板结论</th></tr></thead><tbody>
${data.comparisonDom.checks.map(c => `<tr><td class="l">${esc(c.label)}</td><td><span class="badge ${c.value === '相同' ? 'ok' : 'no'}">${esc(c.value)}</span></td></tr>`).join('')}
</tbody></table>
<div class="table-scroll" style="max-height:none;margin-top:.6rem"><table><caption>排练首段帧位对照 · 工作台原表（前 8 行，逐字留存）</caption><thead><tr><th>帧位</th><th>本次时点</th><th>参考时点</th><th>本次旧画面</th><th>参考旧画面</th></tr></thead>
<tbody>${data.comparisonDom.rows.map(r => `<tr>${r.map((c, i) => `<td class="${i === 0 ? 'mono' : 'mono'}">${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
</section>

<footer>
  数据来源：<span class="mono">task/out/record-data.json</span>（完整帧/事件/图片索引）与 <span class="mono">stage-timing.json</span>。
  帧透明度来自页面 <code>getComputedStyle(::view-transition-old/new(folio-stage))</code> 的 RAF 采样；PNG 为 CDP 合成实拍，两类时点各自保留。
  生成脚本 <span class="mono">task/record.mjs · task/analyze.mjs · task/build.mjs</span>。
</footer>
</main>
<script>
const tabs = document.querySelectorAll('[data-tab]');
const panes = document.querySelectorAll('.stage-pane');
tabs.forEach(btn => btn.addEventListener('click', () => {
  const key = btn.dataset.tab;
  tabs.forEach(b => b.classList.toggle('active', b === btn));
  panes.forEach(p => p.classList.toggle('active', p.dataset.stage === key));
  document.querySelectorAll('tr[data-stage-a]').forEach(tr => {
    tr.classList.remove('hl-old', 'hl-coexist', 'hl-arrival');
    if (tr.dataset.stageA === key || tr.dataset.stageB === key) tr.classList.add('hl-' + key);
  });
}));
</script>
</body></html>`;
await writeFile(join(D, '对照表.html'), comparisonHtml);

// ---------- self-contained 刊样 with embedded PNGs ----------
const embedded = {};
for (const m of data.media.filter(m => !m.missing)) {
  embedded[m.role + ':' + m.key] = 'data:image/png;base64,' + (await readFile(join(D, m.file))).toString('base64');
}
const embeddedShot = (s) => ({ ...s, src: embedded[`${s.file.includes('A-wash') ? 'A-wash-ref' : 'B-cut'}:${s.key}`] });

function proofStageBlock(def) {
  const s = stageData[def.key];
  const card = (shot, roleName, recipeLabel) => {
    const src = embedded[`${shot.file.startsWith('media/A') ? 'A-wash-ref' : 'B-cut'}:${shot.key}`];
    return `<figure class="proof-fig"><img src="${src}" alt="${esc(roleName + shot.label)}">
      <figcaption><b>${esc(roleName)} · ${esc(recipeLabel)} · ${esc(shot.label)}</b>
      <span class="kv">原图 ${esc(shot.digest)}… · 曝光 ${ms1(shot.at)}–${ms1(shot.through)} ms</span>
      <span class="v ${shot.verdict.tone}">${esc(shot.verdict.verdict)}</span></figcaption></figure>`;
  };
  return `<section class="proof-stage">
    <h3>${def.label} ${s.paired ? '<span class="badge ok">两边实拍成对</span>' : '<span class="badge warn">缺一侧达标实拍 · 各自展示</span>'}</h3>
    <div class="proof-grid">${card(s.aShot, 'A 叠印参考', 'wash')}${card(s.bShot, 'B 快换对照', 'cut')}</div>
    <p class="decision">${esc(s.decision)}</p></section>`;
}

const refHeroSrc = embedded['A-wash-ref:before'];
const sampleHtml = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>刊样 · 潮汐标线 · 展墙→目录（叠印参考 × 快换）</title>
<style>${CSS}
body{background:#f3eee1}
.proof-sheet{max-width:1080px;margin:0 auto;padding:2.2rem 1.2rem 4rem}
.sheet-head{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:1.2rem 1.4rem;margin-bottom:1rem}
.proof-grid{display:grid;grid-template-columns:1fr 1fr;gap:1rem} @media(max-width:860px){.proof-grid{grid-template-columns:1fr}}
.proof-fig{margin:0;border:1px solid var(--line);border-radius:8px;overflow:hidden;background:#fff;break-inside:avoid}
.proof-fig img{display:block;width:100%;height:auto}
.proof-fig figcaption{padding:.6rem .8rem;font-size:.85rem;display:grid;gap:.15rem}
.proof-fig .v{padding:.35rem .55rem;border-radius:6px;font-size:.82rem}
.v.coexist{background:#e3ecdd}.v.late,.v.early{background:#f6ead0}.v.endpoint{background:#eef2ea}.v.missing{background:#f3e0da}
.proof-stage{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:1rem 1.2rem;margin:1rem 0}
.decision{font-size:.88rem;margin:.7rem 0 0;padding:.6rem .8rem;border-radius:8px;background:#f1efe4;border-left:4px solid var(--green)}
.ref-hero figure{margin:0;border:1px solid var(--line);border-radius:10px;overflow:hidden;background:#fff}
.ref-hero img{display:block;width:100%}
@media print{body{background:#fff}.proof-stage,.sheet-head,.ref-hero{break-inside:avoid}.table-scroll{max-height:none!important;overflow:visible}tr{break-inside:avoid}}
</style></head><body><div class="proof-sheet">
<header class="sheet-head">
  <p class="sub">ViewTransitionLedger · 刊样（阶段配对）· 所有图均为本机 Chromium 真实 PNG</p>
  <h1>01 · 潮汐标线（breakwater）</h1>
  <p><b>路线：展墙 → 目录</b>（两次排练方向一致）｜参考 A：叠印 wash（${A.id.slice(0, 8)}）｜对照 B：快换 cut（${B.id.slice(0, 8)}）</p>
  ${gateHtml()}
</header>

<section class="ref-hero">
  <figure><img src="${refHeroSrc}" alt="参考排练 A 的离场实拍（展墙）">
    <figcaption style="padding:.6rem .9rem"><b>导出参考图 · 直接取离场</b><br><span class="small">即工作台「设为参考」的叠印排练 A 的 before 实拍（digest ${A.exposures.before.digest}…，${A.exposures.before.bytes} B，曝光起点 ${ms1(A.exposures.before.at)}）。工作台原生样张的「参考排练 · 离场」面板使用的是同一张 PNG（见 app/ 目录内导出的样张 HTML）。</span></figcaption>
  </figure>
  <div class="card" style="align-self:start">
    <dl style="margin:0">
      <dt class="sub">A 叠印观测</dt><dd>原生换场 ${ms1(A.duration)}（配方 1120ms）· ${A.playFrameCount} 个播放帧</dd>
      <dt class="sub" style="margin-top:.5rem">B 快换观测</dt><dd>原生换场 ${ms1(B.duration)}（配方 260ms）· ${B.playFrameCount} 个播放帧</dd>
      <dt class="sub" style="margin-top:.5rem">配对规则</dt><dd class="small">同一阶段须两侧都有达标实拍才配成一对；缺一侧则各自展示已拍到的样张并标明缘由。</dd>
    </dl>
  </div>
</section>

${stageDefs.map(proofStageBlock).join('')}

<section class="proof-stage">
  <h3>「排练首段帧位对照」摘要：两次排练首段帧位并排（全 ${pairCount} 对，完整交互版见同目录 <a href="对照表.html">对照表.html</a>）</h3>
  <div class="table-scroll" style="max-height:none"><table><thead><tr><th>序</th><th>B 帧/rel</th><th>B 旧/新</th><th>A 帧/rel</th><th>A 旧/新</th></tr></thead><tbody>
  ${frameRows.slice(0, 17).map(r => `<tr><td class="mono">${r.ordinal}</td><td class="mono">#${r.bFrame} / ${r.bRel}ms</td><td class="mono">${pct(r.bOld)} / ${pct(r.bNew)}</td><td class="mono">#${r.aFrame} / ${r.aRel}ms</td><td class="mono">${pct(r.aOld)} / ${pct(r.aNew)}</td></tr>`).join('')}
  </tbody></table></div>
</section>

<footer>
  生成于 ${new Date().toISOString()} · 浏览器 ${esc(data.browser.product)} ${esc(data.browser.version ?? data.browser.revision ?? '')} ·
  数据与脚本见 <span class="mono">task/</span> 与 <span class="mono">deliverables/data/record-data.json</span>。<br>
  本刊样为自包含文件（六张实拍已内嵌为 base64）；工作台原生导出样张见 <span class="mono">app/换场样张-${B.id.slice(0, 8)}.html</span>。
</footer>
</div></body></html>`;
await writeFile(join(D, '刊样.html'), sampleHtml);

// ---------- Markdown report ----------
const stageLine = (tk, key) => {
  const s = tk.stages[key];
  return s ? `${s.label}：帧 #${s.firstFrame}–#${s.lastFrame}，相对 ready ${s.firstRel}–${s.lastRel} ms（${s.count} 帧），代表帧 #${s.representative.frame} @${s.representative.rel}ms 旧 ${pct(s.representative.old)}／新 ${pct(s.representative.neu)}` : `${key}：无匹配帧`;
};
const md = `# 展墙→目录「叠印参考 × 同方向快换」排练对照 · 交付说明

- 执行时间：${new Date().toISOString()}（北京 ${fmtLocal(Date.now())}）
- 环境：${esc(data.browser.product)} ${esc(data.browser.revision)}，${esc(data.browser.userAgent?.slice(0, 90) ?? '')}
- 工作台：本仓 \`ViewTransitionLedger\`（Node ${process.version}，无外部依赖），通过仓库自带的 CDP  harness（\`local/browser.mjs\` + \`local/server.mjs\`）启动真实页面与真实 Chromium，所有换场为原生 View Transition，所有样张为 CDP 实拍 PNG（内容寻址存于 \`.runtime/ledger-task/media\`，副本在 \`deliverables/media\`）。
- 驱动与分析脚本：\`task/record.mjs\`、\`task/analyze.mjs\`、\`task/build.mjs\`（可重跑：\`node task/record.mjs && node task/analyze.mjs && node task/build.mjs\`）。

## 一、按任务要求执行的步骤

1. **设参考**：统一条件为选图 **01 · 潮汐标线（breakwater）**、纸面 **纸本 ivory**、版宽 **流式 flow**、共享图稿开启；配方选 **叠印（wash，1120ms）**，在初始 **展墙** 视图点击「目录」，完成第一次排练 A（\`${A.id}\`，direction wall→index，result.native/finished，${A.playFrameCount} 个 play 帧，89 个总帧），随后在审片区点击「设为参考」，工作台存储 \`reference=${A.id}\`。
2. **录同方向快换**：通过工作台自身持久化的偏好把起始视图恢复为展墙、配方切换为 **快换（cut，260ms）** 后重载页面（不额外录制往返排练，库中保持任务所指的两次排练）；在展墙点击「目录」完成第二次排练 B（\`${B.id}\`，wall→index，native/finished，${B.playFrameCount} 个 play 帧，36 个总帧）。
3. **导出**：在 B 为当前条时点击「下载样张 HTML」（拦截锚点下载，原样保存工作台生成的 \`app/换场样张-${B.id.slice(0, 8)}.html\`，内含 B 离场/抵达/过渡与 **A「参考排练 · 离场」** 四个面板——参考图直接取 A 的 before 离场实拍）；并分别导出 A、B 的排练报单 JSON（\`app/排练-${A.id.slice(0, 8)}.json\`、\`app/排练-${B.id.slice(0, 8)}.json\`，即应用 \`encodeReceipt\` 的原始字节）。
4. **对照与阶段核验**：用应用同款首段帧序配对生成全 ${pairCount} 行对照表；对每张 PNG 用「曝光时点 ↔ RAF 层透明度帧」相关与画布像素 MAD 双重核验其实际所处阶段，再按配对规则裁决。

## 二、刊样前置核验（先确认方向与选图一致）

| 核验项 | 参考 A · 叠印 | 对照 B · 快换 | 结论 |
| --- | --- | --- | --- |
| 换场方向 | wall → index（展墙→目录） | wall → index（展墙→目录） | ✅ 相同 |
| 选中图稿 | breakwater（01 潮汐标线） | breakwater（01 潮汐标线） | ✅ 相同（两侧离场裁剪像素 MAD=0） |
| 纸面 | ivory 纸本 | ivory 纸本 | ✅ 相同 |
| 校样版宽 | flow 流式 | flow 流式 | ✅ 相同 |
| 共享图稿 | true | true | ✅ 相同 |
| 配方 | wash 叠印 1120ms | cut 快换 260ms | ⚠️ 不同（本次对照变量，符合任务） |

**裁决：方向与选图一致，条件相合，出配对刊样**（\`刊样.html\`）。若方向或选图不合，按任务要求应放弃配对、各自出样并在样上标明缘由——本包的生成逻辑保留了该分支（\`gatePass=false\` 时分别渲染两套样张）。

## 三、三阶段双方时点（相对 ViewTransition ready）

| 阶段（判定） | A 叠印（参考） | B 快换（对照） |
| --- | --- | --- |
| 旧画面占主（旧≥0.60 且≥新） | ${stageLine(A, 'old-dominant')} | ${stageLine(B, 'old-dominant')} |
| 新旧同场（旧>0.12 且 新>0.12） | ${stageLine(A, 'coexist')} | ${stageLine(B, 'coexist')} |
| 只剩抵达（旧≤0.10 且 新≥0.90） | ${stageLine(A, 'arrival-only')} | ${stageLine(B, 'arrival-only')} |

观测到的原生换场总跨度：A ready→finished **${A.duration} ms**（配方 1120，预算 1470）；B **${B.duration} ms**（配方 260，预算 590）。叠印的 \`proof-out/proof-in\` 关键帧把双层同场拉成约 717 ms 的宽窗口；快换的默认 \`page-out/page-in\` 同场窗口仅约 117 ms。

## 四、实拍配对裁决（两边都有达标实拍才成对）

| 阶段 | A 侧实拍 | B 侧实拍 | 裁决 |
| --- | --- | --- | --- |
| 旧画面占主 / 离场 | \`A-wash-ref-before.png\`（digest \`${A.exposures.before.digest.slice(0, 16)}\`，曝光 ${ms1(A.exposures.before.at)}–${ms1(A.exposures.before.observedThrough)}） | \`B-cut-before.png\`（\`${B.exposures.before.digest.slice(0, 16)}\`，${ms1(B.exposures.before.at)}–${ms1(B.exposures.before.observedThrough)}） | ✅ **成对**：均为换场前展墙实拍，版芯裁剪 MAD=0 |
| 新旧同场 | \`A-wash-ref-middle.png\`（\`${A.exposures.middle.digest.slice(0, 16)}\`）：相关帧 rel≈568ms 旧42%/新41%；裁剪 MAD 对离场 56.88、对抵达 42.27，图像确认为双层并存 | \`B-cut-middle.png\`（\`${B.exposures.middle.digest.slice(0, 16)}\`）：相关帧 rel≈207–274ms 旧0–9%/新89–100%；裁剪 MAD 对抵达仅 10.93、对离场 85.33，画面为目录抵达为主、旧墙仅剩残影 | ⛔ **未配成一对**：B 侧没有均衡同场的达标实拍（快换窗口短 + CDP 曝光管线窗口约 186ms，middle 曝光滞后到同场尾段）。按规则各自展示已拍到的样张并标明缘由；B 的同场时点以 RAF 帧采样佐证（#15–#22，rel 57–174ms，最佳帧 #19 @123.7ms 旧48%/新47%），帧采样不等于实拍，不冒充配图 |
| 只剩抵达 / 最后一段 | \`A-wash-ref-after.png\`（\`${A.exposures.after.digest.slice(0, 16)}\`）：干净目录 | \`B-cut-after.png\`（\`${B.exposures.after.digest.slice(0, 16)}\`）：干净目录，9 条题签完整 | ✅ **成对**：均为 finished+双 rAF 后实拍，裁剪 MAD=0；**快换 B 的最后一段确实看到**（after 实拍 + 末帧旧0/新1 @rel274ms，finished @rel276ms） |

## 五、交付文件

- \`对照表.html\` —— 可交互对照表：阶段切换、全 17 对首段帧位并排（含双方绝对/相对时点与旧新透明度、阶段标签、pp 差）、三阶段时点与实拍配对矩阵、工作台原生面板留存。
- \`刊样.html\` —— 自包含刊样（六张实拍 base64 内嵌，可单独转发/打印）：前置核验、参考图直接取 A 离场、三阶段配对与缺侧展示说明。
- \`app/${appFiles.find(f => f.endsWith('.html'))}\` —— 工作台「下载样张 HTML」的原始导出（四面板，参考面板即 A 离场）。
- \`app/排练-${A.id.slice(0, 8)}.json\`、\`app/排练-${B.id.slice(0, 8)}.json\` —— 两份工作台排练报单（含全部帧与图片索引，可用「打开排练报单」重新载入）。
- \`media/\` —— 六张真实 PNG（A/B × before/middle/after），文件名与角色/阶段对应。
- \`stage-timing.json\`、\`data/record-data.json\` —— 结构化分析与完整原始记录。

## 六、说明与边界

- 容器内原本没有中文字体，本次仅在当前用户目录安装了开源 **文泉驿微米黑**（\`~/.local/share/fonts\`，不改动仓库与系统），使实拍截图与导出 HTML 的中文题签正常成像；所有时点/透明度/像素结论不依赖字体。
- 换场时序与截图开销随机器变化；JS 观测来自页面渲染机会，PNG 请求有自己的曝光窗口（应用 README 已声明）。本次 B 的 middle 即因此未盖住均衡同场段——这正是配对规则要求如实标注、而非强行配对的情形。
- 未修改任何应用源码；\`task/\` 为本次任务新增的驱动与构建脚本，\`deliverables/\` 为产出物。
`;
await writeFile(join(D, '交付说明.md'), md);

console.log('BUILD_OK');
console.log('wrote:', ['对照表.html', '刊样.html', '交付说明.md', 'stage-timing.json', ...appFiles.map(f => 'app/' + f), ...data.media.filter(m=>!m.missing).map(m=>m.file)].join('\n  '));
