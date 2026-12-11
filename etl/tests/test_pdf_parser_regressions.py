"""Regression and edge-case tests for etl/pdf_parser.py."""

from __future__ import annotations

from pathlib import Path

import pymupdf

from etl.pdf_parser import (
    _parse_correctievoorschrift_pdf,
    _parse_opgaven_pdf,
    detect_copyright_restriction,
)


def _arial_font_path() -> Path | None:
    p = Path(r"C:\Windows\Fonts\arial.ttf")
    return p if p.exists() else None


def test_correctievoorschrift_alt_methods_with_unicode_bullets(tmp_path: Path) -> None:
    cv_path = tmp_path / "cv_alt.pdf"
    doc = pymupdf.open()
    page = doc.new_page(width=595, height=842)
    arial = _arial_font_path()
    if arial is not None:
        page.insert_font(fontname="F0", fontfile=str(arial))
        fn = "F0"
    else:
        fn = "helv"

    rows = [
        (56, 60, "Beoordelingsmodel"),
        (56, 90, "1"),
        (100, 90, "maximumscore 3"),
        (100, 110, "• juiste formule opschrijven"),
        (500, 110, "1"),
        (100, 130, "• correcte substitutie en"),
        (100, 144, "eindantwoord met eenheid"),
        (500, 144, "2"),
        (100, 166, "of"),
        (100, 184, "• alternatieve eerste stap"),
        (500, 184, "1"),
        (100, 202, "• alternatieve tweede stap"),
        (500, 202, "2"),
        (100, 224, "Tweede methode"),
        (100, 242, "• grafische bepaling"),
        (500, 242, "3"),
        (100, 264, "Opmerking"),
        (100, 282, "Indien significantie fout is: 1 punt aftrek."),
    ]
    for x, y, txt in rows:
        page.insert_text((x, y), txt, fontname=fn, fontsize=10.5)
    doc.save(str(cv_path))
    doc.close()

    if arial is None:
        return  # Skip glyph-specific check when Arial TTF is absent

    answers = _parse_correctievoorschrift_pdf(cv_path)
    assert 1 in answers
    pa = answers[1]
    assert pa.max_points == 3
    assert [r.points for r in pa.rubric] == [1, 2]
    assert pa.rubric[0].criterion == "juiste formule opschrijven"
    assert pa.rubric[1].criterion == "correcte substitutie en eindantwoord met eenheid"
    assert "Tweede methode" in pa.model_answer
    assert "Opmerking" in pa.model_answer


def test_correctievoorschrift_wrapped_bullet_ending_in_prose_digit(tmp_path: Path) -> None:
    """Regression: trailing digit inside prose of wrapped bullet must not be parsed as score points."""
    arial = _arial_font_path()
    if arial is None:
        return

    cv_path = tmp_path / "cv_wrapped_digit.pdf"
    doc = pymupdf.open()
    page = doc.new_page(width=595, height=842)
    page.insert_font(fontname="F0", fontfile=str(arial))

    rows = [
        (56, 60, "Beoordelingsmodel"),
        (56, 90, "1"),
        (100, 90, "maximumscore 4"),
        (100, 110, "• berekening volgens formule 2"),
        (100, 124, "met juiste eenheid"),
        (500, 124, "2"),
        (100, 144, "• conclusie"),
        (500, 144, "2"),
    ]
    for x, y, txt in rows:
        page.insert_text((x, y), txt, fontname="F0", fontsize=10.5)
    doc.save(str(cv_path))
    doc.close()

    answers = _parse_correctievoorschrift_pdf(cv_path)
    pa = answers[1]
    assert [r.points for r in pa.rubric] == [2, 2]
    assert pa.rubric[0].criterion == "berekening volgens formule 2 met juiste eenheid"


def test_opgaven_split_line_and_large_question_gap_after_copyright_redaction(tmp_path: Path) -> None:
    """Regression: split-line '3p'/'1' parses and gap > 5 redacted questions does not swallow Q8 into Q1."""
    opg_path = tmp_path / "opg_gap.pdf"
    doc = pymupdf.open()
    page = doc.new_page(width=595, height=842)
    page.insert_text((56, 100), "3p", fontsize=10.5)
    page.insert_text((82, 114), "1", fontsize=10.5)
    page.insert_text((105, 114), "Bereken de kracht op het blok.", fontsize=10.5)
    page.insert_text((56, 160), "Vragen 2 t/m 7 zijn om copyrightredenen niet opgenomen.", fontsize=10.5)
    page.insert_text((56, 200), "2p", fontsize=10.5)
    page.insert_text((82, 200), "8", fontsize=10.5)
    page.insert_text((105, 200), "Leg uit wat er gebeurt met de versnelling.", fontsize=10.5)
    doc.save(str(opg_path))
    doc.close()

    raw_qs, _ = _parse_opgaven_pdf(
        opg_path, "probe-gap", "Natuurkunde", tmp_path / "assets", []
    )
    assert [q.question_number for q in raw_qs] == [1, 8]
    assert raw_qs[0].max_points == 3
    assert raw_qs[0].copyright_restricted is False
    assert raw_qs[1].max_points == 2


def test_copyright_notice_patterns() -> None:
    assert detect_copyright_restriction("Deze tekst is om copyrightredenen niet opgenomen.") is True
    assert detect_copyright_restriction("Niet gepubliceerd vanwege auteursrechtelijke beperking.") is True
    assert detect_copyright_restriction("Gewone examenvraag over zonnecellen.") is False
