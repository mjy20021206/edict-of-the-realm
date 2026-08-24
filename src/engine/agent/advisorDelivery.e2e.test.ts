/// <reference types="node" />

import assert from 'node:assert/strict';
import { resolveDevAction } from '@/engine/devActions';
import { DEFAULT_MEMORY_CONFIG, createMemoryRecord } from '@/engine/memory/memoryEngine';
import { createInitialState } from '@/engine/state/initialState';
import { commitDevAction } from '@/engine/workflows/commitDevAction';
import { selectRecentCommandReceipts } from '@/storage/commandHistory';
import { commitCandidate, inspectCommandReceipt, type CommittedFact } from '@/storage/commitKernel';
import { defaultLoreProfile } from '@/storage/loreRepository';
import { readSaveSlot } from '@/storage/saveContract';
import type { SaveSlot } from '@/storage/saveManager';
import { runAdvisorAgent } from './advisorAgent';
import { commitConfirmedAgentProposal, type ConfirmedAgentProposalPorts } from './commitConfirmedAgentProposal';

const saveId = 'advisor-delivery-e2e';
const state = createInitialState();
state.主角.姓名 = '曹操';
state.主角.所在地域 = '洛阳';
state.势力.阵营名 = '曹操';
state.经济.储备_金 = 500;
state.属地.洛阳 = {
  _户数: 1_000,
  _人口: 5_000,
  _耕地面积: 3_000,
  _亩产: 2,
  _总产量: 6_000,
  商业值: 720,
  开发率: 0.65,
  动向: '整顿市廛',
  归属阵营: '曹操',
  郡: {},
};

let persistedSlot: SaveSlot = {
  id: saveId,
  name: '军师交付验收',
  state,
  history: [],
  createdAt: 1,
  updatedAt: 1,
  revision: 7,
};
const committedFacts = new Map<string, CommittedFact>();
const memory = createMemoryRecord({
  id: 'advisor-e2e-memory',
  saveId,
  turn: 2,
  playerInput: '与何进约盟',
  narrative: '双方约定互不侵犯，并共同关注黄巾余部。',
  createdAt: 2,
});

const initialSnapshot = JSON.stringify(persistedSlot.state);
const readonlyResult = await runAdvisorAgent({
  query: '此前与何进的盟约是什么？黄巾之乱的世界背景如何？',
  saveId,
  state: persistedSlot.state,
  revision: persistedSlot.revision,
  memories: [memory],
  memoryConfig: DEFAULT_MEMORY_CONFIG,
  loreProfile: defaultLoreProfile(),
});

assert.equal(JSON.stringify(persistedSlot.state), initialSnapshot, '只读问策不得修改正式状态');
assert.ok(readonlyResult.evidence.some((item) => item.tool === 'search_memory' && item.content.includes('互不侵犯')), 'RAG 应召回当前周目记忆');
assert.ok(readonlyResult.evidence.some((item) => item.tool === 'search_worldbook' && item.content.includes('黄巾起事')), 'RAG 应召回世界书');
assert.equal(readonlyResult.proposal, undefined, '只读问策不得生成可提交提案');

const simulationResult = await runAdvisorAgent({
  query: '预演开发洛阳需要多少资源？',
  saveId,
  state: persistedSlot.state,
  revision: persistedSlot.revision,
  memories: [memory],
  memoryConfig: DEFAULT_MEMORY_CONFIG,
  loreProfile: defaultLoreProfile(),
});

assert.equal(JSON.stringify(persistedSlot.state), initialSnapshot, '动作预演不得提前改变正式状态');
assert.equal(simulationResult.proposal?.status, 'awaiting-confirmation');
assert.equal(simulationResult.proposal?.expectedRevision, 7);
assert.equal(simulationResult.simulation?.resourceDelta.gold, -100);

const inspect: ConfirmedAgentProposalPorts['inspect'] = (command) => inspectCommandReceipt(
  command,
  async (id) => committedFacts.get(id),
);
const persistCandidate: typeof commitCandidate = (command, base, candidate) => commitCandidate(
  command,
  base,
  candidate,
  async (next, fact) => {
    assert.equal(persistedSlot.revision, fact.baseRevision, '内存持久化端口也必须执行 revision CAS');
    persistedSlot = structuredClone(next);
    committedFacts.set(fact.id, structuredClone(fact));
    return { status: 'committed', slot: persistedSlot, fact };
  },
);
const ports: ConfirmedAgentProposalPorts = {
  inspect,
  commitDev: (command, base, actionId, cityName) => commitDevAction(command, base, actionId, cityName, {
    inspect,
    resolve: resolveDevAction,
    commit: persistCandidate,
    load: async () => structuredClone(persistedSlot),
  }),
  commitMilitary: async () => { throw new Error('本验收不应进入军务提交'); },
};

const proposal = simulationResult.proposal;
assert.ok(proposal, '预演必须产生提案');
const commitResult = await commitConfirmedAgentProposal(
  { ...proposal, status: 'confirmed' },
  persistedSlot,
  Date.now(),
  ports,
);
assert.equal(commitResult.ok, true, '玩家确认后应获得 Save ACK');
assert.equal(persistedSlot.revision, 8, '确认提交后 revision 应递增');
assert.equal(persistedSlot.state.经济.储备_金, 400, '真实内政公式应扣除金钱');
assert.ok(persistedSlot.state.属地.洛阳.开发率 > 0.65, '真实内政公式应更新城池开发率');

const reloadedSlot = await readSaveSlot(structuredClone(persistedSlot));
const [receipt] = selectRecentCommandReceipts([...committedFacts.values()], saveId, 1);
assert.equal(reloadedSlot.revision, 8, '重载应恢复已提交 revision');
assert.equal(reloadedSlot.state.经济.储备_金, 400, '重载应恢复已提交状态');
assert.equal(receipt?.resultRevision, 8, '重载后的最近军令回执应指向同一 revision');
assert.equal(receipt?.factType, 'development');

const fallbackSnapshot = JSON.stringify(reloadedSlot.state);
const fallbackResult = await runAdvisorAgent({
  query: '洛阳现状如何？',
  saveId,
  state: reloadedSlot.state,
  revision: reloadedSlot.revision,
  memories: [memory],
  memoryConfig: DEFAULT_MEMORY_CONFIG,
  loreProfile: defaultLoreProfile(),
  gateway: { async generate() { throw Object.assign(new Error('sensitive upstream detail'), { code: 'upstream' }); } },
  config: { id: 'e2e-fallback', name: 'server', provider: 'custom', baseUrl: 'https://invalid.local', apiKey: 'never-log-this', model: 'fallback-model' },
});
assert.equal(fallbackResult.mode, 'local', '上游失败应回退本地证据摘要');
assert.equal(fallbackResult.promptTrace.status, 'fallback');
assert.equal(JSON.stringify(reloadedSlot.state), fallbackSnapshot, '上游失败不得污染正式状态');
assert.ok(!JSON.stringify(fallbackResult.promptTrace).includes('never-log-this'), 'Trace 不得泄露密钥');

console.log('advisorDelivery.e2e: read/RAG/simulate/confirm/reload/fallback passed');
