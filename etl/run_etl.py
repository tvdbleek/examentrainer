"""CLI entrypoint for the VWO Examenblad.nl ETL pipeline."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import List, Optional

from etl.bsm_seeder import seed_non_cse_exams
from etl.examenblad_scraper import (
    DEFAULT_CACHE_DIR,
    ExamDocumentBundle,
    fetch_best_bundles_for_all_cse_subjects,
)
from etl.models import Exam
from etl.pdf_parser import parse_exam_pdfs
from etl.taxonomy import SUBJECTS, Subject


def _parse_cached_bundle_dir(
    bundle_dir: Path,
    assets_root: Path,
    use_gemini: bool = True,
) -> Optional[Exam]:
    meta_file = bundle_dir / "metadata.json"
    opgaven_pdf = bundle_dir / "opgaven.pdf"
    cv_pdf = bundle_dir / "correctievoorschrift.pdf"
    if not (meta_file.exists() and opgaven_pdf.exists() and cv_pdf.exists()):
        return None

    meta = json.loads(meta_file.read_text(encoding="utf-8"))
    subject: Subject = meta["subject"]
    year: int = int(meta["year"])
    period = int(meta["period"])
    assert period in (1, 2, 3)

    return parse_exam_pdfs(
        exam_id=bundle_dir.name,
        subject=subject,
        year=year,
        period=period,  # type: ignore[arg-type]
        title=meta.get("title") or f"VWO {subject} {year} tijdvak {period}",
        source_url=meta["source_url"],
        opgaven_pdf=opgaven_pdf,
        correctievoorschrift_pdf=cv_pdf,
        assets_root=assets_root,
        tekstboekje_pdf=(bundle_dir / "tekstboekje.pdf") if (bundle_dir / "tekstboekje.pdf").exists() else None,
        uitwerkbijlage_pdf=(bundle_dir / "uitwerkbijlage.pdf") if (bundle_dir / "uitwerkbijlage.pdf").exists() else None,
        n_term=meta.get("n_term"),
        is_official_cse=True,
        use_gemini=use_gemini,
    )


def _parse_live_bundle(
    bundle: ExamDocumentBundle,
    assets_root: Path,
    use_gemini: bool = True,
) -> Exam:
    assert bundle.opgaven_pdf and bundle.correctievoorschrift_pdf
    slug = bundle.subject.lower().replace(" ", "-")
    exam_id = f"vwo-{slug}-{bundle.year}-{bundle.period}"
    return parse_exam_pdfs(
        exam_id=exam_id,
        subject=bundle.subject,
        year=bundle.year,
        period=bundle.period,
        title=f"VWO {bundle.subject} {bundle.year} tijdvak {bundle.period}",
        source_url=bundle.source_url,
        opgaven_pdf=bundle.opgaven_pdf,
        correctievoorschrift_pdf=bundle.correctievoorschrift_pdf,
        assets_root=assets_root,
        tekstboekje_pdf=bundle.tekstboekje_pdf,
        uitwerkbijlage_pdf=bundle.uitwerkbijlage_pdf,
        n_term=bundle.n_term,
        is_official_cse=True,
        use_gemini=use_gemini,
    )


def validate_dataset(output_dir: Path, public_dir: Path) -> List[str]:
    """Validate all JSON exam files in output_dir against Pydantic v2 Exam and check assets."""
    errors: List[str] = []
    json_files = sorted(output_dir.glob("*.json"))
    if not json_files:
        return [f"No exam JSON files found in {output_dir}"]

    subjects_seen: set[str] = set()
    exams_by_subject: dict[str, List[Exam]] = {}

    for path in json_files:
        try:
            exam = Exam.model_validate_json(path.read_text(encoding="utf-8"))
        except Exception as exc:
            errors.append(f"{path.name}: Pydantic validation failed: {exc}")
            continue

        subjects_seen.add(exam.subject)
        exams_by_subject.setdefault(exam.subject, []).append(exam)

        for ctx in exam.contexts:
            for rel in ctx.images:
                asset_path = public_dir / rel.lstrip("/")
                if not asset_path.exists():
                    errors.append(f"{path.name}: missing context asset {rel}")

        for q in exam.questions:
            for rel in q.images:
                asset_path = public_dir / rel.lstrip("/")
                if not asset_path.exists():
                    errors.append(f"{path.name}: missing question image {rel}")
            if q.worksheet_image:
                ws_path = public_dir / q.worksheet_image.lstrip("/")
                if not ws_path.exists():
                    errors.append(f"{path.name}: missing worksheet_image {q.worksheet_image}")

    for subj in SUBJECTS:
        if subj not in subjects_seen:
            errors.append(f"Missing subject in dataset: {subj}")

    for lang in ("Nederlands", "Engels"):
        lang_exams = exams_by_subject.get(lang, [])
        unrestricted_q = 0
        unrestricted_ctx = 0
        for ex in lang_exams:
            ctx_map = {c.id: c for c in ex.contexts}
            unrestricted_ctx += sum(1 for c in ex.contexts if not c.copyright_restricted)
            for q in ex.questions:
                if q.copyright_restricted:
                    continue
                if q.context_id and q.context_id in ctx_map and not ctx_map[q.context_id].copyright_restricted:
                    unrestricted_q += 1
        if unrestricted_ctx == 0 or unrestricted_q == 0:
            errors.append(
                f"{lang}: requires at least 1 non-copyright-restricted ExamContext and linked Question "
                f"(found ctx={unrestricted_ctx}, q={unrestricted_q})"
            )

    return errors


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="VWO Examenblad.nl ETL Pipeline")
    parser.add_argument("--fetch-live", action="store_true", help="Download real VWO PDFs from examenblad.nl")
    parser.add_argument("--local-dir", type=Path, default=None, help="Parse local PDF bundle directory (default: etl/cache)")
    parser.add_argument("--validate-only", action="store_true", help="Validate existing JSON files in data/exams/")
    parser.add_argument("--output-dir", type=Path, default=Path("data/exams"), help="Output directory for validated exam JSONs")
    parser.add_argument("--public-dir", type=Path, default=Path("public"), help="Public root directory for /exam-assets/")
    parser.add_argument("--no-gemini", action="store_true", help="Disable Gemini API even if GEMINI_API_KEY is set")
    args = parser.parse_args(argv)

    assets_root = args.public_dir / "exam-assets"
    use_gemini = not args.no_gemini

    if args.validate_only:
        errors = validate_dataset(args.output_dir, args.public_dir)
        if errors:
            for err in errors:
                print(f"[ERROR] {err}", file=sys.stderr)
            return 1
        print(f"[OK] All exam JSONs in {args.output_dir} passed validation.")
        return 0

    args.output_dir.mkdir(parents=True, exist_ok=True)
    assets_root.mkdir(parents=True, exist_ok=True)

    parsed_exams: List[Exam] = []

    if args.fetch_live:
        bundles, report = fetch_best_bundles_for_all_cse_subjects(cache_dir=DEFAULT_CACHE_DIR)
        print("Examenblad.nl fetch summary:")
        print(json.dumps(report, indent=2, ensure_ascii=False))
        for bundle in bundles:
            ex = _parse_live_bundle(bundle, assets_root=assets_root, use_gemini=use_gemini)
            (args.output_dir / f"{ex.id}.json").write_text(
                ex.model_dump_json(indent=2), encoding="utf-8"
            )
            parsed_exams.append(ex)
    else:
        local_dir = args.local_dir or DEFAULT_CACHE_DIR
        if local_dir.exists():
            # Either local_dir itself is a single bundle or contains multiple bundle subdirectories
            if (local_dir / "metadata.json").exists():
                ex = _parse_cached_bundle_dir(local_dir, assets_root=assets_root, use_gemini=use_gemini)
                if ex:
                    (args.output_dir / f"{ex.id}.json").write_text(
                        ex.model_dump_json(indent=2), encoding="utf-8"
                    )
                    parsed_exams.append(ex)
            else:
                for sub in sorted(local_dir.iterdir()):
                    if sub.is_dir():
                        ex = _parse_cached_bundle_dir(sub, assets_root=assets_root, use_gemini=use_gemini)
                        if ex:
                            (args.output_dir / f"{ex.id}.json").write_text(
                                ex.model_dump_json(indent=2), encoding="utf-8"
                            )
                            parsed_exams.append(ex)

    seeded = seed_non_cse_exams(output_dir=args.output_dir, assets_root=assets_root)
    parsed_exams.extend(seeded)

    for ex in parsed_exams:
        imgs = sum(len(q.images) for q in ex.questions)
        ws = sum(1 for q in ex.questions if q.worksheet_image)
        print(
            f"[PARSED] {ex.id} | subject={ex.subject} | questions={len(ex.questions)} | "
            f"max_points={ex.max_points} | imgs={imgs} | worksheets={ws} | contexts={len(ex.contexts)}"
        )

    errors = validate_dataset(args.output_dir, args.public_dir)
    if errors:
        for err in errors:
            print(f"[ERROR] {err}", file=sys.stderr)
        return 1

    print(f"[OK] Successfully validated {len(list(args.output_dir.glob('*.json')))} exam files across all 8 subjects.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
