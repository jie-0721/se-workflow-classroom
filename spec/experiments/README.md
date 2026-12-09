# 对照实验：同一份材料，两种生成方式

## 要回答的问题

老师报告第六节给了方法：「先保存未加约束的初稿作为基线，再用相同案例加入设计模板和少量带出处的参考条目，
由同一评分表逐条检查无依据业务规则、遗漏异常、验收条件不可执行三类错误，同时记录生成轮数和人工复核时间。」

本目录就是按这句话做的一次实验，回答一个问题：

> 把「设计规格模板」加进提示词，究竟减少了哪一类错误？代价是什么？

## 设计

| 项 | 对照组 A（直接生成） | 对照组 B（模板约束生成） |
| --- | --- | --- |
| 输入 | `material.md` 原话 | `material.md` 原话（逐字相同） |
| 提示词 | 旧版三步提示词原文（`prompt-direct.md`） | 旧版提示词 + 规格模板字段与硬约束 + 3 条带出处的参考条目（`prompt-template.md`） |
| 模型 | `deepseek-flash` | `deepseek-flash` |
| 输出 | `out-direct/`（需求/设计/任务三份） | `../cases/travel/spec.json`（v0.9，草稿态）+ `spec.confirmed.json`（v1.0，人工裁定后） |
| 旧版能不能直接吃 | 能（结构就是旧版 schema） | 不能，要经 `to-legacy.mjs` 转换 |

唯一变量是「提示词里有没有模板」，材料、模型、任务描述都相同。

## 产物与复跑

```bash
# 1. 旧版实测（断点清单）
node spec/tools/probe-legacy.mjs

# 2. 机械计数评分（14 项，脚本算）
node spec/tools/score-experiment.mjs

# 3. 确认动作：待确认项 → 人决定，产出已确认规格
node spec/tools/apply-decision.mjs spec/cases/travel/spec.json spec/cases/travel/decisions.json spec/cases/travel/spec.confirmed.json

# 4. 导入转换：完整规格 → 旧版 requirements+design，以及 ≤4000 字正文
node spec/tools/to-legacy.mjs spec/cases/travel/spec.confirmed.json spec/cases/travel

# 5. 版本留痕：草稿与确认版逐字段差异
node spec/tools/diff-spec.mjs spec/cases/travel/spec.json spec/cases/travel/spec.confirmed.json
```

评分结论见 `scorecard.md`，版本差异见 `diff.md`，旧版断点见 `evidence/probe-legacy.md`。

## 反过来说的话

这套实验对模板本身也是压力测试，暴露了三条模板的代价，已记在 `scorecard.md` 的「局限」里：

1. 模板输出旧版吃不下，多一道转换；
2. 正文有 4000 字上限，复杂规格必须压缩，压缩会丢段落；
3. 单次运行、生成方与评分方同一模型，结论只能说明「这份材料下」的差异。
