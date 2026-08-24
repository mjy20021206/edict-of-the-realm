/// <reference types="node" />

import { createInitialState } from '@/engine/state/initialState';
import type { SaveSlot } from './saveManager';
import { DbCommandConflictError } from './indexeddb';
import { commitCandidate, CommandContractError, inspectCommandReceipt, type CommittedFact, type CommitPersistence, type GameCommand } from './commitKernel';

const state = createInitialState();
const nextState = structuredClone(state);
nextState.基础信息.当前危机 = '城门告急';
const slot: SaveSlot = { id: 'save-kernel', name: 'Kernel 测试', state, createdAt: 1, updatedAt: 1, revision: 4 };
const command: GameCommand = {
  commandId: 'cmd-fixed', saveId: slot.id, baseRevision: slot.revision,
  type: 'development.inspect', actor: 'player', source: 'ui', createdAt: 10,
  payload: { cityName: '洛阳' },
};
const candidate = { state: nextState, summary: '巡视洛阳', factType: 'development', factPayload: { cityName: '洛阳' } };
let passed = 0;
let failed = 0;
function check(name: string, condition: boolean) {
  if (condition) { passed += 1; console.log(`PASS ${name}`); }
  else { failed += 1; console.error(`FAIL ${name}`); }
}

let writtenSlot: SaveSlot | undefined;
let writtenFact: CommittedFact | undefined;
const persist: CommitPersistence = async (next, fact) => {
  writtenSlot = structuredClone(next);
  writtenFact = structuredClone(fact);
  return { status: 'committed', slot: next, fact };
};
const committed = await commitCandidate(command, slot, candidate, persist);
check('候选状态与事实一次提交', committed.status === 'committed' && writtenSlot?.revision === 5 && writtenFact?.resultRevision === 5);
check('提交后状态使用新 revision', committed.slot.state.基础信息.当前危机 === '城门告急' && committed.slot.integrity?.digest.length === 64);
check('事实关联稳定 commandId', committed.fact.commandId === command.commandId && committed.fact.factId === 'save-kernel#fact-5');
check('原存档未被提前修改', slot.revision === 4 && slot.state.基础信息.当前危机 !== '城门告急');

const replay = await commitCandidate(command, slot, candidate, async (_next, fact) => ({ status: 'replayed', slot: committed.slot, fact: committed.fact ?? fact }));
check('相同命令可返回原提交结果', replay.status === 'replayed' && replay.fact.fingerprint === committed.fact.fingerprint);

const samePayloadDifferentTime = { ...command, createdAt: 999 };
const sameFingerprint = await commitCandidate(samePayloadDifferentTime, slot, candidate, async (_next, fact) => ({ status: 'replayed', slot: committed.slot, fact }));
check('创建时间不改变命令内容指纹', sameFingerprint.fact.fingerprint === committed.fact.fingerprint);

const admission = await inspectCommandReceipt(command, async () => committed.fact);
check('候选计算前可命中原命令收据', admission.status === 'replayed' && admission.fact.factId === committed.fact.factId);

let protocolConflict = false;
try {
  await inspectCommandReceipt({ ...command, payload: { cityName: '长安' } }, async () => committed.fact);
} catch (error) { protocolConflict = error instanceof DbCommandConflictError; }
check('相同 commandId 不同内容触发协议冲突', protocolConflict);

const freshAdmission = await inspectCommandReceipt({ ...command, commandId: 'cmd-new' }, async () => undefined);
check('未见命令才进入新候选路径', freshAdmission.status === 'new');

let invalidRejected = false;
let invalidPersistCalls = 0;
try {
  await commitCandidate({ ...command, baseRevision: 3 }, slot, candidate, async () => {
    invalidPersistCalls += 1;
    throw new Error('不应写入');
  });
} catch (error) { invalidRejected = error instanceof CommandContractError; }
check('错误 baseRevision 在持久化前拒绝', invalidRejected && invalidPersistCalls === 0);

let storageFailed = false;
try {
  await commitCandidate(command, slot, candidate, async () => { throw new Error('事务失败'); });
} catch (error) { storageFailed = error instanceof Error && error.message === '事务失败'; }
check('持久化失败不污染原存档', storageFailed && slot.revision === 4 && slot.state === state);

console.log(`\n${passed} pass, ${failed} fail`);
if (failed > 0) process.exitCode = 1;
