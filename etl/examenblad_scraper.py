"""Discover and download real VWO exam PDFs and N-term metadata from examenblad.nl (2015–present)."""

from __future__ import annotations

import json
import re
import time
from dataclasses import dataclass, field
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Literal, Optional, Sequence, Tuple
from urllib.parse import urljoin

import pymupdf
import requests
from bs4 import BeautifulSoup

from etl.taxonomy import Subject, WISKUNDE_D_EXAMENPROGRAMMA_URL

BASE_URL = "https://www.examenblad.nl"
ARCHIVE_BASE_URL = (
    "https://archief28.sitearchief.nl/archives/sitearchief/20230828000000/https://www.examenblad.nl"
)
DEFAULT_CACHE_DIR = Path(__file__).resolve().parent / "cache"
DEFAULT_REQUEST_DELAY = 0.25

SUBJECT_PAGE_PATHS: Dict[Subject, str] = {
    "Natuurkunde": "exacte-vakken/natuurkunde-vwo",
    "Scheikunde": "exacte-vakken/scheikunde-vwo",
    "Wiskunde A": "exacte-vakken/wiskunde-a-vwo",
    "Wiskunde B": "exacte-vakken/wiskunde-b-vwo",
    "Wiskunde C": "exacte-vakken/wiskunde-c-vwo",
    "Wiskunde D": "exacte-vakken/wiskunde-d-vwo",
    "Biologie": "exacte-vakken/biologie-vwo",
    "Economie": "maatschappijvakken/economie-vwo",
    "Bedrijfseconomie": "maatschappijvakken/bedrijfseconomie-vwo",
    "Geschiedenis": "maatschappijvakken/geschiedenis-vwo",
    "Aardrijkskunde": "maatschappijvakken/aardrijkskunde-vwo",
    "Maatschappijwetenschappen": "maatschappijvakken/maatschappij-wetenschappen-vwo",
    "Filosofie": "maatschappijvakken/filosofie-vwo",
    "Nederlands": "talen/nederlands-vwo",
    "Engels": "talen/engels-vwo",
    "Duits": "talen/duits-vwo",
    "Frans": "talen/frans-vwo",
    "BSM": "kunstvakken-lo/bewegen-sport-maatschappij-vwo",
}

CSE_SUBJECTS: List[Subject] = [
    "Natuurkunde",
    "Scheikunde",
    "Wiskunde A",
    "Wiskunde B",
    "Wiskunde C",
    "Biologie",
    "Economie",
    "Bedrijfseconomie",
    "Geschiedenis",
    "Aardrijkskunde",
    "Maatschappijwetenschappen",
    "Filosofie",
    "Nederlands",
    "Engels",
    "Duits",
    "Frans",
]

NON_CSE_SUBJECTS: List[Subject] = [
    "Wiskunde D",
    "BSM",
]

BSM_EXAMENPROGRAMMA_URL = (
    "https://www.examenblad.nl/2025/vwo/vakken/kunstvakken-lo/bewegen-sport-maatschappij-vwo"
)

_ARCHIVE_SUBJECT_LABELS: Dict[Subject, str] = {
    "Natuurkunde": "natuurkunde vwo",
    "Scheikunde": "scheikunde vwo",
    "Wiskunde A": "wiskunde a vwo",
    "Wiskunde B": "wiskunde b vwo",
    "Wiskunde C": "wiskunde c vwo",
    "Wiskunde D": "wiskunde d vwo",
    "Biologie": "biologie vwo",
    "Economie": "economie vwo",
    "Bedrijfseconomie": "bedrijfseconomie vwo",
    "Geschiedenis": "geschiedenis vwo",
    "Aardrijkskunde": "aardrijkskunde vwo",
    "Maatschappijwetenschappen": "maatschappijwetenschappen vwo",
    "Filosofie": "filosofie vwo",
    "Nederlands": "nederlands vwo",
    "Engels": "engels vwo",
    "Duits": "duits vwo",
    "Frans": "frans vwo",
    "BSM": "bewegen, sport en maatschappij vwo",
}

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
    aanvulling_pdfs: List[Path] = field(default_factory=list)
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


def _throttle(request_delay: float) -> None:
    if request_delay > 0:
        time.sleep(request_delay)


def _request_with_retries(
    session: requests.Session,
    url: str,
    retries: int = 3,
    timeout: int = 30,
    stream: bool = False,
    request_delay: float = 0.0,
    allow_404: bool = False,
) -> Optional[requests.Response]:
    last_exc: Optional[Exception] = None
    for attempt in range(1, retries + 1):
        try:
            _throttle(request_delay)
            resp = session.get(url, timeout=timeout, stream=stream, allow_redirects=True)
            if resp.status_code == 200:
                return resp
            if resp.status_code == 404:
                if allow_404:
                    return None
                resp.raise_for_status()
            if resp.status_code in (429, 500, 502, 503, 504):
                time.sleep(1.0 * attempt)
                continue
            resp.raise_for_status()
        except requests.HTTPError as exc:
            if exc.response is not None and exc.response.status_code == 404:
                if allow_404:
                    return None
                raise
            last_exc = exc
            if attempt < retries:
                time.sleep(1.0 * attempt)
        except Exception as exc:
            last_exc = exc
            if attempt < retries:
                time.sleep(1.0 * attempt)
    raise RuntimeError(f"Failed to fetch {url} after {retries} attempts: {last_exc}")


def _is_valid_pdf(path: Path) -> bool:
    if not path.exists() or path.stat().st_size <= 512:
        return False
    with path.open("rb") as f:
        return f.read(4) == b"%PDF"


def _download_pdf(
    session: requests.Session,
    url: str,
    dest: Path,
    request_delay: float = 0.0,
) -> Path:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if _is_valid_pdf(dest):
        return dest

    resp = _request_with_retries(
        session, url, stream=True, timeout=45, request_delay=request_delay
    )
    assert resp is not None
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


def _parse_normering_page(
    session: requests.Session,
    url: str,
    request_delay: float = 0.0,
) -> tuple[Optional[float], Optional[int]]:
    try:
        resp = _request_with_retries(
            session, url, retries=2, timeout=20, request_delay=request_delay, allow_404=True
        )
        if resp is None:
            return None, None
        text = BeautifulSoup(resp.text, "html.parser").get_text(" ", strip=True)
        n_match = re.search(r"N-term\s*[:=]?\s*(\d+(?:[.,]\d+)?)", text, re.IGNORECASE)
        s_match = re.search(r"Scoreschaal\s*[:=]?\s*(\d+)", text, re.IGNORECASE)
        n_term = float(n_match.group(1).replace(",", ".")) if n_match else None
        max_pts = int(s_match.group(1)) if s_match else None
        if max_pts is None:
            # Archive normering table fallback: highest integer score mapped to 10,0
            top_scores = re.findall(r"\b(\d{1,3})\s+10[.,]0\b", text)
            if top_scores:
                max_pts = max(int(v) for v in top_scores)
        return n_term, max_pts
    except Exception:
        return None, None


def _count_non_restricted_texts(pdf_path: Path) -> tuple[int, int]:
    """Quick scan of a tekstboekje PDF to count unrestricted vs restricted Tekst sections."""
    doc = pymupdf.open(str(pdf_path))
    full_text = "\n".join(page.get_text("text") for page in doc)
    doc.close()

    sections = re.split(r"(?m)^(?:Tekst|Text)\s+(\d+)\b", full_text)
    if len(sections) <= 1:
        is_restricted = any(p.search(full_text) for p in COPYRIGHT_PROBE_PATTERNS)
        return (0 if is_restricted else 1, 1 if is_restricted else 0)

    unrestricted = 0
    restricted = 0
    for i in range(1, len(sections), 2):
        body = sections[i + 1] if i + 1 < len(sections) else ""
        has_notice = any(p.search(body) for p in COPYRIGHT_PROBE_PATTERNS)
        if has_notice and len(body.strip()) < 900:
            restricted += 1
        elif len(body.strip()) >= 250:
            unrestricted += 1
    return unrestricted, restricted


def _resolve_url(base_page_url: str, href: str) -> str:
    """Resolve relative or root-relative hrefs cleanly for both live site and sitearchief."""
    if href.startswith("http://") or href.startswith("https://"):
        return href
    if base_page_url.startswith(ARCHIVE_BASE_URL):
        if href.startswith("/archives/"):
            return urljoin("https://archief28.sitearchief.nl", href)
        if href.startswith("/"):
            return f"{ARCHIVE_BASE_URL}{href}"
        return urljoin(base_page_url, href)
    return urljoin(BASE_URL, href)


def _classify_cse_link(label: str, url: str) -> Optional[str]:
    """Classify an Examenblad CSE document link into normering/aanvulling/opgaven/correctievoorschrift/uitwerkbijlage/tekstboekje."""
    clean_label = re.sub(r"^pdf\s+document\s+", "", label.strip(), flags=re.IGNORECASE).lower()
    clean_url = url.split("?")[0].lower()
    if clean_url.endswith(".pdf"):
        clean_url_stem = clean_url[:-4]
    else:
        clean_url_stem = clean_url

    if "omzettingstabel" in clean_label or "omzettingstabel" in clean_url:
        return "normering"
    if (
        clean_label.startswith("aanvulling")
        or "aanvulling" in clean_label
        or re.search(r"-c-a\d*$", clean_url_stem)
    ):
        return "aanvulling"
    if "erratum" in clean_label or re.search(r"-e\d*$", clean_url_stem):
        return "erratum"
    if clean_label.startswith("uitwerkbijlage") or re.search(r"-u(?:_[a-z]+)?$", clean_url_stem):
        return "uitwerkbijlage"
    if clean_label.startswith("correctievoorschrift") or re.search(r"-c(?:_[a-z]+)?$", clean_url_stem):
        return "correctievoorschrift"
    if clean_label.startswith("opgaven") or re.search(r"-o(?:_[a-z]+)?$", clean_url_stem):
        return "opgaven"
    if (
        clean_label.startswith("bijlage")
        or "tekstboekje" in clean_label
        or re.search(r"-b(?:_[a-z]+)?$", clean_url_stem)
    ):
        return "tekstboekje"
    return None


def _get_archive_subject_url(
    session: requests.Session,
    subject: Subject,
    year: int,
    html_cache: Optional[Dict[str, str]] = None,
    request_delay: float = 0.0,
) -> Optional[str]:
    """Look up the canonical archive subject page URL for years < 2018 via /item/vwo/{year}/vwo."""
    index_url = f"{ARCHIVE_BASE_URL}/item/vwo/{year}/vwo"
    html: Optional[str] = html_cache.get(index_url) if html_cache is not None else None
    if html is None:
        resp = _request_with_retries(
            session, index_url, retries=2, timeout=20, request_delay=request_delay, allow_404=True
        )
        if resp is None:
            return None
        html = resp.text
        if html_cache is not None:
            html_cache[index_url] = html

    soup = BeautifulSoup(html, "html.parser")
    target = _ARCHIVE_SUBJECT_LABELS.get(subject, "")
    fallback_url: Optional[str] = None
    for a in soup.find_all("a", href=True):
        href = a["href"]
        if "/examen/" not in href:
            continue
        raw_txt = a.get_text(" ", strip=True).replace("\u00ad", "")
        norm_txt = re.sub(r"[\s\u00a0*]+$", "", raw_txt).strip().lower()
        if norm_txt == target:
            return _resolve_url(index_url, href.split("?")[0])
        if norm_txt.startswith(target) and "pilot" not in norm_txt and "bezem" not in norm_txt:
            fallback_url = fallback_url or _resolve_url(index_url, href.split("?")[0])
    return fallback_url


def _collect_period_links_from_page(
    session: requests.Session,
    subject: Subject,
    year: int,
    period: Literal[1, 2],
    html_cache: Optional[Dict[str, str]] = None,
    request_delay: float = 0.0,
) -> Tuple[Optional[str], List[Tuple[str, str]], bool]:
    """Fetch subject page HTML (modern or archive) and return (page_url, [(label, abs_url)], page_exists)."""
    if year >= 2018:
        if subject not in SUBJECT_PAGE_PATHS:
            return None, [], False
        page_url = f"{BASE_URL}/{year}/vwo/vakken/{SUBJECT_PAGE_PATHS[subject]}"
        cse_marker = f"/{year}/vwo/documenten/cse-{period}/"
    else:
        page_url = _get_archive_subject_url(
            session, subject, year, html_cache=html_cache, request_delay=request_delay
        )
        if not page_url:
            return None, [], False
        cse_marker = f"/examendocument/{year}/cse-{period}/"

    html: Optional[str] = html_cache.get(page_url) if html_cache is not None else None
    if html is None:
        resp = _request_with_retries(
            session, page_url, retries=3, timeout=25, request_delay=request_delay, allow_404=True
        )
        if resp is None:
            return page_url, [], False
        html = resp.text
        if html_cache is not None:
            html_cache[page_url] = html

    soup = BeautifulSoup(html, "html.parser")
    links_for_period: List[Tuple[str, str]] = []
    for a in soup.find_all("a", href=True):
        href = a["href"]
        if cse_marker in href:
            links_for_period.append((a.get_text(" ", strip=True), _resolve_url(page_url, href)))

    return page_url, links_for_period, True


def discover_available_vwo_years(
    session: Optional[requests.Session] = None,
    min_year: int = 2015,
    max_year: Optional[int] = None,
    include_archive: bool = True,
    request_delay: float = 0.0,
) -> List[int]:
    """Dynamically discover available VWO years on Examenblad.nl (and Archief 2002-2017 for <2018)."""
    sess = session or _create_session()
    upper_bound = max_year or max(datetime.now().year + 1, 2026)
    discovered: set[int] = set()

    try:
        resp = _request_with_retries(
            sess, BASE_URL, retries=2, timeout=20, request_delay=request_delay, allow_404=True
        )
        if resp is not None:
            soup = BeautifulSoup(resp.text, "html.parser")
            for el in soup.find_all(["option", "a"]):
                txt = el.get_text(" ", strip=True)
                val = el.get("value") or el.get("href") or ""
                if re.fullmatch(r"20\d{2}", txt):
                    y = int(txt)
                    if min_year <= y <= upper_bound:
                        discovered.add(y)
                for m in re.finditer(r"/(20\d{2})/vwo\b", val):
                    y = int(m.group(1))
                    if min_year <= y <= upper_bound:
                        discovered.add(y)
    except Exception:
        pass

    # Ensure modern years 2018..upper_bound are probed if homepage selector missed any
    if not discovered:
        for y in range(max(2018, min_year), upper_bound + 1):
            discovered.add(y)

    # Probe Archief 2002-2017 for years < 2018
    if include_archive and min_year < 2018:
        for y in range(min_year, min(2018, upper_bound + 1)):
            try:
                arch_url = f"{ARCHIVE_BASE_URL}/item/vwo/{y}/vwo"
                resp = _request_with_retries(
                    sess, arch_url, retries=1, timeout=15, request_delay=request_delay, allow_404=True
                )
                if resp is not None:
                    discovered.add(y)
            except Exception:
                continue

    return sorted(discovered, reverse=True)


def probe_wiskunde_d_examenprogramma(
    session: Optional[requests.Session] = None,
    request_delay: float = 0.0,
) -> dict:
    """Verify the official Wiskunde D examenprogramma page on examenblad.nl."""
    sess = session or _create_session()
    try:
        resp = _request_with_retries(
            sess,
            WISKUNDE_D_EXAMENPROGRAMMA_URL,
            retries=2,
            timeout=20,
            request_delay=request_delay,
            allow_404=True,
        )
        if resp is None:
            return {
                "subject": "Wiskunde D",
                "status_code": 404,
                "url": WISKUNDE_D_EXAMENPROGRAMMA_URL,
                "has_official_cse": False,
                "is_schoolexamen_only": True,
            }
        soup = BeautifulSoup(resp.text, "html.parser")
        doc_links = []
        has_cse = False
        for a in soup.find_all("a", href=True):
            href = a["href"]
            label = a.get_text(" ", strip=True)
            if "/documenten/cse-" in href.lower():
                has_cse = True
            if any(k in href.lower() or k in label.lower() for k in ("examenprogramma", "syllabus", "wiskunde-d")):
                doc_links.append({"label": label, "url": urljoin(BASE_URL, href)})
        return {
            "subject": "Wiskunde D",
            "status_code": resp.status_code,
            "url": resp.url,
            "has_official_cse": has_cse,
            "is_schoolexamen_only": not has_cse,
            "document_links": doc_links[:10],
        }
    except Exception as exc:
        return {
            "subject": "Wiskunde D",
            "status_code": None,
            "url": WISKUNDE_D_EXAMENPROGRAMMA_URL,
            "has_official_cse": False,
            "is_schoolexamen_only": True,
            "error": str(exc),
        }


def probe_bsm_examenprogramma(
    session: Optional[requests.Session] = None,
    request_delay: float = 0.0,
) -> dict:
    """Verify the official BSM page on examenblad.nl (confirmed schoolexamen-only unless CSE links appear)."""
    sess = session or _create_session()
    try:
        resp = _request_with_retries(
            sess,
            BSM_EXAMENPROGRAMMA_URL,
            retries=2,
            timeout=20,
            request_delay=request_delay,
            allow_404=True,
        )
        if resp is None:
            return {
                "subject": "BSM",
                "status_code": 404,
                "url": BSM_EXAMENPROGRAMMA_URL,
                "has_official_cse": False,
                "is_schoolexamen_only": True,
            }
        soup = BeautifulSoup(resp.text, "html.parser")
        doc_links = []
        has_cse = False
        for a in soup.find_all("a", href=True):
            href = a["href"]
            label = a.get_text(" ", strip=True)
            if "/documenten/cse-" in href.lower():
                has_cse = True
            if any(k in href.lower() or k in label.lower() for k in ("examenprogramma", "bewegen", "bsm")):
                doc_links.append({"label": label, "url": urljoin(BASE_URL, href)})
        return {
            "subject": "BSM",
            "status_code": resp.status_code,
            "url": resp.url,
            "has_official_cse": has_cse,
            "is_schoolexamen_only": not has_cse,
            "document_links": doc_links[:10],
        }
    except Exception as exc:
        return {
            "subject": "BSM",
            "status_code": None,
            "url": BSM_EXAMENPROGRAMMA_URL,
            "has_official_cse": False,
            "is_schoolexamen_only": True,
            "error": str(exc),
        }


def _load_cached_bundle(
    subject: Subject,
    year: int,
    period: Literal[1, 2],
    bundle_dir: Path,
) -> Optional[ExamDocumentBundle]:
    meta_path = bundle_dir / "metadata.json"
    opg_path = bundle_dir / "opgaven.pdf"
    cv_path = bundle_dir / "correctievoorschrift.pdf"
    if not (meta_path.exists() and _is_valid_pdf(opg_path) and _is_valid_pdf(cv_path)):
        return None
    try:
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
    except Exception:
        return None

    aanvulling_pdfs: List[Path] = []
    for p in sorted(bundle_dir.glob("aanvulling*.pdf")):
        if _is_valid_pdf(p):
            aanvulling_pdfs.append(p)

    uitwerk = bundle_dir / "uitwerkbijlage.pdf"
    tekst = bundle_dir / "tekstboekje.pdf"
    return ExamDocumentBundle(
        subject=subject,
        year=year,
        period=period,
        source_url=meta.get("source_url", ""),
        n_term=meta.get("n_term"),
        official_max_points=meta.get("official_max_points"),
        opgaven_pdf=opg_path,
        correctievoorschrift_pdf=cv_path,
        uitwerkbijlage_pdf=uitwerk if _is_valid_pdf(uitwerk) else None,
        tekstboekje_pdf=tekst if _is_valid_pdf(tekst) else None,
        aanvulling_pdf=aanvulling_pdfs[0] if aanvulling_pdfs else None,
        aanvulling_pdfs=aanvulling_pdfs,
        diagnostics=list(meta.get("diagnostics") or ["loaded from local cache"]),
    )


def fetch_exam_bundle(
    subject: Subject,
    year: int,
    period: Literal[1, 2],
    cache_dir: Path = DEFAULT_CACHE_DIR,
    session: Optional[requests.Session] = None,
    request_delay: float = 0.0,
    use_cache: bool = True,
    html_cache: Optional[Dict[str, str]] = None,
) -> Optional[ExamDocumentBundle]:
    """Fetch PDFs and N-term metadata for a given VWO subject, year, and tijdvak."""
    if subject not in SUBJECT_PAGE_PATHS:
        return None

    slug = subject.lower().replace(" ", "-")
    bundle_dir = cache_dir / f"vwo-{slug}-{year}-{period}"
    if use_cache:
        cached = _load_cached_bundle(subject, year, period, bundle_dir)
        if cached is not None:
            return cached

    sess = session or _create_session()
    page_url, links_for_period, page_exists = _collect_period_links_from_page(
        sess,
        subject,
        year,
        period,
        html_cache=html_cache,
        request_delay=request_delay,
    )
    if not page_exists or not page_url or not links_for_period:
        return None

    bundle = ExamDocumentBundle(
        subject=subject,
        year=year,
        period=period,
        source_url=page_url,
    )

    aanvulling_idx = 0
    for label, url in links_for_period:
        kind = _classify_cse_link(label, url)
        if kind == "normering":
            n_term, max_pts = _parse_normering_page(sess, url, request_delay=request_delay)
            bundle.n_term = n_term
            bundle.official_max_points = max_pts
            bundle.diagnostics.append(f"normering: n_term={n_term}, max_pts={max_pts}")
        elif kind == "aanvulling":
            aanvulling_idx += 1
            fname = "aanvulling.pdf" if aanvulling_idx == 1 else f"aanvulling_{aanvulling_idx}.pdf"
            dest = bundle_dir / fname
            path = _download_pdf(sess, url, dest, request_delay=request_delay)
            bundle.aanvulling_pdfs.append(path)
            if bundle.aanvulling_pdf is None:
                bundle.aanvulling_pdf = path
            bundle.diagnostics.append(f"downloaded {fname} from {url}")
        elif kind == "erratum":
            dest = bundle_dir / "erratum.pdf"
            path = _download_pdf(sess, url, dest, request_delay=request_delay)
            bundle.aanvulling_pdfs.append(path)
            if bundle.aanvulling_pdf is None:
                bundle.aanvulling_pdf = path
            bundle.diagnostics.append(f"downloaded erratum from {url}")
        elif kind == "opgaven":
            dest = bundle_dir / "opgaven.pdf"
            bundle.opgaven_pdf = _download_pdf(sess, url, dest, request_delay=request_delay)
            bundle.diagnostics.append(f"downloaded opgaven from {url}")
        elif kind == "correctievoorschrift":
            dest = bundle_dir / "correctievoorschrift.pdf"
            bundle.correctievoorschrift_pdf = _download_pdf(sess, url, dest, request_delay=request_delay)
            bundle.diagnostics.append(f"downloaded correctievoorschrift from {url}")
        elif kind == "uitwerkbijlage":
            dest = bundle_dir / "uitwerkbijlage.pdf"
            bundle.uitwerkbijlage_pdf = _download_pdf(sess, url, dest, request_delay=request_delay)
            bundle.diagnostics.append(f"downloaded uitwerkbijlage from {url}")
        elif kind == "tekstboekje":
            dest = bundle_dir / "tekstboekje.pdf"
            bundle.tekstboekje_pdf = _download_pdf(sess, url, dest, request_delay=request_delay)
            bundle.diagnostics.append(f"downloaded tekstboekje from {url}")

    if not bundle.opgaven_pdf or not bundle.correctievoorschrift_pdf:
        return None

    meta_path = bundle_dir / "metadata.json"
    meta_path.parent.mkdir(parents=True, exist_ok=True)
    meta_path.write_text(
        json.dumps(
            {
                "subject": bundle.subject,
                "year": bundle.year,
                "period": bundle.period,
                "source_url": bundle.source_url,
                "n_term": bundle.n_term,
                "official_max_points": bundle.official_max_points,
                "aanvulling_files": [p.name for p in bundle.aanvulling_pdfs],
                "diagnostics": bundle.diagnostics,
            },
            indent=2,
            ensure_ascii=False,
        ),
        encoding="utf-8",
    )
    return bundle


def check_subject_period_availability(
    subject: Subject,
    year: int,
    period: Literal[1, 2],
    session: Optional[requests.Session] = None,
    html_cache: Optional[Dict[str, str]] = None,
    request_delay: float = 0.0,
) -> dict:
    """Lightweight probe checking whether Examenblad.nl publishes opgaven + correctievoorschrift for (subject, year, period)."""
    sess = session or _create_session()
    if year == 2020:
        return {
            "subject": subject,
            "year": year,
            "period": period,
            "available": False,
            "reason": "no_cse_2020_covid_gap",
            "source_url": f"{BASE_URL}/2020/vwo/vakken/{SUBJECT_PAGE_PATHS.get(subject, '')}",
        }

    page_url, links_for_period, page_exists = _collect_period_links_from_page(
        sess, subject, year, period, html_cache=html_cache, request_delay=request_delay
    )
    if not page_exists:
        return {
            "subject": subject,
            "year": year,
            "period": period,
            "available": False,
            "reason": "page_not_found_404",
            "source_url": page_url,
        }

    kinds = {_classify_cse_link(lbl, url) for lbl, url in links_for_period}
    has_bundle = "opgaven" in kinds and "correctievoorschrift" in kinds
    return {
        "subject": subject,
        "year": year,
        "period": period,
        "available": has_bundle,
        "reason": "available" if has_bundle else "no_cse_documents",
        "source_url": page_url,
    }


def fetch_all_bundles_for_cse_subjects(
    cache_dir: Path = DEFAULT_CACHE_DIR,
    years: Optional[Sequence[int]] = None,
    periods: Sequence[Literal[1, 2]] = (1, 2),
    request_delay: float = DEFAULT_REQUEST_DELAY,
    include_archive: bool = True,
    session: Optional[requests.Session] = None,
    use_cache: bool = True,
) -> tuple[List[ExamDocumentBundle], dict]:
    """Dynamically discover and fetch all available VWO exam bundles across years and tijdvakken 1 & 2."""
    sess = session or _create_session()
    html_cache: Dict[str, str] = {}

    target_years = (
        sorted({int(y) for y in years}, reverse=True)
        if years
        else discover_available_vwo_years(
            session=sess,
            min_year=2015,
            include_archive=include_archive,
            request_delay=request_delay,
        )
    )

    bundles: List[ExamDocumentBundle] = []
    availability_entries: List[dict] = []
    report: dict = {
        "discovered_years": target_years,
        "subjects": {},
        "non_cse_probes": {
            "Wiskunde D": probe_wiskunde_d_examenprogramma(sess, request_delay=request_delay),
            "BSM": probe_bsm_examenprogramma(sess, request_delay=request_delay),
        },
        "availability": availability_entries,
    }

    # Check if Wiskunde D or BSM unexpectedly have CSE documents in the newest active year
    subjects_to_fetch: List[Subject] = list(CSE_SUBJECTS)
    for non_cse in NON_CSE_SUBJECTS:
        probe_info = report["non_cse_probes"].get(non_cse, {})
        if probe_info.get("has_official_cse"):
            subjects_to_fetch.append(non_cse)

    for subject in subjects_to_fetch:
        subj_diag: List[str] = []
        fetched_keys: List[str] = []

        for year in target_years:
            for period in periods:
                if year == 2020:
                    msg = f"{year}-tv{period}: skipped (2020 COVID-19 gap, no CSE)"
                    subj_diag.append(msg)
                    availability_entries.append(
                        {
                            "subject": subject,
                            "year": year,
                            "period": period,
                            "status": "missing",
                            "reason": "no_cse_2020_covid_gap",
                        }
                    )
                    continue
                try:
                    b = fetch_exam_bundle(
                        subject=subject,
                        year=year,
                        period=period,
                        cache_dir=cache_dir,
                        session=sess,
                        request_delay=request_delay,
                        use_cache=use_cache,
                        html_cache=html_cache,
                    )
                    if b is None:
                        subj_diag.append(f"{year}-tv{period}: missing documents")
                        availability_entries.append(
                            {
                                "subject": subject,
                                "year": year,
                                "period": period,
                                "status": "missing",
                                "reason": "no_cse_documents",
                            }
                        )
                        continue
                    bundles.append(b)
                    fetched_keys.append(f"{year}-tv{period}")
                    subj_diag.append(
                        f"{year}-tv{period}: fetched ok (n_term={b.n_term}, max_pts={b.official_max_points}, "
                        f"aanvullingen={len(b.aanvulling_pdfs)})"
                    )
                    availability_entries.append(
                        {
                            "subject": subject,
                            "year": year,
                            "period": period,
                            "status": "available_on_examenblad",
                            "source_url": b.source_url,
                            "n_term": b.n_term,
                            "official_max_points": b.official_max_points,
                        }
                    )
                except Exception as exc:
                    subj_diag.append(f"{year}-tv{period}: error {exc}")
                    availability_entries.append(
                        {
                            "subject": subject,
                            "year": year,
                            "period": period,
                            "status": "unreadable_or_unparseable",
                            "reason": str(exc),
                        }
                    )

        report["subjects"][subject] = {
            "fetched_count": len(fetched_keys),
            "fetched": fetched_keys,
            "diagnostics": subj_diag,
        }

    return bundles, report


def fetch_best_bundles_for_all_cse_subjects(
    cache_dir: Path = DEFAULT_CACHE_DIR,
    preferred_years: Optional[List[int]] = None,
    request_delay: float = 0.0,
) -> tuple[List[ExamDocumentBundle], dict]:
    """Backwards-compatible helper: fetch one representative VWO exam bundle per CSE subject."""
    years = preferred_years or [2024, 2023, 2022, 2021, 2025]
    sess = _create_session()
    bundles: List[ExamDocumentBundle] = []
    report: dict = {
        "subjects": {},
        "wiskunde_d_probe": probe_wiskunde_d_examenprogramma(sess, request_delay=request_delay),
        "bsm_probe": probe_bsm_examenprogramma(sess, request_delay=request_delay),
    }

    for subject in CSE_SUBJECTS:
        subj_diag: List[str] = []
        chosen: Optional[ExamDocumentBundle] = None

        if subject in ("Nederlands", "Engels", "Duits", "Frans"):
            best_score = -1
            for year in years:
                for period in (1, 2):
                    try:
                        b = fetch_exam_bundle(
                            subject,
                            year,
                            period,
                            cache_dir=cache_dir,
                            session=sess,
                            request_delay=request_delay,
                        )
                        if not b:
                            subj_diag.append(f"{year}-tv{period}: missing documents")
                            continue
                        if b.tekstboekje_pdf and b.tekstboekje_pdf.exists():
                            unrestricted, restricted = _count_non_restricted_texts(b.tekstboekje_pdf)
                        else:
                            assert b.opgaven_pdf is not None
                            unrestricted, restricted = _count_non_restricted_texts(b.opgaven_pdf)
                        subj_diag.append(
                            f"{year}-tv{period}: unrestricted_texts={unrestricted}, restricted_texts={restricted}"
                        )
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
                        b = fetch_exam_bundle(
                            subject,
                            year,
                            period,
                            cache_dir=cache_dir,
                            session=sess,
                            request_delay=request_delay,
                        )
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
