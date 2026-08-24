export type EmbeddingHealth = {
  configured: boolean;
  provider: string;
  model: string;
};

export type RemoteEmbeddingResult = {
  model: string;
  dimensions: number;
  vectors: number[][];
  usageTokens?: number;
};

export type RemoteQueryEmbeddingStatus = 'skipped' | 'remote' | 'degraded';

export type RemoteQueryEmbeddingInput = {
  query: string;
  vectorSearchEnabled: boolean;
  embeddingModels: string[];
  signal?: AbortSignal;
};

export async function getEmbeddingHealth(signal?: AbortSignal): Promise<EmbeddingHealth> {
  const response = await fetch('/api/embeddings/health', { signal, cache: 'no-store' });
  if (!response.ok) throw new Error(`Embedding 健康检查失败 (${response.status})`);
  return response.json() as Promise<EmbeddingHealth>;
}

export async function embedRemote(input: string[], signal?: AbortSignal): Promise<RemoteEmbeddingResult> {
  const response = await fetch('/api/embeddings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ input }),
    signal,
  });
  const payload = await response.json() as RemoteEmbeddingResult & { error?: string };
  if (!response.ok) throw new Error(payload.error ?? `Embedding 请求失败 (${response.status})`);
  return payload;
}

/**
 * Query vectors are needed only when this save already contains remote-model
 * memory vectors. Local records keep using deterministic local features.
 */
export async function resolveRemoteQueryEmbedding(
  input: RemoteQueryEmbeddingInput,
  embed: typeof embedRemote = embedRemote,
): Promise<{ vector?: number[]; status: RemoteQueryEmbeddingStatus }> {
  const remoteModels = new Set(input.embeddingModels.filter((model) => model !== 'local-feature-v1'));
  const needsRemoteVector = input.vectorSearchEnabled
    && input.query.trim().length > 0
    && remoteModels.size === 1;
  if (!needsRemoteVector) return { status: 'skipped' };
  try {
    const result = await embed([input.query.trim()], input.signal);
    return result.vectors[0]?.length ? { vector: result.vectors[0], status: 'remote' } : { status: 'degraded' };
  } catch (error) {
    if (input.signal?.aborted || (error instanceof Error && error.name === 'AbortError')) throw error;
    return { status: 'degraded' };
  }
}
