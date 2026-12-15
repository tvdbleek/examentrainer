"""Parallel fetcher & parser for the 10 newly added VWO CSE subjects (2015–2025)."""

from __future__ import annotations

import concurrent.futures
import json
import logging
import sys
import time
from pathlib import Path
from typing import List, Tuple

from etl.examenblad_scraper import (
    DEFAULT_CACHE_DIR,
    _create_session,
    fetch_exam_bundle,
)
from etl.run_etl import _parse_live_bundle
from etl.taxonomy import Subject

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("fetch_new_subjects")

NEW_SUBJECTS: List[Subject] = [
    "Wiskunde A",
    "Wiskunde C",
    "Economie",
    "Bedrijfseconomie",
    "Geschiedenis",
    "Aardrijkskunde",
    "Maatschappijwetenschappen",
    "Filosofie",
    "Duits",
    "Frans",
]

YEARS = list(range(2025, 2014, -1))
OUTPUT_DIR = Path("data/exams")
ASSETS_ROOT = Path("public/exam-assets")


def process_subject(subject: Subject) -> Tuple[Subject, int, int, int]:
    session = _create_session()
    html_cache: dict[str, str] = {}
    parsed_count = 0
    skipped_existing = 0
    failed_count = 0
    slug = subject.lower().replace(" ", "-")

    for year in YEARS:
        for period in (1, 2):
            exam_id = f"vwo-{slug}-{year}-{period}"
            out_file = OUTPUT_DIR / f"{exam_id}.json"
            if out_file.exists():
                skipped_existing += 1
                continue

            try:
                bundle = fetch_exam_bundle(
                    subject=subject,
                    year=year,
                    period=period,
                    cache_dir=DEFAULT_CACHE_DIR,
                    session=session,
                    request_delay=0.15,
                    use_cache=True,
                    html_cache=html_cache,
                )
                if not bundle or not bundle.opgaven_pdf or not bundle.correctievoorschrift_pdf:
                    continue

                ex = _parse_live_bundle(bundle, assets_root=ASSETS_ROOT, use_gemini=False)
                if not ex.questions or all(q.copyright_restricted for q in ex.questions):
                    logger.info("[SKIP] %s: 100%% copyright restricted or empty", exam_id)
                    continue

                out_file.write_text(ex.model_dump_json(indent=2), encoding="utf-8")
                parsed_count += 1
                print(
                    f"[PARSED] {ex.id} | {len(ex.questions)} vragen | {ex.max_points} pt",
                    flush=True,
                )
            except Exception as exc:
                failed_count += 1
                logger.warning("[WARN] %s failed: %s", exam_id, exc)

    print(
        f"[SUBJECT DONE] {subject}: parsed={parsed_count}, existing={skipped_existing}, failed={failed_count}",
        flush=True,
    )
    return subject, parsed_count, skipped_existing, failed_count


def main() -> int:
    start = time.time()
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    ASSETS_ROOT.mkdir(parents=True, exist_ok=True)

    results = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as executor:
        futures = [executor.submit(process_subject, subj) for subj in NEW_SUBJECTS]
        for fut in concurrent.futures.as_completed(futures):
            results.append(fut.result())

    total_parsed = sum(r[1] for r in results)
    total_existing = sum(r[2] for r in results)
    total_failed = sum(r[3] for r in results)
    elapsed = time.time() - start
    print(
        json.dumps(
            {
                "elapsed_seconds": round(elapsed, 1),
                "total_parsed": total_parsed,
                "total_existing": total_existing,
                "total_failed": total_failed,
                "by_subject": [
                    {"subject": s, "parsed": p, "existing": e, "failed": f}
                    for s, p, e, f in sorted(results)
                ],
            },
            indent=2,
            ensure_ascii=False,
        ),
        flush=True,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
