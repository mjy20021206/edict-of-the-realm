/** Public SAN14-only RAG port. It deliberately has no GameState or Save API. */
export type KnowledgeRagHit = {
  chunkId: string;
  documentId: string;
  title?: string;
  content: string;
  score: number;
  vectorScore: number;
  keywordScore: number;
};

export type KnowledgeRagResult = {
  hits: KnowledgeRagHit[];
  collectionRevision: string;
};

export interface KnowledgeRagPort {
  querySan14(query: string, signal?: AbortSignal): Promise<KnowledgeRagResult>;
}

type RagPayload = {
  hits?: Array<{ chunk_id?: unknown; document_id?: unknown; title?: unknown; content?: unknown; score?: unknown; vector_score?: unknown; keyword_score?: unknown }>;
  collectionRevision?: unknown;
  collection_revision?: unknown;
  error?: unknown;
};

export const browserKnowledgeRag: KnowledgeRagPort = {
  async querySan14(query, signal) {
    const response = await fetch('/api/rag/query', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query }), signal,
    });
    const payload = await response.json() as RagPayload;
    if (!response.ok) throw new Error(typeof payload.error === 'string' ? payload.error : `RAG 请求失败 (${response.status})`);
    if (!Array.isArray(payload.hits)) throw new Error('RAG 返回缺少 hits。');
    return {
      collectionRevision: typeof payload.collectionRevision === 'string' ? payload.collectionRevision : typeof payload.collection_revision === 'string' ? payload.collection_revision : 'unknown',
      hits: payload.hits.map((hit) => {
        if (typeof hit.chunk_id !== 'string' || typeof hit.document_id !== 'string' || typeof hit.content !== 'string'
          || typeof hit.score !== 'number' || typeof hit.vector_score !== 'number' || typeof hit.keyword_score !== 'number') {
          throw new Error('RAG 返回了非法命中。');
        }
        return { chunkId: hit.chunk_id, documentId: hit.document_id, title: typeof hit.title === 'string' ? hit.title : undefined, content: hit.content, score: hit.score, vectorScore: hit.vector_score, keywordScore: hit.keyword_score };
      }),
    };
  },
};
