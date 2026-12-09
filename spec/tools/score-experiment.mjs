#!/usr/bin/env node
// 对照评分（机械部分）：只数能数的东西，主观判断不进这个脚本。
// 用法: node spec/tools/score-experiment.mjs
// 输出: spec/experiments/evidence/score-mechanical.json / .md
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import {
  validateRequirements, validateDesign, validateTaskLinks,
} from '../../pipeline.mjs';
import { addTestTasks, schedule } from '../../workflow.mjs';

const dir = 'spec/experiments';
const outDir = join(dir, 'evidence');
mkdirSync(outDir, {recursive: true});
const read = path => JSON.parse(readFileSync(path, 'utf8'));

const direct = {
  requirements: read(join(dir, 'out-direct/requirements.json')),
  design: read(join(dir, 'out-direct/design.json')),
  plan: read(join(dir, 'out-direct/plan.json')),
};
const template = {
  draft: read('spec/cases/travel/spec.json'),
  confirmed: read('spec/cases/travel/spec.confirmed.json'),
  legacy: read('spec/cases/travel/legacy-input.json'),
};

function legacyVerdict({requirements, design, plan}) {
  const steps = [];
  try {
    validateRequirements(requirements);
    steps.push(['validateRequirements', true, '']);
  } catch (error) {
    steps.push(['validateRequirements', false, error.message]);
  }
  try {
    validateDesign(design, requirements);
    steps.push(['validateDesign', true, '']);
  } catch (error) {
    steps.push(['validateDesign', false, error.message]);
  }
  if (plan) {
    try {
      const withTests = addTestTasks({...plan, project: requirements.project, requirements: requirements.requirements});
      schedule(withTests, 8);
      validateTaskLinks(withTests, design);
      steps.push(['addTestTasks + schedule + validateTaskLinks', true, '']);
    } catch (error) {
      steps.push(['addTestTasks + schedule + validateTaskLinks', false, error.message]);
    }
  }
  return {ok: steps.every(([, ok]) => ok), steps};
}

const directLegacy = legacyVerdict(direct);
const templateLegacy = legacyVerdict({requirements: template.legacy.requirements, design: template.legacy.design});

const hasObservable = text => /[0-9]|显示|提示|拒绝|置灰|不可点|列出/.test(text ?? '');

const directMetrics = {
  '需求条数': direct.requirements.requirements.length,
  '验收条件条数': direct.requirements.requirements.filter(req => req.acceptance).length,
  '验收含可观察落点': direct.requirements.requirements.filter(req => hasObservable(req.acceptance)).length,
  '验收带编号（AC/TC）': direct.requirements.requirements.filter(req => /AC-?\d|TC\d/.test(req.acceptance ?? '')).length,
  '验收写明证据形式': 0,
  '数据实体字段数': 0,
  '规则条目数': 0,
  '规则含反例': 0,
  '页面行为条目数': 0,
  '异常/边界条目数': 0,
  '模块契约三件套齐全': 0,
  '待人工确认项（草稿态）': 0,
  '已声明被待确认项阻塞的验收（草稿态）': 0,
  '有版本/确认人/摘要': 0,
  '旧版校验通过（经转换后）': directLegacy.ok ? 1 : 0,
};

const behaviors = (template.confirmed.pages ?? []).reduce((sum, page) => sum + (page.behaviors ?? []).length, 0);
const fields = (template.confirmed.data ?? []).reduce((sum, ent) => sum + (ent.fields ?? []).length, 0);
const templateMetrics = {
  '需求条数': template.confirmed.requirements.length,
  '验收条件条数': template.confirmed.acceptance.length,
  '验收含可观察落点': template.confirmed.acceptance.filter(ac => hasObservable(ac.then)).length,
  '验收带编号（AC/TC）': template.confirmed.acceptance.filter(ac => /^AC-\d+$/.test(ac.id)).length,
  '验收写明证据形式': template.confirmed.acceptance.filter(ac => ac.evidence).length,
  '数据实体字段数': fields,
  '规则条目数': template.confirmed.rules.length,
  '规则含反例': template.confirmed.rules.filter(rule => rule.counterExample).length,
  '页面行为条目数': behaviors,
  '异常/边界条目数': template.confirmed.boundaries.length,
  '模块契约三件套齐全': template.confirmed.modules.filter(mod =>
    mod.contract?.inputs?.length && mod.contract?.outputs?.length && mod.contract?.errors?.length).length,
  '待人工确认项（草稿态）': template.draft.open.length,
  '已声明被待确认项阻塞的验收（草稿态）': template.draft.acceptance.filter(ac => (ac.blockedBy ?? []).length).length,
  '有版本/确认人/摘要': [template.confirmed.meta.version, template.confirmed.meta.confirmedBy, template.confirmed.meta.digest]
    .filter(Boolean).length === 3 ? 1 : 0,
  '旧版校验通过（经转换后）': templateLegacy.ok ? 1 : 0,
};

const rows = Object.keys(directMetrics).map(key => ({
  metric: key, direct: directMetrics[key], template: templateMetrics[key],
}));

const md = ['# 对照评分：机械计数（脚本生成）', '',
  '生成方式：`node spec/tools/score-experiment.mjs`。只统计可数项，不做主观判断。', '',
  '| 指标 | 直接生成 | 模板约束生成 |', '| --- | --- | --- |',
  ...rows.map(row => '| ' + row.metric + ' | ' + row.direct + ' | ' + row.template + ' |'),
  '',
  '## 旧版校验逐步结果', '',
  '直接生成：', ...directLegacy.steps.map(([name, ok, error]) => '- ' + (ok ? 'PASS' : 'FAIL') + ' ' + name + (error ? '：' + error : '')),
  '', '模板约束生成（经 to-legacy.mjs 转换后）：',
  ...templateLegacy.steps.map(([name, ok, error]) => '- ' + (ok ? 'PASS' : 'FAIL') + ' ' + name + (error ? '：' + error : '')),
].join('\n');

writeFileSync(join(outDir, 'score-mechanical.md'), md + '\n', 'utf8');
writeFileSync(join(outDir, 'score-mechanical.json'), JSON.stringify({direct, template, rows, directLegacy, templateLegacy}, null, 2) + '\n', 'utf8');
console.log(md);
