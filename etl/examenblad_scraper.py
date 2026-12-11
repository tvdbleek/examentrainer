"""Discover and download real VWO exam PDFs and N-term metadata from examenblad.nl."""

from __future__ import annotations

import json
import re
import time
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Dict, List, Literal, Optional
from urllib.parse import urljoin

import pymupdf
import requests
from bs4 import BeautifulSoup

from etl.taxonomy import Subject, WISKUNDE_D_EXAMENPROGRAMMA_URL

BASE_URL = "https://www.examenblad.nl"
DEFAULT_CACHE_DIR = Path(__file__).resolve().parent / "cache"

SUBJECT_PAGE_PATHS: Dict[Subject, str] = {
    "Natuurkunde": "exacte-vakken/natuurkunde-vwo",
    "Scheikunde": "exacte-vakken/scheikunde-vwo",
    "Wiskunde B": "exacte-vakken/wiskunde-b-vwo",
    "Wiskunde D": "exacte-vakken/wiskunde-d-vwo",
    "Biologie": "exacte-vakken/biologie-vwo",
    "Nederlands": "talen/nederlands-vwo",
    "Engels": "talen/engels-vwo",
}

CSE_SUBJECTS: List[Subject] = [
    "Natuurkunde",
    "Scheikunde",
    "Wiskunde B",
    "Biologie",
    "Nederlands",
    "Engels",
]

COPYRIGHT_PROBE_PATTERNS = [
    re.compile(r"om\s+copyrightredenen", re.IGNORECASE),
    re.compile(r"copyright\s*redenen", re.IGNORECASE),
    re.compile(r"niet\s+gepubliceerd", re.IGNORECASE),
    re.compile(r"tekst\s+niet\s+opgenomen", re.IGNORECASE),
    re.compile(r"vanwege\s+auteursrecht", re.IGNORECASE),
]


@dataclass
class ExamDocumentBundle:
    subject: Subject
    year: int
    period: Literal[1, 2]
    source_url: str
    n_term: Optional[float] = None
    official_max_points: Optional[int] = None
    opgaven_pdf: Optional[Path] = None
    correctievoorschrift_pdf: Optional[Path] = None
    uitwerkbijlage_pdf: Optional[Path] = None
    tekstboekje_pdf: Optional[Path] = None
    aanvulling_pdf: Optional[Path] = None
    diagnostics: List[str] = field(default_factory=list)


def _create_session() -> requests.Session:
    session = requests.Session()
    session.headers.update(
        {
            "User-Agent": (
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36"
            ),
            "Accept-Language": "nl-NL,nl;q=0.9,en;q=0.8",
        }
    )
    return session


def _request_with_retries(
    session: requests.Session,
    url: str,
    retries: int = 3,
    timeout: int = 30,
    stream: bool = False,
) -> requests.Response:
    last_exc: Optional[Exception] = None
    for attempt in range(1, retries + 1):
        try:
            resp = session.get(url, timeout=timeout, stream=stream, allow_redirects=True)
            if resp.status_code == 200:
                return resp
            if resp.status_code in (429, 500, 502, 503, 504):
                time.sleep(1.0 * attempt)
                continue
            resp.raise_for_status()
        except Exception as exc:
            last_exc = exc
            if attempt < retries:
                time.sleep(1.0 * attempt)
    raise RuntimeError(f"Failed to fetch {url} after {retries} attempts: {last_exc}")


def _download_pdf(session: requests.Session, url: str, dest: Path) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 1024:
        # Verify PDF magic header
        with dest.open("rb") as f:
            if f.read(4) == b"%PDF":
                return dest

    resp = _request_with_retries(session, url, stream=True, timeout=45)
    tmp = dest.with_suffix(".tmp")
    with tmp.open("wb") as f:
        for chunk in resp.iter_content(chunk_size=65536):
            if chunk:
                f.write(chunk)
    with tmp.open("rb") as f:
        header = f.read(4)
    if header != b"%PDF":
        tmp.unlink(missing_ok=True)
        raise ValueError(f"Downloaded content from {url} is not a PDF (header={header!r})")
    tmp.replace(dest)
    return dest


def _parse_normering_page(session: requests.Session, url: str) -> tuple[Optional[float], Optional[int]]:
    try:
        resp = _request_with_retries(session, url, retries=2, timeout=20)
        text = BeautifulSoup(resp.text, "html.parser").get_text(" ", strip=True)
        n_match = re.search(r"N-term\s+(\d+(?:[.,]\d+)?)", text, re.IGNORECASE)
        s_match = re.search(r"Scoreschaal\s+(\d+)", text, re.IGNORECASE)
        n_term = float(n_match.group(1).replace(",", ".")) if n_match else None
        max_pts = int(s_match.group(1)) if s_match else None
        return n_term, max_pts
    except Exception:
        return None, None


def _count_non_restricted_texts(pdf_path: Path) -> tuple[int, int]:
    """Quick scan of a tekstboekje PDF to count unrestricted vs restricted Tekst sections."""
    doc = pymupdf.open(str(pdf_path))
    full_text = "\n".join(page.get_text("text") for page in doc)
    doc.close()

    # Split by 'Tekst 1', 'Tekst 2', ... or 'Text 1', 'Text 2', ...
    sections = re.split(r"(?m)^(?:Tekst|Text)\s+(\d+)\b", full_text)
    if len(sections) <= 1:
        is_restricted = any(p.search(full_text) for p in COPYRIGHT_PROBE_PATTERNS)
        return (0 if is_restricted else 1, 1 if is_restricted else 0)

    unrestricted = 0
    restricted = 0
    # sections = [preamble, num1, body1, num2, body2, ...]
    for i in range(1, len(sections), 2):
        body = sections[i + 1] if i + 1 < len(sections) else ""
        # Short placeholder body + copyright notice means redacted text
        has_notice = any(p.search(body) for p in COPYRIGHT_PROBE_PATTERNS)
        if has_notice and len(body.strip()) < 900:
            restricted += 1
        elif len(body.strip()) >= 250:
            unrestricted += 1
    return unrestricted, restricted


def probe_wiskunde_d_examenprogramma(
    session: Optional[requests.Session] = None,
) -> dict:
    """Verify the official Wiskunde D examenprogramma page on examenblad.nl."""
    sess = session or _create_session()
    try:
        resp = _request_with_retries(sess, WISKUNDE_D_EXAMENPROGRAMMA_URL, retries=2, timeout=20)
        soup = BeautifulSoup(resp.text, "html.parser")
        doc_links = []
        for a in soup.find_all("a", href=True):
            href = a["href"]
            label = a.get_text(" ", strip=True)
            if any(k in href.lower() or k in label.lower() for k in ("examenprogramma", "syllabus", "wiskunde-d")):
                doc_links.append({"label": label, "url": urljoin(BASE_URL, href)})
        return {
            "subject": "Wiskunde D",
            "status_code": resp.status_code,
            "url": resp.url,
            "is_schoolexamen_only": "alleen schoolexamen" in resp.text.lower() or "schoolexamen" in resp.text.lower(),
            "document_links": doc_links[:10],
        }
    except Exception as exc:
        return {
            "subject": "Wiskunde D",
            "status_code": None,
            "url": WISKUNDE_D_EXAMENPROGRAMMA_URL,
            "error": str(exc),
        }


def fetch_exam_bundle(
    subject: Subject,
    year: int,
    period: Literal[1, 2],
    cache_dir: Path = DEFAULT_CACHE_DIR,
    session: Optional[requests.Session] = None,
) -> Optional[ExamDocumentBundle]:
    """Fetch PDFs and N-term metadata for a given VWO subject, year, and tijdvak."""
    if subject not in SUBJECT_PAGE_PATHS or subject == "Wiskunde D":
        return None

    sess = session or _create_session()
    page_url = f"{BASE_URL}/{year}/vwo/vakken/{SUBJECT_PAGE_PATHS[subject]}"
    resp = _request_with_retries(sess, page_url, retries=3, timeout=25)
    soup = BeautifulSoup(resp.text, "html.parser")

    cse_prefix = f"/{year}/vwo/documenten/cse-{period}/"
    links_for_period: List[tuple[str, str]] = []
    for a in soup.find_all("a", href=True):
        href = a["href"]
        if cse_prefix in href:
            links_for_period.append((a.get_text(" ", strip=True), urljoin(BASE_URL, href)))

    if not links_for_period:
        return None

    slug = subject.lower().replace(" ", "-")
    bundle_dir = cache_dir / f"vwo-{slug}-{year}-{period}"
    bundle = ExamDocumentBundle(
        subject=subject,
        year=year,
        period=period,
        source_url=page_url,
    )

    for label, url in links_for_period:
        lower_label = label.lower()
        lower_url = url.lower()
        if "omzettingstabel" in lower_label or "omzettingstabel" in lower_url:
            n_term, max_pts = _parse_normering_page(sess, url)
            bundle.n_term = n_term
            bundle.official_max_points = max_pts
            bundle.diagnostics.append(f"normering: n_term={n_term}, max_pts={max_pts}")
            continue

        if lower_label.startswith("aanvulling") or lower_url.endswith("-c-a"):
            dest = bundle_dir / "aanvulling.pdf"
            bundle.aanvulling_pdf = _download_pdf(sess, url, dest)
            bundle.diagnostics.append(f"downloaded aanvulling from {url}")
        elif lower_label.startswith("opgaven") or lower_url.endswith("-o"):
            dest = bundle_dir / "opgaven.pdf"
            bundle.opgaven_pdf = _download_pdf(sess, url, dest)
            bundle.diagnostics.append(f"downloaded opgaven from {url}")
        elif lower_label.startswith("correctievoorschrift") or lower_url.endswith("-c"):
            dest = bundle_dir / "correctievoorschrift.pdf"
            bundle.correctievoorschrift_pdf = _download_pdf(sess, url, dest)
            bundle.diagnostics.append(f"downloaded correctievoorschrift from {url}")
        elif lower_label.startswith("uitwerkbijlage") or lower_url.endswith("-u"):
            dest = bundle_dir / "uitwerkbijlage.pdf"
            bundle.uitwerkbijlage_pdf = _download_pdf(sess, url, dest)
            bundle.diagnostics.append(f"downloaded uitwerkbijlage from {url}")
        elif lower_label.startswith("bijlage") or "tekstboekje" in lower_label or lower_url.endswith("-b"):
            dest = bundle_dir / "tekstboekje.pdf"
            bundle.tekstboekje_pdf = _download_pdf(sess, url, dest)
            bundle.diagnostics.append(f"downloaded tekstboekje from {url}")

    if not bundle.opgaven_pdf or not bundle.correctievoorschrift_pdf:
        return None

    meta_path = bundle_dir / "metadata.json"
    meta_path.write_text(
        json.dumps(
            {
                "subject": bundle.subject,
                "year": bundle.year,
                "period": bundle.period,
                "source_url": bundle.source_url,
                "n_term": bundle.n_term,
                "official_max_points": bundle.official_max_points,
                "diagnostics": bundle.diagnostics,
            },
            indent=2,
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    return bundle


def fetch_best_bundles_for_all_cse_subjects(
    cache_dir: Path = DEFAULT_CACHE_DIR,
    preferred_years: Optional[List[int]] = None,
) -> tuple[List[ExamDocumentBundle], dict]:
    """Fetch real VWO exam bundles across all 6 CSE subjects, scanning years for Nederlands/Engels non-restricted texts."""
    years = preferred_years or [2024, 2023, 2022, 2021, 2025]
    sess = _create_session()
    bundles: List[ExamDocumentBundle] = []
    report: dict = {"subjects": {}, "wiskunde_d_probe": probe_wiskunde_d_examenprogramma(sess)}

    for subject in CSE_SUBJECTS:
        subj_diag: List[str] = []
        chosen: Optional[ExamDocumentBundle] = None

        if subject in ("Nederlands", "Engels"):
            best_score = -1
            for year in years:
                for period in (1, 2):
                    try:
                        b = fetch_exam_bundle(subject, year, period, cache_dir=cache_dir, session=sess)
                        if not b:
                            subj_diag.append(f"{year}-tv{period}: missing documents")
                            continue
                        if b.tekstboekje_pdf and b.tekstboekje_pdf.exists():
                            unrestricted, restricted = _count_non_restricted_texts(b.tekstboekje_pdf)
                        else:
                            unrestricted, restricted = _count_non_restricted_texts(b.opgaven_pdf)
                        subj_diag.append(
                            f"{year}-tv{period}: unrestricted_texts={unrestricted}, restricted_texts={restricted}"
                        )
                        # Prefer an exam with >= 2 unrestricted texts (and if some are restricted too, even better for realistic testing)
                        if unrestricted > best_score:
                            best_score = unrestricted
                            chosen = b
                        if unrestricted >= 2:
                            break
                    except Exception as exc:
                        subj_diag.append(f"{year}-tv{period}: error {exc}")
                if chosen is not None and best_score >= 2:
                    break
        else:
            for year in years:
                for period in (1, 2):
                    try:
                        b = fetch_exam_bundle(subject, year, period, cache_dir=cache_dir, session=sess)
                        if b:
                            chosen = b
                            subj_diag.append(f"{year}-tv{period}: fetched ok (n_term={b.n_term})")
                            break
                    except Exception as exc:
                        subj_diag.append(f"{year}-tv{period}: error {exc}")
                if chosen is not None:
                    break

        if chosen:
            bundles.append(chosen)
        report["subjects"][subject] = {
            "chosen": f"{chosen.year}-tv{chosen.period}" if chosen else None,
            "diagnostics": subj_diag,
        }

    return bundles, report
