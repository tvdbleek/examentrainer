"""Exact Pydantic v2 mirror of SPEC.md §2 & §3 data models and mathematical formulas."""

from __future__ import annotations

from decimal import Decimal, ROUND_HALF_UP
from typing import List, Literal, Optional, Tuple, Union

from pydantic import BaseModel, Field, model_validator

from etl.taxonomy import (
    SUBJECT_MINUTES_PER_POINT,
    SUBJECT_TOPICS,
    DifficultyCategory,
    Subject,
)


def _round_half_up_int(value: float) -> int:
    return int(Decimal(str(value)).quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def _round_half_up_1dp(value: float) -> float:
    return float(Decimal(f"{value:.8f}").quantize(Decimal("0.1"), rounding=ROUND_HALF_UP))


def calculate_difficulty_from_p_value(p_value: float) -> int:
    """Convert CvTE p-value (0..100) to integer difficulty 1..10 using ROUND_HALF_UP."""
    if p_value < 0 or p_value > 100:
        raise ValueError(f"p_value must be between 0 and 100, got {p_value}")
    raw = _round_half_up_int(11.0 - (p_value / 10.0))
    return max(1, min(10, raw))


def derive_difficulty_category(level: int) -> DifficultyCategory:
    """Map integer difficulty 1..10 to 'makkelijk' | 'gemiddeld' | 'moeilijk'."""
    if level <= 3:
        return "makkelijk"
    if level <= 7:
        return "gemiddeld"
    return "moeilijk"


def calculate_cvte_grade(score: float, max_points: int, n_term: float = 1.0) -> float:
    """Official CvTE N-term grade calculation (SPEC.md §3.2)."""
    if max_points <= 0:
        raise ValueError("max_points (L) must be > 0")
    s = max(0.0, min(float(max_points), float(score)))
    L = float(max_points)
    N = float(n_term)

    c_main = 9.0 * (s / L) + N
    if abs(N - 1.0) < 1e-9:
        c_raw = c_main
    elif N > 1.0:
        c_low = 1.0 + s * (9.0 / L) * 2.0
        c_high = 10.0 - (L - s) * (9.0 / L) * 0.5
        c_raw = min(c_main, c_low, c_high)
    else:
        c_low = 1.0 + s * (9.0 / L) * 0.5
        c_high = 10.0 - (L - s) * (9.0 / L) * 2.0
        c_raw = max(c_main, c_low, c_high)

    c_clamped = min(10.0, max(1.0, c_raw))
    return _round_half_up_1dp(c_clamped)


def calculate_passing_score(total_points: int, n_term: float) -> int:
    """Smallest integer score S in [0, L] achieving calculate_cvte_grade(S, L, N) >= 5.5."""
    if total_points <= 0:
        raise ValueError("total_points must be > 0")
    for s in range(0, total_points + 1):
        if calculate_cvte_grade(s, total_points, n_term) >= 5.5:
            return s
    return total_points


def calculate_passing_scores(total_points: int) -> "PassingScores":
    return PassingScores(
        n_0_5=calculate_passing_score(total_points, 0.5),
        n_1_0=calculate_passing_score(total_points, 1.0),
        n_1_5=calculate_passing_score(total_points, 1.5),
    )


def calculate_recommended_duration(subject: Subject, total_points: int) -> int:
    factor = SUBJECT_MINUTES_PER_POINT[subject]
    raw_minutes = (total_points * factor) / 5.0
    rounded_5 = _round_half_up_int(raw_minutes) * 5
    return max(15, rounded_5)


class RubricCriterion(BaseModel):
    criterion: str = Field(..., min_length=1)
    points: int = Field(..., ge=0)
    notes: Optional[str] = None


class ContextParagraph(BaseModel):
    number: int = Field(..., ge=1)
    start_line: Optional[int] = Field(default=None, ge=1)
    text: str


class ExamContext(BaseModel):
    id: str = Field(..., min_length=1)
    title: str = Field(..., min_length=1)
    content: str
    paragraphs: Optional[List[ContextParagraph]] = None
    source_attribution: Optional[str] = None
    images: List[str] = Field(default_factory=list)
    copyright_restricted: bool = False


class Question(BaseModel):
    id: str = Field(..., min_length=1)
    exam_id: str = Field(..., min_length=1)
    question_number: int = Field(..., ge=1)
    subject: Subject
    topic: str = Field(..., min_length=1)
    subtopics: List[str] = Field(default_factory=list)
    group_title: Optional[str] = None
    intro_text: Optional[str] = None
    question_text: str = Field(..., min_length=1)
    max_points: int = Field(..., ge=1)
    p_value: Optional[float] = Field(default=None, ge=0.0, le=100.0)
    difficulty_level: int = Field(..., ge=1, le=10)
    difficulty_category: DifficultyCategory
    context_id: Optional[str] = None
    images: List[str] = Field(default_factory=list)
    worksheet_image: Optional[str] = None
    rubric: List[RubricCriterion] = Field(..., min_length=1)
    model_answer: str = Field(..., min_length=1)
    is_multiple_choice: bool = False
    options: List[str] = Field(default_factory=list)
    copyright_restricted: bool = False

    @model_validator(mode="after")
    def validate_invariants(self) -> "Question":
        valid_topics = SUBJECT_TOPICS[self.subject]
        if self.topic not in valid_topics:
            raise ValueError(
                f"topic '{self.topic}' is not valid for subject '{self.subject}'. "
                f"Allowed: {valid_topics}"
            )
        expected_category = derive_difficulty_category(self.difficulty_level)
        if self.difficulty_category != expected_category:
            raise ValueError(
                f"difficulty_category '{self.difficulty_category}' does not match "
                f"difficulty_level {self.difficulty_level} (expected '{expected_category}')"
            )
        rubric_sum = sum(item.points for item in self.rubric)
        if rubric_sum != self.max_points:
            raise ValueError(
                f"Question '{self.id}': sum of rubric points ({rubric_sum}) != "
                f"max_points ({self.max_points})"
            )
        if self.is_multiple_choice and len(self.options) < 2:
            raise ValueError(
                f"Question '{self.id}': multiple-choice question must have at least 2 options"
            )
        return self


class Exam(BaseModel):
    id: str = Field(..., min_length=1)
    subject: Subject
    year: int = Field(..., ge=2015)
    period: Literal[1, 2, 3]
    title: str = Field(..., min_length=1)
    duration_minutes: int = Field(..., gt=0)
    n_term: Optional[float] = Field(default=None, ge=0.0, le=3.0)
    max_points: int = Field(..., gt=0)
    source_url: str = Field(..., min_length=1)
    is_official_cse: bool
    contexts: List[ExamContext] = Field(default_factory=list)
    questions: List[Question] = Field(..., min_length=1)
    diagnostics: Optional[List[str]] = None

    @model_validator(mode="after")
    def validate_exam_invariants(self) -> "Exam":
        q_sum = sum(q.max_points for q in self.questions)
        if q_sum != self.max_points:
            raise ValueError(
                f"Exam '{self.id}': sum of question max_points ({q_sum}) != "
                f"exam.max_points ({self.max_points})"
            )
        seen_ids: set[str] = set()
        seen_ctx_ids: set[str] = set()
        for c in self.contexts:
            if c.id in seen_ctx_ids:
                raise ValueError(f"Duplicate context id '{c.id}' in exam '{self.id}'")
            seen_ctx_ids.add(c.id)
        ctx_ids = seen_ctx_ids
        for q in self.questions:
            if q.subject != self.subject:
                raise ValueError(
                    f"Question '{q.id}' subject '{q.subject}' != exam subject '{self.subject}'"
                )
            if q.exam_id != self.id:
                raise ValueError(
                    f"Question '{q.id}' exam_id '{q.exam_id}' != exam.id '{self.id}'"
                )
            if q.id in seen_ids:
                raise ValueError(f"Duplicate question id '{q.id}' in exam '{self.id}'")
            seen_ids.add(q.id)
            if q.context_id is not None and q.context_id not in ctx_ids:
                raise ValueError(
                    f"Question '{q.id}' references unknown context_id '{q.context_id}'"
                )
        return self


class EnrichedQuestion(Question):
    exam_title: str
    year: int = Field(..., ge=2015)
    period: Literal[1, 2, 3]
    is_official_cse: bool
    exam_n_term: Optional[float] = Field(default=None, ge=0.0, le=3.0)
    context: Optional[ExamContext] = None


class QuestionProgress(BaseModel):
    question_id: str = Field(..., min_length=1)
    completed: bool
    self_score: Optional[int] = Field(default=None, ge=0)
    completed_at: Optional[str] = None
    notes: Optional[str] = None
    canvas_annotation_data_url: Optional[str] = None


QuestionSortOrder = Literal[
    "difficulty_asc",
    "difficulty_desc",
    "year_desc",
    "year_asc",
]


class ExamGeneratorConfig(BaseModel):
    subject: Subject
    mode: Literal["custom", "balanced", "topic_practice"]
    topics: List[str] = Field(..., min_length=1)
    difficulty_range: Tuple[int, int]
    target_question_count: Optional[int] = Field(default=None, ge=1)
    target_points: Optional[int] = Field(default=None, ge=1)
    exclude_completed: Optional[bool] = None
    seed: Optional[Union[str, int]] = None
    sort_order: Optional[QuestionSortOrder] = None

    @model_validator(mode="after")
    def validate_config(self) -> "ExamGeneratorConfig":
        d_min, d_max = self.difficulty_range
        if not (1 <= d_min <= d_max <= 10):
            raise ValueError(
                f"difficulty_range must satisfy 1 <= min <= max <= 10, got {self.difficulty_range}"
            )
        if self.mode in ("custom", "balanced") and self.target_question_count is not None:
            if self.target_question_count > 40:
                raise ValueError(
                    f"target_question_count must be <= 40 for mode '{self.mode}', "
                    f"got {self.target_question_count}"
                )
        valid_topics = set(SUBJECT_TOPICS[self.subject])
        invalid = [t for t in self.topics if t not in valid_topics]
        if invalid:
            raise ValueError(f"Invalid topics for {self.subject}: {invalid}")
        return self


class PassingScores(BaseModel):
    n_0_5: int = Field(..., ge=0)
    n_1_0: int = Field(..., ge=0)
    n_1_5: int = Field(..., ge=0)


class GeneratedExamQuestion(EnrichedQuestion):
    display_number: int = Field(..., ge=1)


class GeneratedExam(BaseModel):
    id: str = Field(..., min_length=1)
    subject: Subject
    created_at: str = Field(..., min_length=1)
    config: ExamGeneratorConfig
    questions: List[GeneratedExamQuestion] = Field(..., min_length=1)
    contexts: List[ExamContext] = Field(default_factory=list)
    total_points: int = Field(..., ge=1)
    average_difficulty: float = Field(..., ge=1.0, le=10.0)
    recommended_duration_minutes: int = Field(..., ge=15)
    passing_scores: PassingScores
