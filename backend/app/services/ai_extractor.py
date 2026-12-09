import json
import re
from typing import Optional

from pydantic import ValidationError

from app.config import get_settings
from app.schemas import ExtractedExamPayload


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
