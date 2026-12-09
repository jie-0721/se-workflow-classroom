# 旧版实测：断点清单

生成方式：`node spec/tools/probe-legacy.mjs`（调用旧版源码，不改旧版文件）。
被测版本：repo 分支 `feature/discussion-distill`，提交 `458df46`。

## 汇总

| 严重度 | 条数 |
| --- | --- |
| 高 | 6 |
| 中 | 2 |
| 低 | 1 |

| 编号 | 断点 | 严重度 | 实测观察 |
| --- | --- | --- | --- |
| F1 | 工作台的规格输入有 4000 字硬上限 | 高 | 完整规格 spec.json 序列化后 11226 字；工作台正文 spec.brief.md 3753 字（靠压缩才进得去上限；不压缩时 to-legacy.mjs 会先丢「页面行为」段落，丢段会记在转换报告里）。 |
| F2 | 没有密钥时在线生成整条链路不可用，只能离线回放 | 中 | 实测响应：200 静态页面 HTML；200 {"model":"deepseek-flash","configured":false}；503 {"error":"请点击右上角「DeepSeek 密钥」并填写密钥。"}；400 {"err |
| F3 | 需求/规则对象没有依据字段：带依据与不带依据的条目通过同一道校验 | 高 | 两条都通过校验（validateRequirements 只查 id/text/acceptance，见 pipeline.mjs:27-33） |
| F4 | 验收条件只校验「非空字符串」，不可执行也算通过 | 高 | 通过（pipeline.mjs:31 只做 text(req.acceptance) 判断） |
| F5 | 接口约定字段有 600 字上限，超 1 个字整块被拒 | 中 | 600 字 → 通过；601 字 → 被拒：D1 缺少模块名称、实现设计或接口与数据约定（pipeline.mjs:42 的 text(part.contract, 600)） |
| F6 | TC 编号按测试任务的数组顺序生成，任务顺序一变编号就换人 | 高 | 顺序 A：TC1→T9、TC2→T10；顺序 B：TC1→T10、TC2→T9（pipeline.mjs:69-72 用 index 拼 TC 编号） |
| F7 | 设计条目没有版本/确认人/确认时间/摘要字段 | 高 | design 字段：summary/components；component 字段：id/title/requirements/design/contract（无 version / confirmedBy / confirmedAt /  |
| F8 | node --test 在受限沙箱下因 spawn EPERM 无法启动子进程 | 低 | node --test：所有测试文件报 Error: spawn EPERM；加 --test-isolation=none：54 项通过、0 失败。 |
| F9 | 「同名保留首次还是末次」这类歧义不影响任何校验结果 | 高 | 两种措辞都通过（校验只看编号、覆盖与依赖，不看业务语义，见 pipeline.mjs:50-65） |

## 逐条证据

### F1　工作台的规格输入有 4000 字硬上限

- 严重度：高
- 实测方式：读 server.mjs:292-294 的 needsText 分支，并用本案例两份产物比字数
- 观察结果：完整规格 spec.json 序列化后 11226 字；工作台正文 spec.brief.md 3753 字（靠压缩才进得去上限；不压缩时 to-legacy.mjs 会先丢「页面行为」段落，丢段会记在转换报告里）。
- 影响：规格写得越具体越进不去工作台；一号必须先做正文压缩，且压缩会丢东西。
- 一号的应对：模板给两层产物：完整 spec.json 给人看与确认，spec.brief.md 给工作台；压缩由 to-legacy.mjs 生成，不手抄。

### F2　没有密钥时在线生成整条链路不可用，只能离线回放

- 严重度：中
- 实测方式：对本地旧版服务发 POST /api/decompose（见 http-probe.json 原始响应）
- 观察结果：实测响应：200 静态页面 HTML；200 {"model":"deepseek-flash","configured":false}；503 {"error":"请点击右上角「DeepSeek 密钥」并填写密钥。"}；400 {"error":"请输入 15 至 4000 字的产品想法或设计规格"}；400 {"error":"请输入 15 至 4000 字的产品想法或设计规格"}
- 影响：两次对照实验无法在工作台里真跑，只能由模型生成后存档、再用导入功能回放。
- 一号的应对：实验记录必须写清「由谁调用、模型、时间、提示词原文」，并给可回放的 JSON。

### F3　需求/规则对象没有依据字段：带依据与不带依据的条目通过同一道校验

- 严重度：高
- 实测方式：给两条内容相同、一条带 source 一条不带 source 的需求调用 validateRequirements
- 观察结果：两条都通过校验（validateRequirements 只查 id/text/acceptance，见 pipeline.mjs:27-33）
- 影响：「这条规则是谁定的、有无出处」在旧版数据结构里不存在，下游无法追溯，老师现场追问时答不出。
- 一号的应对：模板 sources 四类依据（原话/决定/技术事实/假设），规则与验收无 source 直接判不通过。

### F4　验收条件只校验「非空字符串」，不可执行也算通过

- 严重度：高
- 实测方式：把验收写成「完成行程功能」后调用 validateRequirements
- 观察结果：通过（pipeline.mjs:31 只做 text(req.acceptance) 判断）
- 影响：三号拆分、四号测试时会拿到没有期望值的验收，无法判定通过与否；这也是老师报告说的「验收条件不可执行」。
- 一号的应对：模板 AC 强制 given/when/then + evidence，then 必须含数值或可观察文案，否则校验不通过。

### F5　接口约定字段有 600 字上限，超 1 个字整块被拒

- 严重度：中
- 实测方式：分别用 600 字与 601 字的 contract 调用 validateDesign
- 观察结果：600 字 → 通过；601 字 → 被拒：D1 缺少模块名称、实现设计或接口与数据约定（pipeline.mjs:42 的 text(part.contract, 600)）
- 影响：二号要读的接口约定（入参/出参/异常）在单个字段里只有 600 字，复杂模块必须压缩或拆细。
- 一号的应对：模板把 contract 拆成 inputs/outputs/errors 三个数组，机器版不受限，旧版视图再压缩并报告截断。

### F6　TC 编号按测试任务的数组顺序生成，任务顺序一变编号就换人

- 严重度：高
- 实测方式：对同一批测试任务用两种顺序各调用一次 assignTestCases，比较 TC 到任务的映射
- 观察结果：顺序 A：TC1→T9、TC2→T10；顺序 B：TC1→T10、TC2→T9（pipeline.mjs:69-72 用 index 拼 TC 编号）
- 影响：老师报告中说的「TC2 期望值」会随着并行上限或任务插入而指向另一条用例，评审无法按编号对齐。
- 一号的应对：模板给验收条件独立编号 AC-xx，测试方案引用 AC 而不是 TC 位置；TC 只作为本次排程的运行编号。

### F7　设计条目没有版本/确认人/确认时间/摘要字段

- 严重度：高
- 实测方式：读取 to-legacy.mjs 生成的旧版视图，列出字段名
- 观察结果：design 字段：summary/components；component 字段：id/title/requirements/design/contract（无 version / confirmedBy / confirmedAt / digest）
- 影响：改稿后下游无法判断读的是哪一版；老师报告点名的「设计版本、确认人、确认时间与摘要」在旧版无处安放。
- 一号的应对：模板 meta 承载 version/confirmedBy/confirmedAt/digest，旧版视图把这些写进 design.summary 首行，便于人工与机器同时读。

### F8　node --test 在受限沙箱下因 spawn EPERM 无法启动子进程

- 严重度：低
- 实测方式：在 repo 根目录执行 node --test 与 node --test --test-isolation=none
- 观察结果：node --test：所有测试文件报 Error: spawn EPERM；加 --test-isolation=none：54 项通过、0 失败。
- 影响：环境限制，不是产品缺陷；但记录它，避免下次把「跑不起来」误判为「代码坏了」。
- 一号的应对：实测记录里固定写清命令、Node 版本与替代命令。

### F9　「同名保留首次还是末次」这类歧义不影响任何校验结果

- 严重度：高
- 实测方式：对同一份需求与设计，只改规则措辞（保留首次／保留末次）各跑一次 validateTaskLinks
- 观察结果：两种措辞都通过（校验只看编号、覆盖与依赖，不看业务语义，见 pipeline.mjs:50-65）
- 影响：机械校验全绿不等于业务规则已定；这正是需要「待人工确认项」单独承载的原因。
- 一号的应对：模板 open 项带 owner 与 neededBy，并让验收条件用 blockedBy 声明被哪条待确认项阻塞。

