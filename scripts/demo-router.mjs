import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import {
  createProjectRouter, dispatchModule, mockModuleRunner, requestModuleChange, resolveModuleChange,
} from '../project-router.mjs';

const spec = JSON.parse(await readFile(new URL('../examples/router-spec.json', import.meta.url), 'utf8'));
let state = createProjectRouter(spec);
const steps = [];
const deliveries = [];

async function simulate(input) {
  deliveries.push(structuredClone(input));
  return mockModuleRunner(input);
}

async function expectBlocked(moduleId, label) {
  const before = deliveries.length;
  await assert.rejects(async () => { await dispatchModule(state, moduleId, simulate, {executor: 'mock'}); });
  assert.equal(deliveries.length, before, '等待中的模块不可调用主 DEV');
  steps.push(label);
}

await expectBlocked('D2', '① 报名模块等待名额接口。提前派发未触发 Worker。');
state = await dispatchModule(state, 'D1', simulate, {executor: 'mock'});
state = await dispatchModule(state, 'D2', simulate, {executor: 'mock'});
assert.equal(deliveries[1].inputs[0].moduleId, 'D1');
assert.equal(deliveries[1].inputs[0].contract, spec.modules[0].contract);
steps.push('② 活动管理交付 v1，报名管理收到 v1 接口及交付内容。');

const nextContract = spec.modules[0].contract.replace('quota.v1', 'quota.v2').replace('remaining:', 'remainingSeats:');
state = requestModuleChange(state, {moduleId: 'D1', summary: '将名额查询字段 remaining 改为 remainingSeats。', contract: nextContract});
const change = state.changes.at(-1);
await expectBlocked('D1', '③ 名额变更等待人工决定，受影响模块暂停。');
const decisionState = JSON.parse(JSON.stringify(state));
state = resolveModuleChange(decisionState, change.id, true, {actor: '课堂演示审批人', reason: '同意两个模块统一使用新字段。'});
await expectBlocked('D2', '④ 批准后，报名管理继续等待活动管理重交 v2。');
state = await dispatchModule(state, 'D1', simulate, {executor: 'mock'});
state = await dispatchModule(state, 'D2', simulate, {executor: 'mock'});
assert.ok(state.modules.every(module => module.status === 'completed'));
assert.equal(state.changes.at(-1).status, 'approved');
const upstream = deliveries.at(-1).inputs;
assert.equal(upstream.length, 1);
assert.equal(upstream[0].contract, nextContract);
assert.ok(upstream[0].revision > deliveries[1].inputs[0].revision);
assert.ok(upstream[0].evidence.files.length > 0);
steps.push('⑤ 活动管理重交后报名管理恢复，收到 v2 契约与新交付物。');

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({mode: 'mock', steps, deliveries, state}, null, 2));
} else {
  console.log(steps.join('\n'));
  console.log(`通过。共派发 ${deliveries.length} 次模拟 Worker。使用 --json 查看每次输入和审批记录。`);
}
