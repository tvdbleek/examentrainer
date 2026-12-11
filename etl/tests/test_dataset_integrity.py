"""Dataset integrity tests verifying every generated exam JSON and asset under /data/exams and /public/exam-assets."""

from __future__ import annotations

from pathlib import Path

from PIL import Image

from etl.models import Exam
from etl.run_etl import validate_dataset
from etl.taxonomy import SUBJECTS, SUBJECT_TOPICS

REPO_ROOT = Path(__file__).resolve().parents[2]
DATA_EXAMS_DIR = REPO_ROOT / "data" / "exams"
PUBLIC_DIR = REPO_ROOT / "public"


def test_all_exam_jsons_pass_pydantic_and_asset_checks() -> None:
    errors = validate_dataset(DATA_EXAMS_DIR, PUBLIC_DIR)
    assert errors == [], f"Dataset integrity errors: {errors}"


def test_all_eight_subjects_covered_with_authentic_sources() -> None:
    exams = [
        Exam.model_validate_json(p.read_text(encoding="utf-8"))
        for p in sorted(DATA_EXAMS_DIR.glob("*.json"))
    ]
    by_subject = {}
    for ex in exams:
        by_subject.setdefault(ex.subject, []).append(ex)

    assert set(by_subject.keys()) == set(SUBJECTS)

    for cse_subj in ("Natuurkunde", "Scheikunde", "Wiskunde B", "Biologie", "Nederlands", "Engels"):
        subj_exams = by_subject[cse_subj]
        assert any(ex.is_official_cse for ex in subj_exams), f"{cse_subj} missing official CSE exam"
        assert any("examenblad.nl" in ex.source_url for ex in subj_exams)

    # Languages must have non-copyright-restricted contexts & questions
    for lang in ("Nederlands", "Engels"):
        lang_exams = by_subject[lang]
        assert any(
            not ctx.copyright_restricted and len(ctx.content.strip()) > 200
            for ex in lang_exams
            for ctx in ex.contexts
        ), f"{lang} missing unrestricted ExamContext"
        assert any(
            not q.copyright_restricted and q.context_id is not None
            for ex in lang_exams
            for q in ex.questions
        ), f"{lang} missing unrestricted context-linked questions"

    # Science exams should have real cropped PNG figures and Natuurkunde/Scheikunde worksheets
    na_exam = by_subject["Natuurkunde"][0]
    sk_exam = by_subject["Scheikunde"][0]
    wb_exam = by_subject["Wiskunde B"][0]
    assert sum(len(q.images) for q in na_exam.questions) > 0
    assert sum(len(q.images) for q in wb_exam.questions) > 0
    assert any(q.worksheet_image for q in na_exam.questions)
    assert any(q.worksheet_image for q in sk_exam.questions)

    # Verify PNG assets are readable images
    for ex in exams:
        for q in ex.questions:
            for rel in q.images:
                with Image.open(PUBLIC_DIR / rel.lstrip("/")) as im:
                    assert im.width >= 20 and im.height >= 20
            if q.worksheet_image:
                with Image.open(PUBLIC_DIR / q.worksheet_image.lstrip("/")) as im:
                    assert im.width >= 50 and im.height >= 50

    # BSM covers all 4 domains; Wiskunde D covers all 5 domains
    bsm_topics = {q.topic for ex in by_subject["BSM"] for q in ex.questions}
    assert bsm_topics == set(SUBJECT_TOPICS["BSM"])

    wid_topics = {q.topic for ex in by_subject["Wiskunde D"] for q in ex.questions}
    assert wid_topics == set(SUBJECT_TOPICS["Wiskunde D"])
