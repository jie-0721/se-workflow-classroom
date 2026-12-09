#!/usr/bin/env node
// 一号交付物：规格校验与导入工具
// 用法：
//   node spec/tools/validate-spec.mjs <spec.json>            校验并打印报告，退出码 0/1
//   node spec/tools/validate-spec.mjs <spec.json> --json     只输出机器可读结果
//   node spec/tools/validate-spec.mjs <spec.json> --digest   只输出该规格的摘要，用于回填 meta.digest
// 设计原则：只做确定性判定，不猜缺失数据。缺依据、缺决定、缺期望值一律判不通过。
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const PREFIX = { sources: 'SRC-', requirements: 'R', data: 'ENT-', rules: 'RULE-', boundaries: 'BND-', pages: 'PG-', acceptance: 'AC-', modules: 'MOD-', open: 'OPEN-' };
const STATUS = new Set(['draft', 'review', 'confirmed', 'stale']);
const KINDS = new Set(['用户原话', '讨论决定', '技术事实', '假设']);
const OPEN_STATUS = new Set(['待确认', '已定', '转下游']);

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    return Object.keys(value).sort().reduce((acc, key) => {
      if (key === 'digest') return acc;
      acc[key] = stable(value[key]);
      return acc;
    }, {});
  }
  return value;
}

export function digestOf(spec) {
  const copy = structuredClone(spec);
  if (copy.meta) delete copy.meta.digest;
  return 'sha256:' + createHash('sha256').update(JSON.stringify(stable(copy))).digest('hex').slice(0, 32);
}

const isText = (value, max = 2000) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const isList = value => Array.isArray(value) && value.length > 0;

function check(details, id, ok, message) {
  details.push({ id, ok: Boolean(ok), message });
  return Boolean(ok);
}

function idsOf(list, prefix, details, label, limit) {
  if (!Array.isArray(list)) {
    check(details, label + '.exists', false, label + ' 缺失或不是数组');
    return new Set();
  }
  const seen = new Set();
  let ok = true;
  list.forEach((item, index) => {
    const expect = prefix + (index + 1);
    if (!item || typeof item !== 'object') return (ok = check(details, label + '[' + index + ']', false, label + ' 第 ' + (index + 1) + ' 项不是对象'));
    if (item.id !== expect) ok = check(details, label + '.' + (item.id || index), false, label + ' 第 ' + (index + 1) + ' 项编号应为 ' + expect + '，实际 ' + item.id);
    if (seen.has(item.id)) ok = check(details, label + '.' + item.id, false, item.id + ' 编号重复');
    seen.add(item.id);
  });
  if (typeof limit === 'number' && list.length > limit) {
    ok = check(details, label + '.limit', false, label + ' 共 ' + list.length + ' 条，超过旧版上限 ' + limit);
  }
  return seen;
}

function refsOk(refs, available) {
  return isList(refs) && refs.every(id => available.has(id));
}

export function validateSpec(spec) {
  const details = [];
  const warn = [];

  // V1 版本与确认
  const meta = spec?.meta;
  check(details, 'V1.meta', meta && typeof meta === 'object', '缺少 meta');
  if (meta) {
    check(details, 'V1.project', isText(meta.project, 120), 'meta.project 缺失或过长');
    check(details, 'V1.goal', isText(meta.goal, 300), 'meta.goal 缺失（旧版工作台必填，导入时直接取用）');
    check(details, 'V1.scope', isText(meta.scope, 300), 'meta.scope 缺失（旧版工作台必填，导入时直接取用）');
    check(details, 'V1.version', isText(meta.version, 12) && /^v\d+\.\d+$/.test(meta.version), 'meta.version 必须形如 v1.0');
    check(details, 'V1.status', STATUS.has(meta.status), 'meta.status 必须是 ' + [...STATUS].join('/'));
    if (meta.status === 'confirmed') {
      check(details, 'V1.confirmedBy', isText(meta.confirmedBy, 80), '已确认规格必须写 meta.confirmedBy');
      check(details, 'V1.confirmedAt', isText(meta.confirmedAt, 40) && !Number.isNaN(Date.parse(meta.confirmedAt)), '已确认规格必须写合法的 meta.confirmedAt');
    }
  }

  const sources = idsOf(spec?.sources, PREFIX.sources, details, 'sources');
  const requirements = idsOf(spec?.requirements, PREFIX.requirements, details, 'requirements', 12);
  const data = idsOf(spec?.data, PREFIX.data, details, 'data');
  const rules = idsOf(spec?.rules, PREFIX.rules, details, 'rules');
  const boundaries = idsOf(spec?.boundaries, PREFIX.boundaries, details, 'boundaries');
  const pages = idsOf(spec?.pages, PREFIX.pages, details, 'pages');
  const acceptance = idsOf(spec?.acceptance, PREFIX.acceptance, details, 'acceptance');
  const modules = idsOf(spec?.modules, PREFIX.modules, details, 'modules', 12);
  const open = idsOf(spec?.open, PREFIX.open, details, 'open');

  // V2 依据
  (spec?.sources ?? []).forEach(item => {
    check(details, 'V2.' + item.id + '.kind', KINDS.has(item.kind), item.id + ' 依据类型必须是 ' + [...KINDS].join('/'));
    check(details, 'V2.' + item.id + '.text', isText(item.text, 600), item.id + ' 缺少依据原文');
    check(details, 'V2.' + item.id + '.where', isText(item.where, 200), item.id + ' 缺少出处；无出处的依据等于没有依据');
  });

  // V3 需求
  (spec?.requirements ?? []).forEach(req => {
    check(details, 'V3.' + req.id + '.text', isText(req.text, 300), req.id + ' 需求描述缺失或过长');
    check(details, 'V3.' + req.id + '.modules', refsOk(req.modules, modules), req.id + ' 必须挂到存在的模块');
    check(details, 'V3.' + req.id + '.acceptance', refsOk(req.acceptance, acceptance), req.id + ' 必须至少挂一条存在的验收条件');
    check(details, 'V3.' + req.id + '.source', refsOk(req.source, sources), req.id + ' 必须至少挂一条存在的依据');
  });

  // V4 数据
  (spec?.data ?? []).forEach(ent => {
    check(details, 'V4.' + ent.id + '.name', isText(ent.name, 60), ent.id + ' 缺少实体名');
    check(details, 'V4.' + ent.id + '.fields', isList(ent.fields), ent.id + ' 必须列出字段');
    (ent.fields ?? []).forEach(field => {
      check(details, 'V4.' + ent.id + '.' + field.name + '.type', isText(field.type, 40), ent.id + ' 字段 ' + field.name + ' 缺少类型');
      check(details, 'V4.' + ent.id + '.' + field.name + '.constraint', isText(field.constraint, 300), ent.id + ' 字段 ' + field.name + ' 缺少约束（范围/单位/精度/默认值）');
      check(details, 'V4.' + ent.id + '.' + field.name + '.source', refsOk(field.source, sources), ent.id + ' 字段 ' + field.name + ' 缺少依据');
    });
    check(details, 'V4.' + ent.id + '.unique', Array.isArray(ent.unique), ent.id + ' unique 必须是数组，没有唯一键写空数组');
  });

  // V5 规则：无依据、无决定一律不通过
  (spec?.rules ?? []).forEach(rule => {
    check(details, 'V5.' + rule.id + '.text', isText(rule.text, 300), rule.id + ' 规则描述缺失');
    check(details, 'V5.' + rule.id + '.source', refsOk(rule.source, sources), rule.id + ' 没有依据：不得进入规格');
    check(details, 'V5.' + rule.id + '.counterExample', isText(rule.counterExample, 300), rule.id + ' 缺少反例；填不出反例说明规则没想清');
    if (rule.status === 'confirmed') check(details, 'V5.' + rule.id + '.decision', isText(rule.decision, 300), rule.id + ' 已确认规则必须写明冲突时的处理决定');
    else if (rule.status !== '待确认') check(details, 'V5.' + rule.id + '.status', false, rule.id + ' status 只能是 confirmed 或 待确认');
  });

  // V6 边界
  (spec?.boundaries ?? []).forEach(item => {
    check(details, 'V6.' + item.id + '.kind', item.kind === '不做' || item.kind === '异常', item.id + ' kind 必须是 不做/异常');
    check(details, 'V6.' + item.id + '.text', isText(item.text, 300), item.id + ' 缺少边界描述');
    if (item.kind === '异常') check(details, 'V6.' + item.id + '.page', refsOk([item.page], pages), item.id + ' 异常必须挂到存在的页面');
    check(details, 'V6.' + item.id + '.source', refsOk(item.source, sources), item.id + ' 缺少依据');
  });

  // V7 页面行为
  (spec?.pages ?? []).forEach(page => {
    check(details, 'V7.' + page.id + '.name', isText(page.name, 60), page.id + ' 缺少页面名');
    check(details, 'V7.' + page.id + '.behaviors', isList(page.behaviors), page.id + ' 必须列页面行为');
    (page.behaviors ?? []).forEach(behavior => {
      check(details, 'V7.' + behavior.id + '.id', /^PG-\d+\.\d+$/.test(behavior.id ?? ''), page.id + ' 的行为编号应形如 PG-1.1');
      check(details, 'V7.' + behavior.id + '.trigger', isText(behavior.trigger, 200), behavior.id + ' 缺少触发条件');
      check(details, 'V7.' + behavior.id + '.observable', isText(behavior.observable, 300), behavior.id + ' 缺少可观察结果（文案/颜色/可点性）');
      check(details, 'V7.' + behavior.id + '.source', refsOk(behavior.source, sources), behavior.id + ' 缺少依据');
    });
  });

  // V8 验收：三段式 + 具体期望值
  (spec?.acceptance ?? []).forEach(ac => {
    check(details, 'V8.' + ac.id + '.requirements', refsOk(ac.requirements, requirements), ac.id + ' 必须挂到存在的需求');
    check(details, 'V8.' + ac.id + '.rules', refsOk(ac.rules, rules) || (ac.noRule === true && isText(ac.noRuleReason, 200)),
      ac.id + ' 必须挂到存在的规则，或声明 noRule 并写理由');
    check(details, 'V8.' + ac.id + '.given', isText(ac.given, 400), ac.id + ' 缺少前置条件');
    check(details, 'V8.' + ac.id + '.when', isText(ac.when, 400), ac.id + ' 缺少执行动作');
    check(details, 'V8.' + ac.id + '.then', isText(ac.then, 600) && ac.then.trim().length >= 8, ac.id + ' 缺少可判定的预期结果');
    if (isText(ac.then, 600)) {
      check(details, 'V8.' + ac.id + '.assertive', /[0-9]|等于|不超过|不超过|显示|提示|拒绝|置灰|不可点/.test(ac.then),
        ac.id + ' 预期结果没有可观察的落点（数值/文案/状态），无法被第三方判定');
    }
    check(details, 'V8.' + ac.id + '.evidence', isText(ac.evidence, 300), ac.id + ' 缺少证据形式（截图/DOM 断言/命令输出）');
    check(details, 'V8.' + ac.id + '.source', refsOk(ac.source, sources), ac.id + ' 缺少依据');
    if (ac.blockedBy !== undefined) {
      check(details, 'V8.' + ac.id + '.blockedBy', refsOk(ac.blockedBy, open), ac.id + ' blockedBy 必须引用存在的待确认项');
    }
  });
  for (const item of [...open]) {
    const referencing = (spec?.acceptance ?? []).filter(ac => (ac.blockedBy ?? []).includes(item));
    if (item.status === '待确认' && referencing.length === 0) warn.push(item + ' 未被任何验收条件引用；确认它能改变什么，请补 blockedBy 或在 impact 里写清');
  }

  // V9 模块与接口约定
  const covered = new Set();
  (spec?.modules ?? []).forEach(mod => {
    check(details, 'V9.' + mod.id + '.title', isText(mod.title, 60), mod.id + ' 缺少模块名');
    check(details, 'V9.' + mod.id + '.responsibility', isText(mod.responsibility, 300), mod.id + ' 缺少职责描述');
    check(details, 'V9.' + mod.id + '.requirements', refsOk(mod.requirements, requirements), mod.id + ' 必须挂到存在的需求');
    (mod.requirements ?? []).forEach(id => covered.add(id));
    const contract = mod.contract ?? {};
    check(details, 'V9.' + mod.id + '.inputs', isList(contract.inputs), mod.id + ' 接口约定缺少 inputs');
    check(details, 'V9.' + mod.id + '.outputs', isList(contract.outputs), mod.id + ' 接口约定缺少 outputs');
    check(details, 'V9.' + mod.id + '.errors', isList(contract.errors), mod.id + ' 接口约定缺少 errors（异常出口）');
    check(details, 'V9.' + mod.id + '.dependencies', Array.isArray(mod.dependencies) && (mod.dependencies ?? []).every(id => modules.has(id) && id !== mod.id),
      mod.id + ' dependencies 必须是存在的其他模块');
  });
  const uncovered = [...requirements].filter(id => !covered.has(id));
  check(details, 'V9.coverage', uncovered.length === 0, '存在没有模块承接的需求：' + (uncovered.join('、') || '无'));

  // V10 待确认项与确认状态
  (spec?.open ?? []).forEach(item => {
    check(details, 'V10.' + item.id + '.question', isText(item.question, 300), item.id + ' 缺少问题描述');
    check(details, 'V10.' + item.id + '.options', isList(item.options) && item.options.length >= 2, item.id + ' 必须给出至少两个选项');
    check(details, 'V10.' + item.id + '.impact', isText(item.impact, 300), item.id + ' 缺少影响说明（哪些验收会变）');
    check(details, 'V10.' + item.id + '.owner', isText(item.owner, 80), item.id + ' 缺少有权决定的人');
    check(details, 'V10.' + item.id + '.status', OPEN_STATUS.has(item.status), item.id + ' status 必须是 ' + [...OPEN_STATUS].join('/'));
    if (item.status === '已定') {
      check(details, 'V10.' + item.id + '.chosen', isText(item.chosen, 120) && item.options.includes(item.chosen), item.id + ' 已定项必须写出选定的选项（chosen）');
      check(details, 'V10.' + item.id + '.decidedBy', isText(item.decidedBy, 80) && isText(item.decidedAt, 40), item.id + ' 已定项必须记录裁定人与时间');
    }
  });
  const pending = (spec?.open ?? []).filter(item => item.status === '待确认');
  if (meta?.status === 'confirmed') {
    check(details, 'V10.noPending', pending.length === 0,
      '已确认规格仍留有 ' + pending.length + ' 条待确认项（' + pending.map(item => item.id).join('、') + '），不得作为基线派工');
  } else if (pending.length) {
    warn.push('规格未确认，仍有 ' + pending.length + ' 条待确认项，下游只能按 draft 处理');
  }

  // V11 摘要
  if (meta?.digest) {
    check(details, 'V11.digest', meta.digest === digestOf(spec), 'meta.digest 与当前内容不一致；内容被改过，确认失效');
  } else {
    warn.push('meta.digest 为空，确认记录不可复算；运行 --digest 回填');
  }

  const failed = details.filter(item => !item.ok);
  return { ok: failed.length === 0, failed: failed.length, total: details.length, details, warn, digest: digestOf(spec) };
}

function main() {
  const args = process.argv.slice(2);
  const file = args.find(arg => !arg.startsWith('--'));
  if (!file) {
    console.error('用法: node spec/tools/validate-spec.mjs <spec.json> [--json|--digest]');
    process.exit(2);
  }
  let spec;
  try {
    spec = JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    console.error('无法读取或解析规格文件 ' + file + '：' + error.message);
    process.exit(2);
  }
  const result = validateSpec(spec);
  if (args.includes('--digest')) {
    console.log(result.digest);
    return;
  }
  if (args.includes('--json')) {
    console.log(JSON.stringify({file, ...result}, null, 2));
    process.exit(result.ok ? 0 : 1);
  }
  const lines = ['# 规格校验报告', '', '- 文件：' + file, '- 判定：' + (result.ok ? '通过' : '不通过'),
    '- 检查项：' + result.total + '，不通过 ' + result.failed, '- 摘要：' + result.digest, ''];
  if (result.failed) {
    lines.push('## 不通过项', '');
    for (const item of result.details.filter(entry => !entry.ok)) lines.push('- [' + item.id + '] ' + item.message);
    lines.push('');
  }
  if (result.warn.length) {
    lines.push('## 提示', '');
    for (const item of result.warn) lines.push('- ' + item);
    lines.push('');
  }
  lines.push('## 全部检查', '');
  for (const item of result.details) lines.push('- ' + (item.ok ? 'PASS' : 'FAIL') + ' ' + item.id + (item.ok ? '' : '：' + item.message));
  console.log(lines.join('\n'));
  process.exit(result.ok ? 0 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
