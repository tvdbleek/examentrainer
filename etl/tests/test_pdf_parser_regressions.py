"""Regression and edge-case tests for etl/pdf_parser.py."""

from __future__ import annotations

from pathlib import Path

import pymupdf

from etl.pdf_parser import (
    _parse_correctievoorschrift_pdf,
    _parse_opgaven_pdf,
    detect_copyright_restriction,
    parse_tekstboekje,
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


def test_parse_tekstboekje_ignores_prose_duplicates_and_supports_bron_reactie(tmp_path: Path) -> None:
    """Regression: prose cross-refs ('Tekst 1 en tekst 2 hebben...') must not create empty duplicate ctx-1, and Bron/Reactie parse cleanly."""
    tb_path = tmp_path / "tekstboekje.pdf"
    doc = pymupdf.open()
    p1 = doc.new_page(width=595, height=842)
    p1.insert_text((56, 80), "Tekst 1 en tekst 2 hebben beide betrekking op taalontwikkeling.", fontsize=10.5)
    p1.insert_text((56, 110), "Tekst 1", fontsize=12)
    p1.insert_text((56, 130), "Taal als spiegel", fontsize=11)
    p1.insert_text((56, 155), "(1) Dit is de volledige eerste alinea van tekst 1 met voldoende inhoud.", fontsize=10.5)
    p2 = doc.new_page(width=595, height=842)
    p2.insert_text((56, 80), "Bron 1", fontsize=12)
    p2.insert_text((56, 100), "Boosheid als motor", fontsize=11)
    p2.insert_text((56, 125), "(1) Eerste alinea van bron 1 over emoties en ethiek.", fontsize=10.5)
    p2.insert_text((56, 180), "Bron 2 - Reacties op het debat", fontsize=12)
    p2.insert_text((56, 200), "Reactie 1 (lezer)", fontsize=10.5)
    p2.insert_text((56, 220), "Dit is een reactie die binnen bron 2 hoort.", fontsize=10.5)
    p3 = doc.new_page(width=595, height=842)
    p3.insert_text((56, 80), "Tekst 7", fontsize=12)
    p3.insert_text((56, 100), "Klimaat en economie", fontsize=11)
    p3.insert_text((56, 125), "(1) Hoofdtekst 7 voor de reacties.", fontsize=10.5)
    p3.insert_text((56, 180), "Reactie 8", fontsize=12)
    p3.insert_text((56, 200), "Sturende overheid", fontsize=11)
    p3.insert_text((56, 220), "(1) Standpunt in reactie 8.", fontsize=10.5)
    doc.save(str(tb_path))
    doc.close()

    contexts = parse_tekstboekje(tb_path)
    ctx_ids = [c.id for c in contexts]
    assert len(ctx_ids) == len(set(ctx_ids)), f"Duplicate context IDs: {ctx_ids}"
    assert ctx_ids == ["ctx-1", "ctx-bron-1", "ctx-bron-2", "ctx-7", "ctx-reactie-8"]
    ctx_map = {c.id: c for c in contexts}
    assert "volledige eerste alinea van tekst 1" in ctx_map["ctx-1"].content
    assert "reactie die binnen bron 2 hoort" in ctx_map["ctx-bron-2"].content
    assert "Standpunt in reactie 8" in ctx_map["ctx-reactie-8"].content


def test_opgaven_context_id_propagation_across_lees_directives(tmp_path: Path) -> None:
    """Regression: 'Lees bron 1.' / 'Lees tekst 5.' / 'Lees reactie 8.' updates current_context_id for subsequent questions."""
    tb_path = tmp_path / "tb.pdf"
    doc_tb = pymupdf.open()
    p = doc_tb.new_page(width=595, height=842)
    p.insert_text((56, 80), "Bron 1", fontsize=12)
    p.insert_text((56, 100), "Inhoud bron 1.", fontsize=10.5)
    p.insert_text((56, 140), "Tekst 5", fontsize=12)
    p.insert_text((56, 160), "Inhoud tekst 5.", fontsize=10.5)
    p.insert_text((56, 200), "Reactie 8", fontsize=12)
    p.insert_text((56, 220), "Inhoud reactie 8.", fontsize=10.5)
    doc_tb.save(str(tb_path))
    doc_tb.close()
    contexts = parse_tekstboekje(tb_path)

    opg_path = tmp_path / "opg_ctx.pdf"
    doc = pymupdf.open()
    page = doc.new_page(width=595, height=842)
    rows = [
        (105, 80, "Lees bron 1."),
        (56, 110, "2p"),
        (82, 110, "1"),
        (105, 110, "Wat is de hoofdgedachte van alinea 1?"),
        (56, 150, "2p"),
        (82, 150, "2"),
        (105, 150, "Welke conclusie volgt hieruit?"),
        (105, 190, "Lees tekst 5."),
        (56, 220, "2p"),
        (82, 220, "3"),
        (105, 220, "Wat beweert de auteur in alinea 1?"),
        (56, 260, "2p"),
        (82, 260, "4"),
        (105, 260, "Geef een argument uit alinea 2."),
        (105, 300, "Lees reactie 8."),
        (56, 330, "1p"),
        (82, 330, "5"),
        (105, 330, "Vat reactie 8 samen."),
        (56, 370, "1p"),
        (82, 370, "6"),
        (105, 370, "Noem het bezwaar van deze auteur."),
    ]
    for x, y, txt in rows:
        page.insert_text((x, y), txt, fontsize=10.5)
    doc.save(str(opg_path))
    doc.close()

    raw_qs, _ = _parse_opgaven_pdf(
        opg_path, "probe-ctx-prop", "Nederlands", tmp_path / "assets", contexts
    )
    assert [(q.question_number, q.context_id) for q in raw_qs] == [
        (1, "ctx-bron-1"),
        (2, "ctx-bron-1"),
        (3, "ctx-5"),
        (4, "ctx-5"),
        (5, "ctx-reactie-8"),
        (6, "ctx-reactie-8"),
    ]


def test_correctievoorschrift_dual_mc_answer_c_of_d(tmp_path: Path) -> None:
    """Regression: dual-key MC answers like '33\\nC of D  2' parse both answer and max_points."""
    cv_path = tmp_path / "cv_mc_dual.pdf"
    doc = pymupdf.open()
    page = doc.new_page(width=595, height=842)
    rows = [
        (56, 40, "Beoordelingsmodel"),
        (65, 60, "Vraag"),
        (105, 60, "Antwoord"),
        (500, 60, "Scores"),
        (79, 100, "1"),
        (105, 100, "A of B"),
        (512, 100, "1"),
        (79, 130, "2"),
        (105, 145, "C of D"),
        (512, 145, "2"),
    ]
    for x, y, txt in rows:
        page.insert_text((x, y), txt, fontsize=10.5)
    doc.save(str(cv_path))
    doc.close()

    answers = _parse_correctievoorschrift_pdf(cv_path)
    assert answers[1].max_points == 1
    assert "A of B" in answers[1].model_answer
    assert answers[2].max_points == 2
    assert "C of D" in answers[2].model_answer
    assert sum(r.points for r in answers[2].rubric) == 2
