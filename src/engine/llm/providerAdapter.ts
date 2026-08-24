// providerAdapter.ts · Provider 差异修正层
// 学 MoRanJiangHu 的 if-else 修正链（不用适配器类，纯函数组合，更轻量）
// 比喻：不同 LLM 厂商 = 不同方言。OpenAI Chat Completion 是"普通话"，
// DeepSeek/GLM/MiMo 都说普通话(OpenAI-compatible)，只是口音不同；
// Claude 说"方言"(Anthropic 协议)。这里负责把统一消息翻译成各家听得懂的样子。
//
// 四类修正：
//   1. 端点 buildEndpoint：不同 provider 的 URL 路径不同
//   2. 鉴权头 buildHeaders：Anthropic 用 x-api-key，MiMo 用 api-key，其余 Bearer
//   3. 消息修正 applyMessageFixes：Claude 末尾必须 user / DeepSeek 移除尾部 assistant / JSON 模式补关键词
//   4. 请求体 buildBody：MiMo 特殊参数(thinking disabled) / Anthropic system 单独抽

import type { ApiConfig, LlmMessage } from './types';

// ===== 1. 端点构建 =====
// 不同 provider 的 chat 端点路径不同：
//   OpenAI/DeepSeek/MiMo: {baseUrl}/chat/completions（baseUrl 通常含 /v1）
//   GLM 智谱: {baseUrl}/api/paas/v4/chat/completions
//   Anthropic: {baseUrl}/messages
export function buildEndpoint(config: ApiConfig): string {
  const base = config.baseUrl.trim().replace(/\/+$/, '');

  if (config.provider === 'anthropic') {
    return /\/messages$/i.test(base) ? base : `${base}/messages`;
  }

  const lower = base.toLowerCase();
  // 智谱 GLM：地址可能只给到 https://open.bigmodel.cn，需补 /api/paas/v4/chat/completions
  const isGlm = config.provider === 'claude' || lower.includes('bigmodel.cn');
  if (isGlm) {
    if (/\/chat\/completions$/i.test(base)) return base;
    if (/\/api\/paas\/v4$/i.test(base)) return `${base}/chat/completions`;
    return `${base}/api/paas/v4/chat/completions`;
  }

  // 通用 OpenAI-compatible：已含 /chat/completions 就不补
  if (/\/chat\/completions$/i.test(base)) return base;
  if (/\/v1$/i.test(base)) return `${base}/chat/completions`;
  return `${base}/v1/chat/completions`;
}

// ===== 2. 鉴权头 =====
//   Anthropic: x-api-key + anthropic-version（两个头）
//   小米 MiMo: api-key（不是 Bearer，MiMo 的特殊要求）
//   其余(OpenAI/DeepSeek/GLM/custom): Authorization: Bearer {key}
const ANTHROPIC_VERSION = '2023-06-01';

export function buildHeaders(config: ApiConfig): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (config.provider === 'anthropic') {
    headers['x-api-key'] = config.apiKey;
    headers['anthropic-version'] = ANTHROPIC_VERSION;
  } else if (config.provider === 'mimo') {
    headers['api-key'] = config.apiKey;
  } else {
    headers.Authorization = `Bearer ${config.apiKey}`;
  }
  return headers;
}

// ===== 3. 消息修正链 =====
// 规范化：trim 内容、合并相邻同角色消息（部分 provider 不接受连续同角色）
export function normalizeMessages(
  messages: LlmMessage[],
  opts: { keepSystem?: boolean; mergeSame?: boolean } = {},
): LlmMessage[] {
  const keepSystem = opts.keepSystem !== false;
  const mergeSame = opts.mergeSame !== false;
  const normalized = messages
    .map((m) => ({
      role: m.role === 'assistant' ? ('assistant' as const)
        : (m.role === 'system' && keepSystem ? ('system' as const) : ('user' as const)),
      content: typeof m.content === 'string' ? m.content.trim() : '',
      prefix: m.prefix === true ? true : undefined,
    }))
    .filter((m) => m.content.length > 0);
  if (!mergeSame) return normalized;

  const merged: LlmMessage[] = [];
  for (const m of normalized) {
    const last = merged[merged.length - 1];
    if (last && last.role === m.role && last.prefix !== true && m.prefix !== true) {
      last.content = `${last.content}\n\n${m.content}`.trim();
    } else {
      merged.push({ ...m });
    }
  }
  return merged;
}

// Anthropic/Claude 规则：消息链末尾必须是 user，否则 API 报错
function applyClaudeTailUser(messages: LlmMessage[], config: ApiConfig): LlmMessage[] {
  if (config.provider !== 'anthropic') return messages;
  const last = messages[messages.length - 1];
  if (!last || last.role === 'user') return messages;
  return [...messages, { role: 'user', content: '请根据以上上下文继续执行，并输出最终结果。' }];
}

// DeepSeek 规则：移除尾部非 prefix 的 assistant 消息（API 不接受末尾 assistant）
function applyDeepSeekGlmFix(messages: LlmMessage[], config: ApiConfig): LlmMessage[] {
  const isDpGlm = config.provider === 'deepseek';
  if (!isDpGlm) return messages;
  const out = [...messages];
  while (out.length > 0) {
    const tail = out[out.length - 1];
    if (tail.role === 'assistant' && tail.prefix !== true) {
      out.pop();
      continue;
    }
    break;
  }
  return out;
}

// JSON 模式修正：response_format=json_object 时，消息里必须出现 "json" 关键词，否则部分 API 报错
function applyJsonFix(messages: LlmMessage[], responseFormat?: 'json_object' | 'text'): LlmMessage[] {
  if (responseFormat !== 'json_object') return messages;
  const hasJson = messages.some((m) => m.content.toLowerCase().includes('json'));
  if (hasJson) return messages;
  const out = messages.map((m) => ({ ...m }));
  const sysIdx = out.findIndex((m) => m.role === 'system');
  if (sysIdx >= 0) {
    out[sysIdx].content = `${out[sysIdx].content}\n\n请用 JSON 格式回复。`.trim();
  } else {
    out.unshift({ role: 'system', content: '请用 JSON 格式回复。' });
  }
  return out;
}

// 修正链总入口：按顺序应用所有修正
// 顺序：规范化 -> JSON 修正 -> DeepSeek/GLM 尾部修正 -> Claude 末尾 user
export function applyMessageFixes(
  messages: LlmMessage[],
  config: ApiConfig,
  responseFormat?: 'json_object' | 'text',
): LlmMessage[] {
  let out = normalizeMessages(messages);
  out = applyJsonFix(out, responseFormat);
  out = applyDeepSeekGlmFix(out, config);
  out = applyClaudeTailUser(out, config);
  return out;
}

// ===== 4. 请求体构建 =====
// 参数矩阵（学 MoRanJiangHu + D3）：
//   MiMo: thinking=disabled + max_completion_tokens + top_p（MiMo 特殊参数）
//   Anthropic: system 单独字段 + max_tokens（必填）
//   其他(OpenAI/DeepSeek/GLM/custom): max_tokens + temperature
export interface BuildBodyOptions {
  temperature?: number;
  maxOutputTokens?: number;
  responseFormat?: 'json_object' | 'text';
  stream?: boolean;
}

export function buildBody(
  config: ApiConfig,
  messages: LlmMessage[],
  opts: BuildBodyOptions = {},
): Record<string, unknown> {
  // Anthropic 分支：system 单独抽出来，messages 只留 user/assistant
  if (config.provider === 'anthropic') {
    const system = messages
      .filter((m) => m.role === 'system')
      .map((m) => m.content)
      .join('\n\n');
    const chat = messages
      .filter((m) => m.role !== 'system')
      .map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content }));
    const body: Record<string, unknown> = {
      model: config.model,
      max_tokens: opts.maxOutputTokens ?? config.maxOutputTokens ?? 4096,
      messages: chat,
    };
    if (system) body.system = system;
    const temp = opts.temperature ?? config.temperature;
    if (temp !== undefined) body.temperature = temp;
    if (opts.stream) body.stream = true;
    return body;
  }

  // OpenAI-compatible 分支（DeepSeek/GLM/MiMo/OpenAI/custom）
  const body: Record<string, unknown> = {
    model: config.model,
    messages,
  };
  const temp = opts.temperature ?? config.temperature;
  if (temp !== undefined) body.temperature = temp;
  if (config.topP !== undefined) body.top_p = config.topP;
  // OpenAI-compatible providers that expose web search use this optional extension;
  // leaving it absent keeps the default request compatible with ordinary endpoints.
  if (config.webSearch) body.web_search_options = { search_context_size: 'low' };
  const maxTok = opts.maxOutputTokens ?? config.maxOutputTokens;

  if (config.provider === 'mimo') {
    // 小米 MiMo 特殊参数：禁用 thinking、用 max_completion_tokens、补 top_p
    body.max_completion_tokens = maxTok ?? 8192;
    body.thinking = { type: 'disabled' };
    body.top_p = 0.95;
  } else {
    if (maxTok !== undefined) body.max_tokens = maxTok;
  }

  if (opts.responseFormat === 'json_object') {
    // Reasoner/Claude 模型跳过 response_format（不支持或冲突）
    const skip = /reasoner|r1/i.test(config.model) || /claude/i.test(config.model);
    if (!skip) body.response_format = { type: 'json_object' };
  }
  if (opts.stream) body.stream = true;
  return body;
}

// ===== 5. 模型列表端点（GET /models）=====
// 各 provider 都支持 GET {baseUrl}/models，返回 {data:[{id:"..."}]}
// 这里把 baseUrl 规范化成 /models 端点（和 buildEndpoint 同思路但路径不同）
export function buildModelsEndpoint(config: ApiConfig): string {
  const base = config.baseUrl.trim().replace(/\/+$/, '');
  if (/\/models$/i.test(base)) return base;                          // 已含 /models
  if (/\/chat\/completions$/i.test(base)) return base.replace(/\/chat\/completions$/i, '/models');
  if (/\/messages$/i.test(base)) return base.replace(/\/messages$/i, '/models');
  return `${base}/models`;                                           // .../v1 或 .../api/paas/v4 -> 加 /models
}

// 解析 /models 响应 -> 模型 id 列表
export function parseModelList(payload: unknown): string[] {
  if (typeof payload !== 'object' || payload === null) return [];
  const data = (payload as { data?: unknown }).data;
  if (!Array.isArray(data)) return [];
  const ids: string[] = [];
  for (const item of data) {
    if (typeof item === 'object' && item !== null && typeof (item as { id?: unknown }).id === 'string') {
      const id = (item as { id: string }).id;
      if (id) ids.push(id);
    }
  }
  return ids;
}
