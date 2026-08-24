import type { LlmMessage, LlmTokenUsage } from '../engine/llm/types';
import type { GameState } from '../engine/state/schema';
import type { RunTurnResult } from '../engine/turn/runTurn';
import { commitCandidate, type CommitResult, type GameCommand } from './commitKernel';
import type { SaveSlot } from './saveManager';

export class TurnWritebackRejectedError extends Error {
  readonly errors: string[];
  readonly narrative: string;
  readonly usage?: LlmTokenUsage;

  constructor(result: RunTurnResult) {
    super(`状态写回被拒绝：${result.errors.join('；')}`);
    this.name = 'TurnWritebackRejectedError';
    this.errors = result.errors;
    this.narrative = result.narrative;
    this.usage = result.usage;
  }
}

export interface CommitTurnParams {
  slot: SaveSlot | null;
  beforeHistory: LlmMessage[];
  playerInput: string;
  result: RunTurnResult;
  command?: GameCommand;
  commit?: typeof commitCandidate;
}

export interface CommittedTurn {
  state: GameState;
  history: LlmMessage[];
  slot: SaveSlot | null;
  commit?: CommitResult;
}

export async function commitTurn(params: CommitTurnParams): Promise<CommittedTurn> {
  const { result } = params;
  if (result.errors.length > 0) throw new TurnWritebackRejectedError(result);

  const history: LlmMessage[] = [
    ...params.beforeHistory,
    { role: 'user', content: params.playerInput },
    result.assistantMessage,
  ];
  if (!params.slot) return { state: result.newState, history, slot: null };

  if (!params.command) throw new Error('正式回合缺少稳定 commandId，已拒绝提交');
  const committed = await (params.commit ?? commitCandidate)(params.command, params.slot, {
    state: result.newState,
    history,
    summary: result.narrative.slice(0, 160),
    factType: 'narrative-turn',
    factPayload: {
      playerInput: params.playerInput,
      narrative: result.narrative,
      patches: result.patches,
      usage: result.usage,
      loreTrace: result.loreTrace ?? [],
    },
    importance: result.patches.length > 0 ? '重要' : '常',
  });
  return { state: committed.slot.state, history: committed.slot.history ?? history, slot: committed.slot, commit: committed };
}
