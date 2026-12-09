import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { importConfirmedSpec } from '../travel-spec.mjs';
import { createProjectRouter, dispatchModule, mockModuleRunner, requestModuleChange, resolveModuleChange } from '../project-router.mjs';

const input = new URL('../spec/cases/travel/spec.confirmed.json', import.meta.url);
const spec = await importConfirmedSpec(JSON.parse(await readFile(input, 'utf8')));
let state = createProjectRouter(spec);
const steps = [];
const deliveries = [];
const moduleById = id => state.modules.find(module => module.id === id);

async function run(id) {
  state = await dispatchModule(state, id, job => {
    deliveries.push(job);
    return mockModuleRunner(job);
  }, {executor: 'mock'});
  assert.equal(moduleById(id).status, 'completed');
}

async function checkWaiting(id) {
  let called = false;
  await assert.rejects(dispatchModule(state, id, () => { called = true; }), /当前状态无法调度/);
  assert.equal(called, false);
}

await checkWaiting('MOD-3');
await checkWaiting('MOD-4');
await run('MOD-2');
assert.equal(moduleById('MOD-1').attempts, 0);
assert.deepEqual(deliveries[0].inputs, []);
assert.deepEqual(deliveries[0].contractInputs.map(item => item.moduleId), ['MOD-1']);
assert.equal(deliveries[0].contractInputs[0].contract, moduleById('MOD-1').contract);
steps.push('① MOD-2 使用冻结的 Trip 契约先行开工；交付前 MOD-3 和 MOD-4 均不可派发。');
await run('MOD-1');
await run('MOD-3');
await run('MOD-4');
for (const delivery of deliveries.slice(2)) {
  assert.deepEqual(delivery.inputs.map(input => [input.moduleId, input.revision]), [['MOD-2', 1]]);
}
steps.push('② 展示和移动模块均收到 MOD-2 v1 的模拟交付。');

const note = '演示变更：Plan 增加可选字段 schemaVersion，缺省为 1。';
const contract = moduleById('MOD-2').contract + '\n' + note;
state = requestModuleChange(state, {moduleId: 'MOD-2', summary: note, contract});
assert.deepEqual(state.changes.at(-1).affectedModuleIds, ['MOD-2', 'MOD-3', 'MOD-4']);
await checkWaiting('MOD-2');
assert.equal(moduleById('MOD-1').status, 'completed');
steps.push('③ Plan 接口变更等待人工决策，MOD-2/3/4 挂起；MOD-1 的交付保留。');
state = resolveModuleChange(JSON.parse(JSON.stringify(state)), 'CR1', true, {actor: '模拟审批人', reason: '同意演练兼容字段变更。'});
await checkWaiting('MOD-3');
await checkWaiting('MOD-4');
await run('MOD-2');
await run('MOD-3');
await run('MOD-4');
for (const delivery of deliveries.slice(-2)) {
  assert.deepEqual(delivery.inputs.map(input => [input.moduleId, input.revision, input.contract]), [['MOD-2', 2, contract]]);
}
assert.ok(state.modules.every(module => module.status === 'completed'));
assert.equal(moduleById('MOD-1').attempts, 1);
steps.push('④ 批准后 MOD-2 重交 v2，MOD-3/4 按新接口恢复，两者均未复用旧交付。');
if (process.argv.includes('--json')) {
  console.log(JSON.stringify({mode: 'mock', steps, deliveries, state}, null, 2));
} else {
  console.log(steps.join('\n'));
  console.log(`通过。共派发 ${deliveries.length} 次模拟 Worker。使用 --json 查看运行记录。`);
}
