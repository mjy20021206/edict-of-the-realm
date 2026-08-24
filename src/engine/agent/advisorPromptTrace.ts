import type { ApiConfig, LlmMessage } from '@/engine/llm/types';

export const ADVISOR_PROMPT_TRACE_VERSION = 'advisor-prompt-trace.v1';

export type AdvisorPromptAttemptStage = 'planning' | 'answering' | 'local-router';
export type AdvisorPromptAttemptStatus = 'completed' | 'fallback' | 'cancelled' | 'skipped';

export interface AdvisorPromptAttemptTrace {
  id: string;
  stage: AdvisorPromptAttemptStage;
  status: AdvisorPromptAttemptStatus;
  configId?: string;
  provider?: ApiConfig['provider'];
  model?: string;
  messageCount: number;
  inputChars: number;
  evidenceIds: string[];
  outputChars?: number;
  failureCode?: string;
}

export interface AdvisorPromptTrace {
  version: typeof ADVISOR_PROMPT_TRACE_VERSION;
  requestId: string;
  baseRevision: number;
  status: 'completed' | 'fallback' | 'cancelled' | 'cache-hit';
  cache: 'hit' | 'miss' | 'bypassed';
  attempts: AdvisorPromptAttemptTrace[];
}

function newId(prefix: string): string {
  return globalThis.crypto?.randomUUID?.() ?? `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createAdvisorPromptTrace(baseRevision: number, cache: AdvisorPromptTrace['cache']): AdvisorPromptTrace {
  return {
    version: ADVISOR_PROMPT_TRACE_VERSION,
    requestId: newId('advisor-request'),
    baseRevision,
    status: cache === 'hit' ? 'cache-hit' : 'completed',
    cache,
    attempts: [],
  };
}

export function recordAdvisorPromptAttempt(trace: AdvisorPromptTrace, input: {
  stage: AdvisorPromptAttemptStage;
  status: AdvisorPromptAttemptStatus;
  config?: ApiConfig;
  model?: string;
  messages?: LlmMessage[];
  evidenceIds?: string[];
  output?: string;
  failureCode?: string;
}): AdvisorPromptAttemptTrace {
  const messages = input.messages ?? [];
  const attempt: AdvisorPromptAttemptTrace = {
    id: newId(`advisor-${input.stage}`),
    stage: input.stage,
    status: input.status,
    configId: input.config?.id,
    provider: input.config?.provider,
    model: input.model,
    messageCount: messages.length,
    inputChars: messages.reduce((total, message) => total + message.content.length, 0),
    evidenceIds: [...new Set(input.evidenceIds ?? [])].sort(),
    outputChars: input.output?.length,
    failureCode: input.failureCode,
  };
  trace.attempts.push(attempt);
  if (attempt.status === 'cancelled') trace.status = 'cancelled';
  else if (attempt.status === 'fallback') trace.status = 'fallback';
  return attempt;
}

/** Errors are deliberately reduced to a stable class/code, never raw messages. */
export function safeAdvisorFailureCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error && typeof error.code === 'string') return error.code.slice(0, 80);
  if (error instanceof Error && error.name) return error.name.slice(0, 80);
  return 'unknown';
}
