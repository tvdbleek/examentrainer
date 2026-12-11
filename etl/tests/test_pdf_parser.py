"""Tests for PyMuPDF + Pillow parser, asset cropping, copyright detection, and offline classifier."""

from __future__ import annotations

from pathlib import Path
from typing import Dict

from PIL import Image

from etl.pdf_parser import parse_exam_pdfs


def test_parse_science_pdf_figures_worksheets_and_alt_methods(
    science_pdf_bundle: Dict[str, Path],
    tmp_path: Path,
    monkeypatch,
) -> None:
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    assets_root = tmp_path / "public" / "exam-assets"

    exam = parse_exam_pdfs(
        exam_id="vwo-na-fixture-2024-1",
        subject="Natuurkunde",
        year=2024,
        period=1,
        title="Fixture Natuurkunde",
        source_url="https://www.examenblad.nl/",
        opgaven_pdf=science_pdf_bundle["opgaven"],
        correctievoorschrift_pdf=science_pdf_bundle["correctievoorschrift"],
        uitwerkbijlage_pdf=science_pdf_bundle["uitwerkbijlage"],
        assets_root=assets_root,
        n_term=1.2,
        use_gemini=False,
    )

    assert len(exam.questions) == 2
    assert exam.max_points == 5

    q1, q2 = exam.questions
    assert q1.max_points == 3
    # Alternative method ("of / Tweede methode") must NOT double-count 3p + 3p = 6p
    assert sum(r.points for r in q1.rubric) == 3
    assert "Tweede methode" in q1.model_answer
    assert q1.topic == "Mechanica"

    # Cropped vector + raster figures exist as non-empty PNGs
    all_imgs = q1.images + q2.images
    assert len(all_imgs) >= 2
    for rel in all_imgs:
        png_path = tmp_path / "public" / rel.lstrip("/")
        assert png_path.exists()
        with Image.open(png_path) as im:
            assert im.width > 20 and im.height > 20

    # Uitwerkbijlage cropped and linked to Q2
    assert q2.worksheet_image is not None
    ws_path = tmp_path / "public" / q2.worksheet_image.lstrip("/")
    assert ws_path.exists()


def test_parse_language_pdf_contexts_and_copyright_detection(
    language_pdf_bundle: Dict[str, Path],
    tmp_path: Path,
    monkeypatch,
) -> None:
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    assets_root = tmp_path / "public" / "exam-assets"

    exam = parse_exam_pdfs(
        exam_id="vwo-nl-fixture-2024-1",
        subject="Nederlands",
        year=2024,
        period=1,
        title="Fixture Nederlands",
        source_url="https://www.examenblad.nl/",
        opgaven_pdf=language_pdf_bundle["opgaven"],
        correctievoorschrift_pdf=language_pdf_bundle["correctievoorschrift"],
        tekstboekje_pdf=language_pdf_bundle["tekstboekje"],
        assets_root=assets_root,
        n_term=1.0,
        use_gemini=False,
    )

    assert len(exam.contexts) == 2
    ctx1, ctx2 = exam.contexts
    assert ctx1.copyright_restricted is False
    assert ctx1.paragraphs is not None and len(ctx1.paragraphs) == 2
    assert ctx2.copyright_restricted is True

    assert len(exam.questions) == 3
    q1, q2, q3 = exam.questions
    assert q1.context_id == "ctx-1"
    assert q1.copyright_restricted is False
    assert q2.is_multiple_choice is True
    assert len(q2.options) == 4
    assert q2.copyright_restricted is False

    # Linked to copyright-restricted ctx-2 -> question automatically flagged copyright_restricted=True
    assert q3.context_id == "ctx-2"
    assert q3.copyright_restricted is True
