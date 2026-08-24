import { compileMemoryContext, createMemoryRecord, DEFAULT_MEMORY_CONFIG, embedLocal, retrieveMemories } from './memoryEngine';

const alliance = createMemoryRecord({ id: 'm1', saveId: 's1', turn: 2, playerInput: '遣使何进结盟', narrative: '何进接受盟书，两军约为盟好。', createdAt: 2 });
const farming = createMemoryRecord({ id: 'm2', saveId: 's1', turn: 1, playerInput: '开发洛阳农田', narrative: '城外垦田，秋粮可期。', createdAt: 1 });
const checks: [string, boolean][] = [
  ['本地向量维度稳定', embedLocal('洛阳').length === 128],
  ['摘要保留玩家行动', alliance.summary.includes('遣使何进结盟')],
  ['重要事件提升权重', alliance.importance > farming.importance],
  ['混合检索召回结盟', retrieveMemories([farming, alliance], '何进盟约', DEFAULT_MEMORY_CONFIG)[0]?.record.id === 'm1'],
  ['RAG 上下文带冲突裁定', compileMemoryContext([{ record: alliance, score: 0.8, keywordScore: 0.7, vectorScore: 0.8 }], 500).includes('以当前状态为准')],
  ['关闭记忆时不召回', retrieveMemories([alliance], '何进', { ...DEFAULT_MEMORY_CONFIG, enabled: false }).length === 0],
];
for (const [name, passed] of checks) { if (!passed) throw new Error(`FAIL: ${name}`); console.log(`PASS ${name}`); }
