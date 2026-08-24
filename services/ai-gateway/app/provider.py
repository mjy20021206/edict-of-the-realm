from __future__ import annotations

import asyncio
import time
from collections.abc import Mapping
from typing import Any

import httpx

from .config import GatewaySettings
from .errors import GatewayError
from .schemas import AgentGenerateRequest, AgentGenerateResponse, EmbeddingResponse, Usage


class ProviderGateway:
    """Small adapter around OpenAI-compatible providers, with safe normalized failures."""

    def __init__(self, settings: GatewaySettings, transport: httpx.AsyncBaseTransport | None = None):
        self.settings = settings
        self.transport = transport

    async def embeddings(self, request_id: str, texts: list[str]) -> EmbeddingResponse:
        if not self.settings.embedding_api_key:
            raise GatewayError("not_configured", "Embedding provider is not configured.", 503)
        payload = await self._post_json(
            f"{self.settings.embedding_base_url}/embeddings",
            self.settings.embedding_api_key,
            {"model": self.settings.embedding_model, "input": texts},
        )
        data = payload.get("data")
        if not isinstance(data, list):
            raise GatewayError("invalid_response", "Embedding provider response has no data array.", 502)
        try:
            ordered = sorted(data, key=lambda item: int(item["index"]))
            vectors = [item["embedding"] for item in ordered]
        except (KeyError, TypeError, ValueError):
            raise GatewayError("invalid_response", "Embedding provider response is malformed.", 502) from None
        if len(vectors) != len(texts) or not vectors or any(
            not isinstance(vector, list) or not vector for vector in vectors
        ):
            raise GatewayError("invalid_response", "Embedding vector count is invalid.", 502)
        dimensions = len(vectors[0])
        if any(len(vector) != dimensions for vector in vectors):
            raise GatewayError("invalid_response", "Embedding vector dimensions do not match.", 502)
        usage = payload.get("usage")
        usage_tokens = usage.get("total_tokens") if isinstance(usage, Mapping) else None
        return EmbeddingResponse(
            request_id=request_id,
            model=str(payload.get("model") or self.settings.embedding_model),
            dimensions=dimensions,
            vectors=vectors,
            usage_tokens=usage_tokens if isinstance(usage_tokens, int) and usage_tokens >= 0 else None,
        )

    async def generate(self, request_id: str, request: AgentGenerateRequest) -> AgentGenerateResponse:
        if not (self.settings.agent_api_key and self.settings.agent_base_url and self.settings.agent_model):
            raise GatewayError("not_configured", "Agent provider is not configured.", 503)
        body: dict[str, Any] = {
            "model": self.settings.agent_model,
            "messages": [message.model_dump() for message in request.messages],
            "temperature": request.temperature,
            "max_tokens": request.max_output_tokens,
            "stream": False,
        }
        if request.response_format == "json_object":
            body["response_format"] = {"type": "json_object"}
        started = time.perf_counter()
        payload = await self._post_json(f"{self.settings.agent_base_url}/chat/completions", self.settings.agent_api_key, body)
        choices = payload.get("choices")
        first = choices[0] if isinstance(choices, list) and choices else None
        message = first.get("message") if isinstance(first, Mapping) else None
        content = message.get("content") if isinstance(message, Mapping) else None
        if not isinstance(content, str) or not content.strip():
            raise GatewayError("invalid_response", "Agent provider response has no content.", 502)
        raw_usage = payload.get("usage")
        usage = Usage(
            prompt_tokens=raw_usage.get("prompt_tokens") if isinstance(raw_usage, Mapping) else None,
            completion_tokens=raw_usage.get("completion_tokens") if isinstance(raw_usage, Mapping) else None,
            total_tokens=raw_usage.get("total_tokens") if isinstance(raw_usage, Mapping) else None,
        ) if isinstance(raw_usage, Mapping) else None
        return AgentGenerateResponse(
            request_id=request_id,
            attempt_id=request.attempt_id,
            model=str(payload.get("model") or self.settings.agent_model),
            content=content,
            usage=usage,
            finish_reason=first.get("finish_reason") if isinstance(first, Mapping) and isinstance(first.get("finish_reason"), str) else None,
            latency_ms=round((time.perf_counter() - started) * 1000),
        )

    async def _post_json(self, url: str, api_key: str, body: dict[str, Any]) -> dict[str, Any]:
        timeout = httpx.Timeout(self.settings.timeout_seconds)
        async with httpx.AsyncClient(timeout=timeout, transport=self.transport) as client:
            for attempt in range(self.settings.max_retries + 1):
                try:
                    response = await client.post(
                        url,
                        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
                        json=body,
                    )
                except httpx.TimeoutException:
                    if attempt < self.settings.max_retries:
                        await asyncio.sleep(0.05 * (attempt + 1))
                        continue
                    raise GatewayError("timeout", "AI provider request timed out.", 504, True) from None
                except httpx.HTTPError:
                    if attempt < self.settings.max_retries:
                        await asyncio.sleep(0.05 * (attempt + 1))
                        continue
                    raise GatewayError("upstream_unavailable", "AI provider connection failed.", 502, True) from None
                if response.status_code in {429, 502, 503, 504} and attempt < self.settings.max_retries:
                    await asyncio.sleep(0.05 * (attempt + 1))
                    continue
                return self._decode_response(response)
        raise AssertionError("retry loop should always return or raise")

    @staticmethod
    def _decode_response(response: httpx.Response) -> dict[str, Any]:
        try:
            payload = response.json()
        except ValueError:
            raise GatewayError("invalid_response", "AI provider returned invalid JSON.", 502) from None
        if not isinstance(payload, dict):
            raise GatewayError("invalid_response", "AI provider returned an invalid JSON object.", 502)
        if response.is_success:
            return payload
        detail = payload.get("error") or payload.get("message")
        message = detail.get("message") if isinstance(detail, Mapping) else detail
        safe_message = message if isinstance(message, str) and message else f"AI provider request failed ({response.status_code})."
        if response.status_code in {401, 403}:
            raise GatewayError("unauthorized", safe_message, 401)
        if response.status_code == 429:
            raise GatewayError("rate_limited", safe_message, 429, True)
        if response.status_code >= 500:
            raise GatewayError("upstream_error", safe_message, 502, True)
        raise GatewayError("upstream_rejected", safe_message, 502)

