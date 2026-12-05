"""Text extraction for PDF, DOCX, PPTX, XLSX, TXT/CSV/MD and images (optional OCR)."""
from __future__ import annotations

import csv
import io
import logging
from pathlib import Path

logger = logging.getLogger("edumind.documents")

ALLOWED_EXTENSIONS = {
    "pdf",
    "docx",
    "pptx",
    "xlsx",
    "xls",
    "txt",
    "md",
    "csv",
    "png",
    "jpg",
    "jpeg",
    "webp",
}
IMAGE_EXTENSIONS = {"png", "jpg", "jpeg", "webp"}
MAX_PDF_PAGES = 500


class ExtractionError(Exception):
    pass


def normalize_text(text: str) -> str:
    replacements = {"\u00a0": " ", "\u200b": "", "\ufb01": "fi", "\ufb02": "fl"}
    for old, new in replacements.items():
        text = text.replace(old, new)
    lines = [line.strip() for line in text.replace("\r\n", "\n").replace("\r", "\n").split("\n")]
    cleaned: list[str] = []
    blank = False
    for line in lines:
        if line:
            cleaned.append(line)
            blank = False
        elif not blank:
            cleaned.append("")
            blank = True
    return "\n".join(cleaned).strip()


def _ocr_image_bytes(data: bytes) -> str:
    try:
        import pytesseract  # type: ignore
        from PIL import Image  # type: ignore

        image = Image.open(io.BytesIO(data))
        return pytesseract.image_to_string(image)
    except Exception as exc:  # OCR is optional; report clearly instead of failing silently
        logger.info("OCR unavailable: %s", type(exc).__name__)
        return ""


def extract_pdf(path: Path) -> list[tuple[int, str]]:
    import fitz  # PyMuPDF

    pages: list[tuple[int, str]] = []
    with fitz.open(path) as doc:
        if doc.page_count > MAX_PDF_PAGES:
            raise ExtractionError(f"PDF has too many pages ({doc.page_count}); limit is {MAX_PDF_PAGES}.")
        for index, page in enumerate(doc):
            text = normalize_text(page.get_text("text"))
            if len(text) < 30:  # likely a scan — try local OCR when available
                pixmap = page.get_pixmap(dpi=200)
                ocr_text = normalize_text(_ocr_image_bytes(pixmap.tobytes("png")))
                if len(ocr_text) > len(text):
                    text = ocr_text
            pages.append((index + 1, text))
    return pages


def extract_docx(path: Path) -> list[tuple[int, str]]:
    from docx import Document as DocxDocument

    document = DocxDocument(str(path))
    parts: list[str] = [p.text for p in document.paragraphs if p.text.strip()]
    for table in document.tables:
        for row in table.rows:
            cells = [cell.text.strip() for cell in row.cells if cell.text.strip()]
            if cells:
                parts.append(" | ".join(cells))
    return [(1, normalize_text("\n".join(parts)))]


def extract_pptx(path: Path) -> list[tuple[int, str]]:
    from pptx import Presentation

    presentation = Presentation(str(path))
    pages: list[tuple[int, str]] = []
    for index, slide in enumerate(presentation.slides, start=1):
        parts: list[str] = []
        for shape in slide.shapes:
            if getattr(shape, "has_text_frame", False):
                for paragraph in shape.text_frame.paragraphs:
                    text = "".join(run.text for run in paragraph.runs).strip()
                    if text:
                        parts.append(text)
        if slide.has_notes_slide:
            notes = slide.notes_slide.notes_text_frame.text.strip()
            if notes:
                parts.append(f"Speaker notes: {notes}")
        pages.append((index, normalize_text("\n".join(parts))))
    return pages


def extract_xlsx(path: Path) -> list[tuple[int, str]]:
    from openpyxl import load_workbook

    workbook = load_workbook(str(path), read_only=True, data_only=True)
    pages: list[tuple[int, str]] = []
    for index, sheet in enumerate(workbook.worksheets, start=1):
        rows: list[str] = []
        for row in sheet.iter_rows(values_only=True):
            values = [str(cell) for cell in row if cell is not None]
            if values:
                rows.append(" | ".join(values))
            if len(rows) > 5000:
                rows.append("… sheet truncated for indexing …")
                break
        pages.append((index, normalize_text(f"Sheet: {sheet.title}\n" + "\n".join(rows))))
    return pages


def _extract_text_file(path: Path) -> list[tuple[int, str]]:
    raw = path.read_bytes()
    for encoding in ("utf-8", "utf-16", "latin-1"):
        try:
            text = raw.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    else:
        raise ExtractionError("Could not decode text file.")
    if path.suffix.lower() == ".csv":
        try:
            reader = csv.reader(io.StringIO(text))
            text = "\n".join(" | ".join(row) for row in reader)
        except csv.Error:
            pass
    return [(1, normalize_text(text))]


def extract_document(path: Path, extension: str) -> tuple[list[tuple[int, str]], int]:
    ext = extension.lower().lstrip(".")
    if ext not in ALLOWED_EXTENSIONS:
        raise ExtractionError(f"Unsupported file type: .{ext}")
    if not path.exists() or path.stat().st_size == 0:
        raise ExtractionError("The uploaded file is empty.")
    if ext == "pdf":
        pages = extract_pdf(path)
    elif ext == "docx":
        pages = extract_docx(path)
    elif ext == "pptx":
        pages = extract_pptx(path)
    elif ext in {"xlsx", "xls"}:
        pages = extract_xlsx(path)
    elif ext in IMAGE_EXTENSIONS:
        text = normalize_text(_ocr_image_bytes(path.read_bytes()))
        pages = [(1, text)]
    else:
        pages = _extract_text_file(path)
    total_chars = sum(len(text) for _, text in pages)
    if total_chars < 10:
        raise ExtractionError(
            "No readable text found. The file may be a scanned image without OCR support installed."
        )
    return pages, total_chars


def chunk_pages(
    pages: list[tuple[int, str]], *, chunk_size: int = 1200, overlap: int = 200
) -> list[dict]:
    chunks: list[dict] = []
    for page_number, text in pages:
        if not text.strip():
            continue
        start = 0
        while start < len(text):
            end = min(len(text), start + chunk_size)
            if end < len(text):
                boundary = text.rfind("\n", start + int(chunk_size * 0.6), end)
                if boundary > start:
                    end = boundary
            piece = text[start:end].strip()
            if len(piece) > 40:
                chunks.append(
                    {
                        "content": piece,
                        "page_number": page_number,
                        "token_count": max(1, len(piece) // 4),
                    }
                )
            if end >= len(text):
                break
            start = max(start + 1, end - overlap)
    return chunks
