from __future__ import annotations

import asyncio
import hashlib
from collections.abc import Awaitable, Callable, Sequence
from pathlib import Path
from typing import Protocol

import chromadb

from .errors import GatewayError
from .schemas import RagDocument, RagHit, RagQueryRequest


class Embedder(Protocol):
    async def embed(self, texts: Sequence[str]) -> list[list[float]]: ...


class HashEmbedder:
    """Deterministic local embedding used only for tests and offline development evidence."""

    dimensions = 64

    async def embed(self, texts: Sequence[str]) -> list[list[float]]:
        return [self._embed_one(text) for text in texts]

    def _embed_one(self, text: str) -> list[float]:
        vector = [0.0] * self.dimensions
        chars = list(text.lower().replace(" ", ""))
        for index, char in enumerate(chars):
            token = f"{char}{chars[index + 1] if index + 1 < len(chars) else ''}"
            digest = hashlib.sha256(token.encode("utf-8")).digest()
            vector[int.from_bytes(digest[:2], "big") % self.dimensions] += 1.0
        norm = sum(value * value for value in vector) ** 0.5 or 1.0
        return [value / norm for value in vector]


class RemoteEmbedder:
    def __init__(self, request: Callable[[list[str]], Awaitable[list[list[float]]]]):
        self._request = request

    async def embed(self, texts: Sequence[str]) -> list[list[float]]:
        vectors: list[list[float]] = []
        for start in range(0, len(texts), 32):
            vectors.extend(await self._request(list(texts[start:start + 32])))
        if len(vectors) != len(texts) or not vectors:
            raise GatewayError("invalid_response", "Embedding provider returned an invalid vector count.", 502)
        dimensions = len(vectors[0])
        if not dimensions or any(len(vector) != dimensions for vector in vectors):
            raise GatewayError("invalid_response", "Embedding provider returned inconsistent dimensions.", 502)
        return vectors


def split_document(document: RagDocument, chunk_size: int = 800, overlap: int = 120) -> list[tuple[str, int]]:
    """Stable, overlap-aware chunks. Source document IDs remain traceable after splitting."""
    text = document.content.strip()
    if len(text) <= chunk_size:
        return [(text, 0)]
    chunks: list[tuple[str, int]] = []
    start = 0
    index = 0
    while start < len(text):
        end = min(len(text), start + chunk_size)
        if end < len(text):
            boundary = max(text.rfind("\n", start + chunk_size // 2, end), text.rfind("。", start + chunk_size // 2, end))
            if boundary > start:
                end = boundary + 1
        chunks.append((text[start:end].strip(), index))
        if end >= len(text):
            break
        start = max(end - overlap, start + 1)
        index += 1
    return [(content, chunk_index) for content, chunk_index in chunks if content]


def keyword_score(query: str, content: str) -> float:
    """Character and bigram coverage keeps exact Chinese terms explainable after vector retrieval."""
    normalized_query = "".join(query.lower().split())
    normalized_content = "".join(content.lower().split())
    if not normalized_query:
        return 0.0
    tokens = set(normalized_query)
    tokens.update(normalized_query[index:index + 2] for index in range(len(normalized_query) - 1))
    tokens.discard("")
    return round(sum(token in normalized_content for token in tokens) / len(tokens), 6) if tokens else 0.0


def title_entity_score(query: str, title: object) -> float:
    """Reward a stable entity title without weakening the metadata scope filter."""
    if not isinstance(title, str):
        return 0.0
    entity = title.split(":", 1)[-1].strip()
    return 0.98 if len(entity) >= 2 and entity in query else 0.0


class DocumentRagStore:
    """Persistent Chroma index. It owns only derived chunks and can be safely rebuilt."""

    def __init__(self, persist_directory: Path, embedder: Embedder, collection_name: str = "edict_documents"):
        persist_directory.mkdir(parents=True, exist_ok=True)
        self._client = chromadb.PersistentClient(path=str(persist_directory))
        self._collection_name = collection_name
        self._embedder = embedder
        self._collection = self._client.get_or_create_collection(name=collection_name, embedding_function=None)

    async def index(self, documents: Sequence[RagDocument], replace_collection: bool = False) -> tuple[int, str]:
        if replace_collection:
            await self.reset()
        flattened = [(document, content, chunk_index) for document in documents for content, chunk_index in split_document(document)]
        if not flattened:
            return 0, self.collection_revision
        vectors = await self._embedder.embed([content for _, content, _ in flattened])
        if len(vectors) != len(flattened):
            raise GatewayError("invalid_response", "Embedding count does not match generated chunks.", 502)
        ids = [self._chunk_id(document, chunk_index) for document, _, chunk_index in flattened]
        await asyncio.to_thread(
            self._collection.upsert,
            ids=ids,
            documents=[content for _, content, _ in flattened],
            embeddings=vectors,
            metadatas=[self._metadata(document, chunk_index) for document, _, chunk_index in flattened],
        )
        return len(flattened), self.collection_revision

    async def query(self, request: RagQueryRequest) -> tuple[list[RagHit], dict[str, object]]:
        vector = (await self._embedder.embed([request.query]))[0]
        where = self._scope_filter(request)
        result = await asyncio.to_thread(
            self._collection.query,
            query_embeddings=[vector],
            n_results=min(request.top_k * 4, 80),
            where=where,
            include=["documents", "metadatas", "distances"],
        )
        # Chroma's vector shortlist can miss an exact Chinese entity when an
        # offline/demo embedder is in use. Static corpora are intentionally
        # bounded, so merge lexically relevant scoped candidates before the
        # final hybrid ranking. The same metadata scope applies to both paths.
        lexical = await asyncio.to_thread(
            self._collection.get,
            where=where,
            include=["documents", "metadatas"],
        )
        documents = result.get("documents", [[]])[0] or []
        metadatas = result.get("metadatas", [[]])[0] or []
        distances = result.get("distances", [[]])[0] or []
        ids = result.get("ids", [[]])[0] or []
        candidates: dict[str, tuple[str, dict[object, object], float]] = {}
        for chunk_id, content, metadata, distance in zip(ids, documents, metadatas, distances, strict=True):
            if not isinstance(content, str) or not isinstance(metadata, dict) or not isinstance(distance, (int, float)):
                continue
            candidates[str(chunk_id)] = (content, metadata, max(0.0, float(distance)))
        lexical_documents = lexical.get("documents", []) or []
        lexical_metadatas = lexical.get("metadatas", []) or []
        lexical_ids = lexical.get("ids", []) or []
        for chunk_id, content, metadata in zip(lexical_ids, lexical_documents, lexical_metadatas, strict=True):
            if not isinstance(content, str) or not isinstance(metadata, dict):
                continue
            if keyword_score(request.query, content) > 0:
                candidates.setdefault(str(chunk_id), (content, metadata, 1_000_000.0))
        hits: list[RagHit] = []
        for chunk_id, (content, metadata, safe_distance) in candidates.items():
            vector_score = 1 / (1 + safe_distance)
            lexical_score = max(keyword_score(request.query, content), title_entity_score(request.query, metadata.get("title")))
            hits.append(RagHit(
                chunk_id=chunk_id,
                document_id=str(metadata["document_id"]),
                source=str(metadata["source"]),
                title=str(metadata["title"]) if metadata.get("title") else None,
                content=content,
                revision=int(metadata["revision"]) if isinstance(metadata.get("revision"), int) and metadata["revision"] >= 0 else None,
                distance=safe_distance,
                vector_score=round(vector_score, 6),
                keyword_score=lexical_score,
                score=round(vector_score * 0.45 + lexical_score * 0.55, 6),
                chunk_index=int(metadata["chunk_index"]),
            ))
        hits.sort(key=lambda hit: (-hit.score, hit.distance, hit.document_id, hit.chunk_index))
        hits = hits[:request.top_k]
        return hits, {
            "collection": self._collection_name,
            "collection_revision": self.collection_revision,
            "scope_filter": where,
            "query_length": len(request.query),
            "returned": len(hits),
            "ranking": {"vector": 0.45, "keyword": 0.55, "vector_candidate_limit": min(request.top_k * 4, 80), "lexical_candidates": len(candidates)},
        }

    async def delete_document(self, document_id: str, save_id: str | None) -> int:
        where: dict[str, object] = {"document_id": document_id}
        if save_id:
            where = {"$and": [{"document_id": document_id}, {"save_scope": save_id}]}
        existing = await asyncio.to_thread(self._collection.get, where=where, include=[])
        ids = existing.get("ids", [])
        if ids:
            await asyncio.to_thread(self._collection.delete, ids=ids)
        return len(ids)

    async def reset(self) -> None:
        await asyncio.to_thread(self._client.delete_collection, self._collection_name)
        self._collection = self._client.get_or_create_collection(name=self._collection_name, embedding_function=None)

    @property
    def collection_revision(self) -> str:
        return str(self._collection.count())

    @staticmethod
    def _chunk_id(document: RagDocument, chunk_index: int) -> str:
        version = hashlib.sha256(document.content_version.encode("utf-8")).hexdigest()[:12]
        return f"{document.source}:{document.save_id or 'global'}:{document.document_id}:{version}:{chunk_index}"

    @staticmethod
    def _metadata(document: RagDocument, chunk_index: int) -> dict[str, object]:
        return {
            "document_id": document.document_id,
            "source": document.source,
            "title": document.title or "",
            "visibility": document.visibility,
            "save_scope": document.save_id or "global",
            "revision": document.revision if document.revision is not None else -1,
            "content_version": document.content_version,
            "chunk_index": chunk_index,
        }

    @staticmethod
    def _scope_filter(request: RagQueryRequest) -> dict[str, object]:
        clauses: list[dict[str, object]] = [
            {"source": {"$in": request.sources}},
            {"visibility": {"$in": request.visibility}},
            {"save_scope": {"$in": ["global", request.save_id] if request.save_id else ["global"]}},
        ]
        return {"$and": clauses}
