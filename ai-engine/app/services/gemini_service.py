import json
import logging
import re
from typing import Any, Dict, Optional, Tuple, Type

from google import genai
from google.genai import types
from pydantic import BaseModel

from app.config.settings import get_settings

logger = logging.getLogger("maplead.gemini")


class GeminiNotConfiguredError(RuntimeError):
    """Raised when GEMINI_API_KEY is missing."""


class GeminiQuotaExceededError(RuntimeError):
    """Raised when Google Gemini API quota or rate limit is exceeded."""


class GeminiInvalidResponseError(RuntimeError):
    """Raised when Gemini returns malformed JSON or invalid schema output."""


class GeminiService:
    """Single shared Google Gemini API client used across all MapLead AI agents."""

    def __init__(self) -> None:
        self._client: Optional[genai.Client] = None
        self._configured_key: str = ""

    def is_configured(self) -> bool:
        return get_settings().gemini_configured

    def _get_client(self) -> genai.Client:
        settings = get_settings()
        if not settings.gemini_configured:
            raise GeminiNotConfiguredError(
                "GEMINI_API_KEY is not configured in ai-engine/.env."
            )
        if self._client is None or self._configured_key != settings.gemini_api_key:
            self._client = genai.Client(api_key=settings.gemini_api_key)
            self._configured_key = settings.gemini_api_key
        return self._client

    @staticmethod
    def _extract_json_text(raw_text: str) -> str:
        cleaned = raw_text.strip()
        fenced = re.search(r"```(?:json)?\s*([\s\S]*?)```", cleaned)
        if fenced:
            return fenced.group(1).strip()
        return cleaned

    @staticmethod
    def _extract_token_usage(response: Any) -> Optional[Dict[str, int]]:
        usage = getattr(response, "usage_metadata", None)
        if not usage:
            return None
        return {
            "promptTokens": int(getattr(usage, "prompt_token_count", 0) or 0),
            "candidatesTokens": int(getattr(usage, "candidates_token_count", 0) or 0),
            "totalTokens": int(getattr(usage, "total_token_count", 0) or 0),
        }

    @staticmethod
    def _is_quota_error(exc: Exception) -> bool:
        msg = str(exc).lower()
        return (
            "429" in msg
            or "resource_exhausted" in msg
            or "quota" in msg
            or "rate limit" in msg
        )

    def generate_structured_json(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        response_schema: Type[BaseModel],
        max_retries: int = 2,
    ) -> Tuple[BaseModel, Optional[Dict[str, int]]]:
        settings = get_settings()
        client = self._get_client()

        last_error: Optional[Exception] = None
        for attempt in range(1, max_retries + 1):
            try:
                response = client.models.generate_content(
                    model=settings.gemini_model,
                    contents=user_prompt,
                    config=types.GenerateContentConfig(
                        system_instruction=system_prompt,
                        temperature=0.2,
                        response_mime_type="application/json",
                        response_schema=response_schema,
                    ),
                )
                raw_text = getattr(response, "text", None) or ""
                json_text = self._extract_json_text(raw_text)
                parsed_dict = json.loads(json_text)
                validated = response_schema.model_validate(parsed_dict)
                token_usage = self._extract_token_usage(response)
                logger.info(
                    "Gemini structured generation succeeded",
                    extra={"model": settings.gemini_model, "attempt": attempt, "tokenUsage": token_usage},
                )
                return validated, token_usage
            except Exception as exc:
                last_error = exc
                logger.warning(
                    "Gemini structured generation attempt %s failed: %s",
                    attempt,
                    str(exc),
                )
                if self._is_quota_error(exc):
                    raise GeminiQuotaExceededError(
                        f"Google Gemini API quota or rate limit exceeded: {exc}"
                    ) from exc

        raise GeminiInvalidResponseError(
            f"Gemini structured output failed after {max_retries} attempts: {last_error}"
        )


gemini_service = GeminiService()
