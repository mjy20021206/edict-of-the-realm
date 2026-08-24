import type { ApiConfig, GenerateRequest, GenerateResult, ModelGateway } from './types';

export type AgentGatewayHealth = { configured: boolean; model?: string };
export type AgentVisionGatewayHealth = {
  configured: boolean;
  supportsImages: boolean;
  protocol?: 'openai-chat-completions-image-url';
  status: 'not-configured' | 'capability-not-declared' | 'protocol-not-declared' | 'ready';
  reason: string;
  provider?: string;
  model?: string;
};

export type AgentGatewayErrorCode = 'not_configured' | 'invalid_request' | 'unauthorized' | 'rate_limited' | 'upstream' | 'timeout' | 'invalid_response';

export class AgentGatewayError extends Error {
  readonly code: AgentGatewayErrorCode | 'unknown';
  readonly retryable: boolean;

  constructor(code: AgentGatewayErrorCode | 'unknown', message: string, retryable = false) {
    super(message);
    this.name = 'AgentGatewayError';
    this.code = code;
    this.retryable = retryable;
  }
}

const DEFAULT_AGENT_API = 'http://127.0.0.1:8787';

function gatewayBaseUrl(): string {
  const configured = (import.meta.env.VITE_AGENT_GATEWAY_URL as string | undefined)?.trim();
  // In Vite development, use the same-origin proxy so browser security policy
  // cannot block the local API on a different port.
  return (configured || (import.meta.env.DEV ? '' : DEFAULT_AGENT_API)).replace(/\/$/u, '');
}

function attemptId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `agent-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export class ServerAgentModelGateway implements ModelGateway {
  private readonly fetchImpl: typeof fetch;
  private readonly baseUrl: string;

  constructor(fetchImpl: typeof fetch = fetch, baseUrl = gatewayBaseUrl()) {
    this.fetchImpl = fetchImpl;
    this.baseUrl = baseUrl.replace(/\/$/u, '');
  }

  static async health(fetchImpl: typeof fetch = fetch, baseUrl = gatewayBaseUrl()): Promise<AgentGatewayHealth> {
    const response = await fetchImpl(`${baseUrl.replace(/\/$/u, '')}/api/agent/health`, { method: 'GET' });
    if (!response.ok) throw new Error(`Agent 网关健康检查失败（${response.status}）`);
    return await response.json() as AgentGatewayHealth;
  }

  static async visionHealth(fetchImpl: typeof fetch = fetch, baseUrl = gatewayBaseUrl()): Promise<AgentVisionGatewayHealth> {
    const response = await fetchImpl(`${baseUrl.replace(/\/$/u, '')}/api/agent/vision/health`, { method: 'GET' });
    if (!response.ok) throw new Error(`视觉能力检查失败（${response.status}）`);
    return await response.json() as AgentVisionGatewayHealth;
  }

  async generate(request: GenerateRequest): Promise<GenerateResult> {
    const response = await this.fetchImpl(`${this.baseUrl}/api/agent/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        attemptId: attemptId(),
        commandId: 'agent.advisor.generate',
        profileVersion: 'agent-contract-2026.08.17',
        messages: request.messages,
        temperature: request.temperature,
        maxOutputTokens: request.maxOutputTokens,
        responseFormat: request.responseFormat,
      }),
      signal: request.signal,
    });
    let payload: { content?: string; model?: string; usage?: GenerateResult['usage']; error?: string; code?: AgentGatewayErrorCode; retryable?: boolean };
    try {
      payload = await response.json() as typeof payload;
    } catch {
      throw new AgentGatewayError('invalid_response', 'Agent 网关返回了无法解析的 JSON。');
    }
    if (!response.ok || typeof payload.content !== 'string') {
      const code = payload.code ?? (response.status === 503 ? 'not_configured' : response.status === 401 ? 'unauthorized' : response.status === 429 ? 'rate_limited' : response.status === 504 ? 'timeout' : 'upstream');
      throw new AgentGatewayError(code, payload.error ?? `Agent 网关请求失败（${response.status}）`, payload.retryable ?? (code === 'rate_limited' || code === 'timeout' || code === 'upstream'));
    }
    request.onContentDelta?.(payload.content);
    return { content: payload.content, provider: 'custom', model: payload.model ?? request.config.model, usage: payload.usage };
  }
}

/** A keyless config used only to satisfy the shared ModelGateway port. */
export const SERVER_AGENT_CONFIG: ApiConfig = {
  id: 'server-agent', name: 'Node Agent Gateway', provider: 'custom', baseUrl: DEFAULT_AGENT_API, apiKey: '', model: 'server-agent', stream: false,
};
