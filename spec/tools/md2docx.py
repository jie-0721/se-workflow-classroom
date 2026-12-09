"""把报告 Markdown 转成 docx（一号任务用，纯 python-docx，无外部依赖）。

用法：
  <python> spec/tools/md2docx.py spec/REPORT-一号任务.md spec/一号任务-旧版实测与设计规格.docx

支持：# / ## / ### 标题、段落、- 列表、- [ ] 清单、| 表格 |、``` 代码块、--- 分隔线、**粗体**、`代码`。
只覆盖本报告用到的语法，不追求通用 Markdown 兼容。
"""
import re
import sys

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor

BODY_FONT = "微软雅黑"
CODE_FONT = "Consolas"
ACCENT = RGBColor(0x1F, 0x4E, 0x79)


def set_run_font(run, name, size=None, bold=None, color=None):
    run.font.name = name
    run._element.rPr.rFonts.set(qn("w:eastAsia"), name)
    if size is not None:
        run.font.size = Pt(size)
    if bold is not None:
        run.bold = bold
    if color is not None:
        run.font.color.rgb = color


def add_inline(paragraph, text, size=10.5):
    """处理 **粗体** 与 `行内代码`。"""
    for part in re.split(r"(\*\*[^*]+\*\*|`[^`]+`)", text):
        if not part:
            continue
        if part.startswith("**") and part.endswith("**"):
            run = paragraph.add_run(part[2:-2])
            set_run_font(run, BODY_FONT, size, bold=True)
        elif part.startswith("`") and part.endswith("`"):
            run = paragraph.add_run(part[1:-1])
            set_run_font(run, CODE_FONT, size - 0.5)
            run.font.color.rgb = RGBColor(0xB3, 0x2D, 0x2D)
        else:
            run = paragraph.add_run(part)
            set_run_font(run, BODY_FONT, size)


def add_table(document, rows):
    header, body = rows[0], rows[1:]
    table = document.add_table(rows=1, cols=len(header))
    table.style = "Table Grid"
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = True
    for index, cell_text in enumerate(header):
        cell = table.rows[0].cells[index]
        cell.text = ""
        paragraph = cell.paragraphs[0]
        add_inline(paragraph, cell_text.strip(), size=9)
        for run in paragraph.runs:
            run.bold = True
            run.font.color.rgb = ACCENT
    for row in body:
        cells = table.add_row().cells
        for index, cell_text in enumerate(row[: len(header)]):
            cells[index].text = ""
            add_inline(cells[index].paragraphs[0], cell_text.strip(), size=9)
    document.add_paragraph()


def main():
    source, target = sys.argv[1], sys.argv[2]
    lines = open(source, encoding="utf-8").read().splitlines()
    document = Document()

    section = document.sections[0]
    section.page_height, section.page_width = Cm(29.7), Cm(21.0)
    section.left_margin = section.right_margin = Cm(2.2)
    section.top_margin = section.bottom_margin = Cm(2.0)

    style = document.styles["Normal"]
    style.font.name = BODY_FONT
    style.font.size = Pt(10.5)
    style.element.rPr.rFonts.set(qn("w:eastAsia"), BODY_FONT)
    style.paragraph_format.line_spacing = 1.35
    style.paragraph_format.space_after = Pt(4)

    index = 0
    while index < len(lines):
        line = lines[index]
        stripped = line.strip()

        if stripped.startswith("```"):
            index += 1
            block = []
            while index < len(lines) and not lines[index].strip().startswith("```"):
                block.append(lines[index])
                index += 1
            for code_line in block:
                paragraph = document.add_paragraph()
                paragraph.paragraph_format.left_indent = Cm(0.6)
                paragraph.paragraph_format.space_after = Pt(0)
                run = paragraph.add_run(code_line if code_line else " ")
                set_run_font(run, CODE_FONT, 9)
            document.add_paragraph()
            index += 1
            continue

        if stripped.startswith("|") and stripped.endswith("|"):
            rows = []
            while index < len(lines) and lines[index].strip().startswith("|"):
                cells = [cell for cell in lines[index].strip().strip("|").split("|")]
                if not re.fullmatch(r"[\s:|-]+", "".join(cells)):
                    rows.append(cells)
                index += 1
            add_table(document, rows)
            continue

        if stripped.startswith("# "):
            paragraph = document.add_paragraph()
            paragraph.paragraph_format.space_before = Pt(2)
            paragraph.paragraph_format.space_after = Pt(10)
            run = paragraph.add_run(stripped[2:])
            set_run_font(run, BODY_FONT, 20, bold=True, color=ACCENT)
        elif stripped.startswith("## "):
            paragraph = document.add_paragraph()
            paragraph.paragraph_format.space_before = Pt(14)
            paragraph.paragraph_format.space_after = Pt(6)
            run = paragraph.add_run(stripped[3:])
            set_run_font(run, BODY_FONT, 14.5, bold=True, color=ACCENT)
        elif stripped.startswith("### "):
            paragraph = document.add_paragraph()
            paragraph.paragraph_format.space_before = Pt(10)
            run = paragraph.add_run(stripped[4:])
            set_run_font(run, BODY_FONT, 12, bold=True)
        elif stripped.startswith("- [ ] "):
            paragraph = document.add_paragraph(style="List Bullet")
            add_inline(paragraph, "☐ " + stripped[6:])
        elif stripped.startswith("- "):
            paragraph = document.add_paragraph(style="List Bullet")
            add_inline(paragraph, stripped[2:])
        elif stripped in ("---", "***", "___"):
            paragraph = document.add_paragraph()
            run = paragraph.add_run("─" * 40)
            set_run_font(run, BODY_FONT, 8, color=RGBColor(0xC0, 0xC0, 0xC0))
            paragraph.alignment = WD_ALIGN_PARAGRAPH.CENTER
        elif re.match(r"^\d+\.\s", stripped):
            paragraph = document.add_paragraph(style="List Number")
            add_inline(paragraph, re.sub(r"^\d+\.\s", "", stripped))
        elif stripped == "":
            pass
        else:
            paragraph = document.add_paragraph()
            paragraph.paragraph_format.first_line_indent = Cm(0)
            add_inline(paragraph, stripped)
        index += 1

    document.save(target)
    print("written", target, "paragraphs", len(document.paragraphs), "tables", len(document.tables))


if __name__ == "__main__":
    main()
