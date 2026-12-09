# 对照组 A：直接生成（旧版原样链路，无模板）

## 做法

完全照旧版工作台的链路跑，三步串行调用，提示词一字不改（`server.mjs:44-58`）：

1. `/api/requirements`：`requirementsPrompt` —— 产品想法 → 需求规格 JSON
2. `/api/design`：`designPrompt` —— 需求规格 → 设计规格 JSON
3. `/api/decompose`：`linkedTaskPrompt` —— 需求 + 设计 → 任务 JSON

模型：`deepseek-flash`（与工作台默认一致）。输入：`material.md` 里那段原话，逐字，无补充。

## 提示词原文（来自旧版源码）

### 第一步：需求规格

```
你是需求分析员。将用户的产品想法整理成中文需求规格，只返回 JSON 对象。
格式 {"project":"项目名称","goal":"目标与用户","scope":"范围和约束","requirements":[{"id":"R1","text":"需求描述","acceptance":"可验证的验收条件"}]}。
```

输入：`产品想法：` + 原话。

### 第二步：设计规格

```
你是软件设计师。根据用户提供的需求规格设计软件，只返回 JSON 对象。
格式 {"summary":"总体架构和数据流","components":[{"id":"D1","title":"模块名称","requirements":["R1"],"design":"实现方案和关键流程","contract":"接口、数据实体或约束"}]}。
```

输入：第一步输出的需求规格 JSON。

### 第三步：任务分解

```
你是软件工程工作流中的 PM Agent。按用户提供的需求规格和设计规格拆开发任务，只返回 JSON 对象。
格式 {"tasks":[{"id":"T1","title":"定义接口","role":"后端","requirements":["R1"],"designs":["D1"],"inputs":[],"output":"api_contract","acceptance":"覆盖指定接口与异常"}]}。
output 是唯一交付物名。inputs 只引用其他任务的 output，字符完全一致。无前置时用空数组。实现之间若有接口或数据交接，将上游实现的 output 填入下游 inputs。避免自依赖和循环。
测试任务和批次由编排器补齐，保持原需求和设计的编号。
```

## 记录

- 输出原文：`out-direct/requirements.json`、`out-direct/design.json`、`out-direct/plan.json`
- 调用记录：`out-direct/meta.json`
- 未做重试：三步都是首次输出即通过旧版校验，没有触发旧版的二次重试分支。
- 未做人工润色：除删除 Markdown 代码围栏外，文字原样保留。
