"""Unit tests for Pydantic v2 models, ROUND_HALF_UP parity, and CvTE N-term math."""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from etl.models import (
    Exam,
    Question,
    RubricCriterion,
    calculate_cvte_grade,
    calculate_difficulty_from_p_value,
    calculate_passing_scores,
    calculate_recommended_duration,
    derive_difficulty_category,
)


def test_p_value_round_half_up_parity() -> None:
    # p=55 -> 11 - 5.5 = 5.5 -> ROUND_HALF_UP -> 6 (Python built-in round() would give 6, while p=65 -> 4.5 -> 5 vs 4!)
    assert calculate_difficulty_from_p_value(55.0) == 6
    assert calculate_difficulty_from_p_value(65.0) == 5
    assert calculate_difficulty_from_p_value(100.0) == 1
    assert calculate_difficulty_from_p_value(0.0) == 10
    assert calculate_difficulty_from_p_value(95.0) == 2


def test_difficulty_category_mapping() -> None:
    for lvl in (1, 2, 3):
        assert derive_difficulty_category(lvl) == "makkelijk"
    for lvl in (4, 5, 6, 7):
        assert derive_difficulty_category(lvl) == "gemiddeld"
    for lvl in (8, 9, 10):
        assert derive_difficulty_category(lvl) == "moeilijk"


def test_cvte_grade_invariants_and_passing_scores() -> None:
    for n in (0.0, 0.5, 1.0, 1.5, 2.0):
        assert calculate_cvte_grade(0, 60, n) == 1.0
        assert calculate_cvte_grade(60, 60, n) == 10.0
        grades = [calculate_cvte_grade(s, 60, n) for s in range(61)]
        assert grades == sorted(grades)

    passing = calculate_passing_scores(60)
    assert passing.n_0_5 == 33
    assert passing.n_1_0 == 30
    assert passing.n_1_5 == 27

    assert calculate_recommended_duration("Natuurkunde", 75) == 180
    assert calculate_recommended_duration("Natuurkunde", 2) == 15


def test_question_and_exam_validators() -> None:
    with pytest.raises(ValidationError):
        Question(
            id="q1",
            exam_id="ex1",
            question_number=1,
            subject="Natuurkunde",
            topic="NietBestaandOnderwerp",
            question_text="Vraag",
            max_points=2,
            difficulty_level=5,
            difficulty_category="gemiddeld",
            rubric=[RubricCriterion(criterion="Stap", points=2)],
            model_answer="Antwoord",
        )

    with pytest.raises(ValidationError):
        Question(
            id="q2",
            exam_id="ex1",
            question_number=1,
            subject="Natuurkunde",
            topic="Mechanica",
            question_text="Vraag",
            max_points=3,
            difficulty_level=2,
            difficulty_category="gemiddeld",  # mismatch with level 2
            rubric=[RubricCriterion(criterion="Stap", points=3)],
            model_answer="Antwoord",
        )

    with pytest.raises(ValidationError):
        Question(
            id="q3",
            exam_id="ex1",
            question_number=1,
            subject="Natuurkunde",
            topic="Mechanica",
            question_text="Vraag",
            max_points=3,
            difficulty_level=5,
            difficulty_category="gemiddeld",
            rubric=[RubricCriterion(criterion="Stap", points=2)],  # sum != 3
            model_answer="Antwoord",
        )

    q_ok = Question(
        id="q-ok",
        exam_id="ex1",
        question_number=1,
        subject="Natuurkunde",
        topic="Mechanica",
        question_text="Bereken de kracht.",
        max_points=2,
        difficulty_level=5,
        difficulty_category="gemiddeld",
        rubric=[RubricCriterion(criterion="Juiste formule", points=2)],
        model_answer="F = ma",
    )

    with pytest.raises(ValidationError):
        Exam(
            id="ex1",
            subject="Natuurkunde",
            year=2024,
            period=1,
            title="Test",
            duration_minutes=180,
            n_term=1.0,
            max_points=5,  # mismatch with sum(q.max_points) == 2
            source_url="https://www.examenblad.nl/",
            is_official_cse=True,
            contexts=[],
            questions=[q_ok],
        )
