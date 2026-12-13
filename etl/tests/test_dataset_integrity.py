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
    na_exams = by_subject["Natuurkunde"]
    sk_exams = by_subject["Scheikunde"]
    wb_exams = by_subject["Wiskunde B"]
    assert any(sum(len(q.images) for q in ex.questions) > 0 for ex in na_exams)
    assert any(sum(len(q.images) for q in ex.questions) > 0 for ex in wb_exams)
    assert any(q.worksheet_image for ex in na_exams for q in ex.questions)
    assert any(q.worksheet_image for ex in sk_exams for q in ex.questions)

    # Preserve canonical 2024-1 exams & worksheet required by E2E suite
    na_2024 = next((ex for ex in na_exams if ex.id == "vwo-natuurkunde-2024-1"), None)
    assert na_2024 is not None, "Missing vwo-natuurkunde-2024-1"
    na_q02 = next((q for q in na_2024.questions if q.id == "vwo-natuurkunde-2024-1-q02"), None)
    assert na_q02 is not None and na_q02.worksheet_image is not None
    assert any(ex.id == "vwo-nederlands-2024-1" for ex in by_subject["Nederlands"])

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
