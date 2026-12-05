"""Export generated notes / papers to DOCX and PDF (no external rendering service)."""
from __future__ import annotations

import io
import re


def _plain_lines(markdown: str) -> list[str]:
    lines: list[str] = []
    for raw in markdown.replace("\r\n", "\n").split("\n"):
        line = raw.rstrip()
        if not line:
            lines.append("")
            continue
        line = re.sub(r"^#{1,6}\s*", "", line)
        line = re.sub(r"\*\*(.+?)\*\*", r"\1", line)
        line = re.sub(r"\*(.+?)\*", r"\1", line)
        line = re.sub(r"`(.+?)`", r"\1", line)
        line = re.sub(r"^\s*[-*+]\s+", "• ", line)
        line = re.sub(r"^\s*(\d+)\.\s+", r"\1. ", line)
        lines.append(line)
    return lines


def markdown_to_docx(title: str, markdown: str, subtitle: str = "") -> io.BytesIO:
    from docx import Document
    from docx.shared import Pt, RGBColor

    document = Document()
    heading = document.add_heading(title, level=0)
    for run in heading.runs:
        run.font.color.rgb = RGBColor(0x3B, 0x1D, 0x8F)
    if subtitle:
        paragraph = document.add_paragraph(subtitle)
        paragraph.runs[0].italic = True
    for line in _plain_lines(markdown):
        if not line.strip():
            document.add_paragraph("")
            continue
        if line.isupper() and len(line) < 80:
            document.add_heading(line.title(), level=2)
        elif line.strip().startswith("• "):
            document.add_paragraph(line.strip()[2:], style="List Bullet")
        else:
            paragraph = document.add_paragraph(line)
            paragraph.paragraph_format.space_after = Pt(4)
    buffer = io.BytesIO()
    document.save(buffer)
    buffer.seek(0)
    return buffer


def markdown_to_pdf(title: str, markdown: str, subtitle: str = "") -> io.BytesIO:
    import fitz

    doc = fitz.open()
    width, height = fitz.paper_size("a4")
    margin = 54
    page = None
    y = 0

    def new_page() -> None:
        nonlocal page, y
        page = doc.new_page(width=width, height=height)
        y = margin

    def write(text: str, size: float = 10.5, color: tuple = (0.15, 0.16, 0.22), gap: float = 6) -> None:
        nonlocal y
        if page is None:
            new_page()
        max_width = width - 2 * margin
        chars_per_line = max(20, int(max_width / (size * 0.5)))
        pieces = [text[i : i + chars_per_line] for i in range(0, len(text), chars_per_line)] or [""]
        for piece in pieces:
            if y + size + 6 > height - margin:
                new_page()
            page.insert_text((margin, y + size), piece, fontsize=size, fontname="helv", color=color)
            y += size + gap

    new_page()
    write(title, size=20, color=(0.23, 0.11, 0.56), gap=10)
    if subtitle:
        write(subtitle, size=9.5, color=(0.4, 0.4, 0.5), gap=10)
    for line in _plain_lines(markdown):
        if not line.strip():
            y += 8
            continue
        if line.isupper() and len(line) < 80:
            y += 6
            write(line.title(), size=13, color=(0.31, 0.16, 0.71), gap=5)
        elif line.startswith("• "):
            write("  " + line, size=10, gap=4)
        else:
            write(line, size=10.5, gap=4)
        if y > height - margin - 20:
            new_page()
    buffer = io.BytesIO()
    doc.save(buffer)
    doc.close()
    buffer.seek(0)
    return buffer
