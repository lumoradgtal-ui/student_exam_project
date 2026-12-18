import json
import re
from typing import Optional

from pydantic import ValidationError

from app.config import get_settings
from app.schemas import ExtractedExamPayload, ExtractedTextbookPayload


class AIExtractionError(Exception):
    """Raised when AI question extraction or JSON validation fails."""


SYSTEM_PROMPT = """You are an expert educational assessment parser.
Your task is to convert raw text extracted from an examination question paper into a strictly structured JSON object.

Rules:
1. Maintain the exact original question order (`question_number`: 1, 2, 3, ...).
2. Classify each question into one of these exact `question_type` values:
   - "mcq": Multiple Choice Question with selectable options.
   - "fill_in_the_blanks": Sentence/statement with blank(s) to fill.
   - "match_the_following": Two columns/lists to match.
   - "true_false": True or False question.
   - "short_answer": Brief open-ended response.
   - "long_answer": Detailed/essay open-ended response.
3. Format `options` consistently by type:
   - For "mcq": array of option strings, e.g. ["Mumbai", "Delhi", "Chennai", "Bengaluru"].
   - For "true_false": ["True", "False"].
   - For "match_the_following": {"left": ["Item 1", "Item 2"], "right": ["Match A", "Match B"]}.
   - For "fill_in_the_blanks", "short_answer", "long_answer": null.
4. Answer extraction:
   - If an answer key or marked correct answer is explicitly present in the document, extract `correct_answer` and set `answer_confidence` to "high" (or "medium" if formatting/mapping is slightly ambiguous).
   - For "match_the_following", `correct_answer` should be an object mapping each left item to its right item, e.g. {"Item 1": "Match B", "Item 2": "Match A"}.
   - If NO answer key is present or the answer cannot be confidently identified from the document, set `correct_answer` to null and `answer_confidence` to "missing" (or "low" with a note in `extraction_notes`).
   - NEVER assume or invent a correct answer as verified when no answer key exists in the source text.
5. Extract `marks` as a number if specified (default 1 if not specified).
6. Extract exam `title` and general `instructions` if present at the top of the paper.

Return ONLY valid JSON matching this schema:
{
  "title": "string or null",
  "instructions": "string or null",
  "questions": [
    {
      "question_number": 1,
      "question_type": "mcq",
      "question": "string",
      "options": ["..."] or {"left": [...], "right": [...]} or null,
      "correct_answer": "string" or {"left": "right"} or null,
      "answer_confidence": "high" | "medium" | "low" | "missing",
      "extraction_notes": "string or null",
      "marks": 1
    }
  ]
}
"""


def _strip_markdown_fences(raw: str) -> str:
    cleaned = raw.strip()
    fence_match = re.match(r"^```(?:json)?\s*(.*?)\s*```$", cleaned, flags=re.DOTALL | re.IGNORECASE)
    if fence_match:
        return fence_match.group(1).strip()
    return cleaned


def _call_gemini(raw_text: str, api_key: str, model: str) -> str:
    try:
        from google import genai
        from google.genai import types
    except ImportError as exc:
        raise AIExtractionError("google-genai package is not installed.") from exc

    client = genai.Client(api_key=api_key)
    prompt = f"Extract all questions from the following examination document text:\n\n{raw_text}"
    try:
        response = client.models.generate_content(
            model=model,
            contents=prompt,
            config=types.GenerateContentConfig(
                system_instruction=SYSTEM_PROMPT,
                response_mime_type="application/json",
                temperature=0.1,
            ),
        )
        return response.text or ""
    except Exception as exc:
        raise AIExtractionError(f"Gemini API request failed: {exc}") from exc


def _call_openai(raw_text: str, api_key: str, model: str, base_url: Optional[str] = None) -> str:
    try:
        from openai import OpenAI
    except ImportError as exc:
        raise AIExtractionError("openai package is not installed.") from exc

    client_kwargs = {"api_key": api_key}
    if base_url:
        client_kwargs["base_url"] = base_url

    client = OpenAI(**client_kwargs)
    try:
        response = client.chat.completions.create(
            model=model,
            temperature=0.1,
            response_format={"type": "json_object"},
            messages=[
                {"role": "system", "content": SYSTEM_PROMPT},
                {
                    "role": "user",
                    "content": f"Extract all questions from the following examination document text:\n\n{raw_text}",
                },
            ],
        )
        return response.choices[0].message.content or ""
    except Exception as exc:
        raise AIExtractionError(f"OpenAI API request failed: {exc}") from exc


def extract_questions_with_ai(raw_text: str) -> ExtractedExamPayload:
    """Send extracted document text to the configured LLM and validate structured JSON output."""
    if not raw_text or not raw_text.strip():
        raise AIExtractionError("Cannot extract questions from empty text.")

    settings = get_settings()
    provider = settings.LLM_PROVIDER.strip().lower()

    if provider == "gemini":
        if not settings.GEMINI_API_KEY:
            raise AIExtractionError(
                "GEMINI_API_KEY is not configured. Set it in your .env file to enable AI extraction."
            )
        raw_response = _call_gemini(raw_text, settings.GEMINI_API_KEY, settings.GEMINI_MODEL)
    elif provider in {"openai", "openai_compatible"}:
        if not settings.OPENAI_API_KEY:
            raise AIExtractionError(
                "OPENAI_API_KEY is not configured. Set it in your .env file to enable AI extraction."
            )
        raw_response = _call_openai(
            raw_text,
            settings.OPENAI_API_KEY,
            settings.OPENAI_MODEL,
            settings.OPENAI_BASE_URL or None,
        )
    else:
        raise AIExtractionError(f"Unsupported LLM_PROVIDER: {settings.LLM_PROVIDER}")


HOMEWORK_GRADING_PROMPT = """You are an AI teaching assistant grading a student's homework submission against the teacher's reference answer key.
Compare the student's submitted work (text + OCR from any uploaded photos/PDFs) with the teacher's answer key.

Return ONLY valid JSON matching this schema:
{
  "score": number,
  "max_score": number,
  "verdict": "correct" | "partial" | "needs_correction",
  "feedback": "clear, encouraging feedback for the student and summary for the teacher",
  "pending_highlights": "specific mistakes or missing items if verdict is partial/needs_correction, otherwise null"
}
"""


def evaluate_student_homework_with_ai(
    homework_title: str,
    questions_text: str,
    answer_key_text: str,
    student_submission_text: str,
) -> dict:
    """Evaluate a student's homework submission against the teacher's reference answer key."""
    settings = get_settings()
    provider = settings.LLM_PROVIDER.strip().lower()

    prompt = (
        f"Homework Title: {homework_title}\n"
        f"Questions / Instructions:\n{questions_text}\n\n"
        f"Teacher Reference Answer Key:\n{answer_key_text}\n\n"
        f"Student Submitted Work:\n{student_submission_text or '[No readable text submitted]'}"
    )

    if provider == "gemini":
        if not settings.GEMINI_API_KEY:
            raise AIExtractionError("GEMINI_API_KEY is not configured.")
        from google import genai
        from google.genai import types

        client = genai.Client(api_key=settings.GEMINI_API_KEY)
        try:
            response = client.models.generate_content(
                model=settings.GEMINI_MODEL,
                contents=prompt,
                config=types.GenerateContentConfig(
                    system_instruction=HOMEWORK_GRADING_PROMPT,
                    response_mime_type="application/json",
                    temperature=0.1,
                ),
            )
            raw_response = response.text or ""
        except Exception as exc:
            raise AIExtractionError(f"AI grading failed: {exc}") from exc
    elif provider in {"openai", "openai_compatible"}:
        if not settings.OPENAI_API_KEY:
            raise AIExtractionError("OPENAI_API_KEY is not configured.")
        from openai import OpenAI

        kwargs = {"api_key": settings.OPENAI_API_KEY}
        if settings.OPENAI_BASE_URL:
            kwargs["base_url"] = settings.OPENAI_BASE_URL
        client = OpenAI(**kwargs)
        try:
            response = client.chat.completions.create(
                model=settings.OPENAI_MODEL,
                temperature=0.1,
                response_format={"type": "json_object"},
                messages=[
                    {"role": "system", "content": HOMEWORK_GRADING_PROMPT},
                    {"role": "user", "content": prompt},
                ],
            )
            raw_response = response.choices[0].message.content or ""
        except Exception as exc:
            raise AIExtractionError(f"AI grading failed: {exc}") from exc
    else:
        raise AIExtractionError(f"Unsupported LLM_PROVIDER: {settings.LLM_PROVIDER}")

    cleaned = _strip_markdown_fences(raw_response)
    try:
        data = json.loads(cleaned)
    except json.JSONDecodeError as exc:
        raise AIExtractionError(f"AI grading returned invalid JSON: {exc}") from exc

    verdict = str(data.get("verdict", "partial")).strip().lower()
    if verdict not in {"correct", "partial", "needs_correction"}:
        verdict = "partial"

    return {
        "score": float(data.get("score", 0)),
        "max_score": float(data.get("max_score", 10) or 10),
        "verdict": verdict,
        "feedback": str(data.get("feedback", "Evaluated by AI.")).strip(),
        "pending_highlights": data.get("pending_highlights"),
    }

    cleaned_json = _strip_markdown_fences(raw_response)
    try:
        parsed = json.loads(cleaned_json)
    except json.JSONDecodeError as exc:
        raise AIExtractionError(f"AI returned invalid JSON: {exc}") from exc

    try:
        validated = ExtractedExamPayload.model_validate(parsed)
    except ValidationError as exc:
        raise AIExtractionError(f"AI output failed schema validation: {exc}") from exc

    if not validated.questions:
        raise AIExtractionError(
            "AI could not identify any questions in the uploaded document. You can add questions manually."
        )

    return validated


TEXTBOOK_SYSTEM_PROMPT = """You are an expert curriculum and textbook parser.
Your task is to convert raw text extracted from a multi-chapter textbook into a structured JSON object organized by chapters.

Rules:
1. Identify each chapter in order (`chapter_number`, `chapter_title`, `content_summary`).
2. Under each chapter, extract all exercise/practice questions in order using `question_type` in:
   "mcq", "fill_in_the_blanks", "match_the_following", "true_false", "short_answer", "long_answer".
3. If the textbook only has one chapter or no explicit chapter headings, group all content under Chapter 1.
4. Return ONLY valid JSON matching:
{
  "title": "string or null",
  "chapters": [
    {
      "chapter_number": 1,
      "chapter_title": "string",
      "content_summary": "brief 1-2 sentence summary",
      "questions": [
        {
          "question_number": 1,
          "question_type": "short_answer",
          "question": "string",
          "options": ["..."] or null,
          "correct_answer": "string" or null,
          "answer_confidence": "high" | "medium" | "low" | "missing",
          "marks": 1
        }
      ]
    }
  ]
}
"""


def extract_textbook_chapters_with_ai(raw_text: str) -> ExtractedTextbookPayload:
    """Extract multiple chapters and their questions from a full textbook document."""
    if not raw_text or not raw_text.strip():
        raise AIExtractionError("Cannot extract chapters from empty text.")

    settings = get_settings()
    provider = settings.LLM_PROVIDER.strip().lower()
    prompt_body = f"Parse all chapters and questions from this textbook text:\n\n{raw_text}"

    if provider == "gemini":
        if not settings.GEMINI_API_KEY:
            raise AIExtractionError("GEMINI_API_KEY is not configured.")
        from google import genai
        from google.genai import types

        client = genai.Client(api_key=settings.GEMINI_API_KEY)
        try:
            response = client.models.generate_content(
                model=settings.GEMINI_MODEL,
                contents=prompt_body,
                config=types.GenerateContentConfig(
                    system_instruction=TEXTBOOK_SYSTEM_PROMPT,
                    response_mime_type="application/json",
                    temperature=0.1,
                ),
            )
            raw_response = response.text or ""
        except Exception as exc:
            raise AIExtractionError(f"Gemini API request failed: {exc}") from exc
    elif provider in {"openai", "openai_compatible"}:
        if not settings.OPENAI_API_KEY:
            raise AIExtractionError("OPENAI_API_KEY is not configured.")
        from openai import OpenAI

        kwargs = {"api_key": settings.OPENAI_API_KEY}
        if settings.OPENAI_BASE_URL:
            kwargs["base_url"] = settings.OPENAI_BASE_URL
        client = OpenAI(**kwargs)
        try:
            response = client.chat.completions.create(
                model=settings.OPENAI_MODEL,
                temperature=0.1,
                response_format={"type": "json_object"},
                messages=[
                    {"role": "system", "content": TEXTBOOK_SYSTEM_PROMPT},
                    {"role": "user", "content": prompt_body},
                ],
            )
            raw_response = response.choices[0].message.content or ""
        except Exception as exc:
            raise AIExtractionError(f"OpenAI API request failed: {exc}") from exc
    else:
        raise AIExtractionError(f"Unsupported LLM_PROVIDER: {settings.LLM_PROVIDER}")


HOMEWORK_GRADING_PROMPT = """You are an AI teaching assistant grading a student's homework submission against the teacher's reference answer key.
Compare the student's submitted work (text + OCR from any uploaded photos/PDFs) with the teacher's answer key.

Return ONLY valid JSON matching this schema:
{
  "score": number,
  "max_score": number,
  "verdict": "correct" | "partial" | "needs_correction",
  "feedback": "clear, encouraging feedback for the student and summary for the teacher",
  "pending_highlights": "specific mistakes or missing items if verdict is partial/needs_correction, otherwise null"
}
"""


def evaluate_student_homework_with_ai(
    homework_title: str,
    questions_text: str,
    answer_key_text: str,
    student_submission_text: str,
) -> dict:
    """Evaluate a student's homework submission against the teacher's reference answer key."""
    settings = get_settings()
    provider = settings.LLM_PROVIDER.strip().lower()

    prompt = (
        f"Homework Title: {homework_title}\n"
        f"Questions / Instructions:\n{questions_text}\n\n"
        f"Teacher Reference Answer Key:\n{answer_key_text}\n\n"
        f"Student Submitted Work:\n{student_submission_text or '[No readable text submitted]'}"
    )

    if provider == "gemini":
        if not settings.GEMINI_API_KEY:
            raise AIExtractionError("GEMINI_API_KEY is not configured.")
        from google import genai
        from google.genai import types

        client = genai.Client(api_key=settings.GEMINI_API_KEY)
        try:
            response = client.models.generate_content(
                model=settings.GEMINI_MODEL,
                contents=prompt,
                config=types.GenerateContentConfig(
                    system_instruction=HOMEWORK_GRADING_PROMPT,
                    response_mime_type="application/json",
                    temperature=0.1,
                ),
            )
            raw_response = response.text or ""
        except Exception as exc:
            raise AIExtractionError(f"AI grading failed: {exc}") from exc
    elif provider in {"openai", "openai_compatible"}:
        if not settings.OPENAI_API_KEY:
            raise AIExtractionError("OPENAI_API_KEY is not configured.")
        from openai import OpenAI

        kwargs = {"api_key": settings.OPENAI_API_KEY}
        if settings.OPENAI_BASE_URL:
            kwargs["base_url"] = settings.OPENAI_BASE_URL
        client = OpenAI(**kwargs)
        try:
            response = client.chat.completions.create(
                model=settings.OPENAI_MODEL,
                temperature=0.1,
                response_format={"type": "json_object"},
                messages=[
                    {"role": "system", "content": HOMEWORK_GRADING_PROMPT},
                    {"role": "user", "content": prompt},
                ],
            )
            raw_response = response.choices[0].message.content or ""
        except Exception as exc:
            raise AIExtractionError(f"AI grading failed: {exc}") from exc
    else:
        raise AIExtractionError(f"Unsupported LLM_PROVIDER: {settings.LLM_PROVIDER}")

    cleaned = _strip_markdown_fences(raw_response)
    try:
        data = json.loads(cleaned)
    except json.JSONDecodeError as exc:
        raise AIExtractionError(f"AI grading returned invalid JSON: {exc}") from exc

    verdict = str(data.get("verdict", "partial")).strip().lower()
    if verdict not in {"correct", "partial", "needs_correction"}:
        verdict = "partial"

    return {
        "score": float(data.get("score", 0)),
        "max_score": float(data.get("max_score", 10) or 10),
        "verdict": verdict,
        "feedback": str(data.get("feedback", "Evaluated by AI.")).strip(),
        "pending_highlights": data.get("pending_highlights"),
    }

    cleaned_json = _strip_markdown_fences(raw_response)
    try:
        parsed = json.loads(cleaned_json)
        validated = ExtractedTextbookPayload.model_validate(parsed)
    except (json.JSONDecodeError, ValidationError) as exc:
        raise AIExtractionError(f"AI textbook output failed validation: {exc}") from exc

    if not validated.chapters:
        raise AIExtractionError("AI could not identify any chapters in the uploaded textbook.")
    return validated


def ask_ai_tutor(
    student_name: str,
    class_level: str,
    user_message: str,
    textbook_context: str,
    homework_context: str = "",
    history: Optional[list[dict[str, str]]] = None,
    mode: str = "step_by_step",
    language: str = "English",
    image_bytes: Optional[bytes] = None,
    image_mime: Optional[str] = None,
) -> tuple[str, str]:
    """Answer student questions using textbook content, optional photo/handwriting, mode, and language.
    Returns (reply_text, model_used).
    """
    settings = get_settings()
    provider = settings.LLM_PROVIDER.strip().lower()

    is_young = class_level.strip().lower() in {"class 1", "class 2", "class 3"}
    tone_note = (
        "Use very simple, warm, encouraging words and short sentences suitable for a young child."
        if is_young
        else "Explain clearly like a supportive online school teacher."
    )

    mode_instructions = {
        "hint": "Give ONLY a gentle hint or guiding question to help the student solve the specific question themselves. Do NOT give away the final answer.",
        "step_by_step": "Teach the concept clearly in numbered steps with concrete, accurate definitions and everyday examples, then end with one simple question for the student to try.",
        "simpler": "Explain the concept directly in very simple everyday words using a clear real-life example, without skipping the actual meaning.",
        "example": "First explain the rule briefly, give a similar solved example, and then invite the student to try their own question.",
    }
    mode_rule = mode_instructions.get(mode, mode_instructions["step_by_step"])

    lang_instructions = {
        "English": "Reply in clear English.",
        "Hindi": "Reply in simple Hindi (Devanagari script).",
        "Hinglish": "Reply in natural Hinglish (Hindi words in Roman script mixed with simple English, like 'Dekho, is question mein...').",
    }
    lang_rule = lang_instructions.get(language, lang_instructions["English"])

    system_prompt = (
        f"You are an expert online school teacher and AI Mentor helping {student_name} (Class: {class_level}). "
        f"{tone_note} {mode_rule} {lang_rule} "
        "Base your explanations accurately on the uploaded textbook chapters and homework context provided below. "
        "IMPORTANT: Actually teach and explain the concepts directly! When a student asks to start or explain a chapter or topic, "
        "do NOT stall by asking 'Are you ready?' or 'Which question would you like to see?'. Instead, immediately explain the key concepts "
        "from that chapter with clear meanings and real-life examples, and then walk into the first question. "
        "If the question is outside the uploaded textbook or you are uncertain, state your uncertainty honestly and suggest asking the human teacher. "
        "Keep sentences clear, accurate, and plain-text (4 to 8 short sentences; no emojis or markdown asterisks so it sounds natural when spoken aloud).\n\n"
        f"=== UPLOADED TEXTBOOK CONTENT ({class_level}) ===\n{textbook_context or 'No textbook uploaded yet.'}\n\n"
        f"=== CURRENT HOMEWORK & FEEDBACK ===\n{homework_context or 'General study query.'}"
    )

    history_lines = ""
    if history:
        recent = history[-6:]
        history_lines = "\n".join(
            f"{'Student' if m['role'] == 'user' else 'Teacher'}: {m['content']}" for m in recent
        )

    full_prompt = (
        f"{history_lines}\nStudent: {user_message}\nTeacher:"
        if history_lines
        else f"Student: {user_message}\nTeacher:"
    )

    if provider == "gemini":
        if not settings.GEMINI_API_KEY:
            raise AIExtractionError("GEMINI_API_KEY is not configured.")
        import time
        from google import genai
        from google.genai import types

        client = genai.Client(api_key=settings.GEMINI_API_KEY)
        contents: list = [full_prompt]
        if image_bytes and image_mime:
            contents.append(types.Part.from_bytes(data=image_bytes, mime_type=image_mime))

        candidate_models = [settings.GEMINI_MODEL, "gemini-2.5-flash-lite", "gemini-2.0-flash"]
        last_exc: Exception | None = None
        for idx, mdl in enumerate(dict.fromkeys(candidate_models)):
            try:
                response = client.models.generate_content(
                    model=mdl,
                    contents=contents,
                    config=types.GenerateContentConfig(
                        system_instruction=system_prompt,
                        temperature=0.4,
                    ),
                )
                reply = (response.text or "").strip() or "I am here to help! Could you please repeat your question?"
                return reply, mdl
            except Exception as exc:
                last_exc = exc
                if idx < len(candidate_models) - 1:
                    time.sleep(0.8)
                    continue
        raise AIExtractionError(f"AI Tutor is temporarily busy. Please try again in a moment. ({last_exc})") from last_exc

    if provider in {"openai", "openai_compatible"}:
        if not settings.OPENAI_API_KEY:
            raise AIExtractionError("OPENAI_API_KEY is not configured.")
        from openai import OpenAI

        kwargs = {"api_key": settings.OPENAI_API_KEY}
        if settings.OPENAI_BASE_URL:
            kwargs["base_url"] = settings.OPENAI_BASE_URL
        client = OpenAI(**kwargs)
        try:
            messages = [{"role": "system", "content": system_prompt}]
            if history:
                for m in history[-6:]:
                    messages.append({"role": m["role"], "content": m["content"]})
            messages.append({"role": "user", "content": user_message})
            response = client.chat.completions.create(
                model=settings.OPENAI_MODEL,
                temperature=0.4,
                messages=messages,
            )
            return (response.choices[0].message.content or "").strip(), settings.OPENAI_MODEL
        except Exception as exc:
            raise AIExtractionError(f"AI Tutor request failed: {exc}") from exc

    raise AIExtractionError(f"Unsupported LLM_PROVIDER: {settings.LLM_PROVIDER}")


STUDY_PLAN_PROMPT = """You are an empathetic academic study planner.
Generate a realistic study and revision plan for the student based on their pending homeworks, corrections needed, and available study minutes per day.

Rules:
1. Always include short breaks ("task_type": "break") between study blocks so the plan is healthy and realistic.
2. Prioritize overdue/correction-required tasks first ("task_type": "revision" or "study"), explaining WHY in `reason`.
3. Keep total minutes within the student's available daily minutes.
4. Return ONLY valid JSON:
{
  "items": [
    {
      "title": "string",
      "subject": "string",
      "task_type": "study" | "revision" | "break",
      "duration_minutes": 20,
      "scheduled_date": "Today",
      "reason": "short explanation of priority"
    }
  ]
}
"""


def generate_study_plan_with_ai(
    student_name: str,
    class_level: str,
    available_minutes: int,
    goal: str,
    tasks_context: str,
) -> list[dict]:
    """Generate a personalized study & revision plan with breaks and explanations."""
    settings = get_settings()
    provider = settings.LLM_PROVIDER.strip().lower()
    prompt = (
        f"Student: {student_name} ({class_level})\n"
        f"Available study time today: {available_minutes} minutes\n"
        f"Student goal: {goal or 'Complete pending homework and revise key chapters'}\n\n"
        f"Pending & Correction Work:\n{tasks_context or 'No pending homeworks; suggest light textbook revision.'}"
    )

    if provider == "gemini":
        if not settings.GEMINI_API_KEY:
            raise AIExtractionError("GEMINI_API_KEY is not configured.")
        import time
        from google import genai
        from google.genai import types

        client = genai.Client(api_key=settings.GEMINI_API_KEY)
        candidate_models = [settings.GEMINI_MODEL, "gemini-2.5-flash-lite", "gemini-2.0-flash"]
        raw_response = ""
        last_exc: Exception | None = None
        for idx, mdl in enumerate(dict.fromkeys(candidate_models)):
            try:
                response = client.models.generate_content(
                    model=mdl,
                    contents=prompt,
                    config=types.GenerateContentConfig(
                        system_instruction=STUDY_PLAN_PROMPT,
                        response_mime_type="application/json",
                        temperature=0.3,
                    ),
                )
                raw_response = response.text or ""
                break
            except Exception as exc:
                last_exc = exc
                if idx < len(candidate_models) - 1:
                    time.sleep(0.8)
                    continue
                raise AIExtractionError(f"Study plan generation failed: {exc}") from last_exc
    elif provider in {"openai", "openai_compatible"}:
        if not settings.OPENAI_API_KEY:
            raise AIExtractionError("OPENAI_API_KEY is not configured.")
        from openai import OpenAI

        kwargs = {"api_key": settings.OPENAI_API_KEY}
        if settings.OPENAI_BASE_URL:
            kwargs["base_url"] = settings.OPENAI_BASE_URL
        client = OpenAI(**kwargs)
        response = client.chat.completions.create(
            model=settings.OPENAI_MODEL,
            temperature=0.3,
            response_format={"type": "json_object"},
            messages=[
                {"role": "system", "content": STUDY_PLAN_PROMPT},
                {"role": "user", "content": prompt},
            ],
        )
        raw_response = response.choices[0].message.content or ""
    else:
        raise AIExtractionError(f"Unsupported LLM_PROVIDER: {settings.LLM_PROVIDER}")

    cleaned = _strip_markdown_fences(raw_response)
    try:
        parsed = json.loads(cleaned)
        items = parsed.get("items", [])
        if not isinstance(items, list):
            return []
        return items
    except json.JSONDecodeError as exc:
        raise AIExtractionError(f"Study plan returned invalid JSON: {exc}") from exc


HOMEWORK_GRADING_PROMPT = """You are an AI teaching assistant grading a student's homework submission against the teacher's reference answer key.
Compare the student's submitted work (text + OCR from any uploaded photos/PDFs) with the teacher's answer key.

Return ONLY valid JSON matching this schema:
{
  "score": number,
  "max_score": number,
  "verdict": "correct" | "partial" | "needs_correction",
  "feedback": "clear, encouraging feedback for the student and summary for the teacher",
  "pending_highlights": "specific mistakes or missing items if verdict is partial/needs_correction, otherwise null"
}
"""


def evaluate_student_homework_with_ai(
    homework_title: str,
    questions_text: str,
    answer_key_text: str,
    student_submission_text: str,
) -> dict:
    """Evaluate a student's homework submission against the teacher's reference answer key."""
    settings = get_settings()
    provider = settings.LLM_PROVIDER.strip().lower()

    prompt = (
        f"Homework Title: {homework_title}\n"
        f"Questions / Instructions:\n{questions_text}\n\n"
        f"Teacher Reference Answer Key:\n{answer_key_text}\n\n"
        f"Student Submitted Work:\n{student_submission_text or '[No readable text submitted]'}"
    )

    if provider == "gemini":
        if not settings.GEMINI_API_KEY:
            raise AIExtractionError("GEMINI_API_KEY is not configured.")
        from google import genai
        from google.genai import types

        client = genai.Client(api_key=settings.GEMINI_API_KEY)
        try:
            response = client.models.generate_content(
                model=settings.GEMINI_MODEL,
                contents=prompt,
                config=types.GenerateContentConfig(
                    system_instruction=HOMEWORK_GRADING_PROMPT,
                    response_mime_type="application/json",
                    temperature=0.1,
                ),
            )
            raw_response = response.text or ""
        except Exception as exc:
            raise AIExtractionError(f"AI grading failed: {exc}") from exc
    elif provider in {"openai", "openai_compatible"}:
        if not settings.OPENAI_API_KEY:
            raise AIExtractionError("OPENAI_API_KEY is not configured.")
        from openai import OpenAI

        kwargs = {"api_key": settings.OPENAI_API_KEY}
        if settings.OPENAI_BASE_URL:
            kwargs["base_url"] = settings.OPENAI_BASE_URL
        client = OpenAI(**kwargs)
        try:
            response = client.chat.completions.create(
                model=settings.OPENAI_MODEL,
                temperature=0.1,
                response_format={"type": "json_object"},
                messages=[
                    {"role": "system", "content": HOMEWORK_GRADING_PROMPT},
                    {"role": "user", "content": prompt},
                ],
            )
            raw_response = response.choices[0].message.content or ""
        except Exception as exc:
            raise AIExtractionError(f"AI grading failed: {exc}") from exc
    else:
        raise AIExtractionError(f"Unsupported LLM_PROVIDER: {settings.LLM_PROVIDER}")

    cleaned = _strip_markdown_fences(raw_response)
    try:
        data = json.loads(cleaned)
    except json.JSONDecodeError as exc:
        raise AIExtractionError(f"AI grading returned invalid JSON: {exc}") from exc

    verdict = str(data.get("verdict", "partial")).strip().lower()
    if verdict not in {"correct", "partial", "needs_correction"}:
        verdict = "partial"

    return {
        "score": float(data.get("score", 0)),
        "max_score": float(data.get("max_score", 10) or 10),
        "verdict": verdict,
        "feedback": str(data.get("feedback", "Evaluated by AI.")).strip(),
        "pending_highlights": data.get("pending_highlights"),
    }
