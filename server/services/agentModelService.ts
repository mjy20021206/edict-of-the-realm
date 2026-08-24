export type AgentModelMessage = {
  role: 'system' | 'user' | 'assistant';
  content: string;
};

export type AgentModelServiceConfig = {
  apiKey: string;
  baseUrl: string;
  model: string;
  timeoutMs?: number;
};

export type AgentModelRequest = {
  attemptId: string;
  commandId?: string;
  profileVersion?: string;
  messages: AgentModelMessage[];
  temperature?: number;
  maxOutputTokens?: number;
  responseFormat?: 'json_object' | 'text';
};

export type AgentModelResult = {
  attemptId: string;
  model: string;
  content: string;
  usage?: { promptTokens?: number; completionTokens?: number; totalTokens?: number };
  finishReason?: string;
  trace: {
    commandId?: string;
    profileVersion?: string;
    latencyMs: number;
  };
};

export class AgentModelServiceError extends Error {
  readonly code: 'not_configured' | 'invalid_request' | 'unauthorized' | 'rate_limited' | 'upstream' | 'timeout' | 'invalid_response';
  readonly retryable: boolean;

  constructor(code: AgentModelServiceError['code'], message: string, retryable = false) {
    super(message);
    this.name = 'AgentModelServiceError';
    this.code = code;
    this.retryable = retryable;
  }
}

type Fetcher = typeof fetch;

function validateRequest(input: AgentModelRequest): void {
  if (!input.attemptId.trim()) throw new AgentModelServiceError('invalid_request', '缺少 attemptId。');
  if (!Array.isArray(input.messages) || input.messages.length === 0) throw new AgentModelServiceError('invalid_request', 'Agent 消息不能为空。');
  if (input.messages.some((message) => !['system', 'user', 'assistant'].includes(message.role) || !message.content.trim() || message.content.length > 120_000)) {
    throw new AgentModelServiceError('invalid_request', 'Agent 消息为空或超过单条长度限制。');
  }
  if (input.messages.reduce((total, message) => total + message.content.length, 0) > 240_000) {
    throw new AgentModelServiceError('invalid_request', 'Agent 上下文超过请求大小限制。');
  }
}

function parseUsage(payload: Record<string, unknown>): AgentModelResult['usage'] {
  const usage = payload.usage;
  if (!usage || typeof usage !== 'object') return undefined;
  const record = usage as Record<string, unknown>;
  const numberOrUndefined = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.floor(value)) : undefined;
  return {
    promptTokens: numberOrUndefined(record.prompt_tokens),
    completionTokens: numberOrUndefined(record.completion_tokens),
    totalTokens: numberOrUndefined(record.total_tokens),
  };
}

export async function requestAgentModel(
  input: AgentModelRequest,
  config: AgentModelServiceConfig,
  fetcher: Fetcher = fetch,
): Promise<AgentModelResult> {
  validateRequest(input);
  if (!config.apiKey.trim() || !config.baseUrl.trim() || !config.model.trim()) {
    throw new AgentModelServiceError('not_configured', '服务端未配置 Agent 模型。');
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), config.timeoutMs ?? 60_000);
  const startedAt = Date.now();
  try {
    const body: Record<string, unknown> = {
      model: config.model,
      messages: input.messages,
      temperature: input.temperature,
      max_tokens: input.maxOutputTokens,
      stream: false,
    };
    if (input.responseFormat === 'json_object') body.response_format = { type: 'json_object' };
    const response = await fetcher(`${config.baseUrl.replace(/\/$/u, '')}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    let payload: Record<string, unknown>;
    try {
      payload = await response.json() as Record<string, unknown>;
    } catch {
      throw new AgentModelServiceError(response.ok ? 'invalid_response' : 'upstream', 'Agent 上游返回了无法解析的 JSON。', !response.ok && response.status >= 500);
    }
    if (!response.ok) {
      const message = typeof payload.message === 'string' ? payload.message : typeof payload.error === 'object' && payload.error && typeof (payload.error as Record<string, unknown>).message === 'string' ? (payload.error as Record<string, unknown>).message as string : `Agent 上游请求失败（${response.status}）`;
      if (response.status === 401 || response.status === 403) throw new AgentModelServiceError('unauthorized', message);
      if (response.status === 429) throw new AgentModelServiceError('rate_limited', message, true);
      throw new AgentModelServiceError('upstream', message, response.status >= 500);
    }
    const choices = payload.choices;
    const first = Array.isArray(choices) ? choices[0] : undefined;
    const message = first && typeof first === 'object' && first !== null ? (first as Record<string, unknown>).message : undefined;
    const content = message && typeof message === 'object' && message !== null ? (message as Record<string, unknown>).content : undefined;
    if (typeof content !== 'string' || !content.trim()) throw new AgentModelServiceError('invalid_response', 'Agent 上游返回缺少正文。');
    const finishReason = first && typeof first === 'object' && first !== null && typeof (first as Record<string, unknown>).finish_reason === 'string' ? (first as Record<string, unknown>).finish_reason as string : undefined;
    return {
      attemptId: input.attemptId,
      model: typeof payload.model === 'string' ? payload.model : config.model,
      content,
      usage: parseUsage(payload),
      finishReason,
      trace: { commandId: input.commandId, profileVersion: input.profileVersion, latencyMs: Date.now() - startedAt },
    };
  } catch (error) {
    if (error instanceof AgentModelServiceError) throw error;
    if (error instanceof Error && error.name === 'AbortError') throw new AgentModelServiceError('timeout', 'Agent 上游请求超时。', true);
    throw new AgentModelServiceError('upstream', error instanceof Error ? error.message : 'Agent 上游连接失败。', true);
  } finally {
    clearTimeout(timeoutId);
  }
}
