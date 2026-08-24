import type { GameState } from '../state/schema';
import { createMemoryRecord, type MemoryConfig, type MemoryRecord } from '../memory/memoryEngine';
import type { RunTurnResult } from './runTurn';
import type { SaveSlot, TurnSnapshot } from '../../storage/saveManager';

/**
 * The main save is authoritative. These writes are projections built only
 * after the commit ACK and are therefore allowed to degrade independently.
 */
export interface TurnDerivativePorts {
  embed?: (texts: string[], signal?: AbortSignal) => Promise<{ vectors: number[][]; model: string }>;
  putMemory: (record: MemoryRecord) => Promise<void>;
  enqueueMemoryRag?: (record: MemoryRecord) => Promise<void>;
  writeSnapshot: (snapshot: TurnSnapshot) => Promise<void>;
}

export interface TurnDerivativeInput {
  slot: SaveSlot | null;
  result: RunTurnResult;
  playerInput: string;
  beforeState: GameState;
  memoryConfig: MemoryConfig | null;
  commitRevision?: number;
  commitFactId?: string;
  signal?: AbortSignal;
}

export type DerivativeStatus = 'written' | 'skipped' | 'degraded';

export interface TurnDerivativeResult {
  memory: DerivativeStatus;
  memoryRag: DerivativeStatus;
  snapshot: DerivativeStatus;
  memoryRecord?: MemoryRecord;
  snapshotRecord?: TurnSnapshot;
  warnings: string[];
}

/**
 * Persist post-commit projections with stable revision-based identities.
 * A failed projection never throws back into the already successful turn.
 */
export async function persistTurnDerivatives(
  input: TurnDerivativeInput,
  ports: TurnDerivativePorts,
): Promise<TurnDerivativeResult> {
  const result: TurnDerivativeResult = { memory: 'skipped', memoryRag: 'skipped', snapshot: 'skipped', warnings: [] };
  const { slot, commitRevision } = input;
  if (!slot || !commitRevision) return result;

  if (input.memoryConfig?.enabled && input.memoryConfig.autoSummarize) {
    const record = createMemoryRecord({
      id: `${slot.id}#memory-${commitRevision}`,
      saveId: slot.id,
      turn: commitRevision,
      sourceRevision: commitRevision,
      sourceFactId: input.commitFactId,
      playerInput: input.playerInput,
      narrative: input.result.narrative,
    });
    if (ports.embed) {
      try {
        const remote = await ports.embed([record.summary], input.signal);
        const vector = remote.vectors[0];
        if (Array.isArray(vector) && vector.length > 0 && remote.model.trim()) {
          record.embedding = vector;
          record.embeddingModel = remote.model;
        }
      } catch {
        result.warnings.push('远程 Embedding 不可用，已回退本地向量。');
      }
    }
    try {
      await ports.putMemory(record);
      result.memory = 'written';
      result.memoryRecord = record;
      if (ports.enqueueMemoryRag) {
        try {
          await ports.enqueueMemoryRag(record);
          result.memoryRag = 'written';
        } catch {
          result.memoryRag = 'degraded';
          result.warnings.push('记忆索引队列写入失败；本地长期记忆不受影响。');
        }
      }
    } catch {
      result.memory = 'degraded';
      result.warnings.push('长期记忆写入失败，可从已提交事实重建。');
    }
  }

  const snapshot: TurnSnapshot = {
    id: `${slot.id}#${commitRevision}`,
    saveId: slot.id,
    turn: commitRevision,
    beforeState: structuredClone(input.beforeState),
    createdAt: Date.now(),
  };
  try {
    await ports.writeSnapshot(snapshot);
    result.snapshot = 'written';
    result.snapshotRecord = snapshot;
  } catch {
    result.snapshot = 'degraded';
    result.warnings.push('回合快照写入失败，当前会话仍可使用撤销栈。');
  }
  return result;
}
