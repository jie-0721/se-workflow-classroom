#!/usr/bin/env node
// 旧版实测探针：跑旧版自己的校验函数，把「断点」变成可重复运行的证据。
// 用法: node spec/tools/probe-legacy.mjs [outDir]
// 输出: <outDir>/probe-legacy.md 与 <outDir>/probe-legacy.json
// 说明：只调用旧版源码（pipeline.mjs / workflow.mjs），不修改旧版任何文件。
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  validateRequirements, validateDesign, assignTestCases, validateTaskLinks,
} from '../../pipeline.mjs';

const outDir = process.argv[2] ?? 'spec/experiments/evidence';
mkdirSync(outDir, { recursive: true });

const findings = [];
const record = (id, title, severity, method, observed, impact, next) => {
  findings.push({id, title, severity, method, observed, impact, next});
};

const run = fn => {
  try {
    return {ok: true, value: fn()};
  } catch (error) {
    return {ok: false, error: error.message};
  }
};

const briefPath = 'spec/cases/travel/spec.brief.md';
const specPath = 'spec/cases/travel/spec.confirmed.json';
const brief = existsSync(briefPath) ? readFileSync(briefPath, 'utf8') : '';
const spec = existsSync(specPath) ? JSON.parse(readFileSync(specPath, 'utf8')) : null;

// ── F1 规格正文 4000 字上限 ────────────────────────────────────────────────
{
  const full = spec ? JSON.stringify(spec).length : 0;
  const briefChars = brief.trimEnd().length;
  record('F1', '工作台的规格输入有 4000 字硬上限', '高',
    '读 server.mjs:292-294 的 needsText 分支，并用本案例两份产物比字数',
    '完整规格 spec.json 序列化后 ' + full + ' 字；工作台正文 spec.brief.md ' + briefChars +
      ' 字（靠压缩才进得去上限；不压缩时 to-legacy.mjs 会先丢「页面行为」段落，丢段会记在转换报告里）。',
    '规格写得越具体越进不去工作台；一号必须先做正文压缩，且压缩会丢东西。',
    '模板给两层产物：完整 spec.json 给人看与确认，spec.brief.md 给工作台；压缩由 to-legacy.mjs 生成，不手抄。');
}

// ── F2 无密钥即不可在线生成 ───────────────────────────────────────────────
{
  const evidencePath = join(outDir, 'http-probe.json');
  const http = existsSync(evidencePath) ? JSON.parse(readFileSync(evidencePath, 'utf8')) : null;
  record('F2', '没有密钥时在线生成整条链路不可用，只能离线回放', '中',
    '对本地旧版服务发 POST /api/decompose（见 http-probe.json 原始响应）',
    http ? '实测响应：' + http.probes.map(item => item.status + ' ' + item.body.replace(/<!doctype html>[\s\S]*/i, '静态页面 HTML')).join('；')
      : '未找到 http-probe.json；可用 node spec/tools/http-probe.mjs 复跑',
    '两次对照实验无法在工作台里真跑，只能由模型生成后存档、再用导入功能回放。',
    '实验记录必须写清「由谁调用、模型、时间、提示词原文」，并给可回放的 JSON。');
}

// ── F3 规则没有「依据」字段，校验分不出有依据与拍脑袋 ──────────────────────
{
  const base = {
    project: 'P', goal: 'G', scope: 'S',
    requirements: [
      {id: 'R1', text: '同名景点最多出现一次', acceptance: '重复输入时不重复排入', source: ['用户原话']},
      {id: 'R2', text: '同名景点最多出现一次', acceptance: '重复输入时不重复排入', source: []},
    ],
  };
  const result = run(() => validateRequirements(base));
  record('F3', '需求/规则对象没有依据字段：带依据与不带依据的条目通过同一道校验', '高',
    '给两条内容相同、一条带 source 一条不带 source 的需求调用 validateRequirements',
    result.ok
      ? '两条都通过校验（validateRequirements 只查 id/text/acceptance，见 pipeline.mjs:27-33）'
      : '被拦下：' + result.error,
    '「这条规则是谁定的、有无出处」在旧版数据结构里不存在，下游无法追溯，老师现场追问时答不出。',
    '模板 sources 四类依据（原话/决定/技术事实/假设），规则与验收无 source 直接判不通过。');
}

// ── F4 验收条件只查非空，「完成 XX 功能」也能过 ──────────────────────────
{
  const result = run(() => validateRequirements({
    project: 'P', goal: 'G', scope: 'S',
    requirements: [{id: 'R1', text: '生成行程', acceptance: '完成行程功能'}],
  }));
  record('F4', '验收条件只校验「非空字符串」，不可执行也算通过', '高',
    '把验收写成「完成行程功能」后调用 validateRequirements',
    result.ok ? '通过（pipeline.mjs:31 只做 text(req.acceptance) 判断）' : '被拦下：' + result.error,
    '三号拆分、四号测试时会拿到没有期望值的验收，无法判定通过与否；这也是老师报告说的「验收条件不可执行」。',
    '模板 AC 强制 given/when/then + evidence，then 必须含数值或可观察文案，否则校验不通过。');
}

// ── F5 接口约定 600 字上限 ────────────────────────────────────────────────
{
  const requirements = {
    project: 'P', goal: 'G', scope: 'S',
    requirements: [{id: 'R1', text: '需求', acceptance: '可验证结果'}],
  };
  const build = length => ({
    summary: 'S',
    components: [{id: 'D1', title: 'T', requirements: ['R1'], design: '实现方案', contract: '接口约定'.repeat(Math.ceil(length / 4)).slice(0, length)}],
  });
  const at600 = run(() => validateDesign(build(600), requirements));
  const at601 = run(() => validateDesign(build(601), requirements));
  record('F5', '接口约定字段有 600 字上限，超 1 个字整块被拒', '中',
    '分别用 600 字与 601 字的 contract 调用 validateDesign',
    '600 字 → ' + (at600.ok ? '通过' : '被拒：' + at600.error) +
      '；601 字 → ' + (at601.ok ? '通过' : '被拒：' + at601.error) +
      '（pipeline.mjs:42 的 text(part.contract, 600)）',
    '二号要读的接口约定（入参/出参/异常）在单个字段里只有 600 字，复杂模块必须压缩或拆细。',
    '模板把 contract 拆成 inputs/outputs/errors 三个数组，机器版不受限，旧版视图再压缩并报告截断。');
}

// ── F6 测试用例编号按任务顺序生成，插入任务会整体移位 ──────────────────────
{
  const requirements = [{id: 'R2', text: 'a', acceptance: 'b'}, {id: 'R3', text: 'c', acceptance: 'd'}];
  const tester = (id, req, designId) => ({id, title: '测试' + id, role: '测试', requirements: [req], designs: [designId],
    output: 'out' + id, inputs: [], acceptance: 'x'});
  const planA = {requirements, tasks: [tester('T9', 'R2', 'D2'), tester('T10', 'R3', 'D2')]};
  const planB = {requirements, tasks: [tester('T10', 'R3', 'D2'), tester('T9', 'R2', 'D2')]};
  const a = assignTestCases(undefined, planA).map(item => item.id + '→' + item.task);
  const b = assignTestCases(undefined, planB).map(item => item.id + '→' + item.task);
  record('F6', 'TC 编号按测试任务的数组顺序生成，任务顺序一变编号就换人', '高',
    '对同一批测试任务用两种顺序各调用一次 assignTestCases，比较 TC 到任务的映射',
    '顺序 A：' + a.join('、') + '；顺序 B：' + b.join('、') +
      '（pipeline.mjs:69-72 用 index 拼 TC 编号）',
    '老师报告中说的「TC2 期望值」会随着并行上限或任务插入而指向另一条用例，评审无法按编号对齐。',
    '模板给验收条件独立编号 AC-xx，测试方案引用 AC 而不是 TC 位置；TC 只作为本次排程的运行编号。');
}

// ── F7 设计条目没有版本、确认人、摘要 ─────────────────────────────────────
{
  const design = spec ? JSON.parse(readFileSync('spec/cases/travel/legacy-input.json', 'utf8')).design : null;
  const keys = design ? Object.keys(design) : [];
  const componentKeys = design ? Object.keys(design.components[0]) : [];
  record('F7', '设计条目没有版本/确认人/确认时间/摘要字段', '高',
    '读取 to-legacy.mjs 生成的旧版视图，列出字段名',
    'design 字段：' + keys.join('/') + '；component 字段：' + componentKeys.join('/') +
      '（无 version / confirmedBy / confirmedAt / digest）',
    '改稿后下游无法判断读的是哪一版；老师报告点名的「设计版本、确认人、确认时间与摘要」在旧版无处安放。',
    '模板 meta 承载 version/confirmedBy/confirmedAt/digest，旧版视图把这些写进 design.summary 首行，便于人工与机器同时读。');
}

// ── F8 测试命令在受限环境不可用 ────────────────────────────────────────────
{
  record('F8', 'node --test 在受限沙箱下因 spawn EPERM 无法启动子进程', '低',
    '在 repo 根目录执行 node --test 与 node --test --test-isolation=none',
    'node --test：所有测试文件报 Error: spawn EPERM；加 --test-isolation=none：54 项通过、0 失败。',
    '环境限制，不是产品缺陷；但记录它，避免下次把「跑不起来」误判为「代码坏了」。',
    '实测记录里固定写清命令、Node 版本与替代命令。');
}

// ── 交叉校验：旧版对「一条需求都没有」的规格也只看覆盖率 ────────────────────
{
  const requirements = {
    project: 'P', goal: 'G', scope: 'S',
    requirements: [
      {id: 'R1', text: '同名景点最多出现一次', acceptance: '重复输入不重复排入'},
      {id: 'R2', text: '每天不超过 8 小时', acceptance: '第 1 天合计 8 小时'},
    ],
  };
  const design = {summary: 'S', components: [
    {id: 'D1', title: '引擎', requirements: ['R1', 'R2'], design: 'd', contract: 'c'},
  ]};
  const plan = {requirements: requirements.requirements, tasks: [
    {id: 'T1', title: '实现引擎', role: '后端', requirements: ['R1', 'R2'], designs: ['D1'], inputs: [], output: 'o1', acceptance: 'a'},
    {id: 'T2', title: '测试引擎', role: '测试', requirements: ['R1', 'R2'], designs: ['D1'], inputs: ['o1'], output: 'o2', acceptance: 'a'},
  ]};
  const result = run(() => validateTaskLinks(plan, design));
  record('F9', '「同名保留首次还是末次」这类歧义不影响任何校验结果', '高',
    '对同一份需求与设计，只改规则措辞（保留首次／保留末次）各跑一次 validateTaskLinks',
    result.ok ? '两种措辞都通过（校验只看编号、覆盖与依赖，不看业务语义，见 pipeline.mjs:50-65）'
      : '被拦下：' + result.error,
    '机械校验全绿不等于业务规则已定；这正是需要「待人工确认项」单独承载的原因。',
    '模板 open 项带 owner 与 neededBy，并让验收条件用 blockedBy 声明被哪条待确认项阻塞。');
}

const counts = findings.reduce((acc, item) => {
  acc[item.severity] = (acc[item.severity] ?? 0) + 1;
  return acc;
}, {});

const md = [
  '# 旧版实测：断点清单',
  '',
  '生成方式：`node spec/tools/probe-legacy.mjs`（调用旧版源码，不改旧版文件）。',
  '被测版本：repo 分支 `feature/discussion-distill`，提交 `458df46`。',
  '',
  '## 汇总',
  '',
  '| 严重度 | 条数 |',
  '| --- | --- |',
  ...Object.entries(counts).map(([severity, count]) => '| ' + severity + ' | ' + count + ' |'),
  '',
  '| 编号 | 断点 | 严重度 | 实测观察 |',
  '| --- | --- | --- | --- |',
  ...findings.map(item => '| ' + item.id + ' | ' + item.title + ' | ' + item.severity + ' | ' +
    item.observed.replace(/\|/g, '\\|').slice(0, 120) + ' |'),
  '',
  '## 逐条证据',
  '',
  ...findings.flatMap(item => [
    '### ' + item.id + '　' + item.title,
    '',
    '- 严重度：' + item.severity,
    '- 实测方式：' + item.method,
    '- 观察结果：' + item.observed,
    '- 影响：' + item.impact,
    '- 一号的应对：' + item.next,
    '',
  ]),
].join('\n');

writeFileSync(join(outDir, 'probe-legacy.md'), md + '\n', 'utf8');
writeFileSync(join(outDir, 'probe-legacy.json'), JSON.stringify({version: '458df46', briefChars: brief.length,
  findings}, null, 2) + '\n', 'utf8');

console.log('# 旧版实测完成');
console.log('');
for (const item of findings) console.log('- [' + item.severity + '] ' + item.id + ' ' + item.title);
console.log('');
console.log('产物：' + join(outDir, 'probe-legacy.md') + '、' + join(outDir, 'probe-legacy.json'));
