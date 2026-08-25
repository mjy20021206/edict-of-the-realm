import { compileMemoryContext, createMemoryRecord, DEFAULT_MEMORY_CONFIG, embedLocal, retrieveMemories } from './memoryEngine';

const alliance = createMemoryRecord({ id: 'm1', saveId: 's1', turn: 2, playerInput: '遣使何进结盟', narrative: '何进接受盟书，两军约为盟好。', createdAt: 2 });
const farming = createMemoryRecord({ id: 'm2', saveId: 's1', turn: 1, playerInput: '开发洛阳农田', narrative: '城外垦田，秋粮可期。', createdAt: 1 });
const earlyPact = createMemoryRecord({ id: 'm3', saveId: 's1', turn: 1, playerInput: '会盟', narrative: '与张绣会盟。', createdAt: 3 });
const latePact = createMemoryRecord({ id: 'm4', saveId: 's1', turn: 10, playerInput: '会盟', narrative: '与张绣会盟。', createdAt: 40 });
const decisive = createMemoryRecord({ id: 'm5', saveId: 's1', turn: 5, playerInput: '进军白马', narrative: '大军拔营启程，旌旗蔽日。粮道通畅，士卒振奋。阵斩敌将颜良，河北震动。', createdAt: 5 });
const checks: [string, boolean][] = [
  ['本地向量维度稳定', embedLocal('洛阳').length === 128],
  ['摘要保留玩家行动', alliance.summary.includes('遣使何进结盟')],
  ['摘要选句保留决定性结果', decisive.summary.includes('阵斩敌将颜良')],
  ['重要事件提升权重', alliance.importance > farming.importance],
  ['混合检索召回结盟', retrieveMemories([farming, alliance], '何进盟约', DEFAULT_MEMORY_CONFIG)[0]?.record.id === 'm1'],
  ['新近度在相关度持平时破平衡', retrieveMemories([earlyPact, latePact], '会盟', DEFAULT_MEMORY_CONFIG)[0]?.record.id === 'm4'],
  ['召回按回合升序呈现', (() => {
    const context = compileMemoryContext([
      { record: latePact, score: 0.9, keywordScore: 0.8, vectorScore: 0.8, recencyScore: 1 },
      { record: earlyPact, score: 0.7, keywordScore: 0.6, vectorScore: 0.6, recencyScore: 0.1 },
    ], 500);
    return context.indexOf('回合1') >= 0 && context.indexOf('回合1') < context.indexOf('回合10');
  })()],
  ['RAG 上下文带冲突裁定', compileMemoryContext([{ record: alliance, score: 0.8, keywordScore: 0.7, vectorScore: 0.8, recencyScore: 1 }], 500).includes('以当前状态为准')],
  ['关闭记忆时不召回', retrieveMemories([alliance], '何进', { ...DEFAULT_MEMORY_CONFIG, enabled: false }).length === 0],
];
for (const [name, passed] of checks) { if (!passed) throw new Error(`FAIL: ${name}`); console.log(`PASS ${name}`); }
