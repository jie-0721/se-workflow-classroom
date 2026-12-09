function check(condition, message) {
  if (!condition) throw new Error(message);
}

function hasText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().filter(key => key !== 'digest').map(key => [key, stable(value[key])]));
  }
  return value;
}

async function verifyDigest(spec) {
  const digest = spec.meta.digest;
  check(typeof digest === 'string' && /^sha256:[a-f0-9]{32}$/.test(digest), '确认规格缺少有效的冻结摘要 meta.digest');
  check(globalThis.crypto?.subtle, '当前环境无法复算冻结摘要，请从本机工作台打开');
  const bytes = new TextEncoder().encode(JSON.stringify(stable(spec)));
  const hash = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', bytes));
  // 一号工具取 SHA-256 的前 32 个十六进制字符作为摘要。
  const actual = 'sha256:' + Array.from(hash.slice(0, 16), byte => byte.toString(16).padStart(2, '0')).join('');
  check(actual === digest, '冻结摘要与当前规格内容不一致，确认已失效');
}

function indexEntries(spec, key, prefix, allowEmpty = false) {
  const entries = spec[key];
  check(Array.isArray(entries) && (allowEmpty || entries.length), `完整规格缺少 ${key} 清单`);
  const format = new RegExp(`^${prefix}[1-9]\\d*$`);
  const index = new Map();
  for (const entry of entries) {
    const id = entry?.id;
    check(typeof id === 'string' && format.test(id) && !index.has(id), `${key} 清单的编号无效或重复：${id}`);
    index.set(id, entry);
  }
  return index;
}

function checkReferences(refs, existing, label, allowEmpty = false) {
  check(Array.isArray(refs) && (allowEmpty || refs.length) && new Set(refs).size === refs.length &&
    refs.every(id => existing.has(id)), `${label}引用缺失、重复或不存在`);
}

function verifyConfirmed(spec) {
  const {meta} = spec;
  check(meta?.status === 'confirmed', `完整规格的状态为 ${meta?.status ?? '未标记'}，需由一号确认后再导入`);
  check(hasText(meta.specId) && typeof meta.version === 'string' && /^v\d+\.\d+$/.test(meta.version),
    '完整规格缺少规格编号或版本');
  check(hasText(meta.project) && hasText(meta.goal) && hasText(meta.scope), '完整规格缺少项目名称、目标或范围');
  check(hasText(meta.confirmedBy) && hasText(meta.confirmedAt) && Number.isFinite(Date.parse(meta.confirmedAt)),
    '完整规格缺少确认人或有效的确认时间');

  const open = indexEntries(spec, 'open', 'OPEN-', true);
  for (const item of open.values()) {
    check(['已定', '转下游'].includes(item.status), `${item.id} 仍有待确认事项，不能作为派工基线`);
    if (item.status === '已定') {
      check(hasText(item.chosen) && Array.isArray(item.options) && item.options.includes(item.chosen) &&
        hasText(item.decidedBy) && hasText(item.decidedAt) && Number.isFinite(Date.parse(item.decidedAt)),
      `${item.id} 缺少有效的裁定选项、裁定人或裁定时间`);
    }
  }

  const modules = indexEntries(spec, 'modules', 'MOD-');
  const requirements = indexEntries(spec, 'requirements', 'R');
  const criteria = indexEntries(spec, 'acceptance', 'AC-');
  const rules = indexEntries(spec, 'rules', 'RULE-', true);
  const sources = indexEntries(spec, 'sources', 'SRC-');
  indexEntries(spec, 'data', 'ENT-', true);
  indexEntries(spec, 'boundaries', 'BND-', true);
  indexEntries(spec, 'pages', 'PG-', true);
  for (const rule of rules.values()) {
    check(rule.status === 'confirmed' && hasText(rule.text) && hasText(rule.decision), `${rule.id} 的规则尚未确认`);
    checkReferences(rule.source, sources, `${rule.id} 的依据`);
  }
  for (const requirement of requirements.values()) {
    check(hasText(requirement.text), `${requirement.id} 缺少需求描述`);
    checkReferences(requirement.modules, modules, `${requirement.id} 的模块`);
    checkReferences(requirement.acceptance, criteria, `${requirement.id} 的验收`);
    checkReferences(requirement.source, sources, `${requirement.id} 的依据`);
  }
  for (const criterion of criteria.values()) {
    check(criterion.blockedBy === undefined || Array.isArray(criterion.blockedBy) && !criterion.blockedBy.length,
      `${criterion.id} 仍有验收阻塞（blockedBy），请先解除阻塞`);
    checkReferences(criterion.requirements, requirements, `${criterion.id} 的需求`);
    checkReferences(criterion.rules, rules, `${criterion.id} 的规则`, criterion.noRule === true && hasText(criterion.noRuleReason));
    checkReferences(criterion.source, sources, `${criterion.id} 的依据`);
    check([criterion.given, criterion.when, criterion.then, criterion.evidence].every(hasText),
      `${criterion.id} 缺少前置条件、操作、预期结果或证据形式`);
  }
  for (const module of modules.values()) {
    check(hasText(module.title) && hasText(module.responsibility), `${module.id} 缺少模块名称或职责`);
    checkReferences(module.dependencies, modules, `${module.id} 的依赖`, true);
    checkReferences(module.requirements, requirements, `${module.id} 的需求`);
    check(!module.dependencies.includes(module.id), `${module.id} 不能依赖自身`);
    check(module.requirements.every(id => requirements.get(id).modules.includes(module.id)) &&
      spec.requirements.every(requirement => !requirement.modules.includes(module.id) || module.requirements.includes(requirement.id)),
    `${module.id} 与其需求的关联不一致`);
    for (const field of ['inputs', 'outputs', 'errors']) {
      const values = module.contract?.[field];
      check(Array.isArray(values) && values.length && values.every(hasText), `${module.id} 缺少接口字段 ${field}`);
    }
  }
}

function contractText(contract) {
  return [['输入', contract.inputs], ['输出', contract.outputs], ['异常', contract.errors]]
    .map(([label, values]) => [`${label}：`, ...values.map(value => `- ${value}`)].join('\n')).join('\n');
}

function acceptanceText(criterion) {
  return `${criterion.id} · 前置条件：${criterion.given} 操作：${criterion.when} 预期结果：${criterion.then} 证据形式：${criterion.evidence}`;
}

export async function importConfirmedSpec(input) {
  check(input && typeof input === 'object' && !Array.isArray(input), '请导入 JSON 规格对象');
  if (!Object.hasOwn(input, 'meta')) {
    check(typeof input.project === 'string' && Array.isArray(input.modules), '规格格式不完整，缺少 meta 或项目模块');
    return input;
  }

  const spec = structuredClone(input);
  verifyConfirmed(spec);
  await verifyDigest(spec);
  // 一号交接约定把两模块共享的 Trip 结构作为契约，MOD-2 可以用替身数据独立执行。
  const tripProvider = spec.meta.specId === 'SPEC-TRAVEL' && spec.modules.find(module => module.id === 'MOD-1');
  const modules = spec.modules.map(module => {
    const requirements = spec.requirements.filter(requirement => module.requirements.includes(requirement.id));
    const ids = new Set(requirements.flatMap(requirement => requirement.acceptance));
    const acceptance = spec.acceptance.filter(criterion => ids.has(criterion.id) ||
      criterion.requirements.some(id => module.requirements.includes(id)));
    const ruleIds = new Set(acceptance.flatMap(criterion => criterion.rules));
    const rules = spec.rules.filter(rule => ruleIds.has(rule.id));
    const sourceIds = new Set([...requirements, ...acceptance, ...rules].flatMap(item => item.source));
    const sources = spec.sources.filter(source => sourceIds.has(source.id));
    const acceptanceIds = new Set(acceptance.map(item => item.id));
    const open = spec.open.filter(item => typeof item.impact === 'string' &&
      (item.impact.match(/\bAC-[1-9]\d*\b/g) ?? []).some(id => acceptanceIds.has(id)));
    const usesTripContract = tripProvider && module.id === 'MOD-2' && !module.dependencies.includes(tripProvider.id) &&
      module.contract.inputs.some(input => input.startsWith('trip:') && tripProvider.contract.outputs.includes(input));
    return {id: module.id, title: module.title, design: module.responsibility,
      contract: contractText(module.contract), dependencies: module.dependencies,
      ...(usesTripContract ? {contractDependencies: [tripProvider.id]} : {}), acceptance: acceptance.map(acceptanceText),
      trace: {contract: module.contract, requirements, rules, acceptance, open, sources}};
  });
  const {project, goal, scope, ...source} = spec.meta;
  const {data, boundaries, pages} = spec;
  return {project, summary: `${goal}\n范围：${scope}`, confirmed: true, source, reference: {data, boundaries, pages}, modules};
}
