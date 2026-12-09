import test from 'node:test';
import assert from 'node:assert/strict';
import { createRouterStore, routerStorageKey } from '../router-store.mjs';
import { createProjectRouter, requestModuleChange, resolveModuleChange, dispatchModule } from '../project-router.mjs';

function sharedBrowser() {
  const values = new Map();
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
  let snapshot;
  let tail = Promise.resolve();
  const connect = async () => (operation, mode = 'readwrite') => {
    const result = tail.then(() => {
      const {value, next} = operation(structuredClone(snapshot));
      if (next !== undefined) {
        assert.equal(mode, 'readwrite');
        snapshot = structuredClone(next);
      }
      return value;
    });
    tail = result.catch(() => {});
    return result;
  };
  return {storage, tab: () => createRouterStore(storage, connect)};
}

function newRun(project) {
  return createProjectRouter({project, summary: '总体设计', confirmed: true, modules: [
    {id: 'D1', title: '唯一模块', design: '模块设计', contract: '接口 v1', dependencies: [], acceptance: ['AC-01 验收']},
  ]});
}

test('competing decisions write one result and return the latest version to the stale tab', async () => {
  const browser = sharedBrowser();
  const first = browser.tab();
  const pending = requestModuleChange(newRun('协调冲突测试'), {moduleId: 'D1', summary: '修改契约', contract: '接口 v2'});
  await first.open(pending);
  const second = browser.tab();
  const firstRun = (await first.read()).projects[0];
  const secondRun = (await second.read()).projects[0];
  const changeId = pending.changes[0].id;
  const [approve, reject] = await Promise.all([
    first.update(firstRun, state => resolveModuleChange(state, changeId, true)),
    second.update(secondRun, state => resolveModuleChange(state, changeId, false)),
  ]);

  assert.equal(approve.conflict, false);
  assert.equal(reject.conflict, true);
  assert.equal(reject.cache.projects[0].state.changes[0].status, 'approved');
  assert.equal(reject.cache.projects[0].version, 1);
  assert.equal((await first.read()).projects[0].state.modules[0].contract, '接口 v2');
});

test('concurrent imports and writes preserve independent runs and deduplicate the same spec', async () => {
  const browser = sharedBrowser();
  const first = browser.tab();
  const second = browser.tab();
  const [original, duplicate, different] = await Promise.all([
    first.open(newRun('项目 A')), second.open(newRun('项目 A')), second.open(newRun('项目 B')),
  ]);
  assert.equal(original.id, duplicate.id);
  assert.notEqual(original.id, different.id);
  const [runA, runB] = (await first.read()).projects;
  const [completeA, completeB] = await Promise.all([
    dispatchModule(runA.state, 'D1'), dispatchModule(runB.state, 'D1'),
  ]);
  const [updateA, updateB] = await Promise.all([
    first.update(runA, () => completeA), second.update(runB, () => completeB),
  ]);

  assert.equal(updateA.conflict, false);
  assert.equal(updateB.conflict, false);
  assert.deepEqual((await first.read()).projects.map(run => run.state.modules[0].status), ['completed', 'completed']);
});

test('legacy saved runs migrate once and keep their saved view preference', async () => {
  const browser = sharedBrowser();
  const state = newRun('已保存项目');
  browser.storage.setItem(routerStorageKey, JSON.stringify({active: '1', open: true,
    projects: [{id: '1', source: JSON.stringify(state.spec), state}]}));

  const tab = browser.tab();
  assert.equal(tab.legacyPreference.active, '1');
  assert.equal(tab.legacyPreference.open, true);
  const initial = await tab.ready;
  assert.equal(initial.projects[0].version, 0);
  const {cache, conflict} = await tab.update(initial.projects[0], state => state);
  assert.equal(conflict, false);
  assert.equal(cache.projects[0].version, 1);
  assert.equal((await browser.tab().ready).projects[0].version, 1);
});
