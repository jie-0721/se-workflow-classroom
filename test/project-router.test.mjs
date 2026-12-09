import {test} from 'node:test';
import assert from 'node:assert/strict';
import {beginModuleDispatch, createProjectRouter, dispatchModule, finishModuleDispatch, mockModuleRunner,
  requestModuleChange, resolveModuleChange} from '../project-router.mjs';

const spec = {
  project: '校园活动报名', summary: '校内活动发布与报名确认。', confirmed: true,
  modules: [
    {id: 'D1', title: '活动', design: '发布活动。', contract: 'GET /activities 返回活动与名额。',
      dependencies: [], acceptance: ['AC-01 发布后可查询活动。', 'AC-02 名额为非负整数。']},
    {id: 'D2', title: '报名', design: '校验名额并登记。', contract: 'POST /registrations 登记报名。',
      dependencies: ['D1'], acceptance: ['AC-03 名额不足时拒绝报名。']},
    {id: 'D3', title: '确认', design: '生成确认回执。', contract: 'GET /receipts 返回回执。',
      dependencies: ['D2'], acceptance: ['AC-04 报名成功后可查看回执。']},
    {id: 'D4', title: '通知偏好', design: '管理个人通知选项。', contract: 'PUT /preferences 保存选项。',
      dependencies: [], acceptance: ['AC-05 可关闭活动通知。']},
  ],
};

const moduleOf = (state, id) => state.modules.find(module => module.id === id);
const statuses = state => state.modules.map(module => module.status);
const changeRequest = {moduleId: 'D1', summary: '统一名额字段。', contract: 'GET /activities 返回 availableSeats。'};

function agentFixtureRunner({module}) {
  return {summary: `DEV 交付 ${module.id}`, files: [{path: `${module.id}/implementation.js`, content: 'export const ready = true;'}],
    acceptance: module.acceptance.map(criterion => ({criterion, result: 'passed', evidence: '执行器返回的验收记录'}))};
}

async function completeProject(initial = createProjectRouter(spec)) {
  let state = initial;
  for (const id of ['D1', 'D2', 'D3', 'D4']) state = await dispatchModule(state, id);
  return state;
}

test('confirmed specs validate IDs, contracts, dependencies, and acceptance before dispatch', () => {
  const state = createProjectRouter(spec);
  assert.deepEqual(statuses(state), ['ready', 'waiting', 'waiting', 'ready']);
  assert.equal(state.events[0].type, 'spec_confirmed');
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
  assert.throws(() => createProjectRouter({...spec, confirmed: false}), /确认设计规格/);
  const invalid = {...spec, modules: structuredClone(spec.modules)};
  invalid.modules[0].dependencies = ['D3'];
  assert.throws(() => createProjectRouter(invalid), /循环依赖/);
  invalid.modules[0].dependencies = ['D9'];
  assert.throws(() => createProjectRouter(invalid), /D9 不存在/);
  invalid.modules[0].dependencies = [];
  invalid.modules[0].acceptance = [];
  assert.throws(() => createProjectRouter(invalid), /缺少验收标准/);
  assert.deepEqual(spec.modules[0].dependencies, []);
});

test('acceptance criteria require numbered text and consistent IDs across modules', () => {
  const input = structuredClone(spec);
  input.modules[0].acceptance = ['查询活动'];
  assert.throws(() => createProjectRouter(input), /需要编号和正文/);
  input.modules[0].acceptance = ['AC-01 ：'];
  assert.throws(() => createProjectRouter(input), /需要编号和正文/);
  input.modules[0].acceptance = ['AC-01 发布后可查询活动。', 'AC-1：名额为非负整数。'];
  assert.throws(() => createProjectRouter(input), /D1 的验收标准编号重复/);
  input.modules[0].acceptance = ['AC-01 发布后可查询活动。'];
  input.modules[1].acceptance = ['AC-01 · 名额不足时拒绝报名。'];
  assert.throws(() => createProjectRouter(input), /AC-01 在不同模块中的内容冲突/);
  input.modules[0].acceptance = ['R1 · 名额校验遵循已确认的接口。'];
  input.modules[1].acceptance = ['R1：名额校验遵循已确认的接口。'];
  const state = createProjectRouter(input);
  assert.deepEqual(state.modules[0].acceptance, input.modules[0].acceptance);
  assert.deepEqual(state.modules[1].acceptance, input.modules[1].acceptance);
});

test('dispatch supplies current evidence from direct dependencies only', async () => {
  const initial = createProjectRouter(spec);
  await assert.rejects(dispatchModule(initial, 'D2'), /当前状态无法调度/);
  let state = await dispatchModule(initial, 'D1', agentFixtureRunner);
  assert.equal(moduleOf(initial, 'D1').attempts, 0);
  assert.equal(moduleOf(state, 'D1').evidence.executor, 'agent');
  assert.equal(moduleOf(state, 'D1').evidence.provenance, 'agent');
  state = await dispatchModule(state, 'D4');
  const beforeDownstream = state;
  state = await dispatchModule(state, 'D2', job => {
    assert.deepEqual(job.inputs.map(input => [input.moduleId, input.revision]), [['D1', 1]]);
    assert.equal(job.inputs[0].contract, spec.modules[0].contract);
    assert.equal(job.inputs[0].evidence.files[0].path, 'D1/implementation.js');
    job.inputs[0].evidence.files[0].content = 'runner mutation';
    return agentFixtureRunner(job);
  });
  assert.equal(moduleOf(state, 'D2').evidence.provenance, 'agent');
  assert.doesNotMatch(moduleOf(beforeDownstream, 'D1').evidence.files[0].content, /runner mutation/);
  state = await dispatchModule(state, 'D3', job => {
    assert.deepEqual(job.inputs.map(input => input.moduleId), ['D2']);
    return agentFixtureRunner(job);
  });
  assert.deepEqual(statuses(state), ['completed', 'completed', 'completed', 'completed']);
});

test('agent dispatch blocks mock and transitive mixed evidence by default', async () => {
  let state = await dispatchModule(createProjectRouter(spec), 'D1');
  assert.equal(moduleOf(state, 'D1').evidence.provenance, 'mock');
  let called = false;
  await assert.rejects(dispatchModule(state, 'D2', job => {
    called = true;
    return agentFixtureRunner(job);
  }), /D1 含模拟、混合或来源未记录的证据/);
  assert.equal(called, false);
  assert.equal(moduleOf(state, 'D2').attempts, 0);
  state = await dispatchModule(state, 'D2', agentFixtureRunner, {allowMockInputs: true});
  assert.equal(moduleOf(state, 'D2').evidence.executor, 'agent');
  assert.equal(moduleOf(state, 'D2').evidence.provenance, 'mixed');
  assert.equal(state.events.at(-1).provenance, 'mixed');
  assert.throws(() => beginModuleDispatch(state, 'D3', {executor: 'agent'}), /D2 含模拟、混合或来源未记录的证据/);
  const dispatched = beginModuleDispatch(state, 'D3', {executor: 'agent', allowMockInputs: true});
  state = finishModuleDispatch(dispatched.state, dispatched.job, {result: agentFixtureRunner(dispatched.job)});
  assert.equal(moduleOf(state, 'D3').evidence.provenance, 'mixed');
});

test('an unrecorded legacy origin cannot satisfy strict agent dispatch', async () => {
  const state = await dispatchModule(createProjectRouter(spec), 'D1', agentFixtureRunner);
  const legacy = structuredClone(state);
  delete moduleOf(legacy, 'D1').evidence.provenance;
  await assert.rejects(dispatchModule(legacy, 'D2', agentFixtureRunner), /来源未记录/);
  const mixed = await dispatchModule(state, 'D2', mockModuleRunner);
  assert.equal(moduleOf(mixed, 'D2').evidence.provenance, 'mixed');
  await assert.rejects(dispatchModule(mixed, 'D3', agentFixtureRunner), /D2 含模拟、混合或来源未记录的证据/);
});

test('invalid and failed deliveries leave dependencies waiting and allow a fresh attempt', async () => {
  let state = await dispatchModule(createProjectRouter(spec), 'D1', () => ({summary: '缺少交付物'}));
  assert.equal(moduleOf(state, 'D1').status, 'failed');
  assert.match(moduleOf(state, 'D1').error, /交付文件/);
  state = await dispatchModule(state, 'D1', job => {
    const result = mockModuleRunner(job);
    result.acceptance[0].result = 'failed';
    return result;
  });
  assert.equal(moduleOf(state, 'D1').evidence.acceptance[0].result, 'failed');
  assert.equal(moduleOf(state, 'D2').status, 'waiting');
  await assert.rejects(dispatchModule(state, 'D2'), /当前状态无法调度/);
  state = await dispatchModule(state, 'D1', () => { throw new Error('执行器暂时不可用'); });
  assert.equal(moduleOf(state, 'D1').error, '执行器暂时不可用');
  state = await dispatchModule(state, 'D1');
  assert.equal(moduleOf(state, 'D1').attempts, 4);
  assert.equal(moduleOf(state, 'D2').status, 'ready');
  assert.deepEqual(state.events.filter(event => event.type === 'module_failed').map(event => event.attempt), [1, 2, 3]);
});

test('pending change suspends the transitive branch and rejection restores its deliverables', async () => {
  const initial = await completeProject();
  const proposed = requestModuleChange(initial, {...changeRequest, actor: '活动 DEV'});
  assert.deepEqual(statuses(proposed), ['suspended', 'suspended', 'suspended', 'completed']);
  assert.deepEqual(proposed.changes[0].affectedModuleIds, ['D1', 'D2', 'D3']);
  assert.equal(proposed.events.at(-1).actor, '活动 DEV');
  await assert.rejects(dispatchModule(proposed, 'D3'), /当前状态无法调度/);
  assert.throws(() => requestModuleChange(proposed, {...changeRequest, moduleId: 'D2'}), /已有待审变更/);
  const rejected = resolveModuleChange(proposed, 'CR1', false, {actor: '负责人', reason: '保留兼容字段。'});
  assert.deepEqual(rejected.modules, initial.modules);
  assert.deepEqual(rejected.spec, initial.spec);
  assert.deepEqual(rejected.changes[0].decision, {actor: '负责人', reason: '保留兼容字段。'});
  assert.equal(rejected.events.at(-1).type, 'change_rejected');
  assert.equal(proposed.changes[0].status, 'pending');
  assert.throws(() => resolveModuleChange(rejected, 'CR1', true), /不在待审状态/);
});

test('approval archives prior evidence and requeues only the affected branch at the new revision', async () => {
  const initial = await completeProject();
  const proposal = requestModuleChange(initial, changeRequest);
  let state = resolveModuleChange(proposal, 'CR1', true, {reason: '统一上下游字段。'});
  assert.deepEqual(statuses(state), ['ready', 'waiting', 'waiting', 'completed']);
  assert.equal(state.spec.modules[0].contract, changeRequest.contract);
  assert.equal(initial.spec.modules[0].contract, spec.modules[0].contract);
  assert.deepEqual(state.changes[0].invalidated.map(item => [item.moduleId, item.revision]), [['D1', 1], ['D2', 1], ['D3', 1]]);
  assert.equal(state.changes[0].invalidated[0].evidence, moduleOf(initial, 'D1').evidence);
  assert.equal(moduleOf(state, 'D1').evidence, null);
  assert.equal(moduleOf(state, 'D4'), moduleOf(initial, 'D4'));
  state = await dispatchModule(state, 'D1');
  state = await dispatchModule(state, 'D2', job => {
    assert.equal(job.inputs[0].revision, 2);
    assert.equal(job.inputs[0].evidence.revision, 2);
    assert.equal(job.inputs[0].contract, changeRequest.contract);
    assert.match(job.inputs[0].evidence.files[0].content, /availableSeats/);
    return mockModuleRunner(job);
  }, {executor: 'mock'});
  state = await dispatchModule(state, 'D3');
  assert.deepEqual(statuses(state), ['completed', 'completed', 'completed', 'completed']);
  assert.deepEqual(state.modules.map(module => module.revision), [2, 2, 2, 1]);
});

test('change resolution and job completion preserve unrelated in-flight work', () => {
  const startedOrigin = beginModuleDispatch(createProjectRouter(spec), 'D1');
  const startedIndependent = beginModuleDispatch(startedOrigin.state, 'D4');
  const pending = requestModuleChange(startedIndependent.state, changeRequest);
  assert.throws(() => finishModuleDispatch(pending, startedOrigin.job, {result: mockModuleRunner(startedOrigin.job)}), /调度已失效/);
  const independentDone = finishModuleDispatch(pending, startedIndependent.job, {result: mockModuleRunner(startedIndependent.job)});
  const rejected = resolveModuleChange(independentDone, 'CR1', false);
  assert.deepEqual(statuses(rejected), ['ready', 'waiting', 'waiting', 'completed']);
  const restarted = beginModuleDispatch(rejected, 'D1');
  assert.equal(restarted.job.attempt, 2);
  assert.throws(() => finishModuleDispatch(restarted.state, startedOrigin.job,
    {result: mockModuleRunner(startedOrigin.job)}), /调度已失效/);
});

test('a dispatch job cannot complete a different run of the same project', () => {
  const earlier = beginModuleDispatch(createProjectRouter(spec), 'D1');
  const current = beginModuleDispatch(createProjectRouter(spec), 'D1');
  assert.throws(() => finishModuleDispatch(current.state, earlier.job, {result: mockModuleRunner(earlier.job)}),
    /另一份项目运行记录/);
  assert.equal(moduleOf(current.state, 'D1').status, 'running');
});

test('contract consumers start independently and an approved provider change invalidates their branch', async () => {
  const input = structuredClone(spec);
  input.modules[1].dependencies = [];
  input.modules[1].contractDependencies = ['D1'];
  const initial = createProjectRouter(input);
  let state = await dispatchModule(initial, 'D2');
  state = await dispatchModule(state, 'D3');
  const pending = requestModuleChange(state, changeRequest);
  assert.deepEqual(statuses(pending), ['suspended', 'suspended', 'suspended', 'ready']);
  const rejected = resolveModuleChange(pending, 'CR1', false);
  assert.deepEqual(rejected.modules, state.modules);
  const approved = resolveModuleChange(pending, 'CR1', true);
  const {job} = beginModuleDispatch(approved, 'D2', {executor: 'agent'});
  assert.deepEqual(job.inputs, []);
  assert.deepEqual(job.contractInputs, [{moduleId: 'D1', revision: 2, contract: changeRequest.contract}]);
  assert.equal(moduleOf(approved, 'D1').attempts, 0);
  assert.equal(moduleOf(approved, 'D3').status, 'waiting');
});
