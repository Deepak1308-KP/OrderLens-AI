import io
import json
import logging
import re
import time

from django.conf import settings
from google import genai
from google.genai import types
from PIL import Image
from pydantic import ValidationError

from orders.services.schemas import GeminiExtractionOutput

logger = logging.getLogger("orderlens.gemini")


class GeminiProcessingError(Exception):
    pass


EXTRACTION_PROMPT = """You are an expert retail grocery & kirana handwritten order transcription engine.
Inspect the provided handwritten order image carefully and transcribe every order line into structured JSON.

CRITICAL ACCURACY RULES:
1. Preserve the EXACT original handwritten line text in `original_text` (including abbreviations, spelling mistakes, and numbers).
2. Extract `product_name` as written/intended WITHOUT inventing missing brands or sizes.
3. Extract `quantity` ONLY if explicitly written (number or word like "two" -> 2). If missing or illegible, set `quantity` to null. NEVER guess a quantity.
4. Extract `unit` (e.g., "pack", "box", "bottle", "kg", "g", "bar", "tube", "jar", "pouch", "pcs") if written; otherwise null.
5. Extract `size` (e.g., "500g", "1kg", "200ml", "1L", "100g") ONLY if explicitly written on that line; otherwise null. NEVER invent a missing size.
6. Put any extra handwritten modifiers (e.g., "blue pack", "urgent", "small", "loose") in `additional_notes`.
7. Set `is_unreadable` to true and `confidence` <= 0.35 if a line is smudged, scribbled out, or illegible.
8. Do NOT invent prices.

Return ONLY valid JSON matching this schema:
{
  "raw_text": "full multi-line transcription",
  "order_notes": "any header/footer note or customer name if present, else null",
  "items": [
    {
      "original_text": "Parle G 2 box",
      "product_name": "Parle-G",
      "quantity": 2,
      "unit": "box",
      "size": null,
      "additional_notes": null,
      "confidence": 0.92,
      "is_unreadable": false
    }
  ]
}
"""


def _strip_json_fences(raw_text: str) -> str:
    text = raw_text.strip()
    fence_match = re.search(r"```(?:json)?\s*([\s\S]*?)```", text)
    if fence_match:
        return fence_match.group(1).strip()
    return text


def _is_transient_or_fallback_error(exc: Exception) -> bool:
    msg = str(exc).upper()
    return any(code in msg for code in ("503", "UNAVAILABLE", "429", "RESOURCE_EXHAUSTED", "404", "NOT_FOUND"))


def extract_order_with_gemini(image: Image.Image) -> tuple[GeminiExtractionOutput, str]:
    api_key = (settings.GEMINI_API_KEY or "").strip()
    if not api_key or api_key == "your_gemini_api_key_here":
        raise GeminiProcessingError(
            "GEMINI_API_KEY is not configured. Set a valid Gemini API key in .env to run AI recognition, or enter order items manually."
        )

    img_bytes = io.BytesIO()
    image.save(img_bytes, format="PNG")
    png_data = img_bytes.getvalue()

    candidate_models = [settings.GEMINI_MODEL]
    for fallback in ("gemini-2.5-flash", "gemini-2.0-flash", "gemini-3.5-flash"):
        if fallback not in candidate_models:
            candidate_models.append(fallback)

    client = genai.Client(api_key=api_key)
    response = None
    used_model = settings.GEMINI_MODEL
    last_exc: Exception | None = None

    for model_name in candidate_models:
        for attempt in range(2):
            try:
                response = client.models.generate_content(
                    model=model_name,
                    contents=[
                        types.Part.from_bytes(data=png_data, mime_type="image/png"),
                        EXTRACTION_PROMPT,
                    ],
                    config=types.GenerateContentConfig(
                        temperature=0.1,
                        response_mime_type="application/json",
                    ),
                )
                used_model = model_name
                break
            except Exception as exc:
                last_exc = exc
                logger.warning(
                    "Gemini Vision API attempt %s failed for model=%s: %s",
                    attempt + 1,
                    model_name,
                    exc,
                )
                if not _is_transient_or_fallback_error(exc):
                    raise GeminiProcessingError(f"Gemini Vision API error: {exc}") from exc
                if attempt == 0 and any(k in str(exc).upper() for k in ("503", "UNAVAILABLE", "429")):
                    time.sleep(0.8)
                    continue
                break
        if response is not None:
            break

    if response is None:
        logger.error("All Gemini models failed: %s", last_exc)
        raise GeminiProcessingError(
            "Gemini Vision AI is temporarily experiencing high demand (503). Please retry in a few seconds or continue with Manual Entry."
        ) from last_exc

    raw_response_text = getattr(response, "text", None) or ""
    if not raw_response_text.strip():
        raise GeminiProcessingError("Gemini Vision API returned an empty response.")

    cleaned = _strip_json_fences(raw_response_text)
    try:
        parsed_json = json.loads(cleaned)
    except json.JSONDecodeError as exc:
        logger.error("Invalid JSON from Gemini: %s", raw_response_text[:400])
        raise GeminiProcessingError("AI returned malformed JSON that could not be parsed.") from exc

    try:
        validated = GeminiExtractionOutput.model_validate(parsed_json)
    except ValidationError as exc:
        logger.error("Gemini JSON failed Pydantic schema validation: %s", exc)
        raise GeminiProcessingError(f"AI response failed schema validation: {exc.errors()[0]['msg']}") from exc

    return validated, used_model
