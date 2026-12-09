import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {importConfirmedSpec} from '../travel-spec.mjs';
import {digestOf, validateSpec} from '../spec/tools/validate-spec.mjs';

async function readFixture(path) {
  const content = await readFile(new URL(path, import.meta.url), 'utf8');
  return JSON.parse(content);
}

const travel = await readFixture('../spec/cases/travel/spec.confirmed.json');
const flat = await readFixture('../examples/router-spec.json');

function variant(edit) {
  const spec = structuredClone(travel);
  edit(spec);
  spec.meta.digest = digestOf(spec);
  return spec;
}

test('official confirmed travel spec keeps the frozen digest, full contracts and explicit dependencies', async () => {
  assert.equal(validateSpec(travel).ok, true);
  const spec = await importConfirmedSpec(travel);
  assert.equal(spec.confirmed, true);
  assert.equal(spec.source.specId, 'SPEC-TRAVEL');
  assert.equal(spec.source.version, travel.meta.version);
  assert.equal(spec.source.digest, travel.meta.digest);
  assert.equal(spec.source.confirmedBy, travel.meta.confirmedBy);
  assert.deepEqual(spec.reference, {data: travel.data, boundaries: travel.boundaries, pages: travel.pages});
  assert.deepEqual(spec.modules.map(module => [module.id, module.dependencies, module.contractDependencies]), [
    ['MOD-1', [], undefined], ['MOD-2', [], ['MOD-1']], ['MOD-3', ['MOD-2'], undefined], ['MOD-4', ['MOD-2'], undefined],
  ]);
  for (const [index, module] of spec.modules.entries()) {
    const baseline = travel.modules[index];
    assert.deepEqual(module.trace.contract, baseline.contract);
    assert.equal(module.design, baseline.responsibility);
    for (const part of Object.values(baseline.contract).flat()) assert.ok(module.contract.includes(part));
  }
  assert.ok(spec.modules[1].contract.includes('E_DAYS_OUT_OF_RANGE'));
  assert.equal(travel.modules[1].contractDependencies, undefined);
});

test('cross-module trace combines requirement and acceptance references with stable AC and RULE IDs', async () => {
  const {modules} = await importConfirmedSpec(travel);
  const byId = new Map(modules.map(module => [module.id, module]));
  const scopeOf = id => byId.get(id).trace;
  assert.deepEqual(scopeOf('MOD-1').acceptance.map(item => item.id), ['AC-1']);
  assert.deepEqual(scopeOf('MOD-2').acceptance.map(item => item.id), ['AC-2', 'AC-3', 'AC-4', 'AC-5', 'AC-8']);
  assert.deepEqual(scopeOf('MOD-3').requirements.map(item => item.id), ['R4', 'R5']);
  assert.deepEqual(scopeOf('MOD-3').acceptance.map(item => item.id), ['AC-3', 'AC-5', 'AC-6', 'AC-8']);
  assert.deepEqual(scopeOf('MOD-4').acceptance.map(item => item.id), ['AC-6', 'AC-7']);
  assert.deepEqual(scopeOf('MOD-4').rules.map(item => item.id), ['RULE-2', 'RULE-3']);
  assert.deepEqual(scopeOf('MOD-4').open.map(item => item.id), ['OPEN-2']);
  assert.equal(scopeOf('MOD-4').open[0].chosen, travel.open[1].chosen);
  assert.deepEqual(scopeOf('MOD-3').acceptance[0], travel.acceptance[2]);
  const sharedCriterion = modules[2].acceptance.find(item => item.startsWith('AC-6 · '));
  assert.ok(modules[3].acceptance.includes(sharedCriterion));
  assert.ok(sharedCriterion.includes(travel.acceptance[5].evidence));
});

test('import declines review, stale, unresolved, blocked and tampered specifications', async () => {
  for (const status of ['draft', 'review', 'stale']) {
    const notConfirmed = variant(spec => { spec.meta.status = status; });
    await assert.rejects(importConfirmedSpec(notConfirmed), new RegExp(`状态为 ${status}`));
  }
  const pending = variant(spec => { spec.open[0].status = '待确认'; });
  await assert.rejects(importConfirmedSpec(pending), /OPEN-1 仍有待确认事项/);
  const blocked = variant(spec => { spec.acceptance[0].blockedBy = ['OPEN-1']; });
  await assert.rejects(importConfirmedSpec(blocked), /AC-1 仍有验收阻塞/);
  const altered = structuredClone(travel);
  altered.modules[0].contract.errors[0] = 'CHANGED_AFTER_CONFIRMATION';
  await assert.rejects(importConfirmedSpec(altered), /冻结摘要与当前规格内容不一致/);
  delete altered.meta.digest;
  await assert.rejects(importConfirmedSpec(altered), /缺少有效的冻结摘要/);
});

test('duplicate and dangling acceptance references fail validation before dispatch', async () => {
  const duplicate = variant(spec => { spec.acceptance[1].id = spec.acceptance[0].id; });
  await assert.rejects(importConfirmedSpec(duplicate), /acceptance 清单的编号无效或重复/);
  const missingCriterion = variant(spec => { spec.requirements[0].acceptance[0] = 'AC-45'; });
  await assert.rejects(importConfirmedSpec(missingCriterion), /R1 的验收引用缺失、重复或不存在/);
  const missingRule = variant(spec => { spec.acceptance[0].rules[0] = 'RULE-70'; });
  await assert.rejects(importConfirmedSpec(missingRule), /AC-1 的规则引用缺失、重复或不存在/);
});

test('the travel Trip contract edge applies only to the documented interfaces, and flat specs pass through', async () => {
  assert.equal(await importConfirmedSpec(flat), flat);
  const other = variant(spec => { spec.meta.specId = 'SPEC-OTHER'; });
  const modified = variant(spec => { spec.modules[1].contract.inputs[0] = 'trip: NewTrip'; });
  for (const source of [other, modified]) {
    const spec = await importConfirmedSpec(source);
    assert.equal(spec.modules[1].contractDependencies, undefined);
  }
});
