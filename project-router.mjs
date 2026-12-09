function check(condition, message) {
  if (!condition) throw new Error(message);
}

function requiredText(value, label) {
  check(typeof value === 'string' && value.trim(), `${label}不能为空`);
  return value.trim();
}

function normalizeSpec(spec) {
  check(spec?.confirmed === true, '请先确认设计规格');
  const project = requiredText(spec.project, '项目名称');
  const summary = requiredText(spec.summary, '总体设计');
  check(Array.isArray(spec.modules) && spec.modules.length, '设计规格至少需要一个模块');
  const ids = new Set();
  const criteriaById = new Map();
  const modules = spec.modules.map(module => {
    const id = requiredText(module?.id, '模块编号');
    check(/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(id) && !ids.has(id), `模块编号无效或重复：${id}`);
    ids.add(id);
    check(Array.isArray(module.dependencies), `${id} 的依赖需使用数组`);
    const dependencies = module.dependencies.map(value => requiredText(value, `${id} 的依赖编号`));
    check(new Set(dependencies).size === dependencies.length, `${id} 的依赖编号重复`);
    const contractDependencies = module.contractDependencies ?? [];
    check(Array.isArray(contractDependencies) && contractDependencies.every(ref =>
      typeof ref === 'string' && ref !== id && !dependencies.includes(ref)) &&
      new Set(contractDependencies).size === contractDependencies.length, `${id} 的契约依赖无效或重复`);
    check(Array.isArray(module.acceptance) && module.acceptance.length, `${id} 缺少验收标准`);
    const acceptanceIds = new Set();
    const acceptance = module.acceptance.map((value, index) => {
      const label = `${id} 的第 ${index + 1} 条验收标准`;
      const criterion = requiredText(value, label);
      const match = /^(AC-0*[1-9]\d*|R[1-9]\d*)(?=[\s:：·.．、–—|｜-])(.+)$/s.exec(criterion);
      const description = match?.[2].replace(/^[\s:：·.．、–—|｜-]+/, '');
      check(description, `${label}需要编号和正文，例如 AC-01 或 R1`);
      const criterionId = match[1].replace(/^AC-0+/, 'AC-');
      check(!acceptanceIds.has(criterionId), `${id} 的验收标准编号重复：${match[1]}`);
      const previous = criteriaById.get(criterionId);
      check(!previous || previous.description === description,
        `验收标准 ${match[1]} 在不同模块中的内容冲突：${previous?.moduleId} 与 ${id}`);
      acceptanceIds.add(criterionId);
      criteriaById.set(criterionId, {moduleId: id, description});
      return criterion;
    });
    return {id, title: requiredText(module.title, `${id} 的名称`), design: requiredText(module.design, `${id} 的设计`),
      contract: requiredText(module.contract, `${id} 的接口约定`), dependencies, acceptance,
      ...(contractDependencies.length ? {contractDependencies: [...contractDependencies]} : {}),
      ...(module.trace ? {trace: structuredClone(module.trace)} : {})};
  });
  const modulesById = new Map(modules.map(module => [module.id, module]));
  for (const module of modules) {
    for (const ref of module.contractDependencies ?? []) {
      check(modulesById.has(ref), `${module.id} 的契约来源 ${ref} 不存在`);
    }
  }
  const visiting = new Set();
  const visited = new Set();
  function visit(id) {
    check(modulesById.has(id), `依赖模块 ${id} 不存在`);
    check(!visiting.has(id), `模块 ${id} 存在循环依赖`);
    if (visited.has(id)) return;
    visiting.add(id);
    modulesById.get(id).dependencies.forEach(visit);
    visiting.delete(id);
    visited.add(id);
  }
  modules.forEach(module => visit(module.id));
  return {project, summary, confirmed: true, modules,
    ...(spec.source ? {source: structuredClone(spec.source)} : {}),
    ...(spec.reference ? {reference: structuredClone(spec.reference)} : {})};
}

function recordEvent(state, event) {
  return {...state, events: [...state.events, {id: state.events.length + 1, at: new Date().toISOString(), ...event}]};
}

function currentEvidence(module) {
  return module?.status === 'completed' && module.evidence?.revision === module.revision &&
    module.evidence.acceptance?.length === module.acceptance.length &&
    module.acceptance.every(criterion => module.evidence.acceptance.some(item =>
      item.criterion === criterion && item.result === 'passed'));
}

function recalculateReadiness(state) {
  const modulesById = new Map(state.modules.map(module => [module.id, module]));
  const modules = state.modules.map(module => {
    if (!['ready', 'waiting'].includes(module.status)) return module;
    const status = module.dependencies.every(id => currentEvidence(modulesById.get(id))) ? 'ready' : 'waiting';
    return status === module.status ? module : {...module, status};
  });
  return {...state, modules};
}

function getModule(state, id) {
  const module = state.modules.find(item => item.id === id);
  check(module, `模块 ${id} 不存在`);
  return module;
}

function replaceModule(state, module) {
  return {...state, modules: state.modules.map(item => item.id === module.id ? module : item)};
}

export function createProjectRouter(spec) {
  const normalized = normalizeSpec(spec);
  const modules = normalized.modules.map(module => ({...structuredClone(module), status: 'waiting', revision: 1,
    attempts: 0, evidence: null, error: null}));
  const state = {runId: globalThis.crypto.randomUUID(), spec: normalized, modules, changes: [], events: []};
  return recordEvent(recalculateReadiness(state), {
    type: 'spec_confirmed', detail: `已接收 ${normalized.project} 的确认版设计规格，共 ${modules.length} 个模块。`,
  });
}

export function beginModuleDispatch(state, moduleId, {executor = 'mock', allowMockInputs = false} = {}) {
  check(['mock', 'agent'].includes(executor), 'DEV 执行方式无效');
  const module = getModule(state, moduleId);
  check(['ready', 'failed'].includes(module.status), `${module.id} 当前状态无法调度`);
  const inputs = module.dependencies.map(id => {
    const upstream = getModule(state, id);
    check(currentEvidence(upstream), `${id} 尚无当前版本的验收通过证据`);
    return {moduleId: id, revision: upstream.revision, contract: upstream.contract, evidence: upstream.evidence};
  });
  const inputProvenance = input => input.evidence.provenance ?? (input.evidence.executor === 'mock' ? 'mock' : undefined);
  if (executor === 'agent' && allowMockInputs !== true) {
    const blocked = inputs.filter(input => inputProvenance(input) !== 'agent');
    check(!blocked.length, `真实 DEV 仅接收真实前置证据。${blocked.map(input => input.moduleId).join('、')} 含模拟、混合或来源未记录的证据。`);
  }
  const provenance = inputs.every(input => inputProvenance(input) === executor) ? executor : 'mixed';
  const running = {...module, status: 'running', attempts: module.attempts + 1, evidence: null, error: null};
  const contractInputs = (module.contractDependencies ?? []).map(id => {
    const provider = getModule(state, id);
    return {moduleId: id, revision: provider.revision, contract: provider.contract};
  });
  const job = structuredClone({runId: state.runId, project: state.spec.project, module: running, inputs,
    contractInputs, ...(state.spec.source ? {source: state.spec.source} : {}),
    ...(state.spec.reference ? {reference: state.spec.reference} : {}),
    attempt: running.attempts, executor, provenance});
  const describe = refs => refs.map(ref => `${ref.moduleId} v${ref.revision}`).join('、');
  const detail = (inputs.length ? `已传入交付物：${describe(inputs)}。` : '无需等待上游实现。') +
    (contractInputs.length ? `已传入冻结契约：${describe(contractInputs)}。` : '');
  const next = recordEvent(replaceModule(state, running), {type: 'module_dispatched', moduleId,
    attempt: running.attempts, executor, provenance, revision: module.revision, detail});
  return {state: next, job};
}

function normalizeEvidence(value, module, {executor, provenance}) {
  const summary = requiredText(value?.summary, '交付摘要');
  check(Array.isArray(value.files) && value.files.length, 'DEV 需提交交付文件');
  const paths = new Set();
  const files = value.files.map(file => {
    const path = requiredText(file?.path, '交付文件路径');
    const content = file?.content;
    check(/^[A-Za-z0-9_-][A-Za-z0-9_.-]*(\/[A-Za-z0-9_-][A-Za-z0-9_.-]*)*$/.test(path) &&
      !paths.has(path.toLowerCase()), `交付文件路径无效或重复：${path}`);
    check(typeof content === 'string' && content.trim(), `交付文件 ${path} 缺少正文`);
    paths.add(path.toLowerCase());
    return {path, content};
  });
  check(Array.isArray(value.acceptance) && value.acceptance.length === module.acceptance.length,
    'DEV 需提交每项验收标准的结果与证据');
  const acceptanceByCriterion = new Map();
  for (const item of value.acceptance) {
    const criterion = requiredText(item?.criterion, '验收条目');
    check(module.acceptance.includes(criterion) && !acceptanceByCriterion.has(criterion),
      `验收条目未知或重复：${criterion}`);
    check(['passed', 'failed'].includes(item.result), `验收结果无效：${criterion}`);
    acceptanceByCriterion.set(criterion, {criterion, result: item.result,
      evidence: requiredText(item.evidence, `${criterion} 的证据`)});
  }
  const acceptance = module.acceptance.map(criterion => acceptanceByCriterion.get(criterion));
  return {executor, provenance, revision: module.revision, summary, files, acceptance};
}

export function finishModuleDispatch(state, job, {result, error}) {
  check(job.runId === state.runId && job.project === state.spec.project, '本次调度属于另一份项目运行记录');
  const module = getModule(state, job.module.id);
  check(module.status === 'running' && module.attempts === job.attempt && module.revision === job.module.revision,
    `${module.id} 的本次调度已失效`);
  let evidence = null;
  let issue = null;
  try {
    if (error !== undefined) throw error;
    evidence = normalizeEvidence(result, module, job);
    const failed = evidence.acceptance.filter(item => item.result === 'failed');
    if (failed.length) issue = `验收未通过：${failed.map(item => item.criterion).join('、')}`;
  } catch (failure) {
    issue = String(failure?.message || failure || 'DEV 执行失败');
  }
  const status = issue ? 'failed' : 'completed';
  const next = recalculateReadiness(replaceModule(state, {...module, status, evidence, error: issue}));
  return recordEvent(next, {type: issue ? 'module_failed' : 'module_completed', moduleId: module.id,
    attempt: job.attempt, executor: job.executor, provenance: job.provenance, revision: module.revision,
    detail: issue ?? evidence.summary});
}

export function mockModuleRunner({module, inputs, contractInputs = []}) {
  const summary = `已模拟 ${module.title} v${module.revision} 的交付与验收。`;
  const inputSummary = inputs.map(input => `- ${input.moduleId} v${input.revision}：${input.contract}`);
  const acceptance = module.acceptance.map(criterion => ({criterion, result: 'passed',
    evidence: `${module.id} v${module.revision} 模拟验收记录：${criterion}`}));
  const content = [`# ${module.title} v${module.revision}`, summary, '', '## 本模块接口', module.contract,
    ...contractInputs.flatMap(input => ['', `## 冻结接口 · ${input.moduleId} v${input.revision}`, input.contract]),
    '', '## 直接依赖', ...(inputSummary.length ? inputSummary : ['无']), '', '## 模拟验收',
    ...acceptance.map(item => `- ${item.evidence}`)].join('\n');
  return {summary, files: [{path: `${module.id}/simulation.md`, content}], acceptance};
}

export async function dispatchModule(state, moduleId, run = mockModuleRunner,
  {executor = run === mockModuleRunner ? 'mock' : 'agent', allowMockInputs = false} = {}) {
  check(run !== mockModuleRunner || executor === 'mock', '模拟执行器需要使用模拟调度方式');
  const dispatched = beginModuleDispatch(state, moduleId, {executor, allowMockInputs});
  let result;
  try {
    result = await run(structuredClone(dispatched.job));
  } catch (error) {
    return finishModuleDispatch(dispatched.state, dispatched.job, {error});
  }
  return finishModuleDispatch(dispatched.state, dispatched.job, {result});
}

function affectedModules(state, moduleId) {
  const ids = new Set([moduleId]);
  const dependents = new Map(state.modules.map(module => [module.id, []]));
  for (const module of state.modules) {
    for (const dependency of [...module.dependencies, ...(module.contractDependencies ?? [])]) {
      dependents.get(dependency).push(module.id);
    }
  }
  for (const id of ids) {
    dependents.get(id).forEach(dependent => ids.add(dependent));
  }
  return state.modules.filter(module => ids.has(module.id));
}

export function requestModuleChange(state, {moduleId, summary, contract, actor = 'DEV'}) {
  const origin = getModule(state, moduleId);
  const nextContract = requiredText(contract, '拟变更接口');
  check(origin.contract !== nextContract, '拟变更接口与当前接口相同');
  const affected = affectedModules(state, moduleId);
  const affectedModuleIds = affected.map(module => module.id);
  check(affected.every(module => module.status !== 'suspended'), '影响范围已有待审变更，请先处理');
  const change = {id: `CR${state.changes.length + 1}`, moduleId, summary: requiredText(summary, '变更说明'),
    contract: nextContract, previousContract: origin.contract, affectedModuleIds, status: 'pending',
    actor: requiredText(actor, '提案人'), invalidated: [],
    previousStatuses: Object.fromEntries(affected.map(module => [module.id, module.status]))};
  const modules = state.modules.map(module => affectedModuleIds.includes(module.id) ? {...module, status: 'suspended'} : module);
  return recordEvent({...state, modules, changes: [...state.changes, change]}, {type: 'change_requested', moduleId,
    changeId: change.id, actor: change.actor, affectedModuleIds, detail: change.summary});
}

export function resolveModuleChange(state, changeId, approved, {actor = '人工审核', reason = ''} = {}) {
  check(typeof approved === 'boolean', '请选择批准或拒绝');
  const change = state.changes.find(item => item.id === changeId);
  check(change?.status === 'pending', `变更 ${changeId} 不在待审状态`);
  const decision = {actor: requiredText(actor, '审核人'), reason: typeof reason === 'string' ? reason.trim() : ''};
  const invalidated = [];
  const modules = state.modules.map(module => {
    if (!change.affectedModuleIds.includes(module.id)) return module;
    if (!approved) {
      const previous = change.previousStatuses[module.id];
      return {...module, status: previous === 'running' ? 'waiting' : previous};
    }
    if (module.evidence) invalidated.push({moduleId: module.id, revision: module.revision, evidence: module.evidence});
    return {...module, ...(module.id === change.moduleId ? {contract: change.contract} : {}),
      status: 'waiting', revision: module.revision + 1, evidence: null, error: null};
  });
  const spec = approved ? {...state.spec, modules: state.spec.modules.map(module =>
    module.id === change.moduleId ? {...module, contract: change.contract} : module)} : state.spec;
  const changes = state.changes.map(item => item.id === changeId ? {...change,
    status: approved ? 'approved' : 'rejected', decision, invalidated} : item);
  const next = recalculateReadiness({...state, spec, modules, changes});
  return recordEvent(next, {type: approved ? 'change_approved' : 'change_rejected', moduleId: change.moduleId,
    changeId, actor: decision.actor, affectedModuleIds: change.affectedModuleIds, detail: decision.reason ||
      (approved ? '已更新接口和受影响模块版本，按依赖重新调度。' : '已恢复原有接口和受影响模块状态。')});
}
