# spec/｜一号交付物：旧版实测与设计规格

本目录是一号任务（**旧版实测与设计规格**）的全部产物。任务是：跑旧版并记录断点，形成可导入的规格模板与案例，
用同一份讨论材料做一次「直接生成」与「模板约束生成」的对照，并把结果交接给二号。

## 先看哪三份

1. [`REPORT-一号任务.md`](REPORT-一号任务.md) —— 总报告（结论、断点、模板、实验、交接，一份读完）。
2. [`HANDOFF-给2号.md`](HANDOFF-给2号.md) —— 二号接手用的导入说明与自检清单。
3. [`cases/travel/spec.confirmed.json`](cases/travel/spec.confirmed.json) —— 已确认的规格本体（v1.0）。

老师版汇总：`一号任务-旧版实测与设计规格.docx`（与本目录同一份内容，便于直接提交）。

## 目录结构

| 路径 | 内容 |
| --- | --- |
| `REPORT-一号任务.md` | 总报告 |
| `HANDOFF-给2号.md` | 交接包：模块划分、接口约定、编号化验收、接棒验收清单 |
| `template/spec-template.json` | 可导入规格模板（机器版，10 个顶层字段） |
| `template/spec-template.md` | 模板填写说明与「为什么需要这个字段」 |
| `cases/travel/spec.json` | 旅行行程案例：模板约束生成的草稿（v0.9，4 条待确认） |
| `cases/travel/decisions.json` | 人工裁定记录（确认动作的输入） |
| `cases/travel/spec.confirmed.json` | 已确认规格（v1.0，摘要 sha256:479b24…） |
| `cases/travel/legacy-input.json` | 旧版兼容视图（`requirements` + `design`），二号可直接用 |
| `cases/travel/spec.brief.md` | ≤4000 字正文，供工作台输入框使用 |
| `experiments/material.md` | 两次生成共用的讨论材料（原话，逐字） |
| `experiments/prompt-direct.md` | 对照组 A 的提示词（旧版原文） |
| `experiments/prompt-template.md` | 对照组 B 的提示词（模板 + 硬约束 + 3 条参考条目） |
| `experiments/out-direct/` | A 组生成原文（需求/设计/任务/meta） |
| `experiments/out-template/meta.json` | B 组生成记录（指向规格本体） |
| `experiments/scorecard.md` | 逐条评分：三类错误、材料六条、成本、局限 |
| `experiments/diff.md` | 三组差异：初稿→确认版、A→B、旧案例→本规格 |
| `experiments/evidence/` | 实测原始证据：`probe-legacy.md`（断点清单）、`http-probe.json`（服务响应）、`score-mechanical.md`（机械计数） |
| `tools/` | 可复跑脚本：`validate-spec`（校验）、`apply-decision`（确认）、`to-legacy`（转换）、`diff-spec`（对比）、`probe-legacy`（断点实测）、`http-probe`（服务实测）、`score-experiment`（评分）、`md2docx.py`（生成本 docx） |

## 复跑（在 repo 根目录）

```bash
node spec/tools/probe-legacy.mjs          # 旧版断点实测
node spec/tools/http-probe.mjs            # 需先 node server.mjs
node spec/tools/validate-spec.mjs spec/cases/travel/spec.json
node spec/tools/apply-decision.mjs spec/cases/travel/spec.json spec/cases/travel/decisions.json spec/cases/travel/spec.confirmed.json
node spec/tools/to-legacy.mjs spec/cases/travel/spec.confirmed.json spec/cases/travel
node spec/tools/diff-spec.mjs spec/cases/travel/spec.json spec/cases/travel/spec.confirmed.json
node spec/tools/score-experiment.mjs
```

## 一号不碰的东西

任务拆分与批次排程（三号）、实现与独立测试（四号之后）、评审台账（五号）、部署与总验收（六号）。
本目录不含这些内容，也不替它们做决定；规格里 4 条 `open` 是留给成员2 的，不是留给模型的。
