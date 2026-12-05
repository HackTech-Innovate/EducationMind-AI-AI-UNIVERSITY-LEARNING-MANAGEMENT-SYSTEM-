"""Prompt construction and validated AI feature implementations.

Every function returns a parsed, validated payload plus records token usage.
No static/fake responses: without GEMINI_API_KEY these raise AINotConfigured.
"""
from __future__ import annotations

import json
from datetime import date
from typing import Any

from sqlalchemy.orm import Session

from app.models import User
from app.services.gemini import AIResponseError, GeminiService
from app.services.rag import PROMPT_INJECTION_GUARD

NOTE_FORMATS = {
    "short_revision": "concise revision notes with only the highest-yield facts",
    "detailed": "detailed explanatory notes with headings, definitions, examples and derivations",
    "exam_oriented": "exam-oriented notes with likely questions and marking points",
    "definitions": "a structured glossary of important definitions",
    "question_answer": "question-and-answer format notes",
    "point_wise": "point-wise bullet notes",
    "last_minute": "last-minute revision notes limited to critical facts and mnemonics",
    "concept_explanation": "concept explanations in simple language with analogies",
    "formula_sheet": "a formula sheet with variables, units and conditions of use",
    "practical_examples": "practical, worked examples and applications",
}

BASE_SYSTEM = (
    "You are EduMind AI, an academic assistant for a university learning management system. "
    "Be accurate, pedagogical and concise. Use only the supplied syllabus and study materials. "
    "Never fabricate facts, quotations, page numbers or citations. When information is missing, "
    "state that clearly. " + PROMPT_INJECTION_GUARD
)


def _log(db: Session, user: User, feature: str, result, error: str | None = None) -> None:
    GeminiService().log_usage(db, user, feature, result, error=error)
    db.flush()


def _require_list(payload: dict, key: str) -> list:
    value = payload.get(key)
    if not isinstance(value, list):
        raise AIResponseError(f"The AI response was missing '{key}'. Please regenerate.")
    return value


def _string(value: Any, fallback: str = "") -> str:
    return value.strip() if isinstance(value, str) else fallback


# ── Notes ────────────────────────────────────────────────────────────────────


def generate_notes(
    db: Session,
    user: User,
    *,
    subject_name: str,
    subject_id: int,
    unit_title: str | None,
    note_format: str,
    detail_level: str,
    language: str,
    instructions: str | None,
    context: str,
    material_context: str,
) -> dict[str, Any]:
    prompt = f"""Create study notes for a university student.

SUBJECT: {subject_name}
UNIT: {unit_title or 'Whole subject'}
NOTE FORMAT: {NOTE_FORMATS.get(note_format, note_format)}
DETAIL LEVEL: {detail_level}
LANGUAGE: {language}
STUDENT INSTRUCTIONS: {instructions or 'None'}

SYLLABUS:
{context or 'No syllabus supplied.'}

{material_context or 'No study documents were supplied. Base the notes strictly on the syllabus above and clearly mark general knowledge as such.'}

Return strict JSON with this shape:
{{
  "title": "string",
  "sections": [
    {{"heading": "string", "content": "markdown string with definitions, examples, formulas where relevant", "importance": "normal|important|exam"}}
  ],
  "key_definitions": [{{"term": "string", "definition": "string"}}],
  "exam_points": ["string"],
  "memory_aids": ["string"]
}}
Rules: 4-10 sections, proper markdown headings inside content, bold key terms, include worked examples.
If diagrams are useful, describe them in words inside content. Do not invent page citations."""
    payload, result = GeminiService().generate_json(
        prompt, system_instruction=BASE_SYSTEM, temperature=0.35, max_output_tokens=8192
    )
    if not isinstance(payload, dict):
        raise AIResponseError("Invalid notes response.")
    sections = []
    for section in _require_list(payload, "sections"):
        if not isinstance(section, dict) or not _string(section.get("heading")):
            continue
        importance = section.get("importance") if section.get("importance") in ("normal", "important", "exam") else "normal"
        sections.append(
            {
                "heading": _string(section.get("heading"))[:200],
                "content": _string(section.get("content")),
                "importance": importance,
            }
        )
    if not sections:
        raise AIResponseError("Gemini returned no usable note sections.")
    _log(db, user, "generate_notes", result)
    return {
        "title": _string(payload.get("title"), f"{subject_name} — Notes")[:240],
        "sections": sections,
        "key_definitions": [d for d in payload.get("key_definitions", []) if isinstance(d, dict)][:30],
        "exam_points": [p for p in payload.get("exam_points", []) if isinstance(p, str)][:25],
        "memory_aids": [p for p in payload.get("memory_aids", []) if isinstance(p, str)][:15],
        "model": result.model,
    }


def regenerate_section(
    db: Session,
    user: User,
    *,
    heading: str,
    current_content: str,
    instruction: str | None,
    context: str,
) -> str:
    prompt = f"""Rewrite ONE section of a set of study notes.

SECTION HEADING: {heading}
CURRENT CONTENT:
{current_content}

STUDENT INSTRUCTION: {instruction or 'Improve clarity and accuracy while keeping the same scope.'}

SOURCE MATERIAL:
{context}

Return only the rewritten markdown content (no JSON, no fences, no heading duplication)."""
    result = GeminiService().generate_text(
        prompt, system_instruction=BASE_SYSTEM, temperature=0.35, max_output_tokens=3000
    )
    _log(db, user, "regenerate_note_section", result)
    content = result.text.strip()
    if not content:
        raise AIResponseError("Gemini returned an empty section.")
    return content


# ── Chat ─────────────────────────────────────────────────────────────────────


def answer_question(
    db: Session,
    user: User,
    *,
    question: str,
    history: list[dict[str, str]],
    material_context: str,
    strict: bool,
) -> dict[str, Any]:
    if not material_context and strict:
        return {
            "answer": (
                "I could not find this in your study materials. Upload the relevant notes or PDF "
                "for this subject, or turn off “Answer only from my study materials” to allow "
                "general explanations."
            ),
            "cited_chunk_ids": [],
            "grounded": False,
            "confidence": "low",
        }
    transcript = "\n".join(
        f"{'Student' if m['role'] == 'user' else 'Tutor'}: {m['content'][:1500]}" for m in history[-8:]
    )
    prompt = f"""Answer the student's question as a university tutor.

{('CONVERSATION SO FAR:\n' + transcript) if transcript else ''}

STUDENT QUESTION:
{question}

{material_context or 'No study materials were retrieved.'}

STRICT MODE: {'ON — answer ONLY from the retrieved materials. If they do not contain the answer, say so.' if strict else 'OFF — you may add general academic knowledge, but clearly separate it from course material.'}

Return strict JSON:
{{
  "answer": "markdown answer with clear structure, examples where helpful",
  "cited_chunk_ids": [123, 456],
  "grounded": true,
  "confidence": "high|medium|low"
}}
Cite only chunk_id values that appear in the retrieved materials. Never invent citations."""
    payload, result = GeminiService().generate_json(
        prompt, system_instruction=BASE_SYSTEM, temperature=0.3, max_output_tokens=4096
    )
    if not isinstance(payload, dict) or not _string(payload.get("answer")):
        raise AIResponseError("Gemini returned an invalid answer.")
    _log(db, user, "chat", result)
    cited = payload.get("cited_chunk_ids")
    return {
        "answer": _string(payload.get("answer")),
        "cited_chunk_ids": [int(c) for c in cited if isinstance(c, (int, float))] if isinstance(cited, list) else [],
        "grounded": bool(payload.get("grounded")),
        "confidence": payload.get("confidence") if payload.get("confidence") in ("high", "medium", "low") else "medium",
    }


# ── Question papers & quizzes ────────────────────────────────────────────────


def generate_paper(
    db: Session,
    user: User,
    *,
    subject_name: str,
    total_marks: int,
    duration_minutes: int,
    difficulty: str,
    question_types: list[str],
    num_questions: int,
    exam_pattern: str | None,
    context: str,
    material_context: str,
) -> dict[str, Any]:
    prompt = f"""Design a university examination question paper.

SUBJECT: {subject_name}
TOTAL MARKS: {total_marks}
DURATION: {duration_minutes} minutes
DIFFICULTY: {difficulty}
NUMBER OF QUESTIONS: exactly {num_questions}
ALLOWED TYPES: {', '.join(question_types)}
TEACHER-SUPPLIED PATTERN: {exam_pattern or 'None supplied — use a conventional balanced blueprint.'}

SYLLABUS / UNITS:
{context}

{material_context}

Return strict JSON:
{{
  "title": "string",
  "instructions": "multi-line exam instructions",
  "questions": [
    {{
      "text": "string",
      "type": "mcq|true_false|fill_blank|short_answer|long_answer|descriptive|numerical",
      "difficulty": "easy|medium|hard",
      "marks": integer,
      "unit_number": integer,
      "options": ["A...", "B...", "C...", "D..."],
      "correct_answer": "string (for objective questions)",
      "expected_answer": "string (marking scheme for descriptive questions)",
      "explanation": "string"
    }}
  ]
}}
Rules: exactly {num_questions} unique questions; marks must sum to exactly {total_marks};
cover every selected unit; no duplicate concepts; MCQ must have 4 options and one correct answer.
Do not claim this follows an official university pattern unless one was supplied."""
    payload, result = GeminiService().generate_json(
        prompt, system_instruction=BASE_SYSTEM, temperature=0.45, max_output_tokens=12000
    )
    if not isinstance(payload, dict):
        raise AIResponseError("Invalid question paper response.")
    questions = []
    for q in _require_list(payload, "questions")[:num_questions]:
        if not isinstance(q, dict) or not _string(q.get("text")):
            continue
        qtype = q.get("type") if q.get("type") in {
            "mcq", "true_false", "fill_blank", "short_answer", "long_answer", "descriptive", "numerical"
        } else "short_answer"
        try:
            marks = max(1, int(q.get("marks", 5)))
        except (TypeError, ValueError):
            marks = 5
        options = q.get("options") if isinstance(q.get("options"), list) else None
        questions.append(
            {
                "text": _string(q.get("text")),
                "type": qtype,
                "difficulty": q.get("difficulty") if q.get("difficulty") in ("easy", "medium", "hard") else difficulty,
                "marks": marks,
                "unit_number": q.get("unit_number"),
                "options": [str(o) for o in options] if options else None,
                "correct_answer": _string(q.get("correct_answer")) or None,
                "expected_answer": _string(q.get("expected_answer")) or None,
                "explanation": _string(q.get("explanation")) or None,
            }
        )
    if not questions:
        raise AIResponseError("No valid questions were generated. Please regenerate.")
    _log(db, user, "generate_paper", result)
    return {
        "title": _string(payload.get("title"), f"{subject_name} — Examination")[:240],
        "instructions": _string(payload.get("instructions")),
        "questions": questions,
        "model": result.model,
    }


def generate_quiz(
    db: Session,
    user: User,
    *,
    subject_name: str,
    num_questions: int,
    difficulty: str,
    context: str,
    material_context: str,
) -> dict[str, Any]:
    prompt = f"""Create a short auto-gradable practice quiz.

SUBJECT: {subject_name}
QUESTIONS: exactly {num_questions}
DIFFICULTY: {difficulty}

SYLLABUS:
{context}

{material_context}

Return strict JSON:
{{
  "title": "string",
  "questions": [
    {{
      "text": "string",
      "type": "mcq|true_false",
      "difficulty": "easy|medium|hard",
      "marks": 1,
      "options": ["...four options for mcq; exactly True/False for true_false..."],
      "correct_answer": "must exactly equal one option",
      "explanation": "why the answer is correct"
    }}
  ]
}}
All questions must be answerable from the supplied material. No duplicates."""
    payload, result = GeminiService().generate_json(
        prompt, system_instruction=BASE_SYSTEM, temperature=0.4, max_output_tokens=5000
    )
    questions = []
    for q in _require_list(payload, "questions") if isinstance(payload, dict) else []:
        if not isinstance(q, dict) or not _string(q.get("text")):
            continue
        options = [str(o) for o in q.get("options", [])] if isinstance(q.get("options"), list) else []
        correct = _string(q.get("correct_answer"))
        if len(options) < 2 or correct not in options:
            continue
        questions.append(
            {
                "text": _string(q.get("text")),
                "type": q.get("type") if q.get("type") in ("mcq", "true_false") else "mcq",
                "difficulty": q.get("difficulty") if q.get("difficulty") in ("easy", "medium", "hard") else difficulty,
                "marks": 1,
                "options": options,
                "correct_answer": correct,
                "explanation": _string(q.get("explanation")),
            }
        )
    if not questions:
        raise AIResponseError("No valid quiz questions were generated. Please regenerate.")
    _log(db, user, "generate_quiz", result)
    return {
        "title": _string(payload.get("title"), f"{subject_name} — Practice Quiz")[:240],
        "questions": questions[:num_questions],
        "model": result.model,
    }


# ── Viva ─────────────────────────────────────────────────────────────────────


def viva_question(
    db: Session,
    user: User,
    *,
    subject_name: str,
    unit_title: str | None,
    mode: str,
    difficulty: str,
    index: int,
    total: int,
    previous: list[dict[str, str]],
    context: str,
) -> dict[str, Any]:
    history = "\n".join(f"Q: {item['q']}\nA: {item['a'][:600]}" for item in previous[-4:])
    prompt = f"""You are a university viva examiner. Ask question {index} of {total}.

SUBJECT: {subject_name}
UNIT: {unit_title or 'Whole subject'}
MODE: {mode}
DIFFICULTY: {difficulty}

SYLLABUS:
{context}

PREVIOUS EXCHANGES (do not repeat these):
{history or 'None — this is the first question.'}

Ask ONE clear question. Adapt to the student's previous performance: probe deeper after a strong answer,
simplify after a weak one, and stay within the syllabus. Do NOT include the answer or expected points in
the "question" field.

Return strict JSON:
{{"question": "string", "topic": "string", "expected_points": ["string"], "marks": 10}}"""
    payload, result = GeminiService().generate_json(
        prompt, system_instruction=BASE_SYSTEM, temperature=0.5, max_output_tokens=1200
    )
    if not isinstance(payload, dict) or not _string(payload.get("question")):
        raise AIResponseError("Gemini did not return a viva question.")
    _log(db, user, "viva_question", result)
    return {
        "question": _string(payload.get("question")),
        "topic": _string(payload.get("topic"), unit_title or subject_name)[:160],
        "expected_points": [p for p in payload.get("expected_points", []) if isinstance(p, str)][:12],
        "marks": 10.0,
    }


def evaluate_viva_answer(
    db: Session,
    user: User,
    *,
    question: str,
    expected_points: list[str],
    answer: str,
    subject_name: str,
) -> dict[str, Any]:
    prompt = f"""Evaluate a student's viva answer.

SUBJECT: {subject_name}
QUESTION: {question}
EXPECTED POINTS (private marking guide): {json.dumps(expected_points)}
STUDENT ANSWER:
{answer}

Score each attribute out of 10 and be fair but rigorous.

Return strict JSON:
{{
  "marks_awarded": number (0-10, may be decimal),
  "max_marks": 10,
  "accuracy_percentage": number,
  "criteria": {{
    "conceptual_understanding": number,
    "technical_accuracy": number,
    "completeness": number,
    "clarity": number,
    "problem_solving": number
  }},
  "correct_points": ["string"],
  "missing_points": ["string"],
  "feedback": "constructive 2-4 sentence feedback",
  "model_answer": "concise ideal answer"
}}"""
    payload, result = GeminiService().generate_json(
        prompt, system_instruction=BASE_SYSTEM, temperature=0.2, max_output_tokens=2200
    )
    if not isinstance(payload, dict):
        raise AIResponseError("Invalid viva evaluation.")
    try:
        marks = max(0.0, min(10.0, float(payload.get("marks_awarded", 0))))
    except (TypeError, ValueError):
        marks = 0.0
    _log(db, user, "viva_evaluate", result)
    payload["marks_awarded"] = round(marks, 1)
    payload["max_marks"] = 10
    return payload


def viva_report(
    db: Session,
    user: User,
    *,
    subject_name: str,
    transcript: list[dict[str, Any]],
    accuracy: float,
    marks: float,
    total: float,
) -> dict[str, Any]:
    condensed = json.dumps(transcript, ensure_ascii=False)[:12000]
    prompt = f"""Write a final viva evaluation report.

SUBJECT: {subject_name}
MARKS: {marks}/{total} ({accuracy:.0f}%)
TRANSCRIPT WITH EVALUATIONS:
{condensed}

Return strict JSON:
{{
  "overall_summary": "3-5 sentences",
  "strengths": ["string"],
  "weak_topics": ["string"],
  "common_mistakes": ["string"],
  "suggestions": ["specific actionable improvement"],
  "recommended_revision": ["topic + what to revise"],
  "recommended_practice": ["practice activity"],
  "examiner_remarks": "string"
}}"""
    payload, result = GeminiService().generate_json(
        prompt, system_instruction=BASE_SYSTEM, temperature=0.3, max_output_tokens=2600
    )
    if not isinstance(payload, dict):
        raise AIResponseError("Invalid viva report.")
    _log(db, user, "viva_report", result)
    payload["marks_obtained"] = round(marks, 1)
    payload["total_marks"] = round(total, 1)
    payload["accuracy_percentage"] = round(accuracy, 1)
    return payload


# ── Descriptive evaluation ─────────────────────────────────────────────────


def evaluate_descriptive_answer(
    db: Session,
    user: User,
    *,
    subject_name: str,
    question: str,
    answer: str,
    expected_answer: str | None,
    max_marks: int,
    rubric: list[dict[str, Any]],
    topic: str | None,
) -> dict[str, Any]:
    rubric_text = json.dumps(rubric) if rubric else (
        '[{"name":"Concept correctness","max":30},{"name":"Coverage of key points","max":25},'
        '{"name":"Technical terminology","max":15},{"name":"Explanation quality","max":15},'
        '{"name":"Relevance and structure","max":15}]'
    )
    prompt = f"""Evaluate a descriptive university answer.

SUBJECT: {subject_name}
QUESTION: {question}
MAXIMUM MARKS: {max_marks}
TOPIC: {topic or 'general'}
MARKING RUBRIC (weights): {rubric_text}
EXPECTED ANSWER / MODEL ANSWER (may be empty):
{expected_answer or 'No model answer supplied — evaluate against standard academic expectations.'}

STUDENT ANSWER:
{answer}

Return strict JSON:
{{
  "criteria": [{{"name": "string", "score": number, "max": number, "comment": "string"}}],
  "total_score": number (0..{max_marks}),
  "overall_feedback": "clear, kind, specific feedback",
  "strengths": ["string"],
  "improvements": ["string"],
  "missing_points": ["string"],
  "reference_answer": "an improved model answer (not shown before submission)"
}}
Criteria scores must sum to total_score. Be rigorous and consistent."""
    payload, result = GeminiService().generate_json(
        prompt, system_instruction=BASE_SYSTEM, temperature=0.2, max_output_tokens=3000
    )
    if not isinstance(payload, dict):
        raise AIResponseError("Invalid evaluation response.")
    try:
        total = max(0.0, min(float(max_marks), float(payload.get("total_score", 0))))
    except (TypeError, ValueError):
        total = 0.0
    _log(db, user, "evaluate_answer", result)
    payload["total_score"] = round(total, 1)
    return payload


# ── Study planning & advice ────────────────────────────────────────────────


def generate_study_plan(
    db: Session,
    user: User,
    *,
    exam_date: date,
    subjects: list[dict[str, Any]],
    daily_hours: float,
    preferred_time: str,
    current_level: str,
    weak_topics: list[str],
    today: date,
) -> dict[str, Any]:
    prompt = f"""Create a realistic personalised study schedule.

TODAY: {today.isoformat()}
EXAM DATE: {exam_date.isoformat()}
DAILY STUDY HOURS AVAILABLE: {daily_hours}
PREFERRED TIME: {preferred_time}
CURRENT LEVEL: {current_level}
WEAK TOPICS: {', '.join(weak_topics) or 'None reported'}
SUBJECTS (with syllabus units and completed units):
{json.dumps(subjects, ensure_ascii=False)}

Rules:
- Schedule only dates from {today.isoformat()} to {exam_date.isoformat()} (inclusive).
- Never exceed {daily_hours} hours on any day; include at least 2 buffer/rest days if the span allows.
- Prioritise weak topics and high-priority subjects; include revision, practice papers and mock vivas.
- Break syllabus into concrete 45-90 minute tasks; no vague tasks like "study subject".
- Include a final revision phase in the last 3 days before the exam.

Return strict JSON:
{{
  "title": "string",
  "summary": "2-3 sentences",
  "tasks": [
    {{"title": "specific task", "subject_code": "exact code from input", "date": "YYYY-MM-DD",
      "start_time": "HH:MM", "duration_minutes": integer, "type": "study|revision|practice|mock_viva|buffer",
      "priority": "low|medium|high"}}
  ]
}}"""
    payload, result = GeminiService().generate_json(
        prompt, system_instruction=BASE_SYSTEM, temperature=0.35, max_output_tokens=10000
    )
    if not isinstance(payload, dict):
        raise AIResponseError("Invalid study plan response.")
    tasks = []
    per_day: dict[str, int] = {}
    for task in _require_list(payload, "tasks"):
        if not isinstance(task, dict) or not _string(task.get("title")):
            continue
        try:
            task_date = date.fromisoformat(str(task.get("date")))
        except ValueError:
            continue
        if not (today <= task_date <= exam_date):
            continue
        try:
            duration = max(15, min(180, int(task.get("duration_minutes", 60))))
        except (TypeError, ValueError):
            duration = 60
        if per_day.get(task_date.isoformat(), 0) + duration > daily_hours * 60:
            continue
        per_day[task_date.isoformat()] = per_day.get(task_date.isoformat(), 0) + duration
        tasks.append(
            {
                "title": _string(task.get("title"))[:240],
                "subject_code": _string(task.get("subject_code")),
                "date": task_date,
                "start_time": _string(task.get("start_time"))[:5] or None,
                "duration_minutes": duration,
                "type": task.get("type") if task.get("type") in ("study", "revision", "practice", "mock_viva", "buffer") else "study",
                "priority": task.get("priority") if task.get("priority") in ("low", "medium", "high") else "medium",
            }
        )
    if not tasks:
        raise AIResponseError("The generated plan had no usable tasks. Please try again.")
    _log(db, user, "generate_study_plan", result)
    return {
        "title": _string(payload.get("title"), "Personalised study plan")[:220],
        "summary": _string(payload.get("summary")),
        "tasks": tasks,
        "model": result.model,
    }


def study_advice(
    db: Session,
    user: User,
    *,
    context: dict[str, Any],
) -> dict[str, Any]:
    prompt = f"""You are an academic success coach. Use the student's real platform data below.

DATA:
{json.dumps(context, ensure_ascii=False, default=str)[:9000]}

Return strict JSON:
{{"headline": "one encouraging sentence",
  "recommendations": [{{"title": "string", "detail": "string", "priority": "high|medium|low", "action": "short CTA"}}]}}
Give 3-5 recommendations grounded only in the data. Never invent scores."""
    payload, result = GeminiService().generate_json(
        prompt, system_instruction=BASE_SYSTEM, temperature=0.4, max_output_tokens=1800
    )
    _log(db, user, "study_advice", result)
    if not isinstance(payload, dict):
        raise AIResponseError("Invalid advice response.")
    return payload
