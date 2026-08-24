from __future__ import annotations

import logging
import time
from uuid import uuid4

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from .config import GatewaySettings
from .errors import GatewayError
from .provider import ProviderGateway
from .rag import DocumentRagStore, HashEmbedder, RemoteEmbedder
from .rate_limit import FixedWindowRateLimiter
from .schemas import (
    AgentGenerateRequest,
    EmbeddingRequest,
    ErrorResponse,
    RagDeleteRequest,
    RagDeleteResponse,
    RagIndexRequest,
    RagIndexResponse,
    RagQueryRequest,
    RagQueryResponse,
)

logger = logging.getLogger("edict.ai_gateway")


def _request_id(request: Request) -> str:
    return request.headers.get("X-Request-Id", "").strip()[:128] or uuid4().hex


async def _require_rate_budget(request: Request) -> None:
    client = request.client.host if request.client else "unknown"
    endpoint = request.url.path
    if not await request.app.state.rate_limiter.allow(f"{client}:{endpoint}"):
        raise GatewayError("rate_limited", "Too many requests. Please retry shortly.", 429, True)


def create_app(
    settings: GatewaySettings | None = None,
    gateway: ProviderGateway | None = None,
    rag_store: DocumentRagStore | None = None,
) -> FastAPI:
    resolved_settings = settings or GatewaySettings.from_environment()
    app = FastAPI(title="Edict AI Gateway", version="0.1.0")
    app.state.gateway = gateway or ProviderGateway(resolved_settings)
    app.state.settings = resolved_settings
    app.state.rate_limiter = FixedWindowRateLimiter(
        resolved_settings.rate_limit_requests,
        resolved_settings.rate_limit_window_seconds,
    )
    if rag_store:
        app.state.rag_store = rag_store
    elif resolved_settings.embedding_api_key:
        async def remote_embeddings(texts: list[str]) -> list[list[float]]:
            return (await app.state.gateway.embeddings(f"rag-{uuid4().hex}", texts)).vectors
        app.state.rag_store = DocumentRagStore(resolved_settings.rag_persist_directory, RemoteEmbedder(remote_embeddings))
    else:
        app.state.rag_store = DocumentRagStore(resolved_settings.rag_persist_directory, HashEmbedder())

    @app.middleware("http")
    async def request_metrics(request: Request, call_next):
        request_id = _request_id(request)
        started = time.perf_counter()
        try:
            response = await call_next(request)
        except Exception:
            logger.exception(
                "gateway_request request_id=%s method=%s path=%s status=500 latency_ms=%s",
                request_id, request.method, request.url.path, round((time.perf_counter() - started) * 1000),
            )
            raise
        response.headers["X-Request-Id"] = request_id
        logger.info(
            "gateway_request request_id=%s method=%s path=%s status=%s latency_ms=%s",
            request_id, request.method, request.url.path, response.status_code, round((time.perf_counter() - started) * 1000),
        )
        return response

    @app.exception_handler(GatewayError)
    async def gateway_error_handler(request: Request, error: GatewayError) -> JSONResponse:
        request_id = _request_id(request)
        logger.warning("gateway_failure request_id=%s code=%s retryable=%s", request_id, error.code, error.retryable)
        return JSONResponse(
            status_code=error.status_code,
            content=ErrorResponse(request_id=request_id, code=error.code, message=error.message, retryable=error.retryable).model_dump(),
        )

    @app.exception_handler(RequestValidationError)
    async def validation_error_handler(request: Request, _: RequestValidationError) -> JSONResponse:
        request_id = _request_id(request)
        return JSONResponse(
            status_code=400,
            content=ErrorResponse(request_id=request_id, code="invalid_request", message="Request does not match the API contract.", retryable=False).model_dump(),
        )

    @app.get("/health")
    async def health(request: Request) -> dict[str, object]:
        return {
            "request_id": _request_id(request),
            "status": "ok",
            "embedding": {"configured": bool(resolved_settings.embedding_api_key), "model": resolved_settings.embedding_model},
            "agent": {"configured": bool(resolved_settings.agent_api_key and resolved_settings.agent_base_url and resolved_settings.agent_model), "model": resolved_settings.agent_model or None},
        }

    @app.post("/v1/embeddings")
    async def embeddings(request: Request, payload: EmbeddingRequest):
        await _require_rate_budget(request)
        request_id = _request_id(request)
        result = await request.app.state.gateway.embeddings(request_id, payload.input)
        return result

    @app.post("/v1/agent/generate")
    async def generate(request: Request, payload: AgentGenerateRequest):
        await _require_rate_budget(request)
        request_id = _request_id(request)
        result = await request.app.state.gateway.generate(request_id, payload)
        return result

    @app.post("/v1/rag/index")
    async def index_rag(request: Request, payload: RagIndexRequest) -> RagIndexResponse:
        await _require_rate_budget(request)
        request_id = _request_id(request)
        indexed_chunks, collection_revision = await request.app.state.rag_store.index(
            payload.documents,
            replace_collection=payload.replace_collection,
        )
        return RagIndexResponse(
            request_id=request_id,
            indexed_chunks=indexed_chunks,
            documents=len(payload.documents),
            collection_revision=collection_revision,
        )

    @app.post("/v1/rag/query")
    async def query_rag(request: Request, payload: RagQueryRequest) -> RagQueryResponse:
        await _require_rate_budget(request)
        request_id = _request_id(request)
        hits, trace = await request.app.state.rag_store.query(payload)
        return RagQueryResponse(request_id=request_id, hits=hits, trace=trace)

    @app.delete("/v1/rag/documents")
    async def delete_rag_document(request: Request, payload: RagDeleteRequest) -> RagDeleteResponse:
        await _require_rate_budget(request)
        request_id = _request_id(request)
        deleted_chunks = await request.app.state.rag_store.delete_document(payload.document_id, payload.save_id)
        return RagDeleteResponse(request_id=request_id, deleted_chunks=deleted_chunks)

    return app


app = create_app()
