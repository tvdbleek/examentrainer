"""Unit tests for multi-year Examenblad scraper, audit, aanvulling, uitwerkbijlage regex, and gapless validation."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Dict

import pymupdf
import pytest

from etl import examenblad_scraper as scraper
from etl.models import Exam, Question, RubricCriterion
from etl.pdf_parser import extract_uitwerkbijlage, parse_exam_pdfs
from etl.run_etl import audit_availability, main as etl_main, validate_dataset


def _make_minimal_opgaven_cv(
    tmp_path: Path,
    opg_rows: list[tuple[float, float, str]],
    cv_rows: list[tuple[float, float, str]],
    aanv_text: str | None = None,
) -> tuple[Path, Path, Path | None]:
    opg_path = tmp_path / "opgaven.pdf"
    doc = pymupdf.open()
    page = doc.new_page(width=595, height=842)
    for x, y, txt in opg_rows:
        page.insert_text((x, y), txt, fontsize=10.5)
    doc.save(str(opg_path))
    doc.close()

    cv_path = tmp_path / "correctievoorschrift.pdf"
    doc2 = pymupdf.open()
    page2 = doc2.new_page(width=595, height=842)
    for x, y, txt in cv_rows:
        page2.insert_text((x, y), txt, fontsize=10.5)
    doc2.save(str(cv_path))
    doc2.close()

    aanv_path: Path | None = None
    if aanv_text is not None:
        aanv_path = tmp_path / "aanvulling.pdf"
        doc3 = pymupdf.open()
        page3 = doc3.new_page(width=595, height=842)
        page3.insert_text((56, 80), aanv_text, fontsize=10.5)
        doc3.save(str(aanv_path))
        doc3.close()

    return opg_path, cv_path, aanv_path


def test_extract_uitwerkbijlage_handles_all_years_2015_to_2026(tmp_path: Path) -> None:
    for year in (2015, 2018, 2025, 2026):
        ws_pdf = tmp_path / f"ws_{year}.pdf"
        doc = pymupdf.open()
        p = doc.new_page(width=595, height=842)
        p.insert_text((56, 60), f"{year}-1 Uitwerkbijlage", fontsize=12)
        p.insert_text((56, 120), "Vraag 2", fontsize=11)
        p.draw_rect(pymupdf.Rect(100, 140, 350, 260), color=(0, 0, 0), width=1.5)
        p.insert_text((56, 320), "5", fontsize=11)
        p.draw_rect(pymupdf.Rect(100, 340, 350, 440), color=(0, 0, 0), width=1.5)
        doc.save(str(ws_pdf))
        doc.close()

        assets_dir = tmp_path / "assets" / f"vwo-na-{year}-1"
        result = extract_uitwerkbijlage(ws_pdf, f"vwo-na-{year}-1", assets_dir)
        assert set(result.keys()) == {2, 5}, f"Year {year} failed: {result}"
        assert (assets_dir / "worksheet-q02.png").exists()
        assert (assets_dir / "worksheet-q05.png").exists()


def test_aanvulling_and_gapless_validation_and_scanned_rejection(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.delenv("GEMINI_API_KEY", raising=False)
    assets_root = tmp_path / "public" / "exam-assets"

    # 1. Valid contiguous 1..2 with aanvulling note
    ok_dir = tmp_path / "ok"
    ok_dir.mkdir(parents=True, exist_ok=True)
    opg_ok, cv_ok, aanv_ok = _make_minimal_opgaven_cv(
        ok_dir,
        opg_rows=[
            (56, 90, "3p"),
            (82, 90, "1"),
            (105, 90, "Bereken de snelheid van de auto."),
            (56, 150, "2p"),
            (82, 150, "2"),
            (105, 150, "Leg uit waarom de kracht afneemt."),
        ],
        cv_rows=[
            (56, 60, "Beoordelingsmodel"),
            (56, 90, "1"),
            (100, 90, "maximumscore 3"),
            (100, 110, "Juiste formule en uitkomst  3"),
            (56, 150, "2"),
            (100, 150, "maximumscore 2"),
            (100, 170, "Goede uitleg  2"),
        ],
        aanv_text="Op pagina 6, bij vraag 1 moet de volgende Opmerking worden toegevoegd: Ook 12 m/s goed rekenen.",
    )

    exam = parse_exam_pdfs(
        exam_id="vwo-natuurkunde-2025-1",
        subject="Natuurkunde",
        year=2025,
        period=1,
        title="VWO Natuurkunde 2025 tijdvak 1",
        source_url="https://www.examenblad.nl/2025/vwo/vakken/exacte-vakken/natuurkunde-vwo",
        opgaven_pdf=opg_ok,
        correctievoorschrift_pdf=cv_ok,
        aanvulling_pdf=aanv_ok,
        assets_root=assets_root,
        official_max_points=5,
        use_gemini=False,
    )
    assert [q.question_number for q in exam.questions] == [1, 2]
    assert "Aanvulling correctievoorschrift" in exam.questions[0].model_answer
    assert "Ook 12 m/s goed rekenen" in exam.questions[0].model_answer

    # 2. Unexplained question gap (1, 3 without copyright redaction notice) must raise unreadable_or_unparseable
    gap_dir = tmp_path / "gap"
    gap_dir.mkdir()
    opg_gap, cv_gap, _ = _make_minimal_opgaven_cv(
        gap_dir,
        opg_rows=[
            (56, 90, "3p"),
            (82, 90, "1"),
            (105, 90, "Bereken de kracht."),
            (56, 150, "2p"),
            (82, 150, "3"),
            (105, 150, "Bepaal de massa."),
        ],
        cv_rows=[
            (56, 60, "Beoordelingsmodel"),
            (56, 90, "1"),
            (100, 90, "maximumscore 3"),
            (56, 150, "3"),
            (100, 150, "maximumscore 2"),
        ],
    )
    with pytest.raises(ValueError, match="unreadable_or_unparseable"):
        parse_exam_pdfs(
            exam_id="vwo-natuurkunde-2025-2",
            subject="Natuurkunde",
            year=2025,
            period=2,
            title="Gap test",
            source_url="https://www.examenblad.nl/",
            opgaven_pdf=opg_gap,
            correctievoorschrift_pdf=cv_gap,
            assets_root=assets_root,
            use_gemini=False,
        )

    # 3. Gap WITH explicit copyright redaction notice succeeds & records diagnostics
    red_dir = tmp_path / "redacted"
    red_dir.mkdir()
    opg_red, cv_red, _ = _make_minimal_opgaven_cv(
        red_dir,
        opg_rows=[
            (56, 90, "2p"),
            (82, 90, "1"),
            (105, 90, "Lees tekst 1 en geef de hoofdgedachte."),
            (56, 130, "Vragen 2 t/m 4 zijn om copyrightredenen niet opgenomen."),
            (56, 180, "2p"),
            (82, 180, "5"),
            (105, 180, "Leg uit wat de auteur bedoelt in alinea 2."),
        ],
        cv_rows=[
            (56, 60, "Beoordelingsmodel"),
            (56, 90, "1"),
            (100, 90, "maximumscore 2"),
            (56, 150, "5"),
            (100, 150, "maximumscore 2"),
        ],
    )
    exam_red = parse_exam_pdfs(
        exam_id="vwo-nederlands-2025-1",
        subject="Nederlands",
        year=2025,
        period=1,
        title="Redacted test",
        source_url="https://www.examenblad.nl/",
        opgaven_pdf=opg_red,
        correctievoorschrift_pdf=cv_red,
        assets_root=assets_root,
        use_gemini=False,
    )
    assert [q.question_number for q in exam_red.questions] == [1, 5]
    assert exam_red.diagnostics is not None
    assert any("copyright_redacted_questions=[2, 3, 4]" in d for d in exam_red.diagnostics)

    # 4. Scanned / image-only PDF (0 extractable chars) raises unreadable_or_unparseable
    scan_pdf = tmp_path / "scanned.pdf"
    doc_scan = pymupdf.open()
    doc_scan.new_page(width=595, height=842)
    doc_scan.save(str(scan_pdf))
    doc_scan.close()
    with pytest.raises(ValueError, match="unreadable_or_unparseable"):
        parse_exam_pdfs(
            exam_id="vwo-natuurkunde-2016-1",
            subject="Natuurkunde",
            year=2016,
            period=1,
            title="Scanned test",
            source_url="https://www.examenblad.nl/",
            opgaven_pdf=scan_pdf,
            correctievoorschrift_pdf=cv_ok,
            assets_root=assets_root,
            use_gemini=False,
        )


class _FakeResp:
    def __init__(self, status_code: int, text: str = "", content: bytes = b"") -> None:
        self.status_code = status_code
        self.text = text
        self.content = content
        self.url = "https://www.examenblad.nl/"

    def iter_content(self, chunk_size: int = 65536):
        yield self.content

    def raise_for_status(self) -> None:
        if self.status_code >= 400:
            import requests
            err = requests.HTTPError(f"HTTP {self.status_code}")
            err.response = self  # type: ignore[assignment]
            raise err


def test_fetch_all_bundles_multi_year_and_covid_gap(tmp_path: Path, monkeypatch) -> None:
    pdf_bytes = b"%PDF-1.4\n%fake-pdf-payload-padding-" + (b"0" * 1024)

    html_root = """
    <html><body>
      <select><option value="2025">2025</option><option value="2024">2024</option><option value="2020">2020</option></select>
    </body></html>
    """
    html_2025_na = """
    <html><body>
      <a href="/2025/vwo/documenten/cse-1/vw-1023-a-25-1-o">Opgaven PDF</a>
      <a href="/2025/vwo/documenten/cse-1/vw-1023-a-25-1-c">Correctievoorschrift PDF</a>
      <a href="/2025/vwo/documenten/cse-1/vw-1023-a-25-1-c-a1">Aanvulling correctievoorschrift PDF</a>
      <a href="/2025/vwo/documenten/cse-1/natuurkunde-vwo-omzettingstabel-normering">Omzettingstabel normering</a>
      <a href="/2025/vwo/documenten/cse-2/vw-1023-a-25-2-o">Opgaven PDF</a>
      <a href="/2025/vwo/documenten/cse-2/vw-1023-a-25-2-c">Correctievoorschrift PDF</a>
    </body></html>
    """
    html_normering = "<html><body>N-term 1,1 Scoreschaal 74</body></html>"
    html_archive_2017 = """
    <html><body>
      <a href="/examen/natuurkunde-vwo-2/2017/vwo">natuurkunde vwo</a>
    </body></html>
    """
    html_2017_na = """
    <html><body>
      <a href="/examendocument/2017/cse-1/natuurkunde-vwo/opgaven/2017/vwo/f=/VW-1023-a-17-1-o.pdf">PDF document Opgaven</a>
      <a href="/examendocument/2017/cse-1/natuurkunde-vwo/correctievoorschrift/2017/vwo/f=/VW-1023-a-17-1-c.pdf">PDF document Correctievoorschrift</a>
    </body></html>
    """
    html_schoolexamen = "<html><body><p>Alleen schoolexamen</p></body></html>"

    class FakeSession:
        headers: Dict[str, str] = {}

        def get(self, url: str, timeout=20, stream=False, allow_redirects=True):
            if url == scraper.BASE_URL:
                return _FakeResp(200, text=html_root)
            if "wiskunde-d-vwo" in url or "bewegen-sport-maatschappij-vwo" in url:
                return _FakeResp(200, text=html_schoolexamen)
            if url.endswith("/2025/vwo/vakken/exacte-vakken/natuurkunde-vwo"):
                return _FakeResp(200, text=html_2025_na)
            if "omzettingstabel" in url:
                return _FakeResp(200, text=html_normering)
            if url.endswith("/item/vwo/2017/vwo"):
                return _FakeResp(200, text=html_archive_2017)
            if url.endswith("/examen/natuurkunde-vwo-2/2017/vwo"):
                return _FakeResp(200, text=html_2017_na)
            if any(k in url for k in ("-o", "-c", "-c-a1", ".pdf")):
                return _FakeResp(200, content=pdf_bytes)
            if "/2020/" in url:
                return _FakeResp(200, text="<html><body>Geen centraal examen in 2020</body></html>")
            return _FakeResp(404, text="Not found")

    monkeypatch.setattr(scraper, "_create_session", lambda: FakeSession())

    bundles, report = scraper.fetch_all_bundles_for_cse_subjects(
        cache_dir=tmp_path / "cache",
        years=[2025, 2020, 2017],
        periods=(1, 2),
        request_delay=0.0,
        include_archive=True,
    )

    na_bundles = [b for b in bundles if b.subject == "Natuurkunde"]
    assert {(b.year, b.period) for b in na_bundles} == {(2025, 1), (2025, 2), (2017, 1)}
    b_2025_1 = next(b for b in na_bundles if b.year == 2025 and b.period == 1)
    assert b_2025_1.n_term == 1.1
    assert b_2025_1.official_max_points == 74
    assert b_2025_1.aanvulling_pdf is not None and b_2025_1.aanvulling_pdf.exists()
    assert report["non_cse_probes"]["Wiskunde D"]["is_schoolexamen_only"] is True
    assert report["non_cse_probes"]["BSM"]["is_schoolexamen_only"] is True
    assert any(e.get("reason") == "no_cse_2020_covid_gap" and e["status"] == "missing" for e in report["availability"])


def test_audit_availability_classifies_all_four_statuses(tmp_path: Path, capsys) -> None:
    out_dir = tmp_path / "exams"
    cache_dir = tmp_path / "cache"
    out_dir.mkdir()
    cache_dir.mkdir()

    # 1) processed_in_dataset: vwo-natuurkunde-2024-1
    q = Question(
        id="vwo-natuurkunde-2024-1-q01",
        exam_id="vwo-natuurkunde-2024-1",
        question_number=1,
        subject="Natuurkunde",
        topic="Mechanica",
        question_text="Bereken F.",
        max_points=2,
        difficulty_level=4,
        difficulty_category="gemiddeld",
        rubric=[RubricCriterion(criterion="Juiste formule", points=2)],
        model_answer="F = m a",
    )
    ex = Exam(
        id="vwo-natuurkunde-2024-1",
        subject="Natuurkunde",
        year=2024,
        period=1,
        title="VWO Natuurkunde 2024 tijdvak 1",
        duration_minutes=180,
        n_term=1.0,
        max_points=2,
        source_url="https://www.examenblad.nl/",
        is_official_cse=True,
        contexts=[],
        questions=[q],
    )
    (out_dir / f"{ex.id}.json").write_text(ex.model_dump_json(indent=2), encoding="utf-8")

    # 2) available_on_examenblad (in local cache but not yet processed): vwo-natuurkunde-2024-2
    b_avail = cache_dir / "vwo-natuurkunde-2024-2"
    b_avail.mkdir()
    (b_avail / "metadata.json").write_text(
        json.dumps({"subject": "Natuurkunde", "year": 2024, "period": 2, "source_url": "https://www.examenblad.nl/"}),
        encoding="utf-8",
    )
    (b_avail / "opgaven.pdf").write_bytes(b"%PDF-1.4\n")
    (b_avail / "correctievoorschrift.pdf").write_bytes(b"%PDF-1.4\n")

    # 3) unreadable_or_unparseable marker: vwo-scheikunde-2024-1
    b_bad = cache_dir / "vwo-scheikunde-2024-1"
    b_bad.mkdir()
    (b_bad / "unreadable.json").write_text(
        json.dumps({"exam_id": "vwo-scheikunde-2024-1", "reason": "scanned_image_only"}),
        encoding="utf-8",
    )

    report = audit_availability(output_dir=out_dir, local_dir=cache_dir, years=[2024, 2020])
    by_id = {e["exam_id"]: e for e in report["entries"]}

    assert by_id["vwo-natuurkunde-2024-1"]["status"] == "processed_in_dataset"
    assert by_id["vwo-natuurkunde-2024-2"]["status"] == "available_on_examenblad"
    assert by_id["vwo-scheikunde-2024-1"]["status"] == "unreadable_or_unparseable"
    assert by_id["vwo-natuurkunde-2020-1"]["status"] == "missing"

    # CLI entrypoint --audit-availability --local-dir
    rc = etl_main(
        [
            "--audit-availability",
            "--local-dir",
            str(cache_dir),
            "--output-dir",
            str(out_dir),
            "--years",
            "2024",
            "2020",
        ]
    )
    assert rc == 0
    stdout_data = json.loads(capsys.readouterr().out)
    assert stdout_data["summary"]["processed_in_dataset"] >= 1
    assert stdout_data["summary"]["available_on_examenblad"] >= 1
    assert stdout_data["summary"]["unreadable_or_unparseable"] >= 1
    assert stdout_data["summary"]["missing"] >= 1
