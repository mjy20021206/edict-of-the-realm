// runTurn.ts · 一回合的主流程（纯函数 orchestrator）
// 双模式（C6 §5 / memory 硬需求）：
//   模式A（默认）：一次调用，LLM 产正文 + <UpdateVariable> 块，separateContent 分离
//   模式B（useWriteback）：叙述器只产正文（流式）+ 变量解析器单独调一次（温度0 不流式）产 JSONPatch
//
// 纯逻辑层：不 import React/浏览器/IndexedDB。gateway 注入，可单测。

import type { GameState } from '../state/schema';
import type { JsonPatch, PatchResult } from '../state/patch';
import { applyPatch, trimRecordRight } from '../state/patch';
import type { ApiConfig, LlmMessage, LlmTokenUsage, ModelGateway, TaskRoute } from '../llm/types';
import { compileMessages, compileWritebackMessages } from '../../content/prompts';
import { separateContent } from './separateContent';
import type { LoreTraceItem } from '../lore/loreRuntime';

export interface RunTurnParams {
  state: GameState;
  history: LlmMessage[];
  playerInput: string;
  gateway: ModelGateway;
  config: ApiConfig;
  route: TaskRoute;                 // mainNarrative 路由
  mode?: 'A' | 'B';                 // 默认 'A'
  writebackRoute?: TaskRoute;       // mode B 的 stateWriteback 路由（默认温度0不流式）
  signal?: AbortSignal;
  onDelta?: (delta: string) => void; // 流式回调（仅叙述正文段）
  timeoutMs?: number;
  memoryContext?: string;
  loreContext?: string;
  loreTrace?: LoreTraceItem[];
  promptProfile?: { mainPrompt: string; narrativePrompt: string; writebackPrompt: string };
}

export interface RunTurnResult {
  narrative: string;
  newState: GameState;
  applied: number;
  errors: string[];
  patches: JsonPatch[];
  usage?: LlmTokenUsage;
  assistantMessage: LlmMessage;
  loreTrace?: LoreTraceItem[];
}

// 默认解析器路由（模式B 未传 writebackRoute 时）
const DEFAULT_WRITEBACK_ROUTE: TaskRoute = { configId: 'default', temperature: 0, stream: false };

export async function runTurn(params: RunTurnParams): Promise<RunTurnResult> {
  const { mode = 'A' } = params;
  return mode === 'B' ? runModeB(params) : runModeA(params);
}

// ===== 模式A：一次调用 =====
async function runModeA(params: RunTurnParams): Promise<RunTurnResult> {
  const { state, playerInput, gateway, config, route, signal, onDelta, timeoutMs, memoryContext, loreContext } = params;
  const history = limitHistory(params.history, config.contextSize);

  const messages = compileMessages(state, history, playerInput, 'A', memoryContext, params.promptProfile?.mainPrompt, loreContext, config.contextSize);
  const genResult = await gateway.generate({
    config, messages,
    temperature: route.temperature,
    maxOutputTokens: route.maxOutputTokens,
    responseFormat: 'text',
    onContentDelta: onDelta,
    signal, timeoutMs,
  });

  const separated = separateContent(genResult.content);
  return finalize(state, separated.narrative, separated.patches, genResult.usage, params.loreTrace);
}

// ===== 模式B：叙述器 + 解析器两次调用 =====
async function runModeB(params: RunTurnParams): Promise<RunTurnResult> {
  const { state, playerInput, gateway, config, route, writebackRoute, signal, onDelta, timeoutMs, memoryContext, loreContext } = params;
  const history = limitHistory(params.history, config.contextSize);

  // 1. 叙述器：流式产正文（不要求产变量块）
  const narrMessages = compileMessages(state, history, playerInput, 'B', memoryContext, params.promptProfile?.narrativePrompt, loreContext, config.contextSize);
  const narrResult = await gateway.generate({
    config, messages: narrMessages,
    temperature: route.temperature,
    maxOutputTokens: route.maxOutputTokens,
    responseFormat: 'text',
    onContentDelta: onDelta,
    signal, timeoutMs,
  });
  // 防御性剥离：叙述器理论上不该产 UpdateVariable，但 LLM 可能不听
  const narrative = separateContent(narrResult.content).narrative;

  // 2. 变量解析器：不流式，温度0，从正文提取 JSONPatch
  const wbRoute = writebackRoute ?? DEFAULT_WRITEBACK_ROUTE;
  const wbMessages = compileWritebackMessages(state, narrative, params.promptProfile?.writebackPrompt);
  let patches: JsonPatch[] = [];
  let wbUsage: LlmTokenUsage | undefined;
  try {
    const wbResult = await gateway.generate({
      config, messages: wbMessages,
      temperature: wbRoute.temperature ?? 0,
      maxOutputTokens: wbRoute.maxOutputTokens,
      responseFormat: 'text',
      signal, timeoutMs,
    });
    patches = separateContent(wbResult.content).patches;
    wbUsage = wbResult.usage;
  } catch (e) {
    // 解析器失败不丢正文（keep-narrative）：patches 留空
    if (signal?.aborted) throw e;
    // 网络/其他错误向上抛（与模式A 一致）
    throw e;
  }

  // 合并两次 token 用量
  const usage = mergeUsage(narrResult.usage, wbUsage);
  return finalize(state, narrative, patches, usage, params.loreTrace);
}

// ===== 收尾：applyPatch + trim + 组装 =====
function finalize(
  state: GameState, narrative: string, patches: JsonPatch[], usage?: LlmTokenUsage, loreTrace: LoreTraceItem[] = [],
): RunTurnResult {
  let patchResult: PatchResult;
  if (patches.length > 0) {
    patchResult = applyPatch(state, patches, { actor: 'llm' });
  } else {
    patchResult = { newState: trimRecordRight(state), errors: [], applied: 0 };
  }
  const newState = patches.length > 0 && patchResult.errors.length === 0
    ? trimRecordRight(patchResult.newState)
    : patchResult.newState;
  const assistantMessage: LlmMessage = { role: 'assistant', content: narrative };
  return {
    narrative, newState,
    applied: patchResult.applied,
    errors: patchResult.errors,
    patches,
    usage,
    assistantMessage,
    loreTrace,
  };
}

function mergeUsage(a?: LlmTokenUsage, b?: LlmTokenUsage): LlmTokenUsage | undefined {
  if (!a && !b) return undefined;
  if (!a) return b;
  if (!b) return a;
  return {
    promptTokens: (a.promptTokens ?? 0) + (b.promptTokens ?? 0),
    completionTokens: (a.completionTokens ?? 0) + (b.completionTokens ?? 0),
    totalTokens: (a.totalTokens ?? 0) + (b.totalTokens ?? 0),
  };
}

// Keep the most recent turns inside the provider's configured context budget.
// This is a conservative character estimate; the full prompt still remains owned by the compiler.
function limitHistory(history: LlmMessage[], contextSize?: number): LlmMessage[] {
  if (!contextSize || !Number.isFinite(contextSize) || contextSize <= 0) return history;
  const maxChars = Math.max(4000, Math.floor(contextSize * 4));
  let used = 0;
  let start = history.length;
  for (let index = history.length - 1; index >= 0; index -= 1) {
    const cost = history[index].content.length + 2;
    if (used + cost > maxChars && start < history.length) break;
    used += cost;
    start = index;
  }
  return history.slice(start);
}
