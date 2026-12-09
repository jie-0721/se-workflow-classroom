export const routerStorageKey = 'se-workflow.router.v1';
const statuses = new Set(['ready', 'waiting', 'running', 'completed', 'failed', 'suspended']);

function emptyCache() {
  return {projects: []};
}

function readCache(storage) {
  const raw = storage.getItem(routerStorageKey);
  if (raw === null) return emptyCache();
  const cache = JSON.parse(raw);
  const valid = Array.isArray(cache?.projects) && cache.projects.every(run =>
    typeof run?.id === 'string' && typeof run.source === 'string' &&
    (run.version === undefined || (Number.isSafeInteger(run.version) && run.version >= 0)) &&
    typeof run.state?.spec?.project === 'string' && Array.isArray(run.state.modules) &&
    run.state.modules.every(module => statuses.has(module?.status)) &&
    Array.isArray(run.state.changes) && Array.isArray(run.state.events));
  if (!valid || new Set(cache.projects.map(run => run.id)).size !== cache.projects.length) {
    throw new Error('本地协调记录格式无效。');
  }
  return {...cache, projects: cache.projects.map(run => ({version: 0, ...run}))};
}

export function createRouterStore(storage, locks) {
  let cache = emptyCache();
  let persistent = typeof locks?.request === 'function';
  let warning = persistent ? '' : '浏览器不支持跨标签页安全保存，本页操作仅保留在内存中。';
  try {
    cache = readCache(storage);
  } catch {
    persistent = false;
    warning = '无法读取本地协调记录。本页操作仅保留在内存中。';
  }

  async function transact(operation) {
    function apply() {
      const current = persistent ? readCache(storage) : cache;
      const {result, next} = operation(current);
      if (next && persistent) storage.setItem(routerStorageKey, JSON.stringify(next));
      cache = next ?? current;
      return {cache, ...result};
    }
    return persistent ? locks.request(routerStorageKey, apply) : apply();
  }

  return {
    initial: cache,
    warning,
    read: () => persistent ? readCache(storage) : cache,
    open(state, {fresh = false} = {}) {
      const source = JSON.stringify(state.spec);
      return transact(current => {
        const existing = current.projects.findLast(run => run.source === source);
        if (existing && !fresh) return {result: {id: existing.id, existing: true}};

        const ids = new Set(current.projects.map(run => run.id));
        let number = ids.size + 1;
        while (ids.has(String(number))) number++;
        const run = {id: String(number), source, state, version: 0};
        const sameName = current.projects.some(item => item.state.spec.project === state.spec.project);
        return {result: {id: run.id, sameName}, next: {...current, projects: [...current.projects, run]}};
      });
    },
    update(expected, change) {
      return transact(current => {
        const saved = current.projects.find(run => run.id === expected.id);
        if (!saved || saved.version !== expected.version || saved.state.runId !== expected.state.runId) {
          return {result: {conflict: true}};
        }

        const updated = {...saved, version: saved.version + 1, state: change(saved.state)};
        const projects = current.projects.map(run => run.id === updated.id ? updated : run);
        return {result: {conflict: false}, next: {...current, projects}};
      });
    },
  };
}
