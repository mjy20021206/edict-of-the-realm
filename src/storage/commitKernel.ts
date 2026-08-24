import type { LlmMessage } from '@/engine/llm/types';
import type { GameState } from '@/engine/state/schema';

import { dbCommitSave, dbGet, DbCommandConflictError, type AtomicCommitRecord } from './indexeddb';
import { prepareSaveForWrite, sha256Hex, canonicalizeSave } from './saveContract';
import { loadGame, type SaveSlot } from './saveManager';

export type GameCommand = {
  commandId: string;
  saveId: string;
  baseRevision: number;
  type: string;
  actor: 'player' | 'system' | 'model';
  source: 'ui' | 'llm' | 'background';
  createdAt: number;
  payload: unknown;
};

export type CandidateCommit = {
  state: GameState;
  history?: LlmMessage[];
  summary: string;
  factType: string;
  factPayload: unknown;
  importance?: '常' | '重要';
};

export type CommittedFact = AtomicCommitRecord & {
  factId: string;
  commandType: string;
  actor: GameCommand['actor'];
  source: GameCommand['source'];
  summary: string;
  factType: string;
  factPayload: unknown;
  importance: '常' | '重要';
  committedAt: number;
};

export type CommitResult = {
  status: 'committed' | 'replayed';
  slot: SaveSlot;
  fact: CommittedFact;
};

export type CommitPersistence = (
  slot: SaveSlot,
  fact: CommittedFact,
) => Promise<{ status: 'committed' | 'replayed'; fact: CommittedFact; slot?: SaveSlot }>;

export type CommandReceiptLookup = (id: string) => Promise<CommittedFact | undefined>;

export type CommandAdmission =
  | { status: 'new'; fingerprint: string }
  | { status: 'replayed'; fingerprint: string; fact: CommittedFact };

export class CommandContractError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CommandContractError';
  }
}

export function createCommandId(prefix = 'cmd'): string {
  const random = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}-${random}`;
}

async function commandFingerprint(command: GameCommand): Promise<string> {
  return sha256Hex(canonicalizeSave({
    saveId: command.saveId,
    baseRevision: command.baseRevision,
    type: command.type,
    actor: command.actor,
    source: command.source,
    payload: command.payload,
  }));
}

export async function inspectCommandReceipt(
  command: GameCommand,
  lookup: CommandReceiptLookup = (id) => dbGet<CommittedFact>('commits', id),
): Promise<CommandAdmission> {
  if (!command.commandId.trim() || !command.type.trim()) throw new CommandContractError('Command 缺少稳定身份或类型');
  const fingerprint = await commandFingerprint(command);
  const existing = await lookup(`${command.saveId}#command-${command.commandId}`);
  if (!existing) return { status: 'new', fingerprint };
  if (existing.fingerprint !== fingerprint) throw new DbCommandConflictError(command.commandId);
  return { status: 'replayed', fingerprint, fact: existing };
}

async function persistCommit(slot: SaveSlot, fact: CommittedFact) {
  const result = await dbCommitSave(slot, fact);
  if (result.status === 'committed') return { status: result.status, fact: result.commit, slot } as const;
  const current = await loadGame(fact.saveId);
  if (!current) throw new Error(`命令 ${fact.commandId} 已提交，但主档 ${fact.saveId} 不存在`);
  return { status: result.status, fact: result.commit, slot: current } as const;
}

export async function commitCandidate(
  command: GameCommand,
  baseSlot: SaveSlot,
  candidate: CandidateCommit,
  persist: CommitPersistence = persistCommit,
): Promise<CommitResult> {
  if (command.saveId !== baseSlot.id) throw new CommandContractError('Command saveId 与当前周目不一致');
  if (command.baseRevision !== baseSlot.revision) throw new CommandContractError('Command baseRevision 与当前周目不一致');
  if (!command.commandId.trim() || !command.type.trim()) throw new CommandContractError('Command 缺少稳定身份或类型');

  const resultRevision = command.baseRevision + 1;
  const fingerprint = await commandFingerprint(command);
  const fact: CommittedFact = {
    id: `${command.saveId}#command-${command.commandId}`,
    factId: `${command.saveId}#fact-${resultRevision}`,
    commandId: command.commandId,
    fingerprint,
    saveId: command.saveId,
    baseRevision: command.baseRevision,
    resultRevision,
    commandType: command.type,
    actor: command.actor,
    source: command.source,
    summary: candidate.summary,
    factType: candidate.factType,
    factPayload: structuredClone(candidate.factPayload),
    importance: candidate.importance ?? '常',
    committedAt: Date.now(),
  };
  const prepared = await prepareSaveForWrite({
    ...baseSlot,
    state: structuredClone(candidate.state),
    history: candidate.history ? structuredClone(candidate.history) : baseSlot.history,
    revision: resultRevision,
    updatedAt: Date.now(),
  });
  const persisted = await persist(prepared, fact);
  return { status: persisted.status, slot: persisted.slot ?? prepared, fact: persisted.fact };
}
