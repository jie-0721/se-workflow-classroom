# 对照评分：机械计数（脚本生成）

生成方式：`node spec/tools/score-experiment.mjs`。只统计可数项，不做主观判断。

| 指标 | 直接生成 | 模板约束生成 |
| --- | --- | --- |
| 需求条数 | 4 | 6 |
| 验收条件条数 | 4 | 8 |
| 验收含可观察落点 | 4 | 8 |
| 验收带编号（AC/TC） | 0 | 8 |
| 验收写明证据形式 | 0 | 8 |
| 数据实体字段数 | 0 | 10 |
| 规则条目数 | 0 | 6 |
| 规则含反例 | 0 | 6 |
| 页面行为条目数 | 0 | 9 |
| 异常/边界条目数 | 0 | 5 |
| 模块契约三件套齐全 | 0 | 4 |
| 待人工确认项（草稿态） | 0 | 4 |
| 已声明被待确认项阻塞的验收（草稿态） | 0 | 5 |
| 有版本/确认人/摘要 | 0 | 1 |
| 旧版校验通过（经转换后） | 1 | 1 |

## 旧版校验逐步结果

直接生成：
- PASS validateRequirements
- PASS validateDesign
- PASS addTestTasks + schedule + validateTaskLinks

模板约束生成（经 to-legacy.mjs 转换后）：
- PASS validateRequirements
- PASS validateDesign
