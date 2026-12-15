"""PyMuPDF + Pillow parser for VWO exam PDFs (opgaven, correctievoorschrift, tekstboekje, uitwerkbijlage)."""

from __future__ import annotations

import io
import logging
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Dict, List, Literal, Optional, Sequence, Set, Tuple

import pymupdf
from PIL import Image, ImageChops

from etl.classifier import classify_question, normalize_math_and_chem
from etl.models import (
    ContextParagraph,
    Exam,
    ExamContext,
    Question,
    RubricCriterion,
)
from etl.taxonomy import SUBJECT_DURATION_MINUTES, Subject

logger = logging.getLogger(__name__)

COPYRIGHT_PATTERNS = [
    re.compile(r"om\s+copyrightredenen", re.IGNORECASE),
    re.compile(r"copyright\s*redenen", re.IGNORECASE),
    re.compile(r"vanwege\s+auteursrecht", re.IGNORECASE),
    re.compile(r"auteursrecht(?:elijke)?\s+(?:redenen|beperking|bescherming)", re.IGNORECASE),
    re.compile(r"tekst\s+(?:is\s+)?niet\s+(?:opgenomen|gepubliceerd|vrijgegeven)", re.IGNORECASE),
    re.compile(r"niet\s+gepubliceerd\s+vanwege", re.IGNORECASE),
    re.compile(r"©\s*copyright\s+restricted", re.IGNORECASE),
    re.compile(r"copyright\s+restricted", re.IGNORECASE),
]

HEADER_FOOTER_PATTERNS = [
    re.compile(r"^(?:VW|HA|VM)-\d+-[a-z]-\d+-\d+-[a-z](?:-[a-z])?$", re.IGNORECASE),
    re.compile(r"^\d+\s*/\s*\d+$"),
    re.compile(r"^lees verder\s*[►▶>]+$", re.IGNORECASE),
    re.compile(r"^einde\s*[■●▪]?$", re.IGNORECASE),
    re.compile(r"^Ga verder op de volgende pagina\.?$", re.IGNORECASE),
    re.compile(r"^Vraag\s+Antwoord\s+Scores$", re.IGNORECASE),
]

ALT_SECTION_PATTERN = re.compile(
    r"^(?:of|of:|tweede\s+methode|methode\s*2|alternatieve\s+methode|alternatief|"
    r"opmerking|opmerkingen|niet\s+goed:?|nb\d*)\b",
    re.IGNORECASE,
)


def detect_copyright_restriction(text: str) -> bool:
    return any(p.search(text) for p in COPYRIGHT_PATTERNS)


def _clean_pdf_symbols(text: str) -> str:
    return (
        text.replace("\uf02d", "- ")
        .replace("\uf0b7", "• ")
        .replace("\uf0be", "-> ")
        .replace("\uf0d7", "×")
        .replace("\uf03d", "=")
        .replace("\uf02b", "+")
        .replace("\uf020", " ")
        .replace("\u00a0", " ")
        .replace("\u2002", " ")
        .replace("\u2003", " ")
        .replace("\ufeff", "")
        .replace("\x08", "")
        .replace("\t", " ")
    )


def _is_header_footer_line(line: str, x0: float, y0: float, y1: float, page_height: float) -> bool:
    stripped = line.strip()
    if not stripped:
        return True
    if y0 > page_height - 52 or (y1 < 50 and any(p.match(stripped) for p in HEADER_FOOTER_PATTERNS)):
        return True
    if any(p.match(stripped) for p in HEADER_FOOTER_PATTERNS):
        return True
    # Standalone centered/right page number in top/bottom band of Correctievoorschrift (never question numbers at x0 < 120)
    if stripped.isdigit() and x0 > 120 and (y1 < 62 or y0 > page_height - 75):
        return True
    # Combined footer string like "VW-1023-a-24-1-o 2 / 18 lees verder ►►►"
    if re.search(r"(?:VW|HA|VM)-\d+-[a-z]-\d+-\d+-[a-z]", stripped, re.IGNORECASE) and (
        y0 > page_height - 90 or y1 < 75
    ):
        return True
    if "lees verder" in stripped.lower() and (y0 > page_height - 90 or y1 < 75):
        return True
    if stripped.lower() == "einde" and y0 > page_height - 140:
        return True
    return False


def _trim_whitespace_pil(img: Image.Image, margin: int = 8) -> Image.Image:
    rgb = img.convert("RGB")
    bg = Image.new("RGB", rgb.size, (255, 255, 255))
    diff = ImageChops.difference(rgb, bg)
    bbox = diff.getbbox()
    if not bbox:
        return rgb
    left = max(0, bbox[0] - margin)
    top = max(0, bbox[1] - margin)
    right = min(rgb.width, bbox[2] + margin)
    bottom = min(rgb.height, bbox[3] + margin)
    return rgb.crop((left, top, right, bottom))


def _rects_close(a: pymupdf.Rect, b: pymupdf.Rect, gap: float = 24.0) -> bool:
    return not (
        a.x1 + gap < b.x0
        or b.x1 + gap < a.x0
        or a.y1 + gap < b.y0
        or b.y1 + gap < a.y0
    )


def _cluster_rects(rects: List[pymupdf.Rect], gap: float = 24.0) -> List[pymupdf.Rect]:
    if not rects:
        return []
    clusters = list(rects)
    changed = True
    while changed:
        changed = False
        merged: List[pymupdf.Rect] = []
        used = [False] * len(clusters)
        for i in range(len(clusters)):
            if used[i]:
                continue
            cur = pymupdf.Rect(clusters[i])
            used[i] = True
            added = True
            while added:
                added = False
                for j in range(len(clusters)):
                    if not used[j] and _rects_close(cur, clusters[j], gap=gap):
                        cur |= clusters[j]
                        used[j] = True
                        added = True
                        changed = True
            merged.append(cur)
        clusters = merged
    return clusters


def extract_page_figures(
    page: pymupdf.Page,
    page_index: int,
    exam_id: str,
    assets_dir: Path,
    dpi: int = 200,
) -> List[Tuple[pymupdf.Rect, str]]:
    """Cluster raster images & vector drawings on a PDF page and crop PNG figures at 200 DPI."""
    page_rect = page.rect
    top_limit = 22.0
    bottom_limit = page_rect.height - 62.0

    raw_rects: List[pymupdf.Rect] = []

    # 1. Raster images
    for img_info in page.get_images(full=True):
        xref = img_info[0]
        try:
            for r in page.get_image_rects(xref):
                if r.y1 <= top_limit or r.y0 >= bottom_limit:
                    continue
                if r.width >= 15 and r.height >= 15:
                    raw_rects.append(r)
        except Exception:
            continue

    # 2. Vector drawings (exclude header rules, tiny math symbols, and full-page frames)
    for d in page.get_drawings():
        r = d.get("rect")
        if r is None:
            continue
        if r.y1 <= top_limit or r.y0 >= bottom_limit:
            continue
        # Ignore thin horizontal rules or full-page borders
        if r.height < 3.0 and r.width > 350.0:
            continue
        if r.width > page_rect.width * 0.92 and r.height > page_rect.height * 0.85:
            continue
        if r.width < 4.0 and r.height < 4.0:
            continue
        # Ensure zero-width/zero-height axis lines are not treated as empty rects by PyMuPDF union
        raw_rects.append(pymupdf.Rect(r.x0 - 1.0, r.y0 - 1.0, r.x1 + 1.0, r.y1 + 1.0))

    if not raw_rects:
        return []

    clusters = _cluster_rects(raw_rects, gap=22.0)

    # Filter clusters: keep only genuine figures (>= 48x36 pt)
    valid_clusters: List[pymupdf.Rect] = []
    for c in clusters:
        c_clipped = c & pymupdf.Rect(15, top_limit, page_rect.width - 15, bottom_limit)
        if c_clipped.is_empty:
            continue
        if c_clipped.width >= 48.0 and c_clipped.height >= 36.0:
            valid_clusters.append(c_clipped)

    if not valid_clusters:
        return []

    valid_clusters.sort(key=lambda r: (round(r.y0, 1), round(r.x0, 1)))
    assets_dir.mkdir(parents=True, exist_ok=True)
    results: List[Tuple[pymupdf.Rect, str]] = []

    for idx, rect in enumerate(valid_clusters, start=1):
        padded = rect + (-6, -6, 6, 6)
        padded = padded & page_rect
        pix = page.get_pixmap(clip=padded, dpi=dpi, alpha=False)
        img = Image.open(io.BytesIO(pix.tobytes("png")))
        trimmed = _trim_whitespace_pil(img, margin=8)
        # Skip blank crops
        if trimmed.width < 24 or trimmed.height < 24:
            continue
        filename = f"fig-p{page_index + 1:02d}-{idx:02d}.png"
        out_path = assets_dir / filename
        trimmed.save(out_path, format="PNG")
        results.append((rect, f"/exam-assets/{exam_id}/{filename}"))

    return results


def extract_uitwerkbijlage(
    uitwerk_pdf: Path,
    exam_id: str,
    assets_dir: Path,
    dpi: int = 200,
) -> Dict[int, str]:
    """Crop uitwerkbijlage pages/regions per question number into /exam-assets/<exam_id>/worksheet-qXX.png."""
    if not uitwerk_pdf.exists():
        return {}

    doc = pymupdf.open(str(uitwerk_pdf))
    assets_dir.mkdir(parents=True, exist_ok=True)
    q_to_asset: Dict[int, str] = {}
    max_seen_q = 0

    for page_idx, page in enumerate(doc):
        page_rect = page.rect
        top_limit = 22.0
        bottom_limit = page_rect.height - 62.0

        # Find question numbers placed in left margin (x0 <= 88 for bare digits, <= 125 for "Vraag N")
        q_markers: List[Tuple[float, int]] = []
        for block in page.get_text("dict").get("blocks", []):
            if block.get("type") != 0:
                continue
            bx0, by0, bx1, by1 = block["bbox"]
            if by0 < top_limit or by1 > bottom_limit:
                continue
            # Ignore candidate name/number box or cover title on page 1
            text = _clean_pdf_symbols(
                " ".join(
                    span["text"]
                    for line in block.get("lines", [])
                    for span in line.get("spans", [])
                )
            ).strip()
            if not text:
                continue
            low_text = text.lower()
            if (
                "naam kandidaat" in low_text
                or "kandidaatnummer" in low_text
                or "uitwerkbijlage" in low_text
                or re.search(r"\b20\d{2}-", low_text)
            ):
                continue
            # Check individual lines in case multiple numbers sit in one block
            for line in block.get("lines", []):
                lx0, ly0, lx1, ly1 = line["bbox"]
                if lx0 > 125.0 or ly0 < top_limit or ly1 > bottom_limit:
                    continue
                spans = line.get("spans", [])
                ltext = _clean_pdf_symbols("".join(s["text"] for s in spans)).strip()
                m = re.match(r"^(?:Vraag\s+)?(\d{1,2})\b", ltext, re.IGNORECASE)
                if not m:
                    continue
                is_vraag_prefix = ltext.lower().startswith("vraag")
                if not (ltext.isdigit() or is_vraag_prefix):
                    continue
                if not is_vraag_prefix:
                    # Bare question numbers sit in the left margin (x0 <= 90) and use heading font (>= 10.5pt or bold),
                    # preventing graph y-axis tick labels (e.g. 0..6 at x0=98) from masquerading as question numbers.
                    max_sz = max((float(s.get("size", 10.0)) for s in spans), default=10.0)
                    is_bold = any(
                        "bold" in str(s.get("font", "")).lower() or (s.get("flags", 0) & 16)
                        for s in spans
                    )
                    if lx0 > 90.0 or (not is_bold and max_sz < 10.5):
                        continue
                q_num = int(m.group(1))
                if 1 <= q_num <= 60 and q_num > max_seen_q:
                    q_markers.append((ly0, q_num))

        if not q_markers:
            continue

        q_markers.sort(key=lambda item: item[0])
        # Deduplicate close markers and enforce monotonically increasing question numbers
        deduped: List[Tuple[float, int]] = []
        for y, qn in q_markers:
            if deduped and qn <= deduped[-1][1]:
                continue
            deduped.append((y, qn))
        if deduped:
            max_seen_q = max(max_seen_q, deduped[-1][1])

        for i, (y_start, q_num) in enumerate(deduped):
            crop_top = max(top_limit, y_start - 12.0)
            if i + 1 < len(deduped):
                crop_bottom = max(crop_top + 40.0, deduped[i + 1][0] - 10.0)
            else:
                crop_bottom = bottom_limit

            # Also stop above candidate box on page 1 if present
            if page_idx == 0:
                for block in page.get_text("dict").get("blocks", []):
                    if block.get("type") == 0:
                        btxt = " ".join(
                            s["text"]
                            for l in block.get("lines", [])
                            for s in l.get("spans", [])
                        ).lower()
                        if "naam kandidaat" in btxt and block["bbox"][1] > crop_top + 40:
                            crop_bottom = min(crop_bottom, block["bbox"][1] - 8.0)

            clip = pymupdf.Rect(24.0, crop_top, page_rect.width - 24.0, crop_bottom) & page_rect
            if clip.height < 30.0:
                continue
            pix = page.get_pixmap(clip=clip, dpi=dpi, alpha=False)
            img = Image.open(io.BytesIO(pix.tobytes("png")))
            trimmed = _trim_whitespace_pil(img, margin=12)
            filename = f"worksheet-q{q_num:02d}.png"
            trimmed.save(assets_dir / filename, format="PNG")
            if q_num not in q_to_asset:
                q_to_asset[q_num] = f"/exam-assets/{exam_id}/{filename}"

    doc.close()
    return q_to_asset


def _parse_paragraphs_from_text(body: str) -> List[ContextParagraph]:
    """Extract numbered paragraphs (1), (2) or 1, 2 and line-number hints from text body."""
    paragraphs: List[ContextParagraph] = []
    # Pattern 1: Nederlands style "(1) ..."
    parts_paren = re.split(r"(?m)^\((\d+)\)\s+", body.strip())
    if len(parts_paren) > 2:
        lead = parts_paren[0].strip()
        if len(lead) >= 20:
            paragraphs.append(ContextParagraph(number=1, start_line=None, text=lead))
        for i in range(1, len(parts_paren), 2):
            num = max(1, int(parts_paren[i]))
            txt = parts_paren[i + 1].strip() if i + 1 < len(parts_paren) else ""
            # Remove standalone margin line numbers (5, 10, 15, ...)
            txt_clean = re.sub(r"(?m)^\d{1,3}\s*$", "", txt)
            txt_clean = re.sub(r"\n{3,}", "\n\n", txt_clean).strip()
            if txt_clean:
                paragraphs.append(ContextParagraph(number=num, start_line=None, text=txt_clean))
        if paragraphs:
            return paragraphs

    # Pattern 2: Engels style "1 \n ..." or "1  Text..."
    parts_num = re.split(r"(?m)^(\d{1,2})\s+(?=[A-Z“\"'\[])", body.strip())
    if len(parts_num) > 2:
        lead = parts_num[0].strip()
        if len(lead) >= 20:
            paragraphs.append(ContextParagraph(number=1, start_line=None, text=lead))
        for i in range(1, len(parts_num), 2):
            num = max(1, int(parts_num[i]))
            txt = parts_num[i + 1].strip() if i + 1 < len(parts_num) else ""
            txt_clean = re.sub(r"\n{3,}", "\n\n", txt).strip()
            if txt_clean:
                paragraphs.append(ContextParagraph(number=num, start_line=None, text=txt_clean))
        if paragraphs:
            return paragraphs

    # Fallback: split by double newlines
    chunks = [c.strip() for c in re.split(r"\n\s*\n", body.strip()) if c.strip()]
    for idx, chunk in enumerate(chunks, start=1):
        paragraphs.append(ContextParagraph(number=idx, start_line=None, text=chunk))
    return paragraphs


_PROSE_CTX_CONTINUATION_RE = re.compile(
    r"^(?:en|of|is|zijn|was|waren|wordt|worden|hebben|heeft|gaat|gaan|"
    r"bevat|bevatten|beschrijft|onderscheidt|komt|komen|kun|kan|moet|moeten|"
    r"biedt|geeft|toont|staat|blijkt|bespreekt|besluit|vormt|levert|maakt)\b"
)


def _is_prose_context_reference(inline_title: str) -> bool:
    """Return True if the remainder of a 'Tekst N ...' / 'Bron N ...' line is prose rather than a heading."""
    t = inline_title.strip()
    if not t:
        return False
    if t[0] in (",", ";", ".", "?", "!"):
        return True
    if re.search(r"\b(?:tekst|text|bron|reactie|tekstfragment)\s+\d+\b", t, re.IGNORECASE):
        return True
    if _PROSE_CTX_CONTINUATION_RE.match(t):
        return True
    return False


def _make_context_id(kind: str, num: int) -> str:
    k = kind.lower()
    if k == "bron":
        return f"ctx-bron-{num}"
    if k == "reactie":
        return f"ctx-reactie-{num}"
    if k == "tekstfragment":
        return f"ctx-fragment-{num}"
    return f"ctx-{num}"


def _format_context_label(kind: str, num: int) -> str:
    k = kind.lower()
    if k == "bron":
        return f"Bron {num}"
    if k == "reactie":
        return f"Reactie {num}"
    if k == "tekstfragment":
        return f"Tekstfragment {num}"
    return f"Tekst {num}"


def _resolve_context_id(kind: str, num: int, ctx_ids: Set[str]) -> Optional[str]:
    k = kind.lower()
    if k == "bron":
        candidates = [f"ctx-bron-{num}", f"ctx-{num}"]
    elif k == "reactie":
        candidates = [f"ctx-reactie-{num}", f"ctx-{num}"]
    elif k == "tekstfragment":
        candidates = [f"ctx-fragment-{num}", f"ctx-{num}"]
    else:
        candidates = [f"ctx-{num}", f"ctx-bron-{num}"]
    for c in candidates:
        if c in ctx_ids:
            return c
    return None


def parse_tekstboekje(tekst_pdf: Path) -> List[ExamContext]:
    """Parse Nederlands/Engels tekstboekje PDF into deduplicated ExamContext objects with copyright detection."""
    if not tekst_pdf.exists():
        return []

    doc = pymupdf.open(str(tekst_pdf))
    page_texts: List[str] = []
    for page_idx, page in enumerate(doc):
        # Skip cover page if it contains Bijlage / Tekstboekje and little else
        raw = _clean_pdf_symbols(page.get_text("text"))
        if page_idx == 0 and ("tekstboekje" in raw.lower() or "bijlage" in raw.lower()) and len(raw.strip()) < 300:
            continue
        lines = []
        for line in raw.splitlines():
            s = line.strip()
            if any(p.match(s) for p in HEADER_FOOTER_PATTERNS):
                continue
            if re.match(r"^(?:VW|HA|VM)-\d+", s, re.IGNORECASE):
                continue
            if s.lower() == "ga verder op de volgende pagina.":
                continue
            lines.append(line)
        page_texts.append("\n".join(lines))
    doc.close()

    joined = "\n".join(page_texts)
    # Split on genuine Tekst N / Text N / Bron N / Reactie N / Tekstfragment N headings (ignoring prose cross-refs)
    raw_matches = list(
        re.finditer(
            r"(?im)^(Tekstfragment|Tekst|Text|Bron|Reactie)\s+(\d+)\b([^\n]*)",
            joined,
        )
    )
    filtered_matches = [m for m in raw_matches if not _is_prose_context_reference(m.group(3))]
    # If a Bron N heading is immediately followed by Reactie sub-sections with no body in between
    # (e.g. "bron 2 – Waarom roddelen vrouwen?\nReactie 1 ... Reactie 2 ..."), keep Reacties inside Bron N.
    matches = []
    skip_reactie_in_bron = False
    for idx, m in enumerate(filtered_matches):
        kind_low = m.group(1).lower()
        if skip_reactie_in_bron and kind_low == "reactie":
            continue
        skip_reactie_in_bron = False
        matches.append(m)
        if kind_low == "bron" and idx + 1 < len(filtered_matches):
            next_m = filtered_matches[idx + 1]
            if next_m.group(1).lower() == "reactie" and not joined[m.end() : next_m.start()].strip():
                skip_reactie_in_bron = True
    if not matches:
        if not joined.strip():
            return []
        restricted = detect_copyright_restriction(joined)
        return [
            ExamContext(
                id="ctx-1",
                title="Tekst 1",
                content=joined.strip(),
                paragraphs=_parse_paragraphs_from_text(joined),
                copyright_restricted=restricted,
            )
        ]

    contexts_by_id: Dict[str, ExamContext] = {}
    order: List[str] = []
    for idx, m in enumerate(matches):
        kind = m.group(1)
        t_num = int(m.group(2))
        inline_title = re.sub(r"^[\s\-–:]+", "", m.group(3)).strip()
        start = m.end()
        end = matches[idx + 1].start() if idx + 1 < len(matches) else len(joined)
        body = joined[start:end].strip()

        # Check if the title sits on the next non-empty line (never treat a paragraph number like "1" as a title)
        if not inline_title and body:
            first_line, _, rest = body.partition("\n")
            fl = first_line.strip()
            if (
                fl
                and not fl.isdigit()
                and len(fl) <= 110
                and not re.match(r"^(?:\(\d+\)|\d+\s)", fl)
            ):
                inline_title = fl
                body = rest.strip()

        label = _format_context_label(kind, t_num)
        title = f"{label}: {inline_title}" if inline_title else label
        restricted = detect_copyright_restriction(f"{title}\n{body}")
        paragraphs = _parse_paragraphs_from_text(body)
        formatted_content = (
            "\n\n".join(f"[{p.number}] {p.text}" for p in paragraphs) if paragraphs else body
        )
        ctx_id = _make_context_id(kind, t_num)
        candidate = ExamContext(
            id=ctx_id,
            title=title,
            content=formatted_content,
            paragraphs=paragraphs or None,
            copyright_restricted=restricted,
        )
        if ctx_id not in contexts_by_id:
            contexts_by_id[ctx_id] = candidate
            order.append(ctx_id)
        else:
            existing = contexts_by_id[ctx_id]
            if len(candidate.content.strip()) > len(existing.content.strip()):
                contexts_by_id[ctx_id] = candidate
    return [contexts_by_id[cid] for cid in order]


@dataclass
class _RawQuestion:
    question_number: int
    max_points: int
    group_title: Optional[str]
    intro_text: Optional[str]
    question_text: str
    is_multiple_choice: bool
    options: List[str]
    context_id: Optional[str]
    images: List[str] = field(default_factory=list)
    copyright_restricted: bool = False


def _extract_mc_options(text: str) -> tuple[str, bool, List[str]]:
    """Split trailing A/B/C/D/(E) multiple-choice options from question body."""
    lines = text.splitlines()
    option_start_idx: Optional[int] = None
    for i, line in enumerate(lines):
        if re.match(r"^A\s+\S", line.strip()):
            # Check if B follows within a few lines
            remaining = "\n".join(lines[i:])
            if re.search(r"(?m)^B\s+\S", remaining):
                option_start_idx = i
                break

    if option_start_idx is None:
        return text.strip(), False, []

    stem = "\n".join(lines[:option_start_idx]).strip()
    opt_block = "\n".join(lines[option_start_idx:])
    opt_matches = list(re.finditer(r"(?m)^([A-F])\s+([\s\S]*?)(?=^[A-F]\s+|\Z)", opt_block))
    options = [
        f"{m.group(1)} {re.sub(r'\s+', ' ', m.group(2)).strip()}"
        for m in opt_matches
    ]
    if len(options) >= 2:
        return stem or text.strip(), True, options
    return text.strip(), False, []


def _extract_redacted_question_numbers(text: str) -> Set[int]:
    """Parse explicit copyright-redaction question ranges (e.g. 'Vragen 2 t/m 7 ...') into question numbers."""
    redacted: Set[int] = set()
    if not detect_copyright_restriction(text):
        return redacted
    # Range: "vragen 2 t/m 7", "vragen 2 tot en met 7", "vragen 2-7"
    for m in re.finditer(
        r"\bvragen?\s+(\d{1,2})\s*(?:t/m|tot\s+en\s+met|-|–)\s*(\d{1,2})\b",
        text,
        re.IGNORECASE,
    ):
        a, b = int(m.group(1)), int(m.group(2))
        if 1 <= a <= b <= 80:
            redacted.update(range(a, b + 1))
    # Pair or list: "vraag 5 en 6", "vragen 5, 6 en 7", "vraag 4"
    for m in re.finditer(
        r"\bvragen?\s+(\d{1,2}(?:\s*(?:,|en)\s*\d{1,2})*)\b",
        text,
        re.IGNORECASE,
    ):
        nums = [int(x) for x in re.findall(r"\d{1,2}", m.group(1))]
        for n in nums:
            if 1 <= n <= 80:
                redacted.add(n)
    return redacted


def _parse_aanvulling_pdf(aanvulling_pdf: Path) -> Tuple[str, Dict[int, List[str]], List[str]]:
    """Extract full text, per-question errata/scoring notes, and diagnostic summaries from aanvulling.pdf."""
    if not aanvulling_pdf.exists():
        return "", {}, []
    doc = pymupdf.open(str(aanvulling_pdf))
    pages_text = [_clean_pdf_symbols(p.get_text("text")) for p in doc]
    doc.close()
    full_text = "\n".join(pages_text).strip()
    if len(re.sub(r"\s+", "", full_text)) < 20:
        return "", {}, [f"aanvulling {aanvulling_pdf.name}: unreadable_or_unparseable (0 extractable chars)"]

    diagnostics: List[str] = []
    per_question: Dict[int, List[str]] = {}

    # Split into sections mentioning "bij vraag N"
    matches = list(re.finditer(r"(?i)\bbij\s+vraag\s+(\d{1,2})\b", full_text))
    for idx, m in enumerate(matches):
        qn = int(m.group(1))
        start = m.start()
        end = matches[idx + 1].start() if idx + 1 < len(matches) else len(full_text)
        snippet = re.sub(r"\s+", " ", full_text[start:end]).strip()
        # Trim trailing CvTE signature boilerplate
        snippet = re.split(r"(?i)ik verzoek u dit bericht", snippet)[0].strip()
        if snippet:
            per_question.setdefault(qn, []).append(snippet[:600])
            diagnostics.append(f"aanvulling {aanvulling_pdf.name} q{qn}: {snippet[:140]}")

    if re.search(r"(?i)(?:maximumscore|alle\s+kandidaten.*punt|vervalt|wordt\s+gewijzigd)", full_text):
        diagnostics.append(
            f"aanvulling {aanvulling_pdf.name}: scoring/erratum adjustment detected"
        )
    elif not diagnostics:
        diagnostics.append(f"aanvulling {aanvulling_pdf.name}: parsed ({len(full_text)} chars)")

    return full_text, per_question, diagnostics


def _parse_opgaven_pdf(
    opgaven_pdf: Path,
    exam_id: str,
    subject: Subject,
    assets_dir: Path,
    contexts: List[ExamContext],
) -> Tuple[List[_RawQuestion], Dict[int, List[str]]]:
    """Parse opgaven PDF into ordered raw questions and page-cropped figure paths."""
    raw_questions, figs, _ = _parse_opgaven_pdf_detailed(
        opgaven_pdf=opgaven_pdf,
        exam_id=exam_id,
        subject=subject,
        assets_dir=assets_dir,
        contexts=contexts,
    )
    return raw_questions, figs


def _parse_opgaven_pdf_detailed(
    opgaven_pdf: Path,
    exam_id: str,
    subject: Subject,
    assets_dir: Path,
    contexts: List[ExamContext],
) -> Tuple[List[_RawQuestion], Dict[int, List[str]], Set[int]]:
    """Parse opgaven PDF into ordered raw questions, figure paths, and copyright-redacted question numbers."""
    doc = pymupdf.open(str(opgaven_pdf))
    total_chars = sum(len(re.sub(r"\s+", "", p.get_text("text"))) for p in doc)
    if total_chars < 30:
        doc.close()
        raise ValueError(
            f"unreadable_or_unparseable: {opgaven_pdf.name} appears scanned/image-only ({total_chars} extractable chars)"
        )
    ctx_ids = {c.id for c in contexts}

    @dataclass
    class _LineItem:
        page_idx: int
        x0: float
        y0: float
        x1: float
        y1: float
        font_size: float
        is_bold: bool
        text: str

    lines_all: List[_LineItem] = []
    page_figures: Dict[int, List[Tuple[pymupdf.Rect, str]]] = {}
    redacted_q_numbers: Set[int] = set()

    for page_idx, page in enumerate(doc):
        page_dict = page.get_text("dict")
        page_text_sample = _clean_pdf_symbols(page.get_text("text"))
        redacted_q_numbers.update(_extract_redacted_question_numbers(page_text_sample))
        # Skip cover page (page 0) if it has no question point markers like "3p" and mentions Voorblad / Centraal examen
        if (
            page_idx == 0
            and not re.search(r"(?m)^\d+p\b", page_text_sample)
            and not re.search(r"(?m)^Vraag\s+\d+\b", page_text_sample)
            and (
                "centraal examen" in page_text_sample.lower()
                or "voorblad" in page_text_sample.lower()
                or "tijdvak" in page_text_sample.lower()
            )
        ):
            continue

        page_figures[page_idx] = extract_page_figures(
            page=page,
            page_index=page_idx,
            exam_id=exam_id,
            assets_dir=assets_dir,
        )

        page_lines: List[_LineItem] = []
        for block in page_dict.get("blocks", []):
            if block.get("type") != 0:
                continue
            for line in block.get("lines", []):
                lx0, ly0, lx1, ly1 = line["bbox"]
                spans = line.get("spans", [])
                if not spans:
                    continue
                txt = _clean_pdf_symbols("".join(s["text"] for s in spans)).strip()
                if not txt:
                    continue
                if _is_header_footer_line(txt, lx0, ly0, ly1, page.rect.height):
                    continue
                max_sz = max(float(s.get("size", 10.0)) for s in spans)
                is_bold = any("bold" in str(s.get("font", "")).lower() or (s.get("flags", 0) & 16) for s in spans)
                page_lines.append(
                    _LineItem(
                        page_idx=page_idx,
                        x0=lx0,
                        y0=ly0,
                        x1=lx1,
                        y1=ly1,
                        font_size=max_sz,
                        is_bold=is_bold,
                        text=txt,
                    )
                )

        # Sort lines visually top-to-bottom by vertical midpoint so superscripts/point badges group cleanly
        page_lines.sort(key=lambda l: ((l.y0 + l.y1) * 0.5, l.x0))
        lines_all.extend(page_lines)

    doc.close()

    # Merge lines that sit on the same visual row (e.g., "3p" at x=56.7, "1" at x=82.2, "Bereken..." at x=104.9)
    @dataclass
    class _Row:
        page_idx: int
        y0: float
        y_mid: float
        items: List[_LineItem]

    rows: List[_Row] = []
    for item in lines_all:
        item_mid = (item.y0 + item.y1) * 0.5
        prev_has_left_margin = bool(rows and rows[-1].items and rows[-1].items[0].x0 < 120)
        tol = 7.5 if (item.x0 < 105 and prev_has_left_margin) else 5.2
        if rows and rows[-1].page_idx == item.page_idx and abs(rows[-1].y_mid - item_mid) <= tol:
            rows[-1].items.append(item)
            rows[-1].items.sort(key=lambda it: it.x0)
        else:
            rows.append(_Row(page_idx=item.page_idx, y0=item.y0, y_mid=item_mid, items=[item]))

    # Scan rows for question starts, group titles, and intro buffers
    raw_questions: List[_RawQuestion] = []
    current_group: Optional[str] = None
    current_context_id: Optional[str] = None
    pending_intro_lines: List[str] = []
    current_q_lines: List[str] = []
    current_q_meta: Optional[Tuple[int, int, Optional[str], Optional[str], Optional[str], int, float]] = None
    # (q_num, max_pts, group_title, intro_text, context_id, start_page, start_y)

    # Track page+y bounds for each question to assign figures cleanly
    q_spans: List[Tuple[int, int, float, int, float]] = []  # (q_num, p0, y0, p1, y1)

    def _flush_question(end_page: int, end_y: float) -> None:
        nonlocal current_q_meta, current_q_lines
        if current_q_meta is None:
            return
        q_num, pts, grp, intro, ctx_id, sp, sy = current_q_meta
        full_q_text = "\n".join(current_q_lines).strip()
        stem, is_mc, options = _extract_mc_options(full_q_text)
        restricted = detect_copyright_restriction(f"{intro or ''}\n{stem}")
        raw_questions.append(
            _RawQuestion(
                question_number=q_num,
                max_points=pts,
                group_title=grp,
                intro_text=intro,
                question_text=stem or f"Vraag {q_num}",
                is_multiple_choice=is_mc,
                options=options,
                context_id=ctx_id,
                copyright_restricted=restricted,
            )
        )
        q_spans.append((q_num, sp, sy, end_page, end_y))
        current_q_meta = None
        current_q_lines = []

    expected_next_q = 1
    saw_copyright_redaction = False
    row_idx = 0
    while row_idx < len(rows):
        row = rows[row_idx]
        first = row.items[0]
        row_text = " ".join(it.text for it in row.items).strip()

        # Inter-question copyright redaction notice (e.g. "Vragen 2 t/m 7 zijn om copyrightredenen niet opgenomen.")
        if detect_copyright_restriction(row_text) and (
            re.search(r"\bvragen?\s+\d+", row_text, re.IGNORECASE)
            or (
                current_q_meta is not None
                and row_idx > 0
                and rows[row_idx - 1].page_idx == row.page_idx
                and (row.y0 - rows[row_idx - 1].y0) > 18.0
            )
        ):
            if current_q_meta is not None:
                _flush_question(row.page_idx, row.y0)
            redacted_q_numbers.update(_extract_redacted_question_numbers(row_text))
            saw_copyright_redaction = True
            pending_intro_lines = []
            row_idx += 1
            continue

        # Standalone reading-directive row (e.g. "Lees tekst 5.", "Lees bron 1.", "Lees reactie 8.")
        m_lees_row = re.match(
            r"^Lees\s+(tekstfragment|tekst|text|bron|reactie)\s+(\d+)\b",
            row_text,
            re.IGNORECASE,
        )
        if m_lees_row and first.x0 < 130 and len(row_text) <= 85:
            cand_ctx = _resolve_context_id(m_lees_row.group(1), int(m_lees_row.group(2)), ctx_ids)
            if cand_ctx is not None:
                if current_q_meta is not None:
                    _flush_question(row.page_idx, row.y0)
                current_context_id = cand_ctx
                pending_intro_lines.append(row_text)
                row_idx += 1
                continue

        # Check for Tekst N / Text N / Bron N / Reactie N / Tekstfragment N context heading switch
        ctx_match = re.match(r"^(Tekstfragment|Tekst|Text|Bron|Reactie)\s+(\d+)\b(.*)$", row_text, re.IGNORECASE)
        if (
            ctx_match
            and first.x0 < 120
            and (first.is_bold or len(row_text) <= 25 or first.x0 < 75)
            and not row_text.endswith(".")
            and not _is_prose_context_reference(ctx_match.group(3))
            and not re.search(r"\b(kun je|kan|bevat|gaat over|beschrijft|uit deze|van beide)\b", row_text, re.IGNORECASE)
        ):
            candidate_ctx = _resolve_context_id(ctx_match.group(1), int(ctx_match.group(2)), ctx_ids)
            if candidate_ctx is not None:
                current_context_id = candidate_ctx
            if current_q_meta is not None:
                _flush_question(row.page_idx, row.y0)
            current_group = row_text
            pending_intro_lines = []
            row_idx += 1
            continue

        # Detect group heading (bold/larger text in left heading margin x < 95 that isn't a question start)
        if (
            first.x0 < 95
            and (first.font_size >= 11.5 or (first.is_bold and len(row_text) < 85))
            and not re.match(r"^\d+\s*p\b", row_text)
            and not re.match(r"^\d+\b", row_text)
            and not re.match(r"^Vraag\s+\d+", row_text, re.IGNORECASE)
            and not re.match(r"^figuur\s+\d+", row_text, re.IGNORECASE)
            and not re.match(r"^Let op:", row_text, re.IGNORECASE)
            and not row_text.endswith(".")
        ):
            # Ignore table headers or single digits
            if not row_text.isdigit() and len(row_text) >= 4:
                if current_q_meta is not None:
                    _flush_question(row.page_idx, row.y0)
                current_group = row_text
                pending_intro_lines = []
                row_idx += 1
                continue

        max_allowed_q = expected_next_q + (60 if saw_copyright_redaction else 5)

        # Pattern A: same row has "3p  1  Bereken..." or "3p 1"
        q_start: Optional[Tuple[int, int, str]] = None
        m_same = re.match(r"^(\d{1,2})\s*p\s+(\d{1,2})\b(?:\s+(.*))?$", row_text)
        if m_same and first.x0 < 115:
            pts = int(m_same.group(1))
            q_num = int(m_same.group(2))
            rest = (m_same.group(3) or "").strip()
            if 1 <= pts <= 20 and expected_next_q <= q_num <= max_allowed_q:
                q_start = (pts, q_num, rest)

        # Pattern B: row has "3p" alone, next row has "1  Bereken..."
        if q_start is None and re.match(r"^(\d{1,2})\s*p$", row_text) and first.x0 < 100 and row_idx + 1 < len(rows):
            pts = int(re.match(r"^(\d{1,2})\s*p$", row_text).group(1))
            next_row = rows[row_idx + 1]
            next_text = " ".join(it.text for it in next_row.items).strip()
            m_next = re.match(r"^(\d{1,2})\b(?:\s+(.*))?$", next_text)
            if m_next and next_row.items[0].x0 < 115:
                q_num = int(m_next.group(1))
                rest = (m_next.group(2) or "").strip()
                if 1 <= pts <= 20 and expected_next_q <= q_num <= max_allowed_q:
                    q_start = (pts, q_num, rest)
                    row_idx += 1  # consume next_row

        # Pattern C: "Vraag 1 (3p)" or "1 [3p] ..." (synthetic/clean fixtures)
        if q_start is None:
            m_vraag = re.match(
                r"^(?:Vraag\s+)?(\d{1,2})\s*[\(\[]\s*(\d{1,2})\s*p(?:unt(?:en)?)?\s*[\)\]]\s*(.*)$",
                row_text,
                re.IGNORECASE,
            )
            if m_vraag and first.x0 < 120:
                q_num = int(m_vraag.group(1))
                pts = int(m_vraag.group(2))
                rest = m_vraag.group(3).strip()
                if 1 <= pts <= 20 and expected_next_q <= q_num <= max_allowed_q:
                    q_start = (pts, q_num, rest)

        # Pattern D: 2026+ CvTE layout "Vraag  1  Question text... (1 punt)" where point badge sits at end of line or next 1-3 lines
        if q_start is None:
            m_v26 = re.match(r"^Vraag\s+(\d{1,2})\b(?:\s+(.*))?$", row_text, re.IGNORECASE)
            if m_v26 and first.x0 < 95:
                q_num = int(m_v26.group(1))
                rest = (m_v26.group(2) or "").strip()
                if expected_next_q <= q_num <= max_allowed_q:
                    pts = 1
                    m_pts_end = re.search(r"\((\d{1,2})\s*punt(?:en)?\)\s*$", rest, re.IGNORECASE)
                    if m_pts_end:
                        pts = max(1, min(20, int(m_pts_end.group(1))))
                        rest = rest[: m_pts_end.start()].strip()
                    else:
                        # Look ahead up to 4 rows for "(N punt)" / "(N punten)" before next question/options
                        for la in range(1, 5):
                            if row_idx + la >= len(rows):
                                break
                            la_row = rows[row_idx + la]
                            la_text = " ".join(it.text for it in la_row.items).strip()
                            if re.match(r"^(?:Vraag\s+\d+|Tekst\s+\d+|Text\s+\d+|[A-F]\s)", la_text, re.IGNORECASE):
                                break
                            m_la = re.search(r"\((\d{1,2})\s*punt(?:en)?\)\s*$", la_text, re.IGNORECASE)
                            if m_la:
                                pts = max(1, min(20, int(m_la.group(1))))
                                break
                    q_start = (pts, q_num, rest)

        if q_start is not None:
            pts, q_num, rest = q_start
            saw_copyright_redaction = False
            if current_q_meta is not None:
                _flush_question(row.page_idx, row.y0)

            intro_text = "\n".join(pending_intro_lines).strip() or None
            pending_intro_lines = []

            # Link context if question or intro explicitly mentions "Lees ..." or a unique Tekst/Bron/Reactie N,
            # and propagate current_context_id across subsequent questions in the same section.
            intro_and_rest = f"{intro_text or ''} {rest}"
            m_lees = re.search(
                r"\bLees\s+(tekstfragment|tekst|text|bron|reactie)\s+(\d+)\b",
                intro_and_rest,
                re.IGNORECASE,
            )
            if m_lees:
                cand = _resolve_context_id(m_lees.group(1), int(m_lees.group(2)), ctx_ids)
                if cand is not None:
                    current_context_id = cand
            else:
                all_refs = re.findall(
                    r"\b(tekstfragment|tekst|text|bron|reactie)\s+(\d+)\b",
                    intro_and_rest,
                    re.IGNORECASE,
                )
                resolved_refs = list(
                    dict.fromkeys(
                        c
                        for k, n in all_refs
                        if (c := _resolve_context_id(k, int(n), ctx_ids)) is not None
                    )
                )
                if len(resolved_refs) == 1:
                    current_context_id = resolved_refs[0]
            q_ctx = current_context_id

            current_q_meta = (
                q_num,
                pts,
                current_group,
                intro_text,
                q_ctx,
                row.page_idx,
                row.y0,
            )
            current_q_lines = [rest] if rest else []
            expected_next_q = q_num + 1
            row_idx += 1
            continue

        # Regular content line
        if current_q_meta is not None:
            # Heuristic: if a blank/intro paragraph follows a completed question and starts a new context before the next question,
            # wait—in CvTE exams, intro for Q(k+1) sits between Q(k) and Q(k+1) at x0 ~ 104.9, often after a vertical gap!
            # We detect that cleanly when the vertical gap from the previous line on the same page > 18pt and it isn't a bullet/option/formula continuation.
            prev_row = rows[row_idx - 1] if row_idx > 0 else None
            if (
                prev_row is not None
                and prev_row.page_idx == row.page_idx
                and (row.y0 - prev_row.y0) > 22.0
                and first.x0 >= 98.0
                and not re.match(r"^[A-F]\s", row_text)
                and not row_text.startswith("-")
                and not row_text.startswith("•")
                and len(current_q_lines) >= 1
            ):
                _flush_question(row.page_idx, row.y0)
                pending_intro_lines.append(row_text)
            else:
                current_q_lines.append(row_text)
        else:
            pending_intro_lines.append(row_text)

        row_idx += 1

    if current_q_meta is not None:
        last_page = rows[-1].page_idx if rows else 0
        last_y = rows[-1].y0 + 20 if rows else 800.0
        _flush_question(last_page, last_y)

    # Associate cropped page figures with questions based on vertical/page proximity
    q_map = {q.question_number: q for q in raw_questions}
    for q_num, sp, sy, ep, ey in q_spans:
        for p_idx in range(sp, ep + 1):
            for fig_rect, asset_path in page_figures.get(p_idx, []):
                # Figure belongs to question if it sits inside the question's vertical band or just above its intro on the same page
                if p_idx == sp and p_idx == ep:
                    if sy - 220 <= fig_rect.y0 <= ey + 10:
                        if asset_path not in q_map[q_num].images:
                            q_map[q_num].images.append(asset_path)
                elif p_idx == sp and fig_rect.y0 >= sy - 180:
                    if asset_path not in q_map[q_num].images:
                        q_map[q_num].images.append(asset_path)
                elif p_idx == ep and fig_rect.y0 <= ey + 10:
                    if asset_path not in q_map[q_num].images:
                        q_map[q_num].images.append(asset_path)
                elif sp < p_idx < ep:
                    if asset_path not in q_map[q_num].images:
                        q_map[q_num].images.append(asset_path)

    # Assign any remaining unattached figures on pages that have questions to the nearest following/preceding question on that page
    assigned = {img for q in raw_questions for img in q.images}
    for p_idx, figs in page_figures.items():
        if not figs:
            continue
        qs_on_page = [
            (q_num, sy)
            for q_num, sp, sy, ep, ey in q_spans
            if sp == p_idx
        ]
        if not qs_on_page:
            continue
        for fig_rect, asset_path in figs:
            if asset_path in assigned:
                continue
            nearest_q = min(qs_on_page, key=lambda item: abs(item[1] - fig_rect.y1))[0]
            q_map[nearest_q].images.append(asset_path)
            assigned.add(asset_path)

    return (
        raw_questions,
        {p: [path for _, path in figs] for p, figs in page_figures.items()},
        redacted_q_numbers,
    )


@dataclass
class _ParsedAnswer:
    question_number: int
    max_points: Optional[int]
    model_answer: str
    rubric: List[RubricCriterion]


def _reconcile_rubric(
    rubric: List[RubricCriterion],
    max_points: int,
    fallback_text: str,
) -> List[RubricCriterion]:
    if not rubric:
        desc = fallback_text.strip().splitlines()[0][:160] if fallback_text.strip() else "Juiste uitwerking en antwoord"
        return [RubricCriterion(criterion=desc or "Juiste uitwerking en antwoord", points=max_points)]

    total = sum(r.points for r in rubric)
    if total == max_points:
        return rubric

    if total > max_points:
        # Trim excess criteria from the tail or adjust the last criterion
        adjusted: List[RubricCriterion] = []
        remaining = max_points
        for item in rubric:
            if remaining <= 0:
                break
            pts = min(item.points, remaining)
            adjusted.append(
                RubricCriterion(criterion=item.criterion, points=pts, notes=item.notes)
            )
            remaining -= pts
        return adjusted or [RubricCriterion(criterion="Juiste uitwerking en antwoord", points=max_points)]

    # total < max_points: add remaining points as completion criterion
    diff = max_points - total
    rubric.append(
        RubricCriterion(
            criterion="Overige deelstappen / completeren van de uitwerking",
            points=diff,
        )
    )
    return rubric


def _parse_correctievoorschrift_pdf(cv_pdf: Path) -> Dict[int, _ParsedAnswer]:
    """Parse Correctievoorschrift PDF, separating alternative methods so rubric sums match max_points."""
    doc = pymupdf.open(str(cv_pdf))
    total_chars = sum(len(re.sub(r"\s+", "", p.get_text("text"))) for p in doc)
    if total_chars < 30:
        doc.close()
        raise ValueError(
            f"unreadable_or_unparseable: {cv_pdf.name} appears scanned/image-only ({total_chars} extractable chars)"
        )

    @dataclass
    class _CvRow:
        page_idx: int
        x0: float
        y0: float
        text: str

    all_rows: List[_CvRow] = []
    for page_idx, page in enumerate(doc):
        page_rows: List[_CvRow] = []
        for block in page.get_text("dict").get("blocks", []):
            if block.get("type") != 0:
                continue
            for line in block.get("lines", []):
                lx0, ly0, lx1, ly1 = line["bbox"]
                txt = _clean_pdf_symbols("".join(s["text"] for s in line.get("spans", []))).strip()
                if not txt:
                    continue
                if _is_header_footer_line(txt, lx0, ly0, ly1, page.rect.height):
                    continue
                page_rows.append(_CvRow(page_idx=page_idx, x0=lx0, y0=(ly0 + ly1) * 0.5, text=txt))
        page_rows.sort(key=lambda r: (r.y0, r.x0))
        all_rows.extend(page_rows)
    doc.close()

    # Merge same-y rows
    merged_rows: List[Tuple[float, str, List[Tuple[float, str]]]] = []
    # (x0_first, joined_text, [(x0, piece)])
    prev_page = -1
    prev_y = -999.0
    for r in all_rows:
        if merged_rows and r.page_idx == prev_page and abs(r.y0 - prev_y) <= 6.0:
            x_first, _, pieces = merged_rows[-1]
            pieces.append((r.x0, r.text))
            pieces.sort(key=lambda p: p[0])
            merged_rows[-1] = (pieces[0][0], " ".join(p[1] for p in pieces), pieces)
        else:
            merged_rows.append((r.x0, r.text, [(r.x0, r.text)]))
            prev_page = r.page_idx
            prev_y = r.y0

    # Find start of Beoordelingsmodel if present
    start_idx = 0
    for idx, (_, txt, _) in enumerate(merged_rows):
        if "beoordelingsmodel" in txt.lower():
            start_idx = idx + 1
            break

    # Stop before administrative Compensatiescore section (Wiskunde A/C Wolf entry)
    for idx in range(start_idx, len(merged_rows)):
        if re.match(r"^\s*compensatiescore\b", merged_rows[idx][1], re.IGNORECASE):
            merged_rows = merged_rows[:idx]
            break

    answers: Dict[int, _ParsedAnswer] = {}
    cur_q: Optional[int] = None
    cur_max_pts: Optional[int] = None
    cur_lines: List[str] = []
    cur_rubric: List[RubricCriterion] = []
    in_alt_or_notes = False
    pending_bullet: Optional[str] = None
    expected_q = 1

    def _extract_trailing_score(
        body_text: str,
        row_pieces: List[Tuple[float, str]],
        max_pts_cap: int,
    ) -> Optional[Tuple[str, int]]:
        """Extract a trailing rubric score only when it sits in the right-hand Scores column (x0 >= 470) or 2+ spaces separated."""
        if len(row_pieces) >= 2:
            last_x, last_txt = row_pieces[-1]
            last_clean = last_txt.strip()
            if last_x >= 470.0 and last_clean.isdigit():
                pts_val = int(last_clean)
                if 0 <= pts_val <= max_pts_cap:
                    prefix = re.sub(r"\s+" + re.escape(last_clean) + r"$", "", body_text).strip()
                    return prefix, pts_val
            return None

        # Single-span synthetic line with explicit double-space column separation (e.g. "• stap  1")
        m_double = re.match(r"^(.*?)\s{2,}(\d{1,2})$", body_text)
        if m_double:
            pts_val = int(m_double.group(2))
            if 0 <= pts_val <= max_pts_cap:
                return m_double.group(1).strip(), pts_val
        return None

    def _flush_cv() -> None:
        nonlocal cur_q, cur_max_pts, cur_lines, cur_rubric, in_alt_or_notes, pending_bullet
        if cur_q is None:
            return
        if pending_bullet:
            # Bullet without trailing point number inside main method
            if not in_alt_or_notes:
                cur_rubric.append(RubricCriterion(criterion=pending_bullet, points=1))
            pending_bullet = None

        ans_text = "\n".join(cur_lines).strip() or "Zie correctievoorschrift."
        max_pts = cur_max_pts if cur_max_pts is not None else max(1, sum(r.points for r in cur_rubric) or 1)
        reconciled = _reconcile_rubric(cur_rubric, max_pts, ans_text)
        answers[cur_q] = _ParsedAnswer(
            question_number=cur_q,
            max_points=cur_max_pts,
            model_answer=ans_text,
            rubric=reconciled,
        )
        cur_q = None
        cur_max_pts = None
        cur_lines = []
        cur_rubric = []
        in_alt_or_notes = False
        pending_bullet = None

    i = start_idx
    while i < len(merged_rows):
        x0, txt, pieces = merged_rows[i]
        stripped = txt.strip()

        # Question start patterns in CV:
        # 1) "1  maximumscore 3"
        # 2) "1" alone (at left margin x0 < 90) followed by "maximumscore 3" OR single-letter MC answer "A"-"F"
        # 3) "Vraag 1 (3p)"
        q_header: Optional[Tuple[int, Optional[int], str]] = None

        m_inline = re.match(r"^(?:Vraag\s+)?(\d{1,2})\s+maximumscore\s+(\d{1,2})\b(.*)$", stripped, re.IGNORECASE)
        if m_inline and x0 < 120:
            q_header = (int(m_inline.group(1)), int(m_inline.group(2)), m_inline.group(3).strip())

        if q_header is None and re.match(r"^(\d{1,2})$", stripped) and x0 < 95 and i + 1 < len(merged_rows):
            qn = int(stripped)
            if expected_q <= qn <= expected_q + 5:
                next_x0, next_txt, _ = merged_rows[i + 1]
                m_ms = re.match(r"^maximumscore\s+(\d{1,2})\b(.*)$", next_txt.strip(), re.IGNORECASE)
                m_mc = re.match(r"^([A-F](?:\s+of\s+[A-F])?)(?:\s+(\d))?$", next_txt.strip())
                if m_ms:
                    q_header = (qn, int(m_ms.group(1)), m_ms.group(2).strip())
                    i += 1
                elif m_mc:
                    pts = int(m_mc.group(2)) if m_mc.group(2) else None
                    q_header = (qn, pts, f"Antwoord: {m_mc.group(1)}")
                    i += 1

        if q_header is None:
            m_mc_inline = re.match(
                r"^(?:[Vv]raag\s+)?(\d{1,2})\s+([A-F](?:\s+of\s+[A-F])?)(?:\s+(\d))?$",
                stripped,
            )
            if m_mc_inline and x0 < 105:
                qn = int(m_mc_inline.group(1))
                if expected_q <= qn <= expected_q + 5:
                    pts = int(m_mc_inline.group(3)) if m_mc_inline.group(3) else None
                    q_header = (qn, pts, f"Antwoord: {m_mc_inline.group(2)}")

        if q_header is not None:
            _flush_cv()
            cur_q, cur_max_pts, rest = q_header
            expected_q = cur_q + 1
            if rest:
                cur_lines.append(rest)
            i += 1
            continue

        if cur_q is None:
            i += 1
            continue

        # Inside a question's CV block
        if ALT_SECTION_PATTERN.match(stripped):
            if pending_bullet:
                if not in_alt_or_notes:
                    cur_rubric.append(RubricCriterion(criterion=pending_bullet, points=1))
                pending_bullet = None
            # Only switch into alt mode if we already saw at least one rubric bullet OR it's explicitly methode 2 / opmerking / niet goed
            if cur_rubric or re.match(
                r"^(?:tweede\s+methode|methode\s*2|alternatieve?\s+methode|opmerking|niet\s+goed|of:?$)",
                stripped,
                re.IGNORECASE,
            ):
                in_alt_or_notes = True
            cur_lines.append(stripped)
            i += 1
            continue

        # Rubric bullet line: "• ... 1" (CvTE uses • for scoring criteria; - is for worked answer steps)
        if stripped.startswith("•"):
            if pending_bullet and not in_alt_or_notes:
                cur_rubric.append(RubricCriterion(criterion=pending_bullet.strip() or "Deelscore", points=1))
                pending_bullet = None

            body = stripped.lstrip("• ").strip()
            extracted = _extract_trailing_score(body, pieces, cur_max_pts or 10)
            if extracted is not None:
                crit_prefix, pts = extracted
                crit_text = crit_prefix.strip() or "Deelscore"
                if not in_alt_or_notes:
                    cur_rubric.append(RubricCriterion(criterion=crit_text, points=pts))
                else:
                    cur_lines.append(f"- {crit_text} ({pts}p)")
            else:
                if in_alt_or_notes:
                    if body:
                        cur_lines.append(f"- {body}")
                else:
                    pending_bullet = body
            i += 1
            continue

        # Continuation of a wrapped rubric bullet ending with a point count
        if pending_bullet is not None:
            if re.match(r"^(\d{1,2})$", stripped) and x0 >= 470.0:
                pts = int(stripped)
                crit_text = pending_bullet.strip() or "Deelscore"
                if not in_alt_or_notes:
                    cur_rubric.append(RubricCriterion(criterion=crit_text, points=pts))
                pending_bullet = None
                i += 1
                continue
            extracted_tail = _extract_trailing_score(stripped, pieces, cur_max_pts or 10)
            if extracted_tail is not None:
                tail_prefix, pts = extracted_tail
                combined = f"{pending_bullet} {tail_prefix}".strip() or "Deelscore"
                if not in_alt_or_notes:
                    cur_rubric.append(RubricCriterion(criterion=combined, points=pts))
                pending_bullet = None
                i += 1
                continue
            pending_bullet = f"{pending_bullet} {stripped}".strip()
            i += 1
            continue

        # Regular model answer line
        cur_lines.append(stripped)
        i += 1

    _flush_cv()
    return answers


def parse_exam_pdfs(
    exam_id: str,
    subject: Subject,
    year: int,
    period: Literal[1, 2, 3],
    title: str,
    source_url: str,
    opgaven_pdf: Path,
    correctievoorschrift_pdf: Path,
    assets_root: Path,
    tekstboekje_pdf: Optional[Path] = None,
    uitwerkbijlage_pdf: Optional[Path] = None,
    aanvulling_pdf: Optional[Path] = None,
    aanvulling_pdfs: Optional[Sequence[Path]] = None,
    n_term: Optional[float] = None,
    official_max_points: Optional[int] = None,
    duration_minutes: Optional[int] = None,
    is_official_cse: bool = True,
    p_values: Optional[Dict[int, float]] = None,
    use_gemini: bool = True,
    strict_gapless: bool = True,
) -> Exam:
    """Parse complete VWO exam PDF bundle into a validated Exam Pydantic model."""
    exam_assets_dir = assets_root / exam_id
    diagnostics: List[str] = []

    contexts: List[ExamContext] = []
    if tekstboekje_pdf and tekstboekje_pdf.exists():
        contexts = parse_tekstboekje(tekstboekje_pdf)

    raw_questions, _, redacted_q_numbers = _parse_opgaven_pdf_detailed(
        opgaven_pdf=opgaven_pdf,
        exam_id=exam_id,
        subject=subject,
        assets_dir=exam_assets_dir,
        contexts=contexts,
    )

    cv_answers = _parse_correctievoorschrift_pdf(correctievoorschrift_pdf)
    worksheets = (
        extract_uitwerkbijlage(uitwerkbijlage_pdf, exam_id=exam_id, assets_dir=exam_assets_dir)
        if uitwerkbijlage_pdf and uitwerkbijlage_pdf.exists()
        else {}
    )

    # Parse all aanvulling / erratum PDFs if supplied
    aanv_paths: List[Path] = []
    if aanvulling_pdf is not None and aanvulling_pdf.exists():
        aanv_paths.append(aanvulling_pdf)
    if aanvulling_pdfs:
        for p in aanvulling_pdfs:
            if p.exists() and p not in aanv_paths:
                aanv_paths.append(p)

    aanv_notes_by_q: Dict[int, List[str]] = {}
    for ap in aanv_paths:
        _, q_notes, aan_diag = _parse_aanvulling_pdf(ap)
        for qn, notes in q_notes.items():
            aanv_notes_by_q.setdefault(qn, []).extend(notes)
        for d in aan_diag:
            logger.info("[%s] %s", exam_id, d)
            diagnostics.append(d)

    if redacted_q_numbers:
        msg = f"copyright_redacted_questions={sorted(redacted_q_numbers)}"
        logger.info("[%s] %s", exam_id, msg)
        diagnostics.append(msg)

    # Reconcile extracted question numbers between opgaven and correctievoorschrift
    opg_nums = {rq.question_number for rq in raw_questions}
    cv_nums = set(cv_answers.keys())
    expected_max_q = max(
        max(opg_nums, default=0),
        max(cv_nums, default=0),
        max(redacted_q_numbers, default=0),
    )
    if expected_max_q == 0 or not raw_questions:
        raise ValueError(f"unreadable_or_unparseable: No questions extracted from {opgaven_pdf}")

    missing_nums = [
        n
        for n in range(1, expected_max_q + 1)
        if n not in opg_nums and n not in redacted_q_numbers
    ]
    if missing_nums:
        gap_msg = (
            f"unreadable_or_unparseable: non-contiguous question numbers in {exam_id}: "
            f"missing={missing_nums}, opgaven={sorted(opg_nums)}, cv={sorted(cv_nums)}, "
            f"redacted={sorted(redacted_q_numbers)}"
        )
        if strict_gapless:
            raise ValueError(gap_msg)
        logger.warning(gap_msg)
        diagnostics.append(gap_msg)

    missing_cv = sorted(opg_nums - cv_nums)
    if missing_cv:
        cv_msg = f"correctievoorschrift missing question keys {missing_cv}"
        logger.warning("[%s] %s", exam_id, cv_msg)
        diagnostics.append(cv_msg)

    # Filter out any bogus parsed items without matching question structure if needed,
    # and reconcile max_points between opgaven and correctievoorschrift
    questions: List[Question] = []
    ctx_by_id = {c.id: c for c in contexts}

    for rq in raw_questions:
        cv = cv_answers.get(rq.question_number)
        max_pts = rq.max_points
        if cv and cv.max_points is not None and cv.max_points > 0:
            max_pts = cv.max_points

        model_answer = cv.model_answer if cv else "Zie het officiële correctievoorschrift."
        if rq.question_number in aanv_notes_by_q:
            extra_notes = "\n".join(f"- {n}" for n in aanv_notes_by_q[rq.question_number])
            model_answer = f"{model_answer}\n\n**Aanvulling correctievoorschrift:**\n{extra_notes}"

        rubric = (
            _reconcile_rubric(list(cv.rubric), max_pts, model_answer)
            if cv
            else [RubricCriterion(criterion="Juiste uitwerking en eindantwoord", points=max_pts)]
        )

        p_val = p_values.get(rq.question_number) if p_values else None
        clf = classify_question(
            subject=subject,
            question_text=rq.question_text,
            model_answer=model_answer,
            max_points=max_pts,
            intro_text=rq.intro_text,
            group_title=rq.group_title,
            is_multiple_choice=rq.is_multiple_choice,
            p_value=p_val,
            use_gemini=use_gemini,
        )

        # Propagate copyright restriction if linked context is restricted or text mentions copyright
        q_restricted = rq.copyright_restricted
        if rq.context_id and rq.context_id in ctx_by_id and ctx_by_id[rq.context_id].copyright_restricted:
            q_restricted = True

        q_id = f"{exam_id}-q{rq.question_number:02d}"
        questions.append(
            Question(
                id=q_id,
                exam_id=exam_id,
                question_number=rq.question_number,
                subject=subject,
                topic=clf.topic,
                subtopics=clf.subtopics,
                group_title=rq.group_title,
                intro_text=normalize_math_and_chem(rq.intro_text or "", subject) or None,
                question_text=clf.normalized_question_text or rq.question_text,
                max_points=max_pts,
                p_value=p_val,
                difficulty_level=clf.difficulty_level,
                difficulty_category=clf.difficulty_category,
                context_id=rq.context_id,
                images=rq.images,
                worksheet_image=worksheets.get(rq.question_number),
                rubric=rubric,
                model_answer=clf.normalized_model_answer or model_answer,
                is_multiple_choice=rq.is_multiple_choice,
                options=rq.options,
                copyright_restricted=q_restricted,
            )
        )

    if not questions:
        raise ValueError(f"No questions extracted from {opgaven_pdf}")

    total_exam_points = sum(q.max_points for q in questions)
    if official_max_points is not None and official_max_points > 0 and total_exam_points != official_max_points:
        pts_msg = (
            f"official_max_points_mismatch: extracted={total_exam_points} != "
            f"official={official_max_points} (aanvullingen={len(aanv_paths)})"
        )
        logger.warning("[%s] %s", exam_id, pts_msg)
        diagnostics.append(pts_msg)

    return Exam(
        id=exam_id,
        subject=subject,
        year=year,
        period=period,
        title=title,
        duration_minutes=duration_minutes or SUBJECT_DURATION_MINUTES[subject],
        n_term=n_term,
        max_points=total_exam_points,
        source_url=source_url,
        is_official_cse=is_official_cse,
        contexts=contexts,
        questions=questions,
        diagnostics=diagnostics or None,
    )
