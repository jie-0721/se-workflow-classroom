# 2 号交给 3 号 · 主 Router 与跨模块协调

## 确认交接基线

从 1 号的 [交接说明](../spec/HANDOFF-给2号.md) 和 [多人旅行行程分配 v1.0](../spec/cases/travel/spec.confirmed.json) 起步。Router 直接导入完整确认稿，保留项目名、规格编号 `SPEC-TRAVEL`、版本和原始规格摘要。旧版工作台需要的转换文件仍在 `spec/cases/travel/`。

在工程根目录校验确认稿。

```sh
node spec/tools/validate-spec.mjs spec/cases/travel/spec.confirmed.json
```

本轮实测 288 项通过、0 项失败，规格状态为 `confirmed`，摘要为 `sha256:479b249e83d1ee0254a363ba5cf7fcf2`。1 号交接文字记载的是 276 项。本轮以当前校验器输出为准。

## 在工作台演示

使用 Node.js 22 或更新版本。完整解压工程，双击根目录 `Start.cmd`，或执行 `npm start` 后打开本地工作台。Router 模拟全程可离线运行，无需 DeepSeek 密钥。[本地工作台](http://127.0.0.1:8765/)

1. 打开「协调 Router」，课堂示例保持默认「旅行规划 v1.0」，点击「载入课堂示例」。也可点击「导入已确认规格 JSON」，选择 `spec/cases/travel/spec.confirmed.json`。展开「确认规格基线」可核对版本和摘要。重复演示时点击「新建所选示例运行」，从「已保存的项目」可切回旧记录。
2. 在「选择派发模块」里先选 MOD-2，再点「运行一次模拟 Worker」。初始只有 MOD-1、MOD-2 可派发，MOD-2 可在 MOD-1 还没有交付时使用冻结的 Trip 契约。展开 MOD-2 的模拟交付查看「冻结接口」。MOD-2 交付后，MOD-3 和 MOD-4 才可派发。依次运行 MOD-1、MOD-3、MOD-4，核对 MOD-3 和 MOD-4 收到的 MOD-2 v1 交付。
3. 在「人工变更决策」选择 MOD-2，原因填写「演示 Plan 的兼容字段变更」。复制原接口约定全文，并追加下面一行到「修改后的接口约定」。提交后，MOD-2、MOD-3、MOD-4 挂起，MOD-1 已有交付仍可用。刷新后继续处理同一条申请。
4. 点击「批准」。MOD-2 的 v2 可派发，MOD-3、MOD-4 等待，原 v1 交付打开「已失效交付」可回查。按 MOD-2、MOD-3、MOD-4 的顺序各重跑一次，核对后两者消费的 MOD-2 v2 契约含 `schemaVersion`。MOD-1 保留 v1。要演示拒绝，可新建运行并重走到申请步骤，点击「拒绝」后原契约及变更前状态恢复。

```text
演示变更：Plan 增加可选字段 schemaVersion，缺省为 1。
```

这次变更只用于观察 Router 的审批和重排程。工作台上方仍显示 1 号 v1.0 基线，运行内改动由 CR1 单独留痕。原有「校园活动报名」示例可在同一选择框中切换，仍可用于演示 D1／D2 的名额契约。

两个标签页同时决定同一项变更时，Router 在 IndexedDB 写事务内核对版本并提交。先保存的一方生效，另一方会显示冲突并载入最新状态。单纯切换工作区只保存页面偏好。浏览器无法使用持久存储时，页面会提示进度只保留在当前页内存，刷新会丢失本次进度。

## 模块依赖与验收

| 模块 | 交接职责 | 派发前置 |
| --- | --- | --- |
| MOD-1 录入与校验 | 将表单转成 Trip 或返回行级错误。 | 无 |
| MOD-2 分配引擎 | 用纯函数 `allocate(trip)` 计算 Plan。使用 1 号确认的 Trip 契约和替身数据独立开工。 | 无实现前置 |
| MOD-3 行程展示 | 消费 Plan，渲染按天卡片、超限说明和未排入区域。 | MOD-2 交付 |
| MOD-4 移动与撤销 | 消费 Plan，处理跨日移动、超时提示与一步撤销。 | MOD-2 交付 |

MOD-2 的 Trip 数据契约由 `contractInputs` 传入，MOD-1 无需先返回代码文件。MOD-3、MOD-4 则通过 `inputs` 收到 MOD-2 的当前版本、接口约定和已验收交付文件。MOD-3 和 MOD-4 在同一 Plan 契约下可并行。

| 验收 | 输入及预期 |
| --- | --- |
| AC-1 | 天数填 1.5，输入框报错，生成按钮禁用，停留在录入页。 |
| AC-2 | 两天输入公园 6 小时、博物馆 2 小时，按天合计为 8／0，未排入列表为空。 |
| AC-3 | 两天输入 A、B、C 各 4 小时，按天合计为 8／4，未排入列表为空，无超限标签。 |
| AC-4 | 两天依次输入博物馆 2 小时、博物馆 5 小时、公园 6 小时。第 1 天保留博物馆 2 小时和公园 6 小时，第 2 天和未排入列表为空，提示合并 1 条。 |
| AC-5 | 一天输入大峡谷 9 小时，当天为空。大峡谷进入未排入列表，原因显示「单日超过 8 小时上限」。 |
| AC-6 | 两天从 8／2 小时开始，把第 2 天的 2 小时景点移到第 1 天并确认。结果为 10／0，提示超出 2 小时，撤销按钮可见。 |
| AC-7 | 接 AC-6 点撤销，恢复 8／2，超限标签和撤销按钮消失。 |
| AC-8 | 全部景点排入时，未排入区域只显示「全部景点已排入」。 |

已裁定 OPEN-1 保留首次时长并显示合并数，约束 AC-4。OPEN-2 允许手动移动超时并提示超出量，约束 AC-6、AC-7。OPEN-3 要求天数为 1 至 14 的整数，时长采用 0.5 小时步长，AC-1 验收其中的天数规则。OPEN-4 按录入顺序依次放入第一个放得下的日期，所有日期都放不下才进入未排入列表，约束 AC-2、AC-3。完整裁定见 [1 号决策记录](../spec/cases/travel/decisions.json)。

模块验收保留 AC-1 至 AC-8 的固定编号及规格中的 Given／When／Then。AC-3 同时引用 R2、R4，R4 的验收列表省略了 AC-3。Router 适配层合并两处显式关联，交付仍以 1 号冻结稿为原始记录。旧版 TC 编号随测试编排产生，跨版本追溯使用 AC 编号。

## 命令行复验

```sh
node scripts/demo-router.mjs
node scripts/demo-router.mjs --json
```

脚本先检查过早派发 MOD-3、MOD-4 时 Worker 未被调用，再执行 MOD-2 → MOD-1 → MOD-3 → MOD-4。模拟批准 CR1 后，依次重跑 MOD-2 → MOD-3 → MOD-4。实测共派发 7 次，MOD-1 留在 v1 且执行 1 次，其余模块在 v2 完成且各执行 2 次。脚本有断言，失败时以非零状态退出。完整派发上下文、审批与最终状态见 [模拟运行记录](router-demo-run.json)。

`npm test` 运行原工作台与 Router 的回归用例。当次模拟交付文件和验收通过标记用于验证调度、交接和版本流转。旅行网页的实现、业务自检和独立验收需要真实模块交付。

## 接入真实模块主 DEV

`travel-spec.mjs` 的异步函数 `importConfirmedSpec(rawSpec)` 校验并转换完整确认稿。等待转换完成后，将规格传给 `createProjectRouter(spec)` 新建运行。已有旧版工作台生成的设计稿，可在「规格与编排」的设计规格页点击「转入 Router 确认」，补齐模块直接依赖及验收编号后确认。扁平的旧版示例仍可直接导入；其项目名、总体设计、确认标记和模块数组分别为 `project`、`summary`、`confirmed`、`modules`。

`project-router.mjs` 的 `dispatchModule(state, moduleId, runner)` 是派发入口。省略 `runner` 时使用模拟 Worker。3 号可先在本地 Node 调用方复用演示脚本，用真实模块执行入口替换 `mockModuleRunner`，并去掉演示脚本里的 `{executor: 'mock'}`。

```js
async function runModuleDev({project, module, inputs, contractInputs, source, reference}) {
  const dev = moduleDevs.get(module.id);
  if (!dev) throw new Error(`缺少 ${module.id} 的模块主 DEV`);
  return dev.execute({project, module, inputs, contractInputs, source, reference});
}

const spec = await importConfirmedSpec(rawSpec);
let state = createProjectRouter(spec);
state = await dispatchModule(state, 'MOD-2', runModuleDev);
```

`module.contract` 是当前运行中的接口文本，`module.trace` 保留基线的结构化契约、需求、规则及验收追溯。`source` 指向原始确认规格基线，`reference` 随任务传入共享数据、边界和页面规格。`inputs` 含直接上游的 `moduleId`、`revision`、`contract` 和 `evidence`，`contractInputs` 只含冻结契约快照。正式执行的直接上游交付须有真实来源。调试要接模拟或混合交付时，添加第四个参数 `{allowMockInputs: true}`，结果会标为 `mixed`，后续调试模块也须显式允许混合输入。

| 返回字段 | 内容 |
| --- | --- |
| `summary` | 本次交付摘要。 |
| `files` | `[{path, content}]`，每项保存交付文件相对路径和正文。 |
| `acceptance` | 为每条本模块验收返回 `{criterion, result, evidence}`。保留 `criterion` 原文，`result` 使用 `passed` 或 `failed`，`evidence` 记录实际观察或命令及退出码。 |

每次派发或审批都会返回新状态，调用方需保存。并行执行可调用 `beginModuleDispatch(currentState, id, {executor: "agent"})`，先保存返回的 `state`，异步完成后将 `finishModuleDispatch(currentState, job, {result})` 应用于最新状态。发生异常时传 `{error}`。Router 会拦截过期回执，等待期间已落盘的其他交付和人工决定仍可追溯。
