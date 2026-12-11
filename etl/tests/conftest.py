"""Programmatic PyMuPDF + Pillow PDF fixtures for deterministic ETL testing."""

from __future__ import annotations

import io
import sys
from pathlib import Path
from typing import Dict

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

import pymupdf
import pytest
from PIL import Image, ImageDraw


def _make_sample_png_bytes(width: int = 160, height: int = 100) -> bytes:
    img = Image.new("RGB", (width, height), "white")
    draw = ImageDraw.Draw(img)
    draw.rectangle([10, 10, width - 10, height - 10], outline="black", width=3)
    draw.line([(15, height - 20), (width - 15, 20)], fill="blue", width=3)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


@pytest.fixture
def science_pdf_bundle(tmp_path: Path) -> Dict[str, Path]:
    """Create synthetic science opgaven + uitwerkbijlage + correctievoorschrift PDFs."""
    bundle_dir = tmp_path / "science_bundle"
    bundle_dir.mkdir(parents=True, exist_ok=True)

    # 1. opgaven.pdf with vector diagram (Q1) and raster image (Q2)
    opg_path = bundle_dir / "opgaven.pdf"
    doc = pymupdf.open()
    page = doc.new_page(width=595, height=842)
    page.insert_text((82, 55), "Opgave 1: Mechanica en Arbeid", fontsize=13)
    page.insert_text((105, 82), "Een fietser met massa 70 kg remt af over 50 m.", fontsize=10.5)
    page.insert_text((57, 110), "3p", fontsize=9)
    page.insert_text((82, 110), "1", fontsize=10.5)
    page.insert_text((105, 110), "Bereken de gemiddelde remkracht op de fietser.", fontsize=10.5)

    # Vector drawing cluster (axes + velocity graph)
    for p1, p2 in [
        (pymupdf.Point(120, 260), pymupdf.Point(340, 260)),
        (pymupdf.Point(120, 150), pymupdf.Point(120, 260)),
        (pymupdf.Point(120, 170), pymupdf.Point(320, 255)),
    ]:
        shape = page.new_shape()
        shape.draw_line(p1, p2)
        shape.finish(color=(0, 0, 0), width=2.0)
        shape.commit()

    page.insert_text((57, 295), "2p", fontsize=9)
    page.insert_text((82, 295), "2", fontsize=10.5)
    page.insert_text((105, 295), "Bepaal de vertraging met behulp van de uitwerkbijlage.", fontsize=10.5)

    # Raster image for Q2
    png_bytes = _make_sample_png_bytes(180, 100)
    page.insert_image(pymupdf.Rect(120, 330, 300, 430), stream=png_bytes)
    doc.save(str(opg_path))
    doc.close()

    # 2. uitwerkbijlage.pdf with question 2 diagram
    uit_path = bundle_dir / "uitwerkbijlage.pdf"
    doc_u = pymupdf.open()
    pu = doc_u.new_page(width=595, height=842)
    pu.insert_text((78, 70), "2", fontsize=11)
    su = pu.new_shape()
    su.draw_rect(pymupdf.Rect(110, 75, 450, 240))
    su.draw_line(pymupdf.Point(110, 160), pymupdf.Point(450, 160))
    su.finish(color=(0.1, 0.1, 0.1), width=1.5)
    su.commit()
    doc_u.save(str(uit_path))
    doc_u.close()

    # 3. correctievoorschrift.pdf with alternative method "of" / "Tweede methode"
    cv_path = bundle_dir / "correctievoorschrift.pdf"
    doc_c = pymupdf.open()
    pc = doc_c.new_page(width=595, height=842)
    y = 60
    cv_lines = [
        "4 Beoordelingsmodel",
        "1 maximumscore 3",
        "voorbeeld van een antwoord:",
        "• gebruik van W = E_k  1",
        "• invullen van massa en snelheid  1",
        "• completeren van de berekening  1",
        "of",
        "Tweede methode",
        "• gebruik van s = v_gem * t  1",
        "• gebruik van F = m * a  1",
        "• completeren van de berekening  1",
        "2 maximumscore 2",
        "• aflezen van de grafiek  1",
        "• completeren van de bepaling  1",
    ]
    for line in cv_lines:
        pc.insert_text((75, y), line, fontsize=10.5)
        y += 20
    doc_c.save(str(cv_path))
    doc_c.close()

    return {
        "opgaven": opg_path,
        "uitwerkbijlage": uit_path,
        "correctievoorschrift": cv_path,
    }


@pytest.fixture
def language_pdf_bundle(tmp_path: Path) -> Dict[str, Path]:
    """Create synthetic Nederlands bundle with 1 unrestricted text and 1 copyright-restricted text."""
    bundle_dir = tmp_path / "language_bundle"
    bundle_dir.mkdir(parents=True, exist_ok=True)

    # 1. tekstboekje.pdf
    tekst_path = bundle_dir / "tekstboekje.pdf"
    doc_t = pymupdf.open()
    p1 = doc_t.new_page(width=595, height=842)
    p1.insert_text((80, 60), "Tekst 1  Over leesvaardigheid", fontsize=12)
    p1.insert_text(
        (80, 95),
        "(1) Diep lezen vraagt aandacht en rust in een digitale wereld vol afleiding.",
        fontsize=10.5,
    )
    p1.insert_text(
        (80, 125),
        "(2) Daarom pleiten onderzoekers voor meer stille leestijd in de klas.",
        fontsize=10.5,
    )

    p2 = doc_t.new_page(width=595, height=842)
    p2.insert_text((80, 60), "Tekst 2  Beschermd artikel", fontsize=12)
    p2.insert_text(
        (80, 95),
        "Deze tekst is om copyrightredenen niet gepubliceerd in deze digitale uitgave.",
        fontsize=10.5,
    )
    doc_t.save(str(tekst_path))
    doc_t.close()

    # 2. opgaven.pdf
    opg_path = bundle_dir / "opgaven.pdf"
    doc_o = pymupdf.open()
    po = doc_o.new_page(width=595, height=842)
    po.insert_text((82, 60), "Tekst 1", fontsize=12)
    po.insert_text((57, 90), "2p", fontsize=9)
    po.insert_text((82, 90), "1", fontsize=10.5)
    po.insert_text((105, 90), "Wat is volgens alinea 1 en 2 de hoofdgedachte van tekst 1?", fontsize=10.5)
    po.insert_text((57, 130), "1p", fontsize=9)
    po.insert_text((82, 130), "2", fontsize=10.5)
    po.insert_text((105, 130), "Welke toon past het best bij tekst 1?", fontsize=10.5)
    po.insert_text((105, 148), "A ironisch", fontsize=10.5)
    po.insert_text((105, 166), "B betogend", fontsize=10.5)
    po.insert_text((105, 184), "C spottend", fontsize=10.5)
    po.insert_text((105, 202), "D verhalend", fontsize=10.5)

    po.insert_text((82, 240), "Tekst 2", fontsize=12)
    po.insert_text((57, 270), "1p", fontsize=9)
    po.insert_text((82, 270), "3", fontsize=10.5)
    po.insert_text((105, 270), "Vat de kern van tekst 2 samen.", fontsize=10.5)
    doc_o.save(str(opg_path))
    doc_o.close()

    # 3. correctievoorschrift.pdf
    cv_path = bundle_dir / "correctievoorschrift.pdf"
    doc_c = pymupdf.open()
    pc = doc_c.new_page(width=595, height=842)
    y = 60
    for line in [
        "4 Beoordelingsmodel",
        "1 maximumscore 2",
        "• diep lezen vereist concentratie zonder digitale afleiding  1",
        "• scholen moeten daarom meer stille leestijd inruimen  1",
        "2 B",
        "3 maximumscore 1",
        "• benoemen van de kern van tekst 2  1",
    ]:
        pc.insert_text((75, y), line, fontsize=10.5)
        y += 20
    doc_c.save(str(cv_path))
    doc_c.close()

    return {
        "tekstboekje": tekst_path,
        "opgaven": opg_path,
        "correctievoorschrift": cv_path,
    }
