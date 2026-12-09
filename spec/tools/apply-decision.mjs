#!/usr/bin/env node
// 确认动作：把「待确认项」裁定成人决定，产出已确认规格。
// 用法: node spec/tools/apply-decision.mjs <spec.json> <decisions.json> <out.json>
// 只改三处：open.status/chosen、rule.status/decision、meta 版本与确认人；规则正文与验收期望不改。
// 改完自动解阻塞（清掉 blockedBy）并重算摘要，所以「确认」是一次可 diff、可复算的动作。
import { readFileSync, writeFileSync } from 'node:fs';
import { digestOf, validateSpec } from './validate-spec.mjs';

const [specPath, decisionPath, outPath] = process.argv.slice(2);
if (!specPath || !decisionPath || !outPath) {
  console.error('用法: node spec/tools/apply-decision.mjs <spec.json> <decisions.json> <out.json>');
  process.exit(2);
}

const spec = JSON.parse(readFileSync(specPath, 'utf8'));
const record = JSON.parse(readFileSync(decisionPath, 'utf8'));
const changes = [];
const previousVersion = spec.meta.version;

function bumpVersion(version) {
  const match = /^v(\d+)\.(\d+)$/.exec(version);
  if (!match) throw new Error('meta.version 不是 vX.Y：' + version);
  const minor = Number(match[2]) + 1;
  if (minor > 9) return 'v' + (Number(match[1]) + 1) + '.0';
  return 'v' + match[1] + '.' + minor;
}

const ruleById = new Map((spec.rules ?? []).map(rule => [rule.id, rule]));
const dataById = new Map((spec.data ?? []).map(ent => [ent.id, ent]));

for (const [openId, decision] of Object.entries(record.decisions ?? {})) {
  const open = (spec.open ?? []).find(item => item.id === openId);
  if (!open) throw new Error('规格里没有待确认项 ' + openId);
  if (!open.options.includes(decision.chosen)) throw new Error(openId + ' 的裁定不在选项内：' + decision.chosen);
  open.status = '已定';
  open.chosen = decision.chosen;
  open.decidedBy = record.decidedBy;
  open.decidedAt = record.decidedAt;
  changes.push(openId + ' 已定 → ' + decision.chosen);

  for (const patch of decision.rules ?? []) {
    const rule = ruleById.get(patch.id);
    if (!rule) throw new Error('规格里没有规则 ' + patch.id);
    rule.decision = patch.decision;
    rule.status = 'confirmed';
    changes.push(patch.id + ' confirmed');
  }

  for (const [key, value] of Object.entries(decision.data ?? {})) {
    const [entId, fieldName] = key.split('.');
    const ent = dataById.get(entId);
    if (!ent) throw new Error('规格里没有实体 ' + entId);
    const field = (ent.fields ?? []).find(item => item.name === fieldName);
    if (!field) throw new Error(entId + ' 没有字段 ' + fieldName);
    field.constraint = value;
    changes.push(key + ' 约束确认');
  }
}

// 裁定后不再阻塞：把指向已定项的 blockedBy 清掉，便于二号直接取用。
for (const ac of spec.acceptance ?? []) {
  if (!Array.isArray(ac.blockedBy) || !ac.blockedBy.length) continue;
  const stillOpen = ac.blockedBy.filter(id => (spec.open ?? []).some(item => item.id === id && item.status === '待确认'));
  if (stillOpen.length !== ac.blockedBy.length) changes.push(ac.id + ' 解除阻塞');
  if (stillOpen.length) ac.blockedBy = stillOpen;
  else delete ac.blockedBy;
}

spec.meta.version = bumpVersion(spec.meta.version);
spec.meta.supersedes = previousVersion;
spec.meta.status = 'confirmed';
spec.meta.confirmedBy = record.decidedBy;
spec.meta.confirmedAt = record.decidedAt;
spec.meta.changeNote = record.note;
spec.meta.digest = digestOf(spec);

const result = validateSpec(spec);
writeFileSync(outPath, JSON.stringify(spec, null, 2) + '\n', 'utf8');
console.log('# 确认动作记录');
console.log('');
console.log('- 输入：' + specPath + '（' + previousVersion + '）');
console.log('- 裁定：' + record.decidedBy + ' @ ' + record.decidedAt);
console.log('- 输出：' + outPath + '（' + spec.meta.version + '，status=' + spec.meta.status + '）');
console.log('- 摘要：' + spec.meta.digest);
console.log('- 校验：' + (result.ok ? '通过' : '不通过（' + result.failed + ' 项）'));
console.log('');
for (const line of changes) console.log('- ' + line);
if (!result.ok) {
  console.log('');
  for (const item of result.details.filter(entry => !entry.ok)) console.log('FAIL ' + item.id + '：' + item.message);
}
process.exit(result.ok ? 0 : 1);
