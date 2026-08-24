import { AgentModelServiceError, type AgentModelRequest, type AgentModelResult } from './agentModelService.ts';
import type { EmbeddingResult } from './embeddingService.ts';

type Fetcher = typeof fetch;

type GatewayErrorPayload = { code?: string; message?: string; retryable?: boolean };
type GatewayUsage = { prompt_tokens?: number; completion_tokens?: number; total_tokens?: number };

export type PythonRagHit = {
  chunk_id: string;
  document_id: string;
  source: 'san14';
  title?: string | null;
  content: string;
  score: number;
  distance: number;
  vector_score: number;
  keyword_score: number;
};

export type PythonRagQueryResult = {
  requestId: string;
  hits: PythonRagHit[];
  collectionRevision: string;
};

export type CommittedMemoryRagDocument = {
  memoryId: string;
  saveId: string;
  revision: number;
  factId: string;
  summary: string;
  sourceText: string;
  createdAt: number;
};

function normalizeError(status: number, payload: GatewayErrorPayload): AgentModelServiceError {
  const code = payload.code === 'not_configured' || payload.code === 'invalid_request' || payload.code === 'unauthorized'
    || payload.code === 'rate_limited' || payload.code === 'timeout' || payload.code === 'invalid_response'
    ? payload.code
    : 'upstream';
  return new AgentModelServiceError(code, payload.message || `Python AI Gateway 请求失败（${status}）。`, Boolean(payload.retryable));
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try {
    const payload = await response.json();
    if (!payload || typeof payload !== 'object') throw new Error('not an object');
    return payload as Record<string, unknown>;
  } catch {
    throw new AgentModelServiceError('invalid_response', 'Python AI Gateway 返回了无法解析的 JSON。');
  }
}

function endpoint(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/$/u, '')}${path}`;
}

export type PythonGatewayHealth = {
  configured: boolean;
  model?: string;
  embeddingConfigured: boolean;
};

/**
 * Compatibility adapter: Node remains the browser's same-origin boundary while
 * Python owns forwarded provider calls. Chroma RAG remains an explicit service
 * endpoint until the agent retriever is separately migrated to consume it.
 */
export async function readPythonGatewayHealth(baseUrl: string, fetcher: Fetcher = fetch): Promise<PythonGatewayHealth> {
  const response = await fetcher(endpoint(baseUrl, '/health'));
  const payload = await readJson(response);
  if (!response.ok) throw normalizeError(response.status, payload);
  const agent = payload.agent;
  const embedding = payload.embedding;
  const agentRecord = agent && typeof agent === 'object' ? agent as Record<string, unknown> : {};
  const embeddingRecord = embedding && typeof embedding === 'object' ? embedding as Record<string, unknown> : {};
  return {
    configured: agentRecord.configured === true,
    model: typeof agentRecord.model === 'string' ? agentRecord.model : undefined,
    embeddingConfigured: embeddingRecord.configured === true,
  };
}

export async function proxyAgentGeneration(
  input: AgentModelRequest,
  baseUrl: string,
  fetcher: Fetcher = fetch,
): Promise<AgentModelResult> {
  const response = await fetcher(endpoint(baseUrl, '/v1/agent/generate'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      attempt_id: input.attemptId,
      command_id: input.commandId,
      profile_version: input.profileVersion,
      messages: input.messages,
      temperature: input.temperature,
      max_output_tokens: input.maxOutputTokens,
      response_format: input.responseFormat ?? 'text',
    }),
  });
  const payload = await readJson(response);
  if (!response.ok) throw normalizeError(response.status, payload);
  if (typeof payload.content !== 'string' || !payload.content.trim() || typeof payload.model !== 'string') {
    throw new AgentModelServiceError('invalid_response', 'Python AI Gateway 返回缺少模型正文。');
  }
  const usage = payload.usage && typeof payload.usage === 'object' ? payload.usage as GatewayUsage : undefined;
  return {
    attemptId: typeof payload.attempt_id === 'string' ? payload.attempt_id : input.attemptId,
    model: payload.model,
    content: payload.content,
    usage: usage ? {
      promptTokens: typeof usage.prompt_tokens === 'number' ? usage.prompt_tokens : undefined,
      completionTokens: typeof usage.completion_tokens === 'number' ? usage.completion_tokens : undefined,
      totalTokens: typeof usage.total_tokens === 'number' ? usage.total_tokens : undefined,
    } : undefined,
    finishReason: typeof payload.finish_reason === 'string' ? payload.finish_reason : undefined,
    trace: {
      commandId: input.commandId,
      profileVersion: input.profileVersion,
      latencyMs: typeof payload.latency_ms === 'number' ? payload.latency_ms : 0,
    },
  };
}

export async function proxyEmbeddings(input: string[], baseUrl: string, fetcher: Fetcher = fetch): Promise<EmbeddingResult> {
  const response = await fetcher(endpoint(baseUrl, '/v1/embeddings'), {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ input }),
  });
  const payload = await readJson(response);
  if (!response.ok) throw normalizeError(response.status, payload);
  const vectors = payload.vectors;
  if (typeof payload.model !== 'string' || typeof payload.dimensions !== 'number' || !Array.isArray(vectors)
    || vectors.some((vector) => !Array.isArray(vector) || vector.some((item) => typeof item !== 'number'))) {
    throw new AgentModelServiceError('invalid_response', 'Python AI Gateway 返回的向量格式无效。');
  }
  return {
    model: payload.model,
    dimensions: payload.dimensions,
    vectors: vectors as number[][],
    usageTokens: typeof payload.usage_tokens === 'number' ? payload.usage_tokens : undefined,
  };
}

/**
 * The browser never talks to Chroma directly. This adapter limits the exposed
 * surface to public, static SAN14 documents; player saves and worldbook edits
 * intentionally remain on their existing consistency-safe local paths.
 */
export async function proxySan14RagQuery(query: string, baseUrl: string, fetcher: Fetcher = fetch): Promise<PythonRagQueryResult> {
  const response = await fetcher(endpoint(baseUrl, '/v1/rag/query'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, sources: ['san14'], visibility: ['public'], top_k: 4 }),
  });
  const payload = await readJson(response);
  if (!response.ok) throw normalizeError(response.status, payload);
  const hits = payload.hits;
  const trace = payload.trace;
  if (typeof payload.request_id !== 'string' || !Array.isArray(hits) || !trace || typeof trace !== 'object') {
    throw new AgentModelServiceError('invalid_response', 'Python AI Gateway 返回的 RAG 结果不符合契约。');
  }
  const parsedHits = hits.map((hit): PythonRagHit => {
    if (!hit || typeof hit !== 'object') throw new AgentModelServiceError('invalid_response', 'Python AI Gateway 返回了非法 RAG 命中。');
    const record = hit as Record<string, unknown>;
    if (record.source !== 'san14' || typeof record.chunk_id !== 'string' || typeof record.document_id !== 'string'
      || typeof record.content !== 'string' || typeof record.score !== 'number' || typeof record.distance !== 'number'
      || typeof record.vector_score !== 'number' || typeof record.keyword_score !== 'number') {
      throw new AgentModelServiceError('invalid_response', 'Python AI Gateway 返回的 RAG 命中字段无效。');
    }
    return {
      chunk_id: record.chunk_id,
      document_id: record.document_id,
      source: 'san14',
      title: typeof record.title === 'string' ? record.title : null,
      content: record.content,
      score: record.score,
      distance: record.distance,
      vector_score: record.vector_score,
      keyword_score: record.keyword_score,
    };
  });
  const traceRecord = trace as Record<string, unknown>;
  return {
    requestId: payload.request_id,
    hits: parsedHits,
    collectionRevision: typeof traceRecord.collection_revision === 'string' ? traceRecord.collection_revision : 'unknown',
  };
}

/**
 * This is intentionally not a generic RAG indexing proxy. Only a committed
 * memory outbox job can become a derived Chroma document.
 */
export async function proxyCommittedMemoryRagIndex(
  document: CommittedMemoryRagDocument,
  baseUrl: string,
  fetcher: Fetcher = fetch,
): Promise<void> {
  const content = `记忆摘要：${document.summary}\n\n原始已提交叙事：${document.sourceText}`.slice(0, 100_000);
  const response = await fetcher(endpoint(baseUrl, '/v1/rag/index'), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      documents: [{
        document_id: document.memoryId,
        source: 'memory',
        content,
        content_version: `commit:${document.revision}:${document.factId}`.slice(0, 128),
        visibility: 'player',
        save_id: document.saveId,
        revision: document.revision,
        title: `记忆 · 回合 ${document.revision}`,
      }],
    }),
  });
  const payload = await readJson(response);
  if (!response.ok) throw normalizeError(response.status, payload);
  if (typeof payload.indexed_chunks !== 'number' || payload.indexed_chunks < 1) {
    throw new AgentModelServiceError('invalid_response', 'Python AI Gateway 未确认记忆索引写入。');
  }
}

export async function proxyCommittedMemoryRagDelete(
  documentId: string,
  saveId: string,
  baseUrl: string,
  fetcher: Fetcher = fetch,
): Promise<void> {
  const response = await fetcher(endpoint(baseUrl, '/v1/rag/documents'), {
    method: 'DELETE',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ document_id: documentId, save_id: saveId }),
  });
  const payload = await readJson(response);
  if (!response.ok) throw normalizeError(response.status, payload);
  if (typeof payload.deleted_chunks !== 'number' || payload.deleted_chunks < 0) {
    throw new AgentModelServiceError('invalid_response', 'Python AI Gateway 未确认记忆索引删除。');
  }
}
