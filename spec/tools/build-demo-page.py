"""生成一页自包含的演示页（spec/演示页.html），用于截图给组长看。

用真实数据渲染：spec.confirmed.json、probe-legacy.json、score-mechanical.json。
用法：
  <python> spec/tools/build-demo-page.py
输出：
  spec/演示页.html
"""
import html
import json
import os

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)


def read_json(relative):
    with open(os.path.join(ROOT, relative), encoding="utf-8") as handle:
        return json.load(handle)


spec = read_json("cases/travel/spec.confirmed.json")
draft = read_json("cases/travel/spec.json")
probe = read_json("experiments/evidence/probe-legacy.json")
score = read_json("experiments/evidence/score-mechanical.json")

meta = spec["meta"]
fields = sum(len(ent["fields"]) for ent in spec["data"])
behaviors = sum(len(page["behaviors"]) for page in spec["pages"])
direct = {row["metric"]: row["direct"] for row in score["rows"]}
template = {row["metric"]: row["template"] for row in score["rows"]}

SEVERITY_CLASS = {"高": "hi", "中": "mid", "低": "low"}

cards = [
    ("9 条", "旧版断点", "全部由脚本跑出来，可复跑"),
    (f"{len(spec['requirements'])} 条", "需求 R1–R6", "沿用老师见过的编号"),
    (f"{len(spec['acceptance'])} 条", "编号化验收 AC-1–8", "四段式 + 证据形式"),
    (f"{len(spec['modules'])} 个", "模块 + 接口约定", "inputs / outputs / errors"),
]


def esc(text):
    return html.escape(str(text))


def rows_probe():
    return "\n".join(
        f"<tr><td>{esc(item['id'])}</td><td>{esc(item['title'])}</td>"
        f"<td><span class=\"sev {SEVERITY_CLASS.get(item['severity'], 'mid')}\">{esc(item['severity'])}</span></td>"
        f"<td class=\"muted\">{esc(item['observed'])[:150]}</td></tr>"
        for item in probe["findings"]
    )


def rows_score():
    keys = ["需求条数", "验收条件条数", "验收带编号（AC/TC）", "验收写明证据形式",
            "数据实体字段数", "规则条目数", "页面行为条目数", "异常/边界条目数",
            "模块契约三件套齐全", "待人工确认项（草稿态）", "旧版校验通过（经转换后）"]
    return "\n".join(
        f"<tr><td>{esc(key)}</td><td class=\"num\">{esc(direct.get(key, '—'))}</td>"
        f"<td class=\"num strong\">{esc(template.get(key, '—'))}</td></tr>"
        for key in keys
    )


def rows_acceptance():
    blocks = {ac["id"]: (ac.get("blockedBy") or []) for ac in draft["acceptance"]}
    return "\n".join(
        f"<tr><td class=\"num\">{esc(ac['id'])}</td>"
        f"<td>{esc('、'.join(ac['requirements']))}</td>"
        f"<td>{esc('、'.join(ac.get('rules') or [])) or '—'}</td>"
        f"<td class=\"muted\">{esc(ac['then'])}</td>"
        f"<td>{'草稿态被 ' + esc('、'.join(blocks[ac['id']])) + ' 阻塞' if blocks[ac['id']] else '可直接派工'}</td></tr>"
        for ac in spec["acceptance"]
    )


HTML = f"""<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>一号任务｜旧版实测与设计规格</title>
<style>
  :root {{ --ink:#1b2330; --muted:#5d6b7f; --line:#e2e7ef; --accent:#1f4e79; --bg:#f6f8fb; }}
  * {{ box-sizing: border-box; }}
  body {{ margin:0; background:var(--bg); color:var(--ink);
    font-family:"Microsoft YaHei","PingFang SC","Segoe UI",sans-serif; line-height:1.7; }}
  .page {{ max-width:1120px; margin:0 auto; padding:36px 40px 64px; background:#fff;
    box-shadow:0 0 0 1px var(--line); }}
  header {{ border-bottom:3px solid var(--accent); padding-bottom:18px; margin-bottom:26px; }}
  h1 {{ font-size:26px; margin:0 0 8px; letter-spacing:.5px; }}
  .sub {{ color:var(--muted); font-size:13.5px; }}
  h2 {{ font-size:18px; margin:34px 0 12px; padding-left:10px; border-left:4px solid var(--accent); }}
  h3 {{ font-size:15px; margin:20px 0 8px; color:var(--accent); }}
  p {{ margin:8px 0; font-size:14px; }}
  .cards {{ display:grid; grid-template-columns:repeat(4,1fr); gap:14px; margin:16px 0 6px; }}
  .card {{ border:1px solid var(--line); border-radius:10px; padding:14px 16px; background:#fbfcfe; }}
  .card b {{ display:block; font-size:24px; color:var(--accent); line-height:1.2; }}
  .card span {{ font-size:13px; font-weight:600; }}
  .card i {{ display:block; font-style:normal; color:var(--muted); font-size:12px; margin-top:4px; }}
  table {{ width:100%; border-collapse:collapse; margin:10px 0 4px; font-size:12.5px; }}
  th,td {{ border:1px solid var(--line); padding:7px 9px; text-align:left; vertical-align:top; }}
  th {{ background:#eef3f9; color:var(--accent); font-weight:600; }}
  td.num {{ text-align:center; font-variant-numeric:tabular-nums; white-space:nowrap; }}
  td.strong {{ color:var(--accent); font-weight:700; }}
  .muted {{ color:var(--muted); }}
  .sev {{ display:inline-block; padding:0 7px; border-radius:99px; font-size:11.5px; font-weight:600; }}
  .sev.hi {{ background:#fde8e8; color:#a32020; }}
  .sev.mid {{ background:#fff3d6; color:#8a5b00; }}
  .sev.low {{ background:#e8f3ea; color:#2f6b3a; }}
  .quote {{ border-left:3px solid #c9d4e3; background:#f8fafc; padding:10px 14px; margin:12px 0;
    color:#33415c; font-size:13.5px; }}
  code {{ font-family:Consolas,monospace; background:#f1f4f9; padding:1px 5px; border-radius:4px; font-size:12px; }}
  .foot {{ margin-top:36px; padding-top:14px; border-top:1px solid var(--line); color:var(--muted); font-size:12px; }}
</style>
</head>
<body>
<div class="page">
  <header>
    <h1>一号任务｜旧版实测与设计规格</h1>
    <div class="sub">软件工程与项目实践　本组（六人）　2026-12-08　被测版本 458df46（feature/discussion-distill）</div>
  </header>

  <h2>一　这份东西解决什么问题</h2>
  <p>旧版工作台能把规格拆成任务、排成交付批次，但规格本身只有「需求一句话 + 一句话验收」。
      数据、规则、边界、页面行为、待确认项在结构里没有位置，模型只能混写进自由文本，人也没法逐条确认。
      一号做三件事：把旧版的断点测出来、给规格一个能导入的模板、用同一份材料验证模板到底减少了哪类错误。</p>

  <div class="cards">
    {''.join(f'<div class="card"><b>{esc(a)}</b><span>{esc(b)}</span><i>{esc(c)}</i></div>' for a, b, c in cards)}
  </div>

  <h2>二　旧版实测：9 条断点</h2>
  <p class="muted">由 <code>spec/tools/probe-legacy.mjs</code> 调用旧版自己的校验函数生成，不是人工总结。基线 54 项测试通过。</p>
  <table>
    <tr><th style="width:52px">编号</th><th style="width:300px">断点</th><th style="width:60px">严重度</th><th>实测观察</th></tr>
    {rows_probe()}
  </table>
  <div class="quote">最要紧的是 F9：把「同名景点保留首次」改成「保留末次」，旧版校验两次都通过。
    说明校验全绿只能证明编号齐、覆盖全、依赖无环，不能证明业务规则已定。</div>

  <h2>三　规格模板：把该由人定的交给人</h2>
  <table>
    <tr><th style="width:150px">层次</th><th>装什么</th><th style="width:250px">对应老师报告的要求</th></tr>
    <tr><td>meta</td><td>版本、状态、确认人、确认时间、摘要（digest）、上一版</td><td>设计版本、决定人、确认时间、摘要</td></tr>
    <tr><td>sources</td><td>四类依据：用户原话 / 讨论决定 / 技术事实 / 假设</td><td>区分事实与待确认假设</td></tr>
    <tr><td>data / rules / boundaries</td><td>实体与字段约束、可判真假的规则（含决定与反例）、不做与异常</td><td>数据规则、反例、边界</td></tr>
    <tr><td>pages / acceptance</td><td>触发→状态→可观察结果；given/when/then/evidence</td><td>界面行为、验收动作</td></tr>
    <tr><td>modules</td><td>职责 + inputs / outputs / errors 三件套</td><td>接口约定（二号接手用）</td></tr>
    <tr><td>open</td><td>问题、选项、影响、负责人、期限</td><td>只提交需要选择的分歧</td></tr>
  </table>
  <h3>五条硬判定（276 项校验里最关键的）</h3>
  <p>① 规则没有 <code>source</code> 不通过；② 已确认规则必须写「冲突时怎么办」；③ 验收的 <code>then</code>
     没有具体数值或可观察文案不通过；④ 已确认的规格里不许留待确认项；⑤ 摘要与内容不一致报错。</p>

  <h2>四　案例：旅行行程分配（v1.0 已确认）</h2>
  <div class="cards">
    <div class="card"><b>{len(spec['data'])} 个 / {fields} 字段</b><span>数据实体</span><i>含唯一键与 0.5 小时网格</i></div>
    <div class="card"><b>{len(spec['rules'])} 条</b><span>规则</span><i>每条带决定与反例</i></div>
    <div class="card"><b>{len(spec['boundaries'])} 条</b><span>边界与异常</span><i>异常都挂在页面上</i></div>
    <div class="card"><b>{len(spec['pages'])} 页 / {behaviors} 条</b><span>页面行为</span><i>置灰、越界标签、撤销</i></div>
  </div>
  <p class="muted">版本 {esc(meta['version'])}，状态 {esc(meta['status'])}，确认人 {esc(meta['confirmedBy'])}，
     摘要 <code>{esc(meta['digest'])}</code>。草稿 v0.9 有 4 条待确认项，确认动作只改状态与决定，
     规则正文与验收期望一个字未改，可用 <code>diff-spec.mjs</code> 逐字段复算。</p>

  <h3>编号化验收（AC 不随排程变，TC 会变）</h3>
  <table>
    <tr><th style="width:60px">验收</th><th style="width:70px">需求</th><th style="width:110px">规则</th><th>预期结果</th><th style="width:170px">能否派工</th></tr>
    {rows_acceptance()}
  </table>

  <h2>五　对照：同一份材料，两种生成方式</h2>
  <p>同一段产品想法原话、同一个模型（deepseek-flash），唯一差别是提示词里有没有这份模板。
      机械计数由 <code>spec/tools/score-experiment.mjs</code> 算出。</p>
  <table>
    <tr><th>指标</th><th style="width:130px">直接生成</th><th style="width:150px">模板约束生成</th></tr>
    {rows_score()}
  </table>
  <div class="quote">两组输出都能通过旧版校验（最后一行都是 1）。差别在：无依据业务规则 3 条 + 1 条轻度 → 0；
    遗漏异常 6 条 → 1 条；验收条件不可执行 4/4 → 0/8。代价是多三条命令（确认、转换、校验），
    以及正文要压到 4000 字以内（实测 3753 字）。</div>

  <h2>六　怎么验证（在 repo 根目录跑）</h2>
  <p><code>node spec/tools/validate-spec.mjs spec/cases/travel/spec.confirmed.json</code>　→ 判定：通过，276 项，摘要一致<br>
     <code>node spec/tools/to-legacy.mjs spec/cases/travel/spec.confirmed.json spec/cases/travel</code>　→ 旧版校验通过，正文 3753/4000 字<br>
     <code>node spec/tools/probe-legacy.mjs</code>　→ 重跑 9 条断点<br>
     <code>node spec/tools/score-experiment.mjs</code>　→ 重跑对照计数</p>

  <div class="foot">
    产物位置：<code>repo/spec/</code>（报告 REPORT-一号任务.md、交接 HANDOFF-给2号.md、规格 cases/travel/、
    模板 template/、实验 experiments/、脚本 tools/）。本页由 <code>spec/tools/build-demo-page.py</code> 从上述真实数据生成。
  </div>
</div>
</body>
</html>
"""

with open(os.path.join(ROOT, "演示页.html"), "w", encoding="utf-8") as handle:
    handle.write(HTML)
print("written spec/演示页.html", len(HTML), "chars")
