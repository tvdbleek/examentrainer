"""Topic, difficulty (1-10), and LaTeX/mhchem classification via google-genai or deterministic heuristics."""

from __future__ import annotations

import json
import os
import re
from dataclasses import dataclass
from typing import List, Optional

from etl.models import calculate_difficulty_from_p_value, derive_difficulty_category
from etl.taxonomy import DifficultyCategory, SUBJECT_TOPICS, Subject, TOPIC_KEYWORDS


@dataclass
class ClassificationResult:
    topic: str
    subtopics: List[str]
    difficulty_level: int
    difficulty_category: DifficultyCategory
    normalized_question_text: str
    normalized_model_answer: str


_COGNITIVE_WEIGHTS = [
    (r"\b(noem|geef aan|noteer|welk|welke|kies|citeer|quote)\b", -1),
    (r"\b(bereken|bepaal|schets|teken|geef een reactievergelijking|leg uit)\b", 0),
    (r"\b(bereden|verklaar|licht toe|vergelijk|toon aan|bewijs|leid af)\b", 1),
    (r"\b(ontwerp|evalueer|concludeer|analyseer|synthetiseer|generaliseer)\b", 2),
]


def normalize_math_and_chem(text: str, subject: Subject) -> str:
    """Normalize extracted PDF text artifacts into clean Markdown/LaTeX without breaking existing delimiters."""
    if not text:
        return ""
    cleaned = text.replace("\u00a0", " ")
    cleaned = re.sub(r"[ \t]+", " ", cleaned)
    cleaned = re.sub(r"\n{3,}", "\n\n", cleaned)

    if subject in ("Natuurkunde", "Scheikunde", "Wiskunde B", "Wiskunde D", "Biologie"):
        # Clean common PDF ligatures / math symbols outside existing $...$ blocks
        parts = re.split(r"(\$\$[\s\S]*?\$\$|\$[^$]*?\$)", cleaned)
        out: List[str] = []
        for idx, part in enumerate(parts):
            if idx % 2 == 1:
                out.append(part)
                continue
            p = part
            p = p.replace("∙", " · ")
            p = p.replace("−", "-")
            p = re.sub(r"\s+([,.;:?!])", r"\1", p)
            out.append(p)
        cleaned = "".join(out)
    return cleaned.strip()


def _heuristic_topic(text: str, subject: Subject) -> tuple[str, List[str]]:
    topics = SUBJECT_TOPICS[subject]
    kw_map = TOPIC_KEYWORDS.get(subject, {})
    lowered = text.lower()

    scores: List[tuple[int, int, str]] = []
    for idx, topic in enumerate(topics):
        keywords = kw_map.get(topic, [])
        hits = sum(1 for kw in keywords if kw in lowered)
        # Prefer earlier syllabus domain slightly on ties to remain deterministic
        scores.append((hits, -idx, topic))

    scores.sort(reverse=True)
    best_hits, _, best_topic = scores[0]
    subtopics: List[str] = []
    if best_hits > 0:
        matched = [kw for kw in kw_map.get(best_topic, []) if kw in lowered][:3]
        subtopics = matched
    return best_topic, subtopics


def _heuristic_difficulty(
    question_text: str,
    model_answer: str,
    max_points: int,
    is_multiple_choice: bool,
    p_value: Optional[float] = None,
) -> int:
    if p_value is not None:
        return calculate_difficulty_from_p_value(p_value)

    # Anchor scale: 1-2 Instap, 3-4 Basis, 5-6 Gemiddeld, 7-8 Uitdagend, 9-10 Topniveau
    base = 3 if is_multiple_choice else 4
    if max_points >= 5:
        base += 3
    elif max_points >= 4:
        base += 2
    elif max_points >= 3:
        base += 1
    elif max_points == 1 and not is_multiple_choice:
        base -= 1

    combined = f"{question_text} {model_answer}".lower()
    for pattern, delta in _COGNITIVE_WEIGHTS:
        if re.search(pattern, combined):
            base += delta

    # Extra complexity signals: integrals, proofs, multi-step equations
    if re.search(r"(\\int|\\frac|\\sum|afgeleide|bewijs|toon aan|differentiaal)", combined):
        base += 1
    if len(question_text) > 450:
        base += 1

    return max(1, min(10, base))


def classify_question_heuristic(
    subject: Subject,
    question_text: str,
    model_answer: str,
    max_points: int,
    intro_text: Optional[str] = None,
    group_title: Optional[str] = None,
    is_multiple_choice: bool = False,
    p_value: Optional[float] = None,
) -> ClassificationResult:
    """Deterministic classification without external API calls."""
    combined = " ".join(
        part for part in [group_title or "", intro_text or "", question_text, model_answer] if part
    )
    topic, subtopics = _heuristic_topic(combined, subject)
    level = _heuristic_difficulty(
        question_text=question_text,
        model_answer=model_answer,
        max_points=max_points,
        is_multiple_choice=is_multiple_choice,
        p_value=p_value,
    )
    category = derive_difficulty_category(level)
    return ClassificationResult(
        topic=topic,
        subtopics=subtopics,
        difficulty_level=level,
        difficulty_category=category,
        normalized_question_text=normalize_math_and_chem(question_text, subject),
        normalized_model_answer=normalize_math_and_chem(model_answer, subject),
    )


def classify_question(
    subject: Subject,
    question_text: str,
    model_answer: str,
    max_points: int,
    intro_text: Optional[str] = None,
    group_title: Optional[str] = None,
    is_multiple_choice: bool = False,
    p_value: Optional[float] = None,
    use_gemini: bool = True,
) -> ClassificationResult:
    """Classify via google-genai when GEMINI_API_KEY is present, else deterministic heuristic."""
    heuristic = classify_question_heuristic(
        subject=subject,
        question_text=question_text,
        model_answer=model_answer,
        max_points=max_points,
        intro_text=intro_text,
        group_title=group_title,
        is_multiple_choice=is_multiple_choice,
        p_value=p_value,
    )

    api_key = os.environ.get("GEMINI_API_KEY", "").strip()
    if not use_gemini or not api_key:
        return heuristic

    try:
        from google import genai
        from google.genai import types

        client = genai.Client(api_key=api_key)
        allowed_topics = SUBJECT_TOPICS[subject]
        prompt = (
            f"Je bent een Nederlandse VWO examendocent voor {subject}.\n"
            f"Kies exact één onderwerp uit: {json.dumps(allowed_topics, ensure_ascii=False)}.\n"
            "Bepaal moeilijkheidsgraad 1-10 (1-2 Instap, 3-4 Basis, 5-6 Gemiddeld examenniveau, "
            "7-8 Uitdagend, 9-10 Topniveau) en geef optioneel max 3 korte subtopics.\n"
            "Geef antwoord als JSON met keys: topic (string), subtopics (string[]), "
            "difficulty_level (int 1..10).\n\n"
            f"Groep: {group_title or ''}\n"
            f"Intro: {(intro_text or '')[:600]}\n"
            f"Vraag ({max_points}p): {question_text[:1200]}\n"
            f"Antwoordmodel: {model_answer[:800]}"
        )
        response = client.models.generate_content(
            model="gemini-2.5-flash",
            contents=prompt,
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                temperature=0.1,
            ),
        )
        raw = json.loads(response.text or "{}")
        topic = raw.get("topic")
        if topic not in allowed_topics:
            topic = heuristic.topic

        if p_value is not None:
            level = calculate_difficulty_from_p_value(p_value)
        else:
            raw_level = raw.get("difficulty_level", heuristic.difficulty_level)
            level = max(1, min(10, int(raw_level)))

        subtopics = [
            str(s).strip()
            for s in (raw.get("subtopics") or heuristic.subtopics)
            if str(s).strip()
        ][:4]

        return ClassificationResult(
            topic=topic,
            subtopics=subtopics,
            difficulty_level=level,
            difficulty_category=derive_difficulty_category(level),
            normalized_question_text=heuristic.normalized_question_text,
            normalized_model_answer=heuristic.normalized_model_answer,
        )
    except Exception:
        return heuristic
