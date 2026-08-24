export type EmbeddingResult = {
  model: string;
  dimensions: number;
  vectors: number[][];
  usageTokens?: number;
};

type SiliconFlowEmbeddingResponse = {
  model?: string;
  data?: Array<{ index: number; embedding: number[] }>;
  usage?: { total_tokens?: number };
};

export type EmbeddingServiceConfig = {
  apiKey: string;
  baseUrl: string;
  model: string;
  timeoutMs?: number;
};

export async function requestEmbeddings(
  input: string[],
  config: EmbeddingServiceConfig,
  fetcher: typeof fetch = fetch,
): Promise<EmbeddingResult> {
  const texts = input.map((item) => item.trim()).filter(Boolean);
  if (!texts.length) throw new Error('Embedding 输入不能为空。');
  if (texts.length > 32) throw new Error('单次最多生成 32 条向量。');
  if (texts.some((item) => item.length > 8_000)) throw new Error('单条文本超过 8000 字符限制。');
  if (!config.apiKey) throw new Error('服务端未配置 SILICONFLOW_API_KEY。');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.timeoutMs ?? 30_000);
  try {
    const response = await fetcher(`${config.baseUrl.replace(/\/$/, '')}/embeddings`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ model: config.model, input: texts }),
      signal: controller.signal,
    });
    const payload = await response.json() as SiliconFlowEmbeddingResponse & { message?: string; error?: { message?: string } };
    if (!response.ok) throw new Error(payload.error?.message ?? payload.message ?? `Embedding 请求失败 (${response.status})`);

    const vectors = [...(payload.data ?? [])]
      .sort((a, b) => a.index - b.index)
      .map((item) => item.embedding);
    if (vectors.length !== texts.length || vectors.some((vector) => !Array.isArray(vector) || vector.length === 0)) {
      throw new Error('Embedding 服务返回的数据数量或维度无效。');
    }
    const dimensions = vectors[0].length;
    if (vectors.some((vector) => vector.length !== dimensions)) throw new Error('Embedding 服务返回了不一致的向量维度。');

    return {
      model: payload.model ?? config.model,
      dimensions,
      vectors,
      usageTokens: payload.usage?.total_tokens,
    };
  } finally {
    clearTimeout(timer);
  }
}
