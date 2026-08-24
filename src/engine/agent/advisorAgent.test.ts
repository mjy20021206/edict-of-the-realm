import { createInitialState } from '@/engine/state/initialState';
import assert from 'node:assert/strict';
import { DEFAULT_MEMORY_CONFIG, createMemoryRecord } from '@/engine/memory/memoryEngine';
import { buildLocalPlan, runAdvisorAgent } from './advisorAgent';
import { defaultLoreProfile } from '@/storage/loreRepository';
import { advisorResultCache } from './advisorResultCache';

let passed = 0;
let failed = 0;
function check(label: string, condition: boolean) {
  if (condition) { passed += 1; console.log('PASS', label); }
  else { failed += 1; console.error('FAIL', label); }
}

advisorResultCache.clear();

const cityPlan = buildLocalPlan('洛阳现在归谁，应当如何经营？');
check('明确城池时选择城池工具', cityPlan.tools.includes('inspect_city') && cityPlan.cityName === '洛阳');

const memoryPlan = buildLocalPlan('此前与何进的盟约是什么？');
check('历史问题选择记忆检索', memoryPlan.tools.includes('search_memory'));

const knowledgePlan = buildLocalPlan('曹操的个性和战法是什么？');
check('人物问题选择游戏知识库', knowledgePlan.tools.includes('search_knowledge'));

const lorePlan = buildLocalPlan('黄巾之乱的世界背景是什么？');
check('世界设定问题选择世界书', lorePlan.tools.includes('search_worldbook'));

const simulationPlan = buildLocalPlan('预演开发洛阳需要多少资源？');
check('明确预演意图才选择模拟工具', simulationPlan.tools.includes('simulate_command') && simulationPlan.simulationCommand?.type === 'dev');

const state = createInitialState();
state.主角.姓名 = '曹操';
state.主角.所在地域 = '洛阳';
state.势力.阵营名 = '曹操';
state.属地.洛阳 = {
  _户数: 1000, _人口: 5000, _耕地面积: 3000, _亩产: 2, _总产量: 6000,
  商业值: 720, 开发率: 0.65, 动向: '整顿市廛', 归属阵营: '曹操', 郡: {},
};
state.经济.储备_金 = 500;
const memory = createMemoryRecord({
  id: 'memory-1', saveId: 'save-1', turn: 2, playerInput: '与何进约盟', narrative: '双方约定互不侵犯。', createdAt: 1,
});
const before = JSON.stringify(state);
const result = await runAdvisorAgent({
  query: '此前与何进的盟约是什么，洛阳现状如何？', saveId: 'save-1', state, memories: [memory], memoryConfig: DEFAULT_MEMORY_CONFIG, loreProfile: defaultLoreProfile(),
});
check('Agent 始终读取实时状态', result.evidence.some((item) => item.tool === 'read_state'));
check('Agent 召回当前周目记忆', result.evidence.some((item) => item.tool === 'search_memory' && item.content.includes('互不侵犯')));
check('Agent 检查明确城池', result.evidence.some((item) => item.tool === 'inspect_city' && item.content.includes('商业 720')));
check('Agent 返回 Agentic RAG 路由', result.ragPlan.targets.includes('turn-memory') && result.ragPlan.targets.includes('game-knowledge'));
check('无模型时提供本地回答', result.mode === 'local' && result.answer.includes('不会直接改动'));
check('只读 Agent 不修改状态', JSON.stringify(state) === before);
check('结果带检索裁定 Trace', result.retrieval.notes.some((note) => note.includes('当前周目状态优先')) && result.retrieval.usedChars > 0);
check('普通问询不创建动作提案', !result.simulation && !result.proposal);
check('军师结果携带公开上下文 Trace', result.context.some((trace) => trace.source === 'state' && trace.revision === 0) && result.context.some((trace) => trace.source === 'memory'));
check('本地军师 Trace 不含模型正文', result.promptTrace.attempts[0]?.stage === 'local-router' && JSON.stringify(result.promptTrace).includes('互不侵犯') === false);
check('普通问询首次结果标记缓存未命中', result.retrieval.cache.status === 'miss');

const cachedResult = await runAdvisorAgent({
  query: '此前与何进的盟约是什么，洛阳现状如何？', saveId: 'save-1', state, memories: [memory], memoryConfig: DEFAULT_MEMORY_CONFIG, loreProfile: defaultLoreProfile(),
});
check('同 revision 同配置普通问询命中短期缓存', cachedResult.retrieval.cache.status === 'hit');
check('缓存命中生成独立脱敏 Trace', cachedResult.promptTrace.status === 'cache-hit' && cachedResult.promptTrace.attempts.length === 0);

const loreResult = await runAdvisorAgent({
  query: '黄巾之乱的世界背景是什么？', saveId: 'save-1', state, memories: [], memoryConfig: DEFAULT_MEMORY_CONFIG, loreProfile: defaultLoreProfile(),
});
check('Agent 召回可编辑世界书', loreResult.evidence.some((item) => item.tool === 'search_worldbook' && item.content.includes('黄巾起事')));

const simulatedResult = await runAdvisorAgent({
  query: '预演开发洛阳需要多少资源？', saveId: 'save-1', state, revision: 7, memories: [], memoryConfig: DEFAULT_MEMORY_CONFIG,
});
check('Agent 预演返回资源变化', simulatedResult.simulation?.status === 'simulated' && simulatedResult.simulation.resourceDelta.gold === -100);
check('Agent 预演创建 revision 绑定提案', simulatedResult.proposal?.status === 'awaiting-confirmation' && simulatedResult.proposal.expectedRevision === 7);
check('预演结果也携带检索 Trace', simulatedResult.retrieval.rounds >= 1 && simulatedResult.evidence.some((item) => item.tool === 'simulate_command'));
check('Agent 预演不修改状态', JSON.stringify(state) === before);
check('预演明确绕过短期缓存', simulatedResult.retrieval.cache.status === 'bypassed');

const rejectedSimulation = await runAdvisorAgent({
  query: '预演在许昌征兵需要多少资源？', saveId: 'save-1', state, revision: 7, memories: [], memoryConfig: DEFAULT_MEMORY_CONFIG,
});
check('规则拒绝的预演不会成为待确认提案', rejectedSimulation.simulation?.status === 'rejected' && rejectedSimulation.proposal?.status === 'rejected');

let remoteCalls = 0;
const remoteResult = await runAdvisorAgent({
  query: '洛阳现状如何？', saveId: 'trace-save', state, revision: 3, memories: [], memoryConfig: DEFAULT_MEMORY_CONFIG,
  gateway: {
    async generate() {
      remoteCalls += 1;
      return remoteCalls === 1
        ? { content: '{"tools":["read_state","inspect_city"],"cityName":"洛阳","memoryQuery":"洛阳","knowledgeQuery":"洛阳","reason":"核对城情"}', provider: 'custom' as const, model: 'trace-model' }
        : { content: '洛阳宜先整顿市廛。', provider: 'custom' as const, model: 'trace-model' };
    },
  },
  config: { id: 'agent-trace-config', name: '不应进入 Trace', provider: 'custom', baseUrl: 'https://private.invalid', apiKey: 'private-key', model: 'private-model' },
});
check('模型军师记录规划与回答两个脱敏 Trace', remoteResult.mode === 'llm' && remoteResult.promptTrace.attempts.length === 2 && remoteResult.promptTrace.attempts.every((attempt) => attempt.status === 'completed'));
check('模型 Trace 不泄露密钥或问题正文', !JSON.stringify(remoteResult.promptTrace).includes('private-key') && !JSON.stringify(remoteResult.promptTrace).includes('洛阳现状如何'));

let overreachCalls = 0;
const overreachResult = await runAdvisorAgent({
  query: '洛阳现状如何？', saveId: 'policy-save', state, revision: 3, memories: [], memoryConfig: DEFAULT_MEMORY_CONFIG,
  gateway: {
    async generate() {
      overreachCalls += 1;
      return overreachCalls === 1
        ? { content: '{"tools":["read_state","simulate_command"],"reason":"错误请求预演"}', provider: 'custom' as const, model: 'policy-model' }
        : { content: '洛阳当前市廛仍待整顿。', provider: 'custom' as const, model: 'policy-model' };
    },
  },
  config: { id: 'agent-policy-config', name: '服务端', provider: 'custom', baseUrl: 'https://private.invalid', apiKey: 'private-key', model: 'private-model' },
});
check('模型无预演意图时不得越权请求模拟', !overreachResult.simulation && !overreachResult.proposal && !overreachResult.evidence.some((item) => item.tool === 'simulate_command'));

const fallbackResult = await runAdvisorAgent({
  query: '曹操的个性和战法是什么？', saveId: 'fallback-save', state, revision: 4, memories: [], memoryConfig: DEFAULT_MEMORY_CONFIG,
  gateway: { async generate() { throw Object.assign(new Error('上游失败'), { code: 'upstream_failed' }); } },
  config: { id: 'agent-fallback-config', name: '服务端', provider: 'custom', baseUrl: 'https://private.invalid', apiKey: 'private-key', model: 'private-model' },
});
check('模型失败明确转本地并记录安全错误码', fallbackResult.mode === 'local' && fallbackResult.promptTrace.status === 'fallback' && fallbackResult.promptTrace.attempts[0]?.failureCode === 'upstream_failed');

const chromaResult = await runAdvisorAgent({
  query: '曹操的个性和战法是什么？', saveId: 'chroma-save', state, revision: 4, memories: [], memoryConfig: DEFAULT_MEMORY_CONFIG,
  knowledgeRag: { async querySan14() { return { collectionRevision: '42', hits: [{ chunkId: 'san14:caocao:0', documentId: 'caocao', title: '曹操', content: '曹操：个性为霸道，战法为虚实。', score: 0.91, vectorScore: 0.88, keywordScore: 1 }] }; } },
});
check('静态知识优先走 Chroma RAG 并保留来源', chromaResult.evidence.some((item) => item.tool === 'search_knowledge' && item.content.includes('虚实') && item.source.includes('Chroma')));

const chromaFallback = await runAdvisorAgent({
  query: '曹操的个性和战法是什么？', saveId: 'chroma-fallback', state, revision: 4, memories: [], memoryConfig: DEFAULT_MEMORY_CONFIG,
  knowledgeRag: { async querySan14() { throw new Error('RAG offline'); } },
});
check('Chroma 不可用时知识工具明确降级', chromaFallback.retrieval.degradedSources.includes('search_knowledge'));

const lowRelevanceFallback = await runAdvisorAgent({
  query: '曹操的个性和战法是什么？', saveId: 'chroma-low-score', state, revision: 4, memories: [], memoryConfig: DEFAULT_MEMORY_CONFIG,
  knowledgeRag: { async querySan14() { return { collectionRevision: '43', hits: [{ chunkId: 'san14:weak:0', documentId: 'weak', title: '无关资料', content: '不相关的泛战法。', score: 0.12, vectorScore: 0.2, keywordScore: 0.05 }] }; } },
});
check('低相关 Chroma 结果不进入证据并回退本地精确资料', lowRelevanceFallback.evidence.some((item) => item.tool === 'search_knowledge' && item.content.includes('曹操') && !item.content.includes('不相关的泛战法。')));

const cancelled = new AbortController();
cancelled.abort();
await assert.rejects(
  runAdvisorAgent({
    query: '洛阳现状如何？', saveId: 'cancel-save', state, revision: 5, memories: [], memoryConfig: DEFAULT_MEMORY_CONFIG,
    gateway: { async generate() { throw new Error('aborted'); } },
    config: { id: 'agent-cancel-config', name: '服务端', provider: 'custom', baseUrl: 'https://private.invalid', apiKey: 'private-key', model: 'private-model' }, signal: cancelled.signal,
  }),
);
check('取消请求向上抛出且不降级为正式结果', true);

console.log(`\n${passed} pass, ${failed} fail`);
if (failed) process.exit(1);
