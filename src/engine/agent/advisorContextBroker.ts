import { selectLore, type LoreSelection } from '@/engine/lore/loreRuntime';
import { retrieveMemories, type MemoryConfig, type MemoryRecord, type RetrievalHit } from '@/engine/memory/memoryEngine';
import { projectGameState, type StateProjection } from '@/engine/state/stateProjection';
import type { GameState } from '@/engine/state/schema';
import type { LoreProfile } from '@/storage/loreRepository';

/**
 * 军师的只读上下文中介。它把真实存档转换成按用途裁剪的资料包，
 * 既不暴露 GameState，也不拥有任何写入入口。
 */
export const ADVISOR_CONTEXT_BROKER_VERSION = 'advisor-context.v1';

export const ADVISOR_CONTEXT_BUDGETS = {
  stateTokens: 900,
  memoryChars: 2_200,
  loreChars: 6_000,
} as const;

export interface AdvisorContextBrokerInput {
  state: GameState;
  memories: MemoryRecord[];
  memoryConfig: MemoryConfig;
  loreProfile?: LoreProfile;
  revision: number;
  /** Optional only for compatibility with isolated unit callers. UI callers must provide it. */
  saveId?: string;
  remoteQueryVector?: number[];
}

export interface AdvisorContextTrace {
  brokerVersion: typeof ADVISOR_CONTEXT_BROKER_VERSION;
  revision: number;
  source: 'state' | 'memory' | 'worldbook';
  status: 'available' | 'disabled' | 'no-hit';
  usedChars: number;
  budgetChars: number;
  detail: string;
}

export interface AdvisorMemoryContext {
  hits: Array<Pick<RetrievalHit, 'record' | 'score'>>;
  trace: AdvisorContextTrace;
}

export interface AdvisorLoreContext {
  selection: LoreSelection;
  trace: AdvisorContextTrace;
}

function boundedMemoryHits(hits: RetrievalHit[], budgetChars: number): Array<Pick<RetrievalHit, 'record' | 'score'>> {
  const selected: Array<Pick<RetrievalHit, 'record' | 'score'>> = [];
  let usedChars = 0;
  for (const hit of hits) {
    const line = `[回合${hit.record.turn}] ${hit.record.summary}`;
    const separator = selected.length ? 1 : 0;
    if (usedChars + separator + line.length > budgetChars) continue;
    selected.push({ record: hit.record, score: hit.score });
    usedChars += separator + line.length;
  }
  return selected;
}

function memoryChars(hits: Array<Pick<RetrievalHit, 'record' | 'score'>>): number {
  return hits.reduce((total, hit, index) => total + (index ? 1 : 0) + `[回合${hit.record.turn}] ${hit.record.summary}`.length, 0);
}

/**
 * This factory deliberately closes over real state. Consumers can only call
 * read methods that return projections, selected summaries, and traces.
 */
export function createAdvisorContextBroker(input: AdvisorContextBrokerInput) {
  const memoryBudget = Math.min(Math.max(0, input.memoryConfig.maxContextChars), ADVISOR_CONTEXT_BUDGETS.memoryChars);
  const loreBudget = Math.min(Math.max(0, input.loreProfile?.maxContextChars ?? 0), ADVISOR_CONTEXT_BUDGETS.loreChars);

  return {
    readState(): { projection: StateProjection; trace: AdvisorContextTrace } {
      const projection = projectGameState(input.state, { maxEstimatedTokens: ADVISOR_CONTEXT_BUDGETS.stateTokens });
      return {
        projection,
        trace: {
          brokerVersion: ADVISOR_CONTEXT_BROKER_VERSION,
          revision: input.revision,
          source: 'state',
          status: 'available',
          usedChars: projection.text.length,
          budgetChars: ADVISOR_CONTEXT_BUDGETS.stateTokens * 4,
          detail: `只读状态投影 ${projection.includedPaths.length} 个公开路径`,
        },
      };
    },

    searchMemory(query: string): AdvisorMemoryContext {
      if (!input.memoryConfig.enabled) {
        return {
          hits: [],
          trace: {
            brokerVersion: ADVISOR_CONTEXT_BROKER_VERSION, revision: input.revision, source: 'memory', status: 'disabled',
            usedChars: 0, budgetChars: memoryBudget, detail: '当前周目已关闭长期记忆。',
          },
        };
      }
      const scoped = input.saveId
        ? input.memories.filter((record) => record.saveId === input.saveId)
        : input.memories;
      const hits = boundedMemoryHits(retrieveMemories(scoped, query, input.memoryConfig, input.remoteQueryVector), memoryBudget);
      return {
        hits,
        trace: {
          brokerVersion: ADVISOR_CONTEXT_BROKER_VERSION,
          revision: input.revision,
          source: 'memory',
          status: hits.length ? 'available' : 'no-hit',
          usedChars: memoryChars(hits),
          budgetChars: memoryBudget,
          detail: input.saveId
            ? `仅检索周目 ${input.saveId} 的已提交记忆，命中 ${hits.length} 条。`
            : `未传入周目 ID，使用调用方已提供的记忆集合，命中 ${hits.length} 条。`,
        },
      };
    },

    searchWorldbook(query: string): AdvisorLoreContext {
      const profile = input.loreProfile;
      if (!profile?.enabled) {
        const selection: LoreSelection = { context: '', selectedIds: [], usedChars: 0, trace: [] };
        return {
          selection,
          trace: {
            brokerVersion: ADVISOR_CONTEXT_BROKER_VERSION, revision: input.revision, source: 'worldbook', status: 'disabled',
            usedChars: 0, budgetChars: loreBudget, detail: '当前世界书未启用。',
          },
        };
      }
      // The advisor reads only narrative-compatible lore; writeback-only text
      // never crosses this boundary.
      const selection = selectLore({
        entries: profile.entries,
        history: [],
        playerInput: query,
        maxChars: loreBudget,
        contentMode: profile.contentMode,
        target: 'narrative',
        scenarioId: input.state.基础信息.剧本ID,
      });
      return {
        selection,
        trace: {
          brokerVersion: ADVISOR_CONTEXT_BROKER_VERSION,
          revision: input.revision,
          source: 'worldbook',
          status: selection.selectedIds.length ? 'available' : 'no-hit',
          usedChars: selection.usedChars,
          budgetChars: loreBudget,
          detail: `仅选择 narrative 目标的完整世界书条目，命中 ${selection.selectedIds.length} 条。`,
        },
      };
    },
  };
}
