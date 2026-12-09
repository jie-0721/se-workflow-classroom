# 差异记录：初稿、确认版、旧版规格

老师报告要求「保留初稿及修订差异，才能解释哪个环节减少了哪种错误」。本文件三组差异都按可复跑的命令生成。

## 一、模板生成初稿 → 人工确认版（v0.9 → v1.0）

```bash
node spec/tools/diff-spec.mjs spec/cases/travel/spec.json spec/cases/travel/spec.confirmed.json
```

实测共 37 处变化，全部落在三处，**规则正文与验收期望一个字没改**：

| 位置 | v0.9（review） | v1.0（confirmed） |
| --- | --- | --- |
| `meta.version` / `status` | v0.9 / review | v1.0 / confirmed |
| `meta.confirmedBy` / `confirmedAt` | 空 | 成员1（主持人） / 2026-12-08T21:40:00+08:00 |
| `meta.supersedes` | null | v0.9 |
| `meta.digest` | 空 | sha256:479b249e83d1ee0254a363ba5cf7fcf2 |
| `rules[0..4].status` | 待确认 | confirmed |
| `rules[0..4].decision` | 以「建议…（待成员2 裁定）」开头 | 去掉「建议」与括注，成为正式决定 |
| `open[0..3].status` | 待确认 | 已定 |
| `open[0..3].chosen` / `decidedBy` / `decidedAt` | 缺 | 选定选项 + 裁定人 + 时间 |
| `acceptance[1..2].blockedBy` | ["OPEN-4"] | 删除（解除阻塞） |
| `acceptance[3].blockedBy` | ["OPEN-1"] | 删除 |
| `acceptance[5..6].blockedBy` | ["OPEN-2"] | 删除 |

这张表就是「确认」这件事的全部内容：**只改状态、决定与摘要，不改内容**。
所以任何人拿到 v1.0 都能用 `--digest` 复算，也能用 `supersedes` 回到 v0.9。

## 二、直接生成 → 模板约束生成（结构差异）

| 旧版字段（A 组输出） | 模板字段（B 组输出） | 多出来的能力 |
| --- | --- | --- |
| `requirements[].text` | `requirements[]` + `data[]` | 把「填天数、时长」落成字段类型与约束 |
| `requirements[].acceptance`（一个字符串） | `acceptance[]`（given/when/then/evidence/blockedBy） | 验收可被执行、可被引用、可声明阻塞 |
| — | `rules[]`（含 decision 与 counterExample） | 歧义变成可判定的决定 + 反例 |
| — | `boundaries[]`（不做/异常，异常挂页面） | 异常有落点，范围有边界 |
| — | `pages[].behaviors[]`（trigger/state/observable） | 页面行为可观察，四号能照着查 |
| `design.components[].contract`（一句话） | `modules[].contract{inputs,outputs,errors}` | 二号能直接读接口约定 |
| — | `open[]`（问题/选项/影响/负责人/期限） | 未定项显式交人，不再由模型代填 |
| — | `meta`（version/status/confirmedBy/confirmedAt/digest） | 版本与确认可追、可复算 |
| `sources` 不存在 | `sources[]`（原话/决定/技术事实/假设） | 每条规则的出处可回查 |

代价（必须一起记）：B 组输出**旧版直接吃不下**，要经 `to-legacy.mjs` 转成 `requirements` + `design` 两个对象，
并把正文压到 4000 字以内（本次 3753 字）。A 组输出则可以原样送进旧版校验。

## 三、旧版自带案例规格 → 本规格

旧版 `examples.mjs` 里「旅游行程分配」的 `spec` 是 3 条「功能和验收」混写的段落，本规格由它扩展而来：

| 项 | 旧版案例规格 | 本规格（v1.0） |
| --- | --- | --- |
| 需求 | 3 条，功能与验收混写 | 6 条（R1–R6），每条挂模块与验收 |
| 验收 | 3 句，写在需求里 | 8 条（AC-1–AC-8），四段式 + 证据形式 |
| 同名景点 | 「每个景点最多出现一次」 | RULE-1 保留首次 + 反例（2 小时／5 小时） |
| 超时移动 | 「若超出 8 小时则拒绝并提示」 | RULE-2/3 允许并提示 + 撤销（与原话「超时就提醒」一致，旧规格的「拒绝」被推翻，记在 OPEN-2 的 impact 里） |
| 未排入 | 「无法排入的景点单独列出」 | RULE-5 定义「所有日期都放不下」+ AC-5 |
| 输入校验 | 「天数及游玩时长必须是正数」 | RULE-6 + ENT-1/2 的具体约束 + AC-1（1.5 天） |
| 数据 | 无 | 4 个实体，10 个字段，含唯一键与 0.5 网格 |
| 页面 | 无 | 2 个页面，9 条行为，含置灰、提示条、越界标签、撤销 |
| 模块接口 | 无 | 4 个模块，每个 inputs/outputs/errors 三件套 |
| 待确认 | 无（歧义被写进了正文） | 4 条，带负责人与期限 |

最关键的一处差异：旧规格把「超出 8 小时则拒绝」当成事实写进了正文，而产品原话是「超时就提醒」。
两条互相矛盾的要求在旧版都合法、都不会被任何校验拦下（见 `evidence/probe-legacy.md` F9），
本规格把它挑出来变成 OPEN-2，由成员2 裁定。
