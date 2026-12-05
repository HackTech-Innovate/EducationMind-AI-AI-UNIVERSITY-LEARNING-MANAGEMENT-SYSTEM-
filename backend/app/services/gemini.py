"""Centralised Google Gemini integration.

- Server-side only: the API key never leaves the backend.
- Configurable model (GEMINI_MODEL) — no deprecated model names hardcoded.
- Timeouts, retries for transient failures, usage logging, JSON validation.
- Embeddings fall back to a deterministic local feature-hash vector when no key is
  configured, so document ingestion still works in local development. Generation
  features clearly fail with 503 until GEMINI_API_KEY is set (never faked).
"""
from __future__ import annotations

import hashlib
import json
import logging
import math
import re
import time
from dataclasses import dataclass
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models import AIUsageLog, User

logger = logging.getLogger("edumind.gemini")

try:  # optional at import time so the app still boots without the SDK installed
    from google import genai
    from google.genai import types as genai_types

    GENAI_AVAILABLE = True
except Exception:  # pragma: no cover - dependency guard
    genai = None  # type: ignore[assignment]
    genai_types = None  # type: ignore[assignment]
    GENAI_AVAILABLE = False


class AINotConfigured(HTTPException):
    def __init__(self) -> None:
        super().__init__(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Gemini is not configured. Add GEMINI_API_KEY to the root .env file and restart "
                "the backend. AI features are disabled until a key is provided; all other "
                "features keep working."
            ),
        )


class AIUpstreamError(HTTPException):
    def __init__(self, detail: str = "The AI service could not complete the request. Please retry.") -> None:
        super().__init__(status_code=status.HTTP_502_BAD_GATEWAY, detail=detail)


class AIResponseError(HTTPException):
    def __init__(self, detail: str = "The AI returned an invalid response. Please regenerate.") -> None:
        super().__init__(status_code=status.HTTP_502_BAD_GATEWAY, detail=detail)


@dataclass
class AIResult:
    text: str
    model: str
    prompt_tokens: int
    output_tokens: int
    latency_ms: int


class GeminiService:
    def __init__(self) -> None:
        self._client: Any | None = None

    @property
    def configured(self) -> bool:
        return settings.ai_configured and GENAI_AVAILABLE

    def _ensure(self) -> None:
        if not settings.ai_configured:
            raise AINotConfigured()
        if not GENAI_AVAILABLE:
            raise AIUpstreamError(
                "google-genai is not installed on the server. Run `pip install -r backend/requirements.txt`."
            )

    def _get_client(self) -> Any:
        self._ensure()
        if self._client is None:
            kwargs: dict[str, Any] = {"api_key": settings.gemini_api_key}
            if settings.gemini_api_base_url:
                kwargs["http_options"] = genai_types.HttpOptions(base_url=settings.gemini_api_base_url)
            self._client = genai.Client(**kwargs)
        return self._client

    # ── generation ──────────────────────────────────────────────────────────

    def generate_text(
        self,
        prompt: str,
        *,
        system_instruction: str = "",
        temperature: float = 0.4,
        max_output_tokens: int = 4096,
    ) -> AIResult:
        return self._generate(
            prompt,
            system_instruction=system_instruction,
            temperature=temperature,
            max_output_tokens=max_output_tokens,
            json_mode=False,
        )

    def generate_json(
        self,
        prompt: str,
        *,
        system_instruction: str = "",
        temperature: float = 0.3,
        max_output_tokens: int = 8192,
    ) -> tuple[Any, AIResult]:
        result = self._generate(
            prompt,
            system_instruction=system_instruction,
            temperature=temperature,
            max_output_tokens=max_output_tokens,
            json_mode=True,
        )
        return parse_json_loose(result.text), result

    def _generate(
        self,
        prompt: str,
        *,
        system_instruction: str,
        temperature: float,
        max_output_tokens: int,
        json_mode: bool,
    ) -> AIResult:
        client = self._get_client()
        config = genai_types.GenerateContentConfig(
            system_instruction=system_instruction or None,
            temperature=temperature,
            max_output_tokens=max_output_tokens,
            response_mime_type="application/json" if json_mode else "text/plain",
        )
        started = time.perf_counter()
        last_error: Exception | None = None
        for attempt in range(3):
            try:
                response = client.models.generate_content(
                    model=settings.gemini_model,
                    contents=prompt,
                    config=config,
                )
                text = getattr(response, "text", None)
                if not text:
                    raise AIResponseError("Gemini returned an empty response.")
                usage = getattr(response, "usage_metadata", None)
                result = AIResult(
                    text=text,
                    model=settings.gemini_model,
                    prompt_tokens=int(getattr(usage, "prompt_token_count", 0) or 0),
                    output_tokens=int(getattr(usage, "candidates_token_count", 0) or 0),
                    latency_ms=int((time.perf_counter() - started) * 1000),
                )
                if json_mode:
                    parse_json_loose(text)  # fail fast inside retry loop
                return result
            except HTTPException:
                raise
            except Exception as exc:  # SDK / network / quota errors
                last_error = exc
                message = str(exc).lower()
                transient = any(k in message for k in ("timeout", "429", "500", "502", "503", "504", "deadline"))
                logger.warning("Gemini attempt %s failed: %s", attempt + 1, type(exc).__name__)
                if not transient or attempt == 2:
                    break
                time.sleep(1.5 * (attempt + 1))
        logger.error("Gemini request failed: %s", last_error)
        raise AIUpstreamError(
            "Gemini is temporarily unavailable or rate-limited. Check your API key/quota and try again."
        )

    # ── embeddings ──────────────────────────────────────────────────────────

    def embed(self, texts: list[str]) -> tuple[list[list[float]], str]:
        if not texts:
            return [], "none"
        if self.configured:
            try:
                client = self._get_client()
                vectors: list[list[float]] = []
                for start in range(0, len(texts), 100):
                    batch = texts[start : start + 100]
                    response = client.models.embed_content(
                        model=settings.gemini_embedding_model,
                        contents=batch,
                        # Keep the same width as the local fallback so every stored
                        # chunk remains comparable, even across model changes.
                        config=genai_types.EmbedContentConfig(output_dimensionality=768),
                    )
                    embeddings = getattr(response, "embeddings", None) or []
                    vectors.extend([list(e.values) for e in embeddings if getattr(e, "values", None)])
                if len(vectors) == len(texts):
                    return vectors, settings.gemini_embedding_model
                logger.warning("Embedding count mismatch; using local vectors for this batch")
            except Exception as exc:
                logger.warning("Gemini embeddings failed (%s); using local vectors", type(exc).__name__)
        return [local_embedding(text) for text in texts], "local-hashing-v1"

    def log_usage(
        self,
        db: Session,
        user: User | None,
        feature: str,
        result: AIResult | None,
        *,
        error: str | None = None,
    ) -> None:
        db.add(
            AIUsageLog(
                user_id=user.id if user else None,
                feature=feature,
                model=result.model if result else settings.gemini_model,
                prompt_tokens=result.prompt_tokens if result else 0,
                output_tokens=result.output_tokens if result else 0,
                latency_ms=result.latency_ms if result else 0,
                status="error" if error else "success",
                error=(error or "")[:1000] or None,
            )
        )


_service = GeminiService()


def get_gemini() -> GeminiService:
    return _service


def parse_json_loose(text: str) -> Any:
    """Parse JSON from a model response, tolerating fences / prose around it."""
    cleaned = (text or "").strip()
    cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\s*```$", "", cleaned)
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError:
        pass
    starts = [i for i in (cleaned.find("{"), cleaned.find("[")) if i >= 0]
    if not starts:
        raise AIResponseError("Gemini did not return JSON.")
    start = min(starts)
    end = max(cleaned.rfind("}"), cleaned.rfind("]"))
    if end <= start:
        raise AIResponseError("Gemini returned malformed JSON.")
    try:
        return json.loads(cleaned[start : end + 1])
    except json.JSONDecodeError as exc:
        raise AIResponseError("Gemini returned malformed JSON. Please regenerate.") from exc


_DIM = 768


def local_embedding(text: str) -> list[float]:
    """Deterministic feature-hashing vector used only when Gemini embeddings are absent.

    This is a real lexical vector (not an AI call and never presented as one). It keeps
    document ingestion and retrieval testable offline; production uses Gemini embeddings.
    """
    vector = [0.0] * _DIM
    tokens = re.findall(r"[a-z0-9]+", (text or "").lower())
    for token in tokens:
        digest = hashlib.sha256(token.encode("utf-8")).digest()
        index = int.from_bytes(digest[:4], "big") % _DIM
        sign = 1.0 if digest[4] % 2 == 0 else -1.0
        vector[index] += sign
    norm = math.sqrt(sum(v * v for v in vector)) or 1.0
    return [v / norm for v in vector]


def cosine_similarity(a: list[float], b: list[float]) -> float:
    if not a or not b or len(a) != len(b):
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    norm_a = math.sqrt(sum(x * x for x in a)) or 1.0
    norm_b = math.sqrt(sum(y * y for y in b)) or 1.0
    return dot / (norm_a * norm_b)
