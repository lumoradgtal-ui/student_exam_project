from dataclasses import dataclass
from pathlib import Path
from typing import Optional

import pymupdf as fitz
import numpy as np
from PIL import Image


class DocumentProcessingError(Exception):
    """Raised when PDF parsing or OCR fails."""


@dataclass
class ExtractedDocumentContent:
    file_type: str  # "pdf" | "image"
    extraction_method: str  # "pymupdf_text" | "pymupdf_ocr" | "image_ocr"
    raw_text: str
    page_count: int


_ocr_engine = None


def _get_ocr_engine():
    """Lazily initialize RapidOCR (PaddleOCR ONNX models) to avoid slow startup."""
    global _ocr_engine
    if _ocr_engine is None:
        try:
            from rapidocr_onnxruntime import RapidOCR

            _ocr_engine = RapidOCR()
        except Exception as exc:
            raise DocumentProcessingError(f"Failed to initialize OCR engine: {exc}") from exc
    return _ocr_engine


def _ocr_image_array(img_array: np.ndarray) -> str:
    """Run OCR on an RGB numpy array and return lines joined by newlines."""
    engine = _get_ocr_engine()
    result, _ = engine(img_array)
    if not result:
        return ""
    # Each item in result is [box, text, confidence]
    lines = [item[1].strip() for item in result if len(item) >= 2 and item[1].strip()]
    return "\n".join(lines)


def _extract_from_pdf(file_path: Path) -> ExtractedDocumentContent:
    """Extract text directly from digital PDFs via PyMuPDF; fall back to OCR for scanned pages."""
    try:
        doc = fitz.open(str(file_path))
    except Exception as exc:
        raise DocumentProcessingError(f"Could not open PDF file: {exc}") from exc

    try:
        page_count = len(doc)
        if page_count == 0:
            raise DocumentProcessingError("The uploaded PDF has no pages.")

        direct_pages: list[str] = []
        pages_needing_ocr: list[int] = []

        for idx, page in enumerate(doc):
            text = (page.get_text("text") or "").strip()
            # If a page has very little selectable text, treat it as scanned
            if len(text) >= 30:
                direct_pages.append(f"--- Page {idx + 1} ---\n{text}")
            else:
                direct_pages.append("")
                pages_needing_ocr.append(idx)

        if not pages_needing_ocr:
            return ExtractedDocumentContent(
                file_type="pdf",
                extraction_method="pymupdf_text",
                raw_text="\n\n".join(direct_pages).strip(),
                page_count=page_count,
            )

        # Run OCR on scanned pages by rendering at 200 DPI
        for idx in pages_needing_ocr:
            page = doc[idx]
            pix = page.get_pixmap(dpi=200)
            img = Image.frombytes("RGB", [pix.width, pix.height], pix.samples)
            ocr_text = _ocr_image_array(np.array(img))
            if ocr_text:
                direct_pages[idx] = f"--- Page {idx + 1} (OCR) ---\n{ocr_text}"

        combined = "\n\n".join(p for p in direct_pages if p).strip()
        if not combined:
            raise DocumentProcessingError(
                "No readable text could be extracted from the PDF (even after OCR)."
            )

        method = "pymupdf_ocr" if len(pages_needing_ocr) == page_count else "pymupdf_text"
        return ExtractedDocumentContent(
            file_type="pdf",
            extraction_method=method,
            raw_text=combined,
            page_count=page_count,
        )
    finally:
        doc.close()


def _extract_from_image(file_path: Path) -> ExtractedDocumentContent:
    """Extract text from an image file (PNG/JPG/JPEG) using OCR."""
    try:
        with Image.open(file_path) as img:
            rgb_img = img.convert("RGB")
            img_array = np.array(rgb_img)
    except Exception as exc:
        raise DocumentProcessingError(f"Could not open image file: {exc}") from exc

    ocr_text = _ocr_image_array(img_array)
    if not ocr_text.strip():
        raise DocumentProcessingError("No readable text could be detected in the uploaded image.")

    return ExtractedDocumentContent(
        file_type="image",
        extraction_method="image_ocr",
        raw_text=ocr_text.strip(),
        page_count=1,
    )


def extract_document_content(file_path: Path, filename: Optional[str] = None) -> ExtractedDocumentContent:
    """Identify file type (PDF or image) and extract text via PyMuPDF or OCR."""
    suffix = (Path(filename).suffix if filename else file_path.suffix).lower()
    if suffix == ".pdf":
        return _extract_from_pdf(file_path)
    if suffix in {".png", ".jpg", ".jpeg"}:
        return _extract_from_image(file_path)
    raise DocumentProcessingError(f"Unsupported file format: {suffix}. Supported: PDF, PNG, JPG, JPEG.")
