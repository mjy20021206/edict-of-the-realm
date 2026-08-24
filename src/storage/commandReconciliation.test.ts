import { createInitialState } from '../engine/state/initialState';
import { prepareSaveForWrite } from './saveContract';
import { commitCandidate, type CommittedFact, type GameCommand } from './commitKernel';
import { DbCommandConflictError } from './indexeddb';
import { reconcileCommand } from './commandReconciliation';
import type { SaveSlot } from './saveManager';

const state = createInitialState();
const base: SaveSlot = { id: 'save-reconcile', name: '对账测试', state, createdAt: 1, updatedAt: 1, revision: 4 };
const command: GameCommand = {
  commandId: 'cmd-reconcile', saveId: base.id, baseRevision: 4, type: 'narrative.turn',
  actor: 'player', source: 'ui', createdAt: 10, payload: { playerInput: '巡视城防' },
};
let fact: CommittedFact | undefined;
const committed = await commitCandidate(command, base, {
  state, summary: '巡视城防', factType: 'narrative-turn', factPayload: {},
}, async (slot, nextFact) => {
  fact = nextFact;
  return { status: 'committed', slot, fact: nextFact };
});

const recovered = await reconcileCommand(command, {
  lookupReceipt: async () => fact,
  loadSlot: async () => committed.slot,
});
if (recovered.status !== 'committed' || recovered.slot.revision !== 5 || recovered.fact.commandId !== command.commandId) {
  throw new Error('已提交命令未能从收据恢复');
}

const currentBase = await prepareSaveForWrite(base);
const notCommitted = await reconcileCommand(command, {
  lookupReceipt: async () => undefined,
  loadSlot: async () => currentBase,
});
if (notCommitted.status !== 'not-committed') throw new Error('确定未提交状态识别失败');

const advanced = await prepareSaveForWrite({ ...base, revision: 5 });
const blocked = await reconcileCommand(command, {
  lookupReceipt: async () => undefined,
  loadSlot: async () => advanced,
});
if (blocked.status !== 'blocked' || !blocked.reason.includes('已从 revision 4 移动到 5')) {
  throw new Error('无收据但 revision 已移动时必须阻塞');
}

const missing = await reconcileCommand(command, {
  lookupReceipt: async () => undefined,
  loadSlot: async () => undefined,
});
if (missing.status !== 'blocked') throw new Error('主存档与收据均缺失时必须阻塞');

let conflict = false;
try {
  await reconcileCommand({ ...command, payload: { playerInput: '不同命令' } }, {
    lookupReceipt: async () => fact,
    loadSlot: async () => committed.slot,
  });
} catch (error) {
  conflict = error instanceof DbCommandConflictError;
}
if (!conflict) throw new Error('相同 commandId 的不同 payload 未触发协议冲突');

console.log('commandReconciliation: all pass');
