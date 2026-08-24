from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class ApiModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class EmbeddingRequest(ApiModel):
    input: list[str] = Field(min_length=1, max_length=32)

    @field_validator("input")
    @classmethod
    def validate_input(cls, values: list[str]) -> list[str]:
        cleaned = [item.strip() for item in values]
        if any(not item for item in cleaned):
            raise ValueError("input cannot contain blank text")
        if any(len(item) > 8_000 for item in cleaned):
            raise ValueError("each input item must be at most 8000 characters")
        return cleaned


class EmbeddingResponse(ApiModel):
    request_id: str
    model: str
    dimensions: int = Field(gt=0)
    vectors: list[list[float]]
    usage_tokens: int | None = Field(default=None, ge=0)


class AgentMessage(ApiModel):
    role: Literal["system", "user", "assistant"]
    content: str = Field(min_length=1, max_length=120_000)


class AgentGenerateRequest(ApiModel):
    attempt_id: str = Field(min_length=1, max_length=128)
    messages: list[AgentMessage] = Field(min_length=1, max_length=64)
    command_id: str | None = Field(default=None, max_length=128)
    profile_version: str | None = Field(default=None, max_length=128)
    temperature: float | None = Field(default=None, ge=0, le=2)
    max_output_tokens: int | None = Field(default=None, ge=1, le=16_000)
    response_format: Literal["text", "json_object"] = "text"

    @field_validator("messages")
    @classmethod
    def validate_total_context(cls, messages: list[AgentMessage]) -> list[AgentMessage]:
        if sum(len(message.content) for message in messages) > 240_000:
            raise ValueError("messages exceed the 240000 character context limit")
        return messages


class Usage(ApiModel):
    prompt_tokens: int | None = Field(default=None, ge=0)
    completion_tokens: int | None = Field(default=None, ge=0)
    total_tokens: int | None = Field(default=None, ge=0)


class AgentGenerateResponse(ApiModel):
    request_id: str
    attempt_id: str
    model: str
    content: str
    usage: Usage | None = None
    finish_reason: str | None = None
    latency_ms: int = Field(ge=0)


class ErrorResponse(ApiModel):
    request_id: str
    code: str
    message: str
    retryable: bool


class RagDocument(ApiModel):
    """A derived document only. It cannot represent a pending model draft or game state patch."""

    document_id: str = Field(min_length=1, max_length=256)
    source: Literal["worldbook", "san14", "memory"]
    content: str = Field(min_length=1, max_length=100_000)
    content_version: str = Field(min_length=1, max_length=128)
    visibility: Literal["player", "public"] = "player"
    save_id: str | None = Field(default=None, max_length=128)
    revision: int | None = Field(default=None, ge=0)
    title: str | None = Field(default=None, max_length=256)

    @model_validator(mode="after")
    def validate_memory_scope(self) -> "RagDocument":
        if self.source == "memory" and (not self.save_id or self.revision is None):
            raise ValueError("memory documents require committed save_id and revision metadata")
        return self


class RagIndexRequest(ApiModel):
    documents: list[RagDocument] = Field(min_length=1, max_length=256)
    replace_collection: bool = False


class RagIndexResponse(ApiModel):
    request_id: str
    indexed_chunks: int = Field(ge=0)
    documents: int = Field(ge=0)
    collection_revision: str


class RagQueryRequest(ApiModel):
    query: str = Field(min_length=1, max_length=8_000)
    save_id: str | None = Field(default=None, max_length=128)
    sources: list[Literal["worldbook", "san14", "memory"]] = Field(default_factory=lambda: ["worldbook", "san14", "memory"])
    visibility: list[Literal["player", "public"]] = Field(default_factory=lambda: ["player", "public"])
    top_k: int = Field(default=5, ge=1, le=20)


class RagHit(ApiModel):
    chunk_id: str
    document_id: str
    source: str
    title: str | None
    content: str
    revision: int | None
    score: float = Field(ge=0, le=1)
    distance: float = Field(ge=0)
    vector_score: float = Field(ge=0, le=1)
    keyword_score: float = Field(ge=0, le=1)
    chunk_index: int = Field(ge=0)


class RagQueryResponse(ApiModel):
    request_id: str
    hits: list[RagHit]
    trace: dict[str, object]


class RagDeleteRequest(ApiModel):
    document_id: str = Field(min_length=1, max_length=256)
    save_id: str | None = Field(default=None, max_length=128)


class RagDeleteResponse(ApiModel):
    request_id: str
    deleted_chunks: int = Field(ge=0)
