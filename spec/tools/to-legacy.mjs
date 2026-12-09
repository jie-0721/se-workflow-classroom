#!/usr/bin/env node
// 导入工具：把已确认的完整规格转成旧版工作台能直接吃的两样东西。
//   1) legacy-input.json —— 旧版的 requirements + design 两个对象（二号可直接送到 /api/decompose 或离线回放）
//   2) spec.brief.md     —— ≤4000 字的规格正文（工作台输入框有硬上限，见 server.mjs:292-294）
// 用法: node spec/tools/to-legacy.mjs <spec.confirmed.json> <outDir>
// 转换后会用旧版自己的校验函数复核；转换造成的截断会逐条列出，不静默丢内容。
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { validateRequirements, validateDesign } from '../../pipeline.mjs';

const [specPath, outDir] = process.argv.slice(2);
if (!specPath || !outDir) {
  console.error('用法: node spec/tools/to-legacy.mjs <spec.confirmed.json> <outDir>');
  process.exit(2);
}

const spec = JSON.parse(readFileSync(specPath, 'utf8'));
const notes = [];
const cut = (text, limit, label) => {
  const value = String(text ?? '');
  if (value.length <= limit) return value;
  notes.push(label + ' 从 ' + value.length + ' 字截到 ' + limit + ' 字（旧版字段上限）');
  return value.slice(0, limit - 1) + '…';
};

const acById = new Map((spec.acceptance ?? []).map(ac => [ac.id, ac]));
const ruleById = new Map((spec.rules ?? []).map(rule => [rule.id, rule]));

// 需求：旧版字段只有 text 与一个 acceptance 字符串，所以把 AC 编号与期望值合进去。
const requirements = {
  project: cut(spec.meta.project, 120, 'project'),
  goal: cut(spec.meta.goal, 500, 'goal'),
  scope: cut(spec.meta.scope, 500, 'scope'),
  requirements: (spec.requirements ?? []).map(req => ({
    id: req.id,
    text: cut(req.text, 500, req.id + '.text'),
    acceptance: cut((req.acceptance ?? []).map(id => {
      const ac = acById.get(id);
      return ac ? id + '：' + ac.then.replace(/。$/, '') : id + '：缺失';
    }).join('；'), 500, req.id + '.acceptance'),
  })),
};

// 设计：MOD 映射到旧版 D 编号，contract 收紧成一行结构化文本。
const moduleById = new Map((spec.modules ?? []).map(mod => [mod.id, mod]));
const designIdOf = new Map((spec.modules ?? []).map((mod, index) => [mod.id, 'D' + (index + 1)]));

const components = (spec.modules ?? []).map(mod => {
  const contract = [
    'inputs: ' + (mod.contract?.inputs ?? []).join(' | '),
    'outputs: ' + (mod.contract?.outputs ?? []).join(' | '),
    'errors: ' + (mod.contract?.errors ?? []).join(' | '),
  ].join('\n');
  const ruleIds = new Set((spec.requirements ?? [])
    .filter(req => (mod.requirements ?? []).includes(req.id))
    .flatMap(req => req.acceptance ?? [])
    .flatMap(id => acById.get(id)?.rules ?? []));
  const rules = (spec.rules ?? []).filter(rule => ruleIds.has(rule.id));
  return {
    id: designIdOf.get(mod.id),
    title: cut(mod.title, 120, mod.id + '.title'),
    requirements: mod.requirements,
    design: cut([mod.responsibility, rules.length ? '关键规则：' + rules.map(rule => rule.text).join('；') : '']
      .filter(Boolean).join('\n'), 800, mod.id + '.design'),
    contract: cut(contract, 600, mod.id + '.contract'),
  };
});

const dependencies = (spec.modules ?? []).flatMap(mod => (mod.dependencies ?? []).map(dep => mod.id + '→' + dep));
const design = {
  summary: cut([
    '总体架构：' + (spec.modules ?? []).map(mod => designIdOf.get(mod.id) + ' ' + mod.title).join('；'),
    dependencies.length ? '模块依赖：' + dependencies.join('、') : '模块之间无依赖',
    '数据实体：' + (spec.data ?? []).map(ent => ent.name).join('、'),
  ].join('。') + '。', 1000, 'design.summary'),
  components,
};

mkdirSync(outDir, { recursive: true });

// 旧版校验复核
let ok = true;
const failures = [];
try {
  validateRequirements(requirements);
} catch (error) {
  ok = false;
  failures.push('validateRequirements: ' + error.message);
}
try {
  validateDesign(design, requirements);
} catch (error) {
  ok = false;
  failures.push('validateDesign: ' + error.message);
}

// 规格正文：优先保住「需求+验收」「规则」「待确认」，超长时从页面细节开始删。
function bullets(list, render) {
  return list.map(render).join('\n');
}
// 正文是给模型看的工作台输入，长约束按字数截断；完整内容仍在 spec.json 里。
const clip = (text, limit) => {
  const value = String(text ?? '');
  return value.length <= limit ? value : value.slice(0, limit - 1) + '…';
};
const sections = [
  '# ' + spec.meta.project + '（' + spec.meta.version + '／' + spec.meta.status + '）',
  '',
  '目标：' + spec.meta.goal,
  '范围：' + spec.meta.scope,
  '',
  '## 需求与验收',
  bullets(spec.requirements ?? [], req => '- ' + req.id + ' ' + req.text +
    ((req.acceptance ?? []).length ? '（' + req.acceptance.join('、') + '）' : '')),
  '',
  '## 验收（前置 → 预期）',
  bullets(spec.acceptance ?? [], ac => '- ' + ac.id + ' [' + (ac.requirements ?? []).join('、') + '] ' +
    ac.given + ' → ' + ac.then),
  '',
  '## 数据',
  bullets(spec.data ?? [], ent => '- ' + ent.name + '：' + (ent.fields ?? [])
    .map(field => field.name + '(' + field.type + '，' + clip(field.constraint, 36) + ')').join('；')),
  '',
  '## 规则',
  bullets(spec.rules ?? [], rule => '- ' + rule.id + ' ' + rule.text + '｜决定：' + (rule.decision ?? '待定')),
  '',
  '## 页面行为',
  bullets(spec.pages ?? [], page => '- ' + page.name + '：' + (page.behaviors ?? [])
    .map(behavior => behavior.trigger + '→' + behavior.observable).join('；')),
  '',
  '## 边界',
  bullets(spec.boundaries ?? [], item => '- [' + item.kind + '] ' + item.text),
  '',
  '## 模块划分与接口约定',
  bullets(spec.modules ?? [], mod => {
    const head = value => String(value).split(':')[0].trim();
    return '- ' + designIdOf.get(mod.id) + '(' + mod.id + ') ' + mod.title +
      '：' + clip(mod.responsibility, 60) +
      '；入 ' + (mod.contract?.inputs ?? []).map(head).join('/') +
      '；出 ' + (mod.contract?.outputs ?? []).map(head).join('/') +
      '；错 ' + (mod.contract?.errors ?? []).map(head).join('/');
  }),
  '',
  '## 待人工确认项',
  bullets(spec.open ?? [], item => '- ' + item.id + '（' + item.status + '）' + item.question +
    (item.chosen ? '｜已定：' + item.chosen : '｜负责人：' + item.owner)),
];

const LIMIT = 4000;
let brief = sections.join('\n');
if (brief.length > LIMIT) {
  notes.push('正文 ' + brief.length + ' 字超过工作台上限 ' + LIMIT + '，已丢弃「页面行为」段落保正文');
  const trimmed = sections.slice();
  const pageIndex = trimmed.findIndex(line => line === '## 页面行为');
  if (pageIndex >= 0) trimmed.splice(pageIndex, 3);
  brief = trimmed.join('\n');
}
if (brief.length > LIMIT) {
  notes.push('仍超限，已丢弃「数据」段落');
  const trimmed = sections.slice();
  for (const heading of ['## 页面行为', '## 数据']) {
    const index = trimmed.findIndex(line => line === heading);
    if (index >= 0) trimmed.splice(index, 3);
  }
  brief = trimmed.join('\n');
}
if (brief.length > LIMIT) throw new Error('正文压缩后仍超过 ' + LIMIT + ' 字，需要拆规格');

writeFileSync(join(outDir, 'legacy-input.json'), JSON.stringify({requirements, design}, null, 2) + '\n', 'utf8');
writeFileSync(join(outDir, 'spec.brief.md'), brief + '\n', 'utf8');

console.log('# 导入转换报告');
console.log('');
console.log('- 源：' + specPath + '（' + spec.meta.version + '，' + spec.meta.status + '）');
console.log('- 需求 ' + requirements.requirements.length + ' 条，模块 ' + components.length + ' 个，' +
  '正文 ' + brief.length + ' / ' + LIMIT + ' 字');
console.log('- 旧版校验：' + (ok ? '通过（validateRequirements + validateDesign）' : '不通过'));
for (const failure of failures) console.log('  - ' + failure);
if (notes.length) {
  console.log('- 截断与删减：');
  for (const note of notes) console.log('  - ' + note);
}
console.log('- 产物：' + join(outDir, 'legacy-input.json'));
console.log('- 产物：' + join(outDir, 'spec.brief.md'));
process.exit(ok ? 0 : 1);
