import assert from 'node:assert/strict';
import { makeAgentRetrievalItem, rankAgentRetrievalItems } from './agentRetriever';

const state = makeAgentRetrievalItem({ id: 'state', sourceKind: 'exact-state', title: '当前状态', content: '洛阳当前归属曹操。', source: 'state projection', score: 1, reason: '当前状态是唯一正式事实源' });
const memory = makeAgentRetrievalItem({ id: 'memory', sourceKind: 'turn-memory', title: '历史记忆', content: '此前曾与何进约盟。', source: 'memory-1', score: 0.91, reason: '历史证据，仅作参考' });
const lore = makeAgentRetrievalItem({ id: 'lore', sourceKind: 'worldbook', title: '世界书', content: '汉末世界边界。', source: 'sgk-world-boundary', score: 0.7, reason: '可编辑设定，不是状态事实' });

assert.equal(state.budgetCost, state.content.length);
assert.equal(state.status, 'hit');
assert.equal(state.confidence, 'high');
const ordered = rankAgentRetrievalItems([lore, memory, state], 100);
assert.deepEqual(ordered.items.map((item) => item.sourceKind), ['exact-state', 'turn-memory', 'worldbook']);
assert.equal(ordered.droppedIds.length, 0);
assert.match(ordered.policy, /exact-state/);
assert.ok(ordered.notes.some((note) => note.includes('当前周目状态优先')));

const tight = rankAgentRetrievalItems([state, memory, lore], state.budgetCost + 1);
assert.equal(tight.items[0]?.sourceKind, 'exact-state');
assert.deepEqual(tight.droppedIds, ['memory', 'lore']);
assert.ok(tight.notes.some((note) => note.includes('预算不足')));

const degraded = makeAgentRetrievalItem({ id: 'knowledge-error', sourceKind: 'game-knowledge', title: 'SAN14资料异常', content: '当前资料源暂时不可用。', source: 'SAN14 生成资料', score: 0, status: 'degraded', reason: '资料加载失败，已降级' });
assert.equal(degraded.status, 'degraded');
assert.equal(degraded.confidence, 'low');

console.log('agentRetriever: all pass');
