/// <reference types="node" />

import { createInitialState } from '../engine/state/initialState';
import type { RunTurnResult } from '../engine/turn/runTurn';
import type { SaveSlot } from './saveManager';
import type { CommitResult, GameCommand } from './commitKernel';
import { commitTurn, TurnWritebackRejectedError } from './turnCommit';

const state = createInitialState();
const nextState = structuredClone(state);
nextState.基础信息.当前危机 = '黄巾猛攻城门';
const baseSlot: SaveSlot = {
  id: 'save-test',
  name: '测试周目',
  state,
  history: [{ role: 'assistant', content: '开场' }],
  createdAt: 1,
  updatedAt: 1,
  revision: 4,
};

const result = (errors: string[] = []): RunTurnResult => ({
  narrative: '城头矢石如雨。',
  newState: errors.length > 0 ? state : nextState,
  applied: errors.length > 0 ? 0 : 1,
  errors,
  patches: errors.length > 0 ? [] : [{ op: 'replace', path: '/基础信息/当前危机', value: '黄巾猛攻城门' }],
  usage: { totalTokens: 20 },
  assistantMessage: { role: 'assistant', content: '城头矢石如雨。' },
});

const checks: Array<[string, boolean, string?]> = [];
let persisted: SaveSlot | undefined;
let receivedCommand: GameCommand | undefined;
const command: GameCommand = { commandId: 'turn-fixed', saveId: baseSlot.id, baseRevision: 4, type: 'narrative.turn', actor: 'player', source: 'ui', createdAt: 1, payload: { playerInput: '坚守城门' } };
const commit = async (cmd: GameCommand, slot: SaveSlot, candidate: Parameters<NonNullable<Parameters<typeof commitTurn>[0]['commit']>>[2]): Promise<CommitResult> => {
  receivedCommand = cmd;
  persisted = { ...slot, state: candidate.state, history: candidate.history, revision: slot.revision + 1 };
  return {
    status: 'committed', slot: persisted,
    fact: { id: 'fact', factId: 'fact-5', commandId: cmd.commandId, fingerprint: 'fp', saveId: slot.id, baseRevision: 4, resultRevision: 5, commandType: cmd.type, actor: cmd.actor, source: cmd.source, summary: candidate.summary, factType: candidate.factType, factPayload: candidate.factPayload, importance: candidate.importance ?? '常', committedAt: 2 },
  };
};
const committed = await commitTurn({
  slot: baseSlot,
  beforeHistory: baseSlot.history ?? [],
  playerInput: '坚守城门',
  result: result(),
  command,
  commit,
});
checks.push(['成功回合 state/history/revision 一起提交', committed.state === nextState && committed.history.length === 3 && committed.slot?.revision === 5]);
checks.push(['持久层收到同一提交', persisted?.state.基础信息.当前危机 === '黄巾猛攻城门' && persisted.history?.at(-1)?.content === '城头矢石如雨。' && persisted.revision === 5]);
checks.push(['回合携带稳定 commandId 与 base revision', receivedCommand?.commandId === 'turn-fixed' && receivedCommand.baseRevision === 4]);
checks.push(['原 slot 未被提前修改', baseSlot.revision === 4 && baseSlot.state === state && baseSlot.history?.length === 1]);

let rejected = false;
let rejectedPersistCalls = 0;
try {
  await commitTurn({
    slot: baseSlot,
    beforeHistory: baseSlot.history ?? [],
    playerInput: '坚守城门',
    result: result(['越权写入']),
    command,
    commit: async (cmd, slot, candidate) => { rejectedPersistCalls += 1; return commit(cmd, slot, candidate); },
  });
} catch (error) {
  rejected = error instanceof TurnWritebackRejectedError
    && error.errors[0] === '越权写入'
    && error.narrative === '城头矢石如雨。';
}
checks.push(['patch 拒绝时不写存档', rejected && rejectedPersistCalls === 0]);
checks.push(['patch 拒绝不推进原 revision/history', baseSlot.revision === 4 && baseSlot.history?.length === 1]);

let storageFailed = false;
try {
  await commitTurn({
    slot: baseSlot,
    beforeHistory: baseSlot.history ?? [],
    playerInput: '坚守城门',
    result: result(),
    command,
    commit: async () => { throw new Error('磁盘写入失败'); },
  });
} catch (error) {
  storageFailed = error instanceof Error && error.message === '磁盘写入失败';
}
checks.push(['持久化失败向上抛出', storageFailed]);
checks.push(['持久化失败不污染原 slot', baseSlot.revision === 4 && baseSlot.state === state && baseSlot.history?.length === 1]);

const memoryOnly = await commitTurn({
  slot: null,
  beforeHistory: [],
  playerInput: '观望',
  result: result(),
  commit: async () => { throw new Error('不应调用'); },
});
checks.push(['无 slot 时仍可形成内存提交', memoryOnly.slot === null && memoryOnly.state === nextState && memoryOnly.history.length === 2]);
const committedFact = committed.commit?.fact;
checks.push(['提交候选包含 Lore Trace 与正文事实', Boolean(committedFact && Array.isArray((committedFact.factPayload as { loreTrace?: unknown[] }).loreTrace) && committedFact.factType === 'narrative-turn')]);

let failures = 0;
for (const [name, passed, detail] of checks) {
  console.log(passed ? 'PASS' : 'FAIL', name, detail ?? '');
  if (!passed) failures += 1;
}
console.log(`\n${checks.length - failures} pass, ${failures} fail`);
process.exit(failures === 0 ? 0 : 1);
