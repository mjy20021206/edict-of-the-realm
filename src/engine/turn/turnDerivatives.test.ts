import { createInitialState } from '../state/initialState';
import type { RunTurnResult } from './runTurn';
import { persistTurnDerivatives } from './turnDerivatives';
import type { SaveSlot, TurnSnapshot } from '../../storage/saveManager';
import type { MemoryRecord } from '../memory/memoryEngine';

const state = createInitialState();
const slot: SaveSlot = {
  id: 'save-derivatives', name: '派生测试', state, createdAt: 1, updatedAt: 1, revision: 8,
};
const runResult: RunTurnResult = {
  narrative: '洛阳城中传来军报。', newState: structuredClone(state), applied: 0,
  errors: [], patches: [], assistantMessage: { role: 'assistant', content: '洛阳城中传来军报。' },
};
const config = { enabled: true, autoSummarize: true, vectorSearch: true, topK: 4, minScore: 0.08, maxContextChars: 1400 };

const memories: MemoryRecord[] = [];
const snapshots: TurnSnapshot[] = [];
const basePorts = {
  embed: async () => ({ vectors: [[0.1, 0.2]], model: 'remote-test-v1' }),
  putMemory: async (record: MemoryRecord) => { memories.push(record); },
  writeSnapshot: async (snapshot: TurnSnapshot) => { snapshots.push(snapshot); },
};

const first = await persistTurnDerivatives({
  slot, result: runResult, playerInput: '查看军报', beforeState: state, memoryConfig: config,
  commitRevision: 9, commitFactId: 'save-derivatives#fact-9',
}, basePorts);
if (first.memory !== 'written' || first.snapshot !== 'written') throw new Error('正常派生写入失败');
if (memories[0]?.id !== 'save-derivatives#memory-9' || memories[0]?.sourceRevision !== 9 || memories[0]?.sourceFactId !== 'save-derivatives#fact-9') {
  throw new Error('Memory 未绑定提交 revision/fact');
}
if (snapshots[0]?.id !== 'save-derivatives#9' || snapshots[0]?.turn !== 9) throw new Error('快照未绑定提交 revision');

const remoteFailed = await persistTurnDerivatives({
  slot, result: runResult, playerInput: '继续观察', beforeState: state, memoryConfig: config, commitRevision: 10,
}, {
  ...basePorts,
  embed: async () => { throw new Error('embedding offline'); },
});
if (remoteFailed.memory !== 'written' || remoteFailed.memoryRecord?.embeddingModel !== 'local-feature-v1' || remoteFailed.warnings.length !== 1) {
  throw new Error('Embedding 降级策略失败');
}

const memoryFailed = await persistTurnDerivatives({
  slot, result: runResult, playerInput: '写入失败', beforeState: state, memoryConfig: config, commitRevision: 11,
}, {
  ...basePorts,
  putMemory: async () => { throw new Error('quota'); },
});
if (memoryFailed.memory !== 'degraded' || memoryFailed.snapshot !== 'written') throw new Error('Memory 失败污染快照');

const snapshotFailed = await persistTurnDerivatives({
  slot, result: runResult, playerInput: '快照失败', beforeState: state, memoryConfig: null, commitRevision: 12,
}, {
  ...basePorts,
  writeSnapshot: async () => { throw new Error('snapshot unavailable'); },
});
if (snapshotFailed.memory !== 'skipped' || snapshotFailed.snapshot !== 'degraded') throw new Error('快照降级策略失败');

const skipped = await persistTurnDerivatives({
  slot: null, result: runResult, playerInput: '临时试玩', beforeState: state, memoryConfig: config,
}, basePorts);
if (skipped.memory !== 'skipped' || skipped.snapshot !== 'skipped') throw new Error('无正式存档不应写派生数据');

console.log('turnDerivatives: all pass');
