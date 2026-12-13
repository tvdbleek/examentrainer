"""CLI entrypoint for the VWO Examenblad.nl ETL pipeline."""

from __future__ import annotations

import argparse
import ast
import json
import logging
import re
import sys
from pathlib import Path
from typing import Dict, List, Literal, Optional, Sequence, Set

from PIL import Image

from etl.bsm_seeder import seed_non_cse_exams
from etl.examenblad_scraper import (
    CSE_SUBJECTS,
    DEFAULT_CACHE_DIR,
    DEFAULT_REQUEST_DELAY,
    NON_CSE_SUBJECTS,
    ExamDocumentBundle,
    _create_session,
    check_subject_period_availability,
    discover_available_vwo_years,
    fetch_all_bundles_for_cse_subjects,
    probe_bsm_examenprogramma,
    probe_wiskunde_d_examenprogramma,
)
from etl.models import Exam
from etl.pdf_parser import parse_exam_pdfs
from etl.taxonomy import SUBJECTS, Subject

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
logger = logging.getLogger(__name__)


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

    aanvulling_pdfs = sorted(bundle_dir.glob("aanvulling*.pdf"))
    erratum_pdf = bundle_dir / "erratum.pdf"
    if erratum_pdf.exists() and erratum_pdf not in aanvulling_pdfs:
        aanvulling_pdfs.append(erratum_pdf)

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
        aanvulling_pdf=aanvulling_pdfs[0] if aanvulling_pdfs else None,
        aanvulling_pdfs=aanvulling_pdfs,
        n_term=meta.get("n_term"),
        official_max_points=meta.get("official_max_points"),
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
        aanvulling_pdf=bundle.aanvulling_pdf,
        aanvulling_pdfs=bundle.aanvulling_pdfs,
        n_term=bundle.n_term,
        official_max_points=bundle.official_max_points,
        is_official_cse=True,
        use_gemini=use_gemini,
    )


def _extract_redacted_from_exam_diagnostics(exam: Exam) -> Set[int]:
    redacted: Set[int] = set()
    for diag in exam.diagnostics or []:
        m = re.search(r"copyright_redacted_questions=(\[[^\]]*\])", diag)
        if m:
            try:
                vals = ast.literal_eval(m.group(1))
                redacted.update(int(x) for x in vals)
            except Exception:
                pass
    return redacted


def validate_dataset(output_dir: Path, public_dir: Path) -> List[str]:
    """Validate all JSON exam files in output_dir against Pydantic v2 Exam, gapless invariants, and PNG assets."""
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

        if exam.is_official_cse:
            slug = exam.subject.lower().replace(" ", "-")
            expected_id = f"vwo-{slug}-{exam.year}-{exam.period}"
            if exam.id != expected_id:
                errors.append(f"{path.name}: expected exam.id '{expected_id}', got '{exam.id}'")

        # Gapless question_number validation (1..N modulo explicit copyright redactions)
        qnums = [q.question_number for q in exam.questions]
        if len(qnums) != len(set(qnums)):
            errors.append(f"{path.name}: duplicate question_number values")
        else:
            qset = set(qnums)
            redacted = _extract_redacted_from_exam_diagnostics(exam)
            max_q = max(max(qset, default=0), max(redacted, default=0))
            missing = [n for n in range(1, max_q + 1) if n not in qset and n not in redacted]
            if missing:
                errors.append(
                    f"{path.name}: non-contiguous question numbers (missing={missing}, redacted={sorted(redacted)})"
                )

        seen_ctx_ids: set[str] = set()
        for ctx in exam.contexts:
            if ctx.id in seen_ctx_ids:
                errors.append(f"{path.name}: duplicate context id {ctx.id}")
            seen_ctx_ids.add(ctx.id)
            if not ctx.copyright_restricted and not ctx.content.strip() and not ctx.images:
                errors.append(f"{path.name}: non-copyright-restricted context {ctx.id} has empty content")
            for rel in ctx.images:
                asset_path = public_dir / rel.lstrip("/")
                if not asset_path.exists():
                    errors.append(f"{path.name}: missing context asset {rel}")
                else:
                    try:
                        with Image.open(asset_path) as im:
                            if im.width < 20 or im.height < 20:
                                errors.append(f"{path.name}: context asset too small {rel} ({im.width}x{im.height})")
                    except Exception as exc:
                        errors.append(f"{path.name}: unreadable context asset {rel}: {exc}")

        for q in exam.questions:
            for rel in q.images:
                asset_path = public_dir / rel.lstrip("/")
                if not asset_path.exists():
                    errors.append(f"{path.name}: missing question image {rel}")
                else:
                    try:
                        with Image.open(asset_path) as im:
                            if im.width < 20 or im.height < 20:
                                errors.append(f"{path.name}: question image too small {rel} ({im.width}x{im.height})")
                    except Exception as exc:
                        errors.append(f"{path.name}: unreadable question image {rel}: {exc}")
            if q.worksheet_image:
                ws_path = public_dir / q.worksheet_image.lstrip("/")
                if not ws_path.exists():
                    errors.append(f"{path.name}: missing worksheet_image {q.worksheet_image}")
                else:
                    try:
                        with Image.open(ws_path) as im:
                            if im.width < 50 or im.height < 50:
                                errors.append(
                                    f"{path.name}: worksheet_image too small {q.worksheet_image} ({im.width}x{im.height})"
                                )
                    except Exception as exc:
                        errors.append(f"{path.name}: unreadable worksheet_image {q.worksheet_image}: {exc}")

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


def _load_existing_exams_index(output_dir: Path) -> Dict[str, tuple[Optional[Exam], Optional[str]]]:
    """Load existing exam JSONs keyed by exam_id -> (Exam | None, error_str | None)."""
    index: Dict[str, tuple[Optional[Exam], Optional[str]]] = {}
    if not output_dir.exists():
        return index
    for path in sorted(output_dir.glob("*.json")):
        exam_id = path.stem
        try:
            ex = Exam.model_validate_json(path.read_text(encoding="utf-8"))
            index[ex.id] = (ex, None)
        except Exception as exc:
            index[exam_id] = (None, str(exc))
    return index


def audit_availability(
    output_dir: Path,
    local_dir: Optional[Path] = None,
    years: Optional[Sequence[int]] = None,
    periods: Sequence[Literal[1, 2]] = (1, 2),
    include_archive: bool = True,
    unreadable_ids: Optional[Dict[str, str]] = None,
    request_delay: float = 0.0,
) -> dict:
    """Audit availability on Examenblad.nl (or local_dir) against processed dataset JSONs in output_dir."""
    existing = _load_existing_exams_index(output_dir)
    unreadable_map: Dict[str, str] = dict(unreadable_ids or {})

    # Check optional recorded unreadable status inside cache metadata if present
    cache_root = local_dir or DEFAULT_CACHE_DIR
    if cache_root.exists():
        for marker in cache_root.glob("*/unreadable.json"):
            try:
                info = json.loads(marker.read_text(encoding="utf-8"))
                unreadable_map.setdefault(marker.parent.name, info.get("reason", "unreadable_or_unparseable"))
            except Exception:
                pass

    entries: List[dict] = []
    non_cse_probes: dict = {}

    if local_dir is not None:
        # Offline/local audit using cached bundle directories in local_dir
        discovered_years_set: set[int] = set(years or [])
        local_bundles: Dict[str, dict] = {}
        if local_dir.exists():
            dirs = [local_dir] if (local_dir / "metadata.json").exists() else [d for d in sorted(local_dir.iterdir()) if d.is_dir()]
            for d in dirs:
                meta_file = d / "metadata.json"
                if not meta_file.exists():
                    continue
                try:
                    meta = json.loads(meta_file.read_text(encoding="utf-8"))
                    y = int(meta["year"])
                    p = int(meta["period"])
                    s = meta["subject"]
                    discovered_years_set.add(y)
                    local_bundles[d.name] = {
                        "subject": s,
                        "year": y,
                        "period": p,
                        "source_url": meta.get("source_url", ""),
                        "has_pdfs": (d / "opgaven.pdf").exists() and (d / "correctievoorschrift.pdf").exists(),
                    }
                except Exception as exc:
                    unreadable_map[d.name] = f"invalid metadata: {exc}"

        target_years = sorted(discovered_years_set, reverse=True)
        for subject in CSE_SUBJECTS:
            slug = subject.lower().replace(" ", "-")
            for year in target_years:
                for period in periods:
                    exam_id = f"vwo-{slug}-{year}-{period}"
                    ex_entry = existing.get(exam_id)
                    bundle_info = local_bundles.get(exam_id)

                    if exam_id in unreadable_map:
                        status = "unreadable_or_unparseable"
                        reason = unreadable_map[exam_id]
                    elif ex_entry is not None:
                        ex_obj, err = ex_entry
                        if err is not None or ex_obj is None:
                            status = "unreadable_or_unparseable"
                            reason = err or "invalid_json"
                        elif all(q.copyright_restricted for q in ex_obj.questions):
                            status = "unreadable_or_unparseable"
                            reason = "100_percent_copyright_restricted"
                        else:
                            status = "processed_in_dataset"
                            reason = f"questions={len(ex_obj.questions)}"
                    elif bundle_info and bundle_info["has_pdfs"]:
                        status = "available_on_examenblad"
                        reason = "present_in_local_cache_not_processed"
                    else:
                        status = "missing"
                        reason = "no_cse_2020_covid_gap" if year == 2020 else "not_in_local_dir"

                    entries.append(
                        {
                            "subject": subject,
                            "year": year,
                            "period": period,
                            "exam_id": exam_id,
                            "status": status,
                            "reason": reason,
                            "source_url": bundle_info["source_url"] if bundle_info else None,
                        }
                    )
    else:
        sess = _create_session()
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
        non_cse_probes = {
            "Wiskunde D": probe_wiskunde_d_examenprogramma(sess, request_delay=request_delay),
            "BSM": probe_bsm_examenprogramma(sess, request_delay=request_delay),
        }

        for subject in CSE_SUBJECTS:
            slug = subject.lower().replace(" ", "-")
            for year in target_years:
                for period in periods:
                    exam_id = f"vwo-{slug}-{year}-{period}"
                    probe = check_subject_period_availability(
                        subject=subject,
                        year=year,
                        period=period,
                        session=sess,
                        html_cache=html_cache,
                        request_delay=request_delay,
                    )
                    ex_entry = existing.get(exam_id)

                    if exam_id in unreadable_map:
                        status = "unreadable_or_unparseable"
                        reason = unreadable_map[exam_id]
                    elif ex_entry is not None:
                        ex_obj, err = ex_entry
                        if err is not None or ex_obj is None:
                            status = "unreadable_or_unparseable"
                            reason = err or "invalid_json"
                        elif all(q.copyright_restricted for q in ex_obj.questions):
                            status = "unreadable_or_unparseable"
                            reason = "100_percent_copyright_restricted"
                        else:
                            status = "processed_in_dataset"
                            reason = f"questions={len(ex_obj.questions)}"
                    elif probe["available"]:
                        status = "available_on_examenblad"
                        reason = probe["reason"]
                    else:
                        status = "missing"
                        reason = probe["reason"]

                    entries.append(
                        {
                            "subject": subject,
                            "year": year,
                            "period": period,
                            "exam_id": exam_id,
                            "status": status,
                            "reason": reason,
                            "source_url": probe.get("source_url"),
                        }
                    )

        # Include non-CSE subjects summary (Wiskunde D & BSM)
        for non_cse in NON_CSE_SUBJECTS:
            probe_info = non_cse_probes.get(non_cse, {})
            has_cse = bool(probe_info.get("has_official_cse"))
            has_syllabus = any(
                ex is not None and ex.subject == non_cse
                for ex, err in existing.values()
                if err is None
            )
            entries.append(
                {
                    "subject": non_cse,
                    "year": 2024,
                    "period": 3,
                    "exam_id": f"vwo-{non_cse.lower().replace(' ', '-')}-syllabus-2024",
                    "status": "processed_in_dataset" if has_syllabus else "missing",
                    "reason": (
                        "schoolexamen_only_syllabus_seeded"
                        if (not has_cse and has_syllabus)
                        else ("official_cse_found" if has_cse else "schoolexamen_only")
                    ),
                    "source_url": probe_info.get("url"),
                }
            )

    summary = {
        "processed_in_dataset": sum(1 for e in entries if e["status"] == "processed_in_dataset"),
        "available_on_examenblad": sum(1 for e in entries if e["status"] == "available_on_examenblad"),
        "missing": sum(1 for e in entries if e["status"] == "missing"),
        "unreadable_or_unparseable": sum(1 for e in entries if e["status"] == "unreadable_or_unparseable"),
        "total_checked": len(entries),
    }

    return {
        "years_checked": target_years,
        "summary": summary,
        "non_cse_probes": non_cse_probes,
        "entries": entries,
    }


def _record_unreadable_marker(cache_dir: Path, exam_id: str, reason: str) -> None:
    try:
        marker = cache_dir / exam_id / "unreadable.json"
        marker.parent.mkdir(parents=True, exist_ok=True)
        marker.write_text(
            json.dumps({"exam_id": exam_id, "reason": reason}, indent=2, ensure_ascii=False),
            encoding="utf-8",
        )
    except Exception:
        pass


def _clear_unreadable_marker(cache_dir: Path, exam_id: str) -> None:
    marker = cache_dir / exam_id / "unreadable.json"
    if marker.exists():
        marker.unlink(missing_ok=True)


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(description="VWO Examenblad.nl ETL Pipeline")
    parser.add_argument("--fetch-live", action="store_true", help="Download real VWO PDFs from examenblad.nl across all available years & periods")
    parser.add_argument("--local-dir", type=Path, default=None, help="Parse local PDF bundle directory (default: etl/cache)")
    parser.add_argument("--validate-only", action="store_true", help="Validate existing JSON files in data/exams/")
    parser.add_argument("--audit-availability", action="store_true", help="Probe Examenblad.nl (or --local-dir) and report per-(subject, year, period) availability status")
    parser.add_argument("--years", nargs="+", type=int, default=None, help="Restrict live fetch/audit to specific years (e.g. --years 2024 2023)")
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

    if args.audit_availability:
        audit_report = audit_availability(
            output_dir=args.output_dir,
            local_dir=args.local_dir,
            years=args.years,
        )
        print(json.dumps(audit_report, indent=2, ensure_ascii=False))
        return 0

    args.output_dir.mkdir(parents=True, exist_ok=True)
    assets_root.mkdir(parents=True, exist_ok=True)

    parsed_exams: List[Exam] = []
    skipped_unreadable: List[dict] = []

    if args.fetch_live:
        bundles, report = fetch_all_bundles_for_cse_subjects(
            cache_dir=DEFAULT_CACHE_DIR,
            years=args.years,
            request_delay=DEFAULT_REQUEST_DELAY,
        )
        print("Examenblad.nl fetch summary:")
        print(json.dumps(
            {
                "discovered_years": report.get("discovered_years"),
                "subjects": report.get("subjects"),
                "non_cse_probes": report.get("non_cse_probes"),
            },
            indent=2,
            ensure_ascii=False,
        ))
        for bundle in bundles:
            slug = bundle.subject.lower().replace(" ", "-")
            exam_id = f"vwo-{slug}-{bundle.year}-{bundle.period}"
            try:
                ex = _parse_live_bundle(bundle, assets_root=assets_root, use_gemini=use_gemini)
                if all(q.copyright_restricted for q in ex.questions):
                    reason = "100_percent_copyright_restricted"
                    logger.warning("[SKIP] unreadable_or_unparseable %s: %s", exam_id, reason)
                    skipped_unreadable.append({"exam_id": exam_id, "reason": reason})
                    _record_unreadable_marker(DEFAULT_CACHE_DIR, exam_id, reason)
                    out_file = args.output_dir / f"{exam_id}.json"
                    if out_file.exists():
                        out_file.unlink()
                    continue
                _clear_unreadable_marker(DEFAULT_CACHE_DIR, exam_id)
                (args.output_dir / f"{ex.id}.json").write_text(
                    ex.model_dump_json(indent=2), encoding="utf-8"
                )
                parsed_exams.append(ex)
            except Exception as exc:
                logger.warning("[SKIP] unreadable_or_unparseable %s: %s", exam_id, exc)
                skipped_unreadable.append({"exam_id": exam_id, "reason": str(exc)})
                _record_unreadable_marker(DEFAULT_CACHE_DIR, exam_id, str(exc))
    else:
        local_dir = args.local_dir or DEFAULT_CACHE_DIR
        if local_dir.exists():
            dirs = (
                [local_dir]
                if (local_dir / "metadata.json").exists()
                else [sub for sub in sorted(local_dir.iterdir()) if sub.is_dir()]
            )
            for sub in dirs:
                try:
                    ex = _parse_cached_bundle_dir(sub, assets_root=assets_root, use_gemini=use_gemini)
                    if not ex:
                        continue
                    if args.years and ex.year not in args.years:
                        continue
                    if all(q.copyright_restricted for q in ex.questions):
                        reason = "100_percent_copyright_restricted"
                        logger.warning("[SKIP] unreadable_or_unparseable %s: %s", ex.id, reason)
                        skipped_unreadable.append({"exam_id": ex.id, "reason": reason})
                        _record_unreadable_marker(local_dir, ex.id, reason)
                        continue
                    _clear_unreadable_marker(local_dir, ex.id)
                    (args.output_dir / f"{ex.id}.json").write_text(
                        ex.model_dump_json(indent=2), encoding="utf-8"
                    )
                    parsed_exams.append(ex)
                except Exception as exc:
                    logger.warning("[SKIP] unreadable_or_unparseable %s: %s", sub.name, exc)
                    skipped_unreadable.append({"exam_id": sub.name, "reason": str(exc)})
                    _record_unreadable_marker(local_dir, sub.name, str(exc))

    seeded = seed_non_cse_exams(output_dir=args.output_dir, assets_root=assets_root)
    parsed_exams.extend(seeded)

    for ex in parsed_exams:
        imgs = sum(len(q.images) for q in ex.questions)
        ws = sum(1 for q in ex.questions if q.worksheet_image)
        print(
            f"[PARSED] {ex.id} | subject={ex.subject} | questions={len(ex.questions)} | "
            f"max_points={ex.max_points} | imgs={imgs} | worksheets={ws} | contexts={len(ex.contexts)}"
        )

    if skipped_unreadable:
        print(f"[WARN] Skipped {len(skipped_unreadable)} unreadable/unparseable bundles:")
        for item in skipped_unreadable:
            print(f"  - {item['exam_id']}: {item['reason']}")

    errors = validate_dataset(args.output_dir, args.public_dir)
    if errors:
        for err in errors:
            print(f"[ERROR] {err}", file=sys.stderr)
        return 1

    print(f"[OK] Successfully validated {len(list(args.output_dir.glob('*.json')))} exam files across all 8 subjects.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
