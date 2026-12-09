# 2 号交给 3 号 · 主 Router 与跨模块协调

## 在工作台演示

使用 Node.js 22 或更新版本。完整解压工程，双击根目录 `Start.cmd`，或在根目录执行 `npm start` 后打开 <http://127.0.0.1:8765/>。本次模拟全程可离线运行，无需配置 DeepSeek 密钥。

1. 打开「协调 Router」，载入课堂示例。查看 D1 活动管理和 D2 报名管理的设计、接口约定及 AC 验收编号。D2 依赖 D1，初始只能派发 D1。重复演示时点击「新建示例运行」，旧记录保留在项目选择框中。
2. 连续点击两次「运行一次模拟 Worker」，依次派发 D1、D2。D1 交付后，D2 收到名额契约、上游版本及交付内容。记下两者均完成时的状态。
3. 选择 D1 发起接口变更。填写原因“报名端需要统一名额字段”，将原契约中的 `quota.v1` 改为 `quota.v2`、`remaining` 改为 `remainingSeats`，保留其余约定。提交后检查受影响模块，刷新页面，继续处理同一条待决申请。
4. 批准变更。D1 需重交新版本，D2 等待。再次按 D1、D2 的顺序运行模拟 Worker。核对 D2 本次收到 `remainingSeats`，以及审批前后的两次交付记录。若改选拒绝，原契约与变更前的完成状态继续有效。

演示步骤 3 可直接将以下完整文本粘贴到「修改后的接口约定」。

```text
quota.v2：readQuota(activityId) 返回 { remainingSeats: 非负整数 }。reserveSeat(activityId, studentId) 原子占用名额，返回 reserved、duplicate 或 full。
```

同一浏览器中打开两个标签页时，Router 会在同一个 IndexedDB 写事务中核对版本并保存决定。若两个页面同时决定同一项变更，先保存的一方生效，另一方会显示冲突并载入最新状态。切换工作区只保存页面偏好。浏览器无法使用持久存储时，请留意页面提示，当前页的临时进度会在刷新后丢失。

## 一条命令复验

在工程根目录运行以下命令。它会主动尝试提前派发 D2，检查 Worker 的调用次数，再验证批准后 D2 实际收到的新契约与文件。断言失败时命令以非零状态退出。

```sh
node scripts/demo-router.mjs
```

查看逐次派发输入、审批与最终状态可运行 `node scripts/demo-router.mjs --json`。运行 `npm test` 可同时检查原有编排功能及 Router 回归用例。模拟 Worker 的文件与通过记录只用于观察调度，案例应用的实际编码和自检由 3 号接入后执行。

本次[实测记录](router-demo-run.json)包含 4 次模拟派发和 11 个事件。事件 4 中 D2 消费 D1 v1，事件 6 和 7 对应 CR1 的申请与批准，事件 10 中 D2 消费 D1 v2。最终 D1 和 D2 均为 `completed`，各执行两次。

## 1 号规格的导入约定

`examples/router-spec.json` 是本次交接的示范输入，按仓库中的“校园活动报名”案例编写。`confirmed: true` 表示本次模拟选定的基线。正式交接时由 1 号核对规格，以实际确认稿替换示例。顶层包含项目名 `project`、总体设计 `summary`、确认标记 `confirmed` 和模块数组 `modules`。

| 模块字段 | 3 号如何使用 |
| --- | --- |
| `id`、`title` | 用稳定编号定位模块主 DEV，例如 D1 活动管理、D2 报名管理。 |
| `design`、`contract` | 描述该模块的数据、规则、边界、页面行为及对外接口。 |
| `dependencies` | 列出直接上游模块编号，例如 D2 填 `["D1"]`。 |
| `acceptance` | 每条以编号和正文开头，例如 `AC-02 两人同时申请最后一个名额时最多一人成功`，也支持编辑器的 `R1 · 验收条件`。同一模块内每个编号只出现一次。多个模块共同承担同一条件时，使用相同编号和正文。在回执中沿用原文。 |

工作台已有生成的设计稿时，可在「规格与编排」的「设计规格」点击「转入 Router 确认」。编辑器会带入模块设计、接口及关联需求的验收条件。补齐 `dependencies`，勾选确认后建立项目。已有 1 号确认稿时，直接用「导入已确认规格 JSON」选择文件。

## 接入真实模块主 DEV

`project-router.mjs` 的 `dispatchModule(state, moduleId, runner)` 是派发入口。省略 `runner` 时使用模拟 Worker。3 号可以先在本地 Node 调用方复用演示脚本，将它传入的 `simulate` 换成下面的适配器。`moduleDevs` 由 3 号按模块编号注册，`execute` 对应自己的模块执行入口。

```js
async function runModuleDev({project, module, inputs}) {
  const dev = moduleDevs.get(module.id);
  if (!dev) throw new Error(`缺少 ${module.id} 的模块主 DEV`);
  return dev.execute({project, module, inputs});
}

state = await dispatchModule(state, 'D1', runModuleDev);
```

正式接入时，用确认规格调用 `createProjectRouter(spec)` 新建一次运行，从 D1 开始派发真实执行器，再派发 D2。接入真实执行器时去掉演示脚本的 `{executor: 'mock'}` 参数。Router 会在调用 D2 前核对 D1 交付的来源。

调试阶段需要先用 D1 的模拟结果联通真实 D2 时，可显式传入第四个参数 `{allowMockInputs: true}`。该次 D2 交付标记为 `mixed`；后续模块若要在调试中继续使用它，也须显式允许。默认真实执行要求上游交付带有真实来源，包含旧版无来源记录的项目可用原规格从头运行。

`module` 给出当前模块的设计和验收条件。`inputs` 列出直接上游的 `moduleId`、`revision`、`contract` 和 `evidence`。例如 D1 首次执行时没有上游，D2 得到 D1 的名额接口和实际交付物。模块主 DEV 在内部拆分 Worker、串行编码或自检，将交付文件和每条验收结果汇总为一次返回值。

| 返回字段 | 内容 |
| --- | --- |
| `summary` | 本次交付摘要。 |
| `files` | `[{path, content}]`，传递文件相对路径和本次交付的正文。 |
| `acceptance` | 每个规格条目对应 `{criterion, result, evidence}`，保留 `criterion` 原文，`result` 使用 `passed` 或 `failed`，`evidence` 记录命令、退出码或实际观察。 |

每次派发和审批都会返回新状态，调用方需保存返回值。演示脚本展示了如何以同一入口注入 Worker、记录每次实际收到的上下文，并在批准后只消费上游新版本。

若要并行运行多个模块，请用 `beginModuleDispatch(currentState, id, {executor: "agent"})` 取得 `{state, job}`，立即保存开始状态。异步任务返回后，将 `finishModuleDispatch(currentState, job, {result})` 应用在**最新**项目状态上。执行抛错时传 `{error}`。这样，等待期间发生的其他交付或人工变更仍会保留，旧版本回执会被拦截。
