import { dbGet } from './indexeddb';
import {
  inspectCommandReceipt,
  type CommittedFact,
  type CommandReceiptLookup,
  type GameCommand,
} from './commitKernel';
import { loadGame, type SaveSlot } from './saveManager';

export type CommandReconciliation =
  | { status: 'committed'; fact: CommittedFact; slot: SaveSlot }
  | { status: 'not-committed'; slot: SaveSlot }
  | { status: 'blocked'; reason: string; slot?: SaveSlot };

export interface CommandReconciliationPorts {
  lookupReceipt?: CommandReceiptLookup;
  loadSlot?: (saveId: string) => Promise<SaveSlot | undefined>;
}

/**
 * Reconcile an uncertain save result without invoking the model or creating a
 * replacement command. The atomic save+receipt transaction is the evidence.
 */
export async function reconcileCommand(
  command: GameCommand,
  ports: CommandReconciliationPorts = {},
): Promise<CommandReconciliation> {
  const lookup = ports.lookupReceipt ?? ((id: string) => dbGet<CommittedFact>('commits', id));
  const loadSlot = ports.loadSlot ?? loadGame;
  const [admission, slot] = await Promise.all([
    inspectCommandReceipt(command, lookup),
    loadSlot(command.saveId),
  ]);

  if (admission.status === 'replayed') {
    if (!slot) {
      return { status: 'blocked', reason: '命令收据已存在，但对应主存档缺失。' };
    }
    if (slot.revision < admission.fact.resultRevision) {
      return {
        status: 'blocked',
        reason: `命令收据指向 revision ${admission.fact.resultRevision}，主存档仅为 revision ${slot.revision}。`,
        slot,
      };
    }
    return { status: 'committed', fact: admission.fact, slot };
  }

  if (!slot) {
    return { status: 'blocked', reason: '未找到命令收据，也无法读取对应主存档。' };
  }
  if (slot.revision === command.baseRevision) {
    return { status: 'not-committed', slot };
  }
  return {
    status: 'blocked',
    reason: `命令没有提交收据，但主存档已从 revision ${command.baseRevision} 移动到 ${slot.revision}。`,
    slot,
  };
}
