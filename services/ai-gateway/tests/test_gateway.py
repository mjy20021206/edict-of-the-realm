import httpx
import pytest

from app.config import GatewaySettings
from app.main import create_app
from app.provider import ProviderGateway
from app.rag import DocumentRagStore, HashEmbedder


def settings() -> GatewaySettings:
    return GatewaySettings(
        embedding_api_key="embedding-test-key",
        embedding_base_url="https://provider.test/v1",
        embedding_model="test-embedding",
        agent_api_key="agent-test-key",
        agent_base_url="https://provider.test/v1",
        agent_model="test-agent",
        max_retries=0,
    )


def app_with(handler):
    transport = httpx.MockTransport(handler)
    config = settings()
    return create_app(config, ProviderGateway(config, transport=transport))


def app_with_rag(tmp_path, handler=lambda _: httpx.Response(500)):
    config = settings()
    return create_app(
        config,
        ProviderGateway(config, transport=httpx.MockTransport(handler)),
        rag_store=DocumentRagStore(tmp_path / "chroma", HashEmbedder()),
    )


def rag_document(document_id, source, content, *, save_id=None, revision=None, visibility="player"):
    return {
        "document_id": document_id,
        "source": source,
        "content": content,
        "content_version": "fixture-v1",
        "title": document_id,
        "save_id": save_id,
        "revision": revision,
        "visibility": visibility,
    }


@pytest.mark.asyncio
async def test_health_does_not_expose_credentials():
    app = app_with(lambda request: httpx.Response(500))
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
        response = await client.get("/health", headers={"X-Request-Id": "health-1"})
    assert response.status_code == 200
    assert response.json()["request_id"] == "health-1"
    assert "test-key" not in response.text
    assert response.json()["embedding"]["configured"] is True


@pytest.mark.asyncio
async def test_embedding_returns_sorted_vectors_and_safe_trace():
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.headers["authorization"] == "Bearer embedding-test-key"
        assert request.url.path == "/v1/embeddings"
        return httpx.Response(200, json={
            "model": "test-embedding",
            "data": [{"index": 1, "embedding": [0.3, 0.4]}, {"index": 0, "embedding": [0.1, 0.2]}],
            "usage": {"total_tokens": 4},
        })

    app = app_with(handler)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
        response = await client.post("/v1/embeddings", json={"input": ["first", "second"]}, headers={"X-Request-Id": "embed-1"})
    assert response.status_code == 200
    assert response.json() == {
        "request_id": "embed-1", "model": "test-embedding", "dimensions": 2,
        "vectors": [[0.1, 0.2], [0.3, 0.4]], "usage_tokens": 4,
    }


@pytest.mark.asyncio
async def test_invalid_embedding_request_is_rejected_before_provider_call():
    app = app_with(lambda _: pytest.fail("provider must not be called"))
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
        response = await client.post("/v1/embeddings", json={"input": [""]})
    assert response.status_code == 400
    assert response.json()["code"] == "invalid_request"


@pytest.mark.asyncio
async def test_rate_limit_is_normalized_after_retry_budget_exhausted():
    app = app_with(lambda _: httpx.Response(429, json={"error": {"message": "slow down"}}))
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
        response = await client.post("/v1/embeddings", json={"input": ["history"]})
    assert response.status_code == 429
    assert response.json()["code"] == "rate_limited"
    assert response.json()["retryable"] is True


@pytest.mark.asyncio
async def test_local_rate_limiter_rejects_second_expensive_request():
    config = settings()
    config = GatewaySettings(
        embedding_api_key=config.embedding_api_key,
        embedding_base_url=config.embedding_base_url,
        embedding_model=config.embedding_model,
        agent_api_key=config.agent_api_key,
        agent_base_url=config.agent_base_url,
        agent_model=config.agent_model,
        max_retries=0,
        rate_limit_requests=1,
        rate_limit_window_seconds=60,
    )
    app = create_app(config, ProviderGateway(config, transport=httpx.MockTransport(lambda _: httpx.Response(200, json={
        "model": "test", "data": [{"index": 0, "embedding": [0.1]}],
    }))))
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
        first = await client.post("/v1/embeddings", json={"input": ["first"]})
        second = await client.post("/v1/embeddings", json={"input": ["second"]})
    assert first.status_code == 200
    assert second.status_code == 429
    assert second.json()["code"] == "rate_limited"


@pytest.mark.asyncio
async def test_agent_completion_returns_usage_without_provider_protocol_leak():
    app = app_with(lambda _: httpx.Response(200, json={
        "model": "test-agent", "choices": [{"message": {"content": "建议先巡察洛阳。"}, "finish_reason": "stop"}],
        "usage": {"prompt_tokens": 11, "completion_tokens": 7, "total_tokens": 18},
    }))
    body = {"attempt_id": "a-1", "messages": [{"role": "user", "content": "下一步做什么"}]}
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
        response = await client.post("/v1/agent/generate", json=body)
    assert response.status_code == 200
    assert response.json()["attempt_id"] == "a-1"
    assert response.json()["usage"]["total_tokens"] == 18


@pytest.mark.asyncio
async def test_rag_indexes_queries_and_returns_scope_trace(tmp_path):
    app = app_with_rag(tmp_path)
    documents = [
        rag_document("world-yellow-turban", "worldbook", "184年黄巾起义爆发，何进奉命统领朝廷军队讨伐张角。"),
        rag_document("san14-tianxia", "san14", "天下无双是吕布的战法，重创敌军并压制士气。", visibility="public"),
        rag_document("memory-luoyang", "memory", "玩家在洛阳巡察粮仓，开发率提升六点。", save_id="save-a", revision=4),
    ]
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
        indexed = await client.post("/v1/rag/index", json={"documents": documents, "replace_collection": True})
        query = await client.post("/v1/rag/query", json={"query": "洛阳粮仓巡察结果", "save_id": "save-a", "sources": ["memory"]})
    assert indexed.status_code == 200
    assert indexed.json()["indexed_chunks"] == 3
    assert query.status_code == 200
    assert query.json()["hits"][0]["document_id"] == "memory-luoyang"
    assert query.json()["hits"][0]["revision"] == 4
    assert query.json()["trace"]["scope_filter"]["$and"][2]["save_scope"]["$in"] == ["global", "save-a"]


@pytest.mark.asyncio
async def test_rag_never_leaks_memory_between_saves_or_without_save_scope(tmp_path):
    app = app_with_rag(tmp_path)
    documents = [
        rag_document("world-public", "worldbook", "洛阳是东汉都城。"),
        rag_document("memory-save-a", "memory", "玩家和貂蝉在洛阳立下私密约定。", save_id="save-a", revision=2),
        rag_document("memory-save-b", "memory", "玩家在建业完成另一段私密约定。", save_id="save-b", revision=3),
    ]
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
        await client.post("/v1/rag/index", json={"documents": documents})
        save_a = await client.post("/v1/rag/query", json={"query": "私密约定", "save_id": "save-a", "sources": ["memory"]})
        no_save = await client.post("/v1/rag/query", json={"query": "私密约定", "sources": ["memory"]})
    assert [hit["document_id"] for hit in save_a.json()["hits"]] == ["memory-save-a"]
    assert no_save.json()["hits"] == []


@pytest.mark.asyncio
async def test_rag_requires_committed_memory_metadata_and_delete_is_scoped(tmp_path):
    app = app_with_rag(tmp_path)
    invalid_memory = rag_document("draft", "memory", "未提交草稿不能进入索引")
    document = rag_document("memory-delete", "memory", "已经提交的秘密事件", save_id="save-a", revision=8)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
        invalid = await client.post("/v1/rag/index", json={"documents": [invalid_memory]})
        await client.post("/v1/rag/index", json={"documents": [document]})
        deleted = await client.request("DELETE", "/v1/rag/documents", json={"document_id": "memory-delete", "save_id": "save-a"})
        after_delete = await client.post("/v1/rag/query", json={"query": "秘密事件", "save_id": "save-a", "sources": ["memory"]})
    assert invalid.status_code == 400
    assert deleted.json()["deleted_chunks"] == 1
    assert after_delete.json()["hits"] == []


@pytest.mark.asyncio
async def test_rag_replace_collection_proves_rebuild_from_authoritative_documents(tmp_path):
    app = app_with_rag(tmp_path)
    old_document = rag_document("old-world", "worldbook", "旧设定：洛阳有两座宫殿。")
    updated_document = rag_document("new-world", "worldbook", "新设定：洛阳是东汉都城，朝廷由何进统领军队。")
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
        await client.post("/v1/rag/index", json={"documents": [old_document]})
        rebuilt = await client.post("/v1/rag/index", json={"documents": [updated_document], "replace_collection": True})
        query = await client.post("/v1/rag/query", json={"query": "何进统领军队", "sources": ["worldbook"]})
    assert rebuilt.json()["collection_revision"] == "1"
    assert [hit["document_id"] for hit in query.json()["hits"]] == ["new-world"]


@pytest.mark.asyncio
async def test_rag_hybrid_rerank_makes_exact_chinese_topic_explainable(tmp_path):
    app = app_with_rag(tmp_path)
    documents = [
        rag_document("yellow-turban-script", "worldbook", "184年黄巾起义爆发。核心冲突是何进率朝廷军队讨伐张角。"),
        rag_document("yellow-turban-roster", "worldbook", "名录中收录张角、何进、董卓、孙坚等势力武将。"),
    ]
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
        await client.post("/v1/rag/index", json={"documents": documents})
        response = await client.post("/v1/rag/query", json={"query": "黄巾起义核心冲突", "sources": ["worldbook"]})
    payload = response.json()
    assert payload["hits"][0]["document_id"] == "yellow-turban-script"
    assert payload["hits"][0]["keyword_score"] > payload["hits"][1]["keyword_score"]
    assert payload["trace"]["ranking"]["vector"] == 0.45
    assert payload["trace"]["ranking"]["keyword"] == 0.55


@pytest.mark.asyncio
async def test_rag_merges_scoped_lexical_candidates_when_vector_shortlist_misses_an_entity(tmp_path):
    app = app_with_rag(tmp_path)
    documents = [
        rag_document("officer-cao-cao", "san14", "武将：曹操\n个性：奸雄\n战法：虚实", visibility="public"),
        rag_document("officer-cao-pi", "san14", "武将：曹丕\n个性：魏武\n战法：连环", visibility="public"),
    ]
    documents[0]["title"] = "officer: 曹操"
    documents[1]["title"] = "officer: 曹丕"
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
        await client.post("/v1/rag/index", json={"documents": documents})
        response = await client.post("/v1/rag/query", json={"query": "曹操的个性和战法", "sources": ["san14"], "visibility": ["public"]})
    payload = response.json()
    assert payload["hits"][0]["document_id"] == "officer-cao-cao"
    assert payload["hits"][0]["keyword_score"] == 0.98
