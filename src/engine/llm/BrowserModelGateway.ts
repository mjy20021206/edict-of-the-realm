// BrowserModelGateway.ts · 浏览器端模型网关实现
// 学 chronicles BrowserLlmClient：两路径分发 + SSE 流式 + AbortSignal + 超时重试
// 这是"传输层"：负责把 GenerateRequest 通过 fetch 发出去，把 SSE 流读回来。
// provider 差异由 providerAdapter 处理，这里只管 HTTP 传输 + 流解析。

import type {
  ApiConfig, GenerateRequest, GenerateResult, LlmTokenUsage, ModelGateway,
} from './types';
import { LlmEmptyContentError } from './types';
import { applyMessageFixes, buildBody, buildEndpoint, buildHeaders, buildModelsEndpoint, parseModelList } from './providerAdapter';

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export class BrowserModelGateway implements ModelGateway {
  private readonly fetchImpl: FetchLike;
  // fetchImpl 可注入：测试时可传 mock fetch，生产用全局 fetch
  constructor(fetchImpl: FetchLike = defaultFetch) {
    this.fetchImpl = fetchImpl;
  }

  async generate(request: GenerateRequest): Promise<GenerateResult> {
    validateConfig(request.config);
    const { config } = request;

    // 1. 修正消息链（provider 差异）
    const messages = applyMessageFixes(request.messages, config, request.responseFormat);
    const stream = config.stream !== false && Boolean(request.onContentDelta);

    // 2. 构建 HTTP 请求（端点/头/体）
    const endpoint = buildEndpoint(config);
    const headers = buildHeaders(config);
    const body = buildBody(config, messages, {
      temperature: request.temperature,
      maxOutputTokens: request.maxOutputTokens,
      responseFormat: request.responseFormat,
      stream,
    });

    // 3. 带超时+重试发请求
    return runWithRetry(request, async (signal) => {
      if (config.provider === 'anthropic') {
        return this.requestAnthropic(endpoint, headers, body, request, signal, stream);
      }
      return this.requestOpenAiCompatible(endpoint, headers, body, request, signal, stream);
    });
  }

  // 拉取模型列表（GET /models）--供设置页"自动获取模型"用
  // 复用 fetchWithTimeout（超时+abort）；不重试（列表失败直接报错给用户）
  async fetchModelList(config: ApiConfig, timeoutMs = 15000): Promise<string[]> {
    const endpoint = buildModelsEndpoint(config);
    const headers = buildHeaders(config);
    const res = await this.fetchWithTimeout(endpoint, { method: 'GET', headers }, timeoutMs);
    if (!res.ok) {
      const text = await readResponseText(res);
      throw new Error(formatApiError(res.status, parseJsonOrText(text)));
    }
    const text = await readResponseText(res);
    const payload = parseJsonOrText(text);
    return parseModelList(payload);
  }

  // OpenAI-compatible 路径（DeepSeek/GLM/MiMo/OpenAI/custom）
  private async requestOpenAiCompatible(
    endpoint: string, headers: Record<string, string>, body: Record<string, unknown>,
    request: GenerateRequest, signal: AbortSignal | undefined, stream: boolean,
  ): Promise<GenerateResult> {
    const response = await this.fetchWithTimeout(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    }, request.timeoutMs, signal);

    if (!response.ok) {
      const text = await readResponseText(response, signal);
      throw new Error(formatApiError(response.status, parseJsonOrText(text)));
    }

    if (stream && response.body) {
      const result = await readOpenAiStream(response, request.onContentDelta, signal);
      return {
        content: result.content,
        provider: request.config.provider,
        model: request.config.model,
        usage: result.usage,
        raw: result.raw,
      };
    }

    // 非流式：整段读 JSON
    const text = await readResponseText(response, signal);
    const payload = parseJsonOrText(text);
    const usage = parseOpenAiUsage(payload);
    const content = parseOpenAiContent(payload, usage);
    return {
      content,
      provider: request.config.provider,
      model: request.config.model,
      usage,
      raw: payload,
    };
  }

  // Anthropic 路径（Claude）——MVP 先非流式，Day6 补流式
  private async requestAnthropic(
    endpoint: string, headers: Record<string, string>, body: Record<string, unknown>,
    request: GenerateRequest, signal: AbortSignal | undefined, stream: boolean,
  ): Promise<GenerateResult> {
    const response = await this.fetchWithTimeout(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    }, request.timeoutMs, signal);

    if (!response.ok) {
      const text = await readResponseText(response, signal);
      throw new Error(formatApiError(response.status, parseJsonOrText(text)));
    }

    // 流式：解析 Anthropic SSE（content_block_delta / message_delta / message_stop）
    if (stream && response.body) {
      const result = await readAnthropicStream(response, request.onContentDelta, signal);
      return {
        content: result.content,
        provider: 'anthropic',
        model: request.config.model,
        usage: result.usage,
        raw: result.raw,
      };
    }

    // 非流式：整段读 JSON
    const text = await readResponseText(response, signal);
    const payload = parseJsonOrText(text);
    const usage = parseAnthropicUsage(payload);
    const content = parseAnthropicContent(payload, usage);
    // 非流式也回填一次 onContentDelta，让 UI 能渲染
    if (request.onContentDelta) request.onContentDelta(content);
    return {
      content,
      provider: 'anthropic',
      model: request.config.model,
      usage,
      raw: payload,
    };
  }

  // 带超时的 fetch：外部 signal + 内部超时 controller 合并
  private async fetchWithTimeout(
    url: string, init: RequestInit, timeoutMs?: number, externalSignal?: AbortSignal,
  ): Promise<Response> {
    throwIfAborted(externalSignal);

    // 无超时：直接用外部 signal
    if (!timeoutMs || timeoutMs <= 0) {
      return this.fetchImpl(url, externalSignal ? { ...init, signal: externalSignal } : init);
    }

    // 有超时：新建 controller，外部 abort 和超时都触发它
    const controller = new AbortController();
    let timedOut = false;
    const onExternalAbort = () => controller.abort(getSignalReason(externalSignal!));
    externalSignal?.addEventListener('abort', onExternalAbort, { once: true });
    const timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort(new Error(`API 请求超时（${Math.round(timeoutMs / 1000)}秒）`));
    }, timeoutMs);
    try {
      return await this.fetchImpl(url, { ...init, signal: controller.signal });
    } catch (e) {
      if (externalSignal?.aborted) throw getSignalReason(externalSignal);
      if (timedOut) throw getSignalReason(controller.signal);
      throw e;
    } finally {
      clearTimeout(timeoutId);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    }
  }
}

const defaultFetch: FetchLike = (input, init) => globalThis.fetch(input, init);

// ===== 重试（学 chronicles runWithRequestAbortScope，精简版） =====
// 可重试：网络错误 / 429 / 5xx / timeout。不可重试：用户取消 / 4xx
async function runWithRetry<T>(
  request: GenerateRequest,
  task: (signal: AbortSignal | undefined) => Promise<T>,
): Promise<T> {
  const retries = 2;
  const baseDelay = 800;
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    throwIfAborted(request.signal);
    try {
      return await task(request.signal);
    } catch (e) {
      lastError = e;
      if (request.signal?.aborted) throw e; // 用户取消，不重试
      if (!isRetryable(e) || attempt >= retries) throw e;
      const delay = baseDelay * Math.pow(2, attempt); // 指数退避：800ms -> 1600ms
      await sleep(delay, request.signal);
    }
  }
  throw lastError instanceof Error ? lastError : new Error('请求失败');
}

function isRetryable(e: unknown): boolean {
  if (e instanceof TypeError) return true; // fetch 网络错误
  if (e instanceof DOMException && e.name === 'NetworkError') return true;
  const msg = e instanceof Error ? e.message.toLowerCase() : '';
  return /\b(429|500|502|503|504)\b/.test(msg)
    || msg.includes('timeout')
    || msg.includes('fetch failed')
    || msg.includes('超时');
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(t);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

// ===== SSE 流式解析（学 chronicles readOpenAiCompatibleStream） =====
// SSE(Server-Sent Events) 格式：事件块用空行分隔，每块 data: 开头
// 流程：reader.read() 循环读 -> 解码 -> 按空行切块 -> 解析 data: 行 -> 提取 delta.content
async function readOpenAiStream(
  response: Response,
  onContentDelta?: (delta: string) => void,
  signal?: AbortSignal,
): Promise<{ content: string; usage?: LlmTokenUsage; raw: string[] }> {
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let content = '';
  let usage: LlmTokenUsage | undefined;
  const raw: string[] = [];
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      throwIfAborted(signal);
      buffer += decoder.decode(value, { stream: true });
      // SSE 事件块以空行(\r?\n\r?\n)分隔
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop() ?? ''; // 最后一段可能不完整，留到下次
      for (const block of blocks) {
        const dataLines = block.split(/\r?\n/).filter((l) => l.startsWith('data:'));
        const data = dataLines.map((l) => l.slice(5).trim()).join('\n');
        if (!data || data === '[DONE]') continue; // [DONE] 是流结束标记
        raw.push(data);
        const payload = parseJsonOrText(data);
        if (!isRecord(payload)) continue;
        const u = parseOpenAiUsage(payload);
        if (u) usage = u;
        const choices = payload.choices;
        if (!Array.isArray(choices) || choices.length === 0 || !isRecord(choices[0])) continue;
        const delta = choices[0].delta;
        const dc = isRecord(delta) && typeof delta.content === 'string' ? delta.content : undefined;
        if (dc) {
          content += dc;
          onContentDelta?.(dc); // 每来一段就回调，驱动 UI 流式渲染
        }
      }
    }
    // flush 尾部残留
    buffer += decoder.decode();
    const tail = buffer.trim();
    if (tail.startsWith('data:')) {
      const d = tail.slice(5).trim();
      if (d && d !== '[DONE]') raw.push(d);
    }
  } finally {
    try { reader.releaseLock(); } catch { /* ignore */ }
  }
  if (!content.trim()) throw new LlmEmptyContentError('流式返回缺少正文', usage);
  return { content, usage, raw };
}

// ===== Anthropic SSE 流式解析 =====
// Anthropic 事件流（与 OpenAI 不同）：
//   message_start            -> message.usage.input_tokens（prompt 用量）
//   content_block_delta      -> delta.type=text_delta 时取 delta.text（正文段）
//   message_delta            -> usage.output_tokens（completion 用量）
//   message_stop             -> 流结束
async function readAnthropicStream(
  response: Response,
  onContentDelta?: (delta: string) => void,
  signal?: AbortSignal,
): Promise<{ content: string; usage?: LlmTokenUsage; raw: string[] }> {
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let content = '';
  let usage: LlmTokenUsage | undefined;
  const raw: string[] = [];
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      throwIfAborted(signal);
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split(/\r?\n\r?\n/);
      buffer = blocks.pop() ?? '';
      for (const block of blocks) {
        const dataLines = block.split(/\r?\n/).filter((l) => l.startsWith('data:'));
        const data = dataLines.map((l) => l.slice(5).trim()).join('\n');
        if (!data) continue;
        raw.push(data);
        const payload = parseJsonOrText(data);
        if (!isRecord(payload)) continue;
        const type = typeof payload.type === 'string' ? payload.type : '';
        if (type === 'content_block_delta') {
          const delta = payload.delta;
          if (isRecord(delta) && delta.type === 'text_delta' && typeof delta.text === 'string') {
            content += delta.text;
            onContentDelta?.(delta.text);
          }
        } else if (type === 'message_start') {
          const msg = payload.message;
          if (isRecord(msg) && isRecord(msg.usage)) {
            usage = { ...usage, promptTokens: num(msg.usage.input_tokens) };
          }
        } else if (type === 'message_delta') {
          if (isRecord(payload.usage)) {
            usage = { ...usage, completionTokens: num(payload.usage.output_tokens) };
          }
        }
      }
    }
  } finally {
    try { reader.releaseLock(); } catch { /* ignore */ }
  }
  if (!content.trim()) throw new LlmEmptyContentError('Anthropic 流式返回缺少正文', usage);
  return { content, usage, raw };
}

// ===== 解析工具函数 =====
function validateConfig(config: ApiConfig): void {
  if (!config.baseUrl.trim()) throw new Error('API 配置缺少接口地址');
  if (!config.model.trim()) throw new Error('API 配置缺少模型名称');
  // custom 允许空 key（本地模型如 ollama 不需要 key）
  if (config.provider !== 'custom' && !config.apiKey.trim()) {
    throw new Error('API 配置缺少密钥');
  }
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw getSignalReason(signal);
}

function getSignalReason(signal: AbortSignal): unknown {
  return signal.reason ?? new DOMException('The operation was aborted', 'AbortError');
}

async function readResponseText(response: Response, signal?: AbortSignal): Promise<string> {
  if (!response.body) return response.text();
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      throwIfAborted(signal);
      text += decoder.decode(value, { stream: true });
    }
    return text + decoder.decode();
  } finally {
    try { reader.releaseLock(); } catch { /* ignore */ }
  }
}

function parseJsonOrText(text: string): unknown {
  if (!text.trim()) return {};
  try { return JSON.parse(text); } catch { return text; }
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

function parseOpenAiContent(payload: unknown, usage?: LlmTokenUsage): string {
  if (!isRecord(payload)) throw new Error('API 返回格式不是对象');
  const choices = payload.choices;
  if (!Array.isArray(choices) || choices.length === 0) throw new Error('API 返回缺少 choices');
  const first = choices[0];
  if (!isRecord(first)) throw new Error('API 返回 choices[0] 格式异常');
  const msg = first.message;
  const mc = isRecord(msg) ? msg.content : undefined;
  const content = typeof mc === 'string' ? mc : first.text;
  if (typeof content !== 'string' || !content.trim()) {
    throw new LlmEmptyContentError('API 返回缺少正文内容', usage);
  }
  return content;
}

function parseOpenAiUsage(payload: unknown): LlmTokenUsage | undefined {
  if (!isRecord(payload) || !isRecord(payload.usage)) return undefined;
  return {
    promptTokens: num(payload.usage.prompt_tokens),
    completionTokens: num(payload.usage.completion_tokens),
    totalTokens: num(payload.usage.total_tokens),
  };
}

function parseAnthropicContent(payload: unknown, usage?: LlmTokenUsage): string {
  if (!isRecord(payload)) throw new Error('API 返回格式不是对象');
  const content = payload.content;
  if (!Array.isArray(content)) throw new Error('Anthropic 返回缺少 content');
  const text = content
    .map((p) => (isRecord(p) && typeof p.text === 'string' ? p.text : ''))
    .filter(Boolean)
    .join('\n');
  if (!text.trim()) throw new LlmEmptyContentError('Anthropic 返回缺少正文内容', usage);
  return text;
}

function parseAnthropicUsage(payload: unknown): LlmTokenUsage | undefined {
  if (!isRecord(payload) || !isRecord(payload.usage)) return undefined;
  return {
    promptTokens: num(payload.usage.input_tokens),
    completionTokens: num(payload.usage.output_tokens),
  };
}

function num(v: unknown): number | undefined {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : undefined;
}

function formatApiError(status: number, payload: unknown): string {
  if (isRecord(payload)) {
    const err = payload.error;
    if (isRecord(err) && typeof err.message === 'string') return `API 请求失败（${status}）：${err.message}`;
    if (typeof payload.message === 'string') return `API 请求失败（${status}）：${payload.message}`;
  }
  if (typeof payload === 'string' && payload.trim()) return `API 请求失败（${status}）：${payload.slice(0, 300)}`;
  return `API 请求失败（${status}）`;
}
