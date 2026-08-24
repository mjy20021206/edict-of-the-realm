/// <reference types="node" />
// runTurn.test.ts · Day3/Day5 turn 引擎自测（运行证据）
// 模式A：一次调用 mock gateway 验分离/应用/流式
// 模式B：序列 mock gateway 两次调用（叙述器+解析器）
// 运行：npx tsx src/engine/turn/runTurn.test.ts

import { runTurn } from './runTurn';
import { createInitialState } from '../state/initialState';
import type { ApiConfig, GenerateRequest, GenerateResult, LlmMessage, ModelGateway, TaskRoute } from '../llm/types';
import { LlmEmptyContentError } from '../llm/types';

// ===== mock gateway：单次固定响应 =====
class MockGateway implements ModelGateway {
  private readonly raw: string;
  private readonly deltas?: string[];
  private readonly shouldThrow?: Error;
  constructor(opts: { raw?: string; deltas?: string[]; throw?: Error }) {
    this.raw = opts.raw ?? '';
    this.deltas = opts.deltas;
    this.shouldThrow = opts.throw;
  }
  async generate(req: GenerateRequest): Promise<GenerateResult> {
    if (this.shouldThrow) throw this.shouldThrow;
    if (req.onContentDelta && this.deltas) {
      for (const d of this.deltas) req.onContentDelta(d);
    }
    return {
      content: this.raw,
      provider: 'deepseek',
      model: 'mock',
      usage: { promptTokens: 5, completionTokens: 8, totalTokens: 13 },
    };
  }
}

class RecordingGateway implements ModelGateway {
  lastRequest?: GenerateRequest;
  async generate(req: GenerateRequest): Promise<GenerateResult> {
    this.lastRequest = req;
    return {
      content: '记忆已接入叙事。',
      provider: 'deepseek',
      model: 'mock',
      usage: { promptTokens: 5, completionTokens: 5, totalTokens: 10 },
    };
  }
}

// ===== 序列 mock gateway：按调用顺序返回不同响应（模式B 两次调用测试用）=====
class SeqMockGateway implements ModelGateway {
  callCount = 0;
  private readonly responses: { raw?: string; deltas?: string[]; throw?: Error }[];
  constructor(responses: { raw?: string; deltas?: string[]; throw?: Error }[]) {
    this.responses = responses;
  }
  async generate(req: GenerateRequest): Promise<GenerateResult> {
    const r = this.responses[this.callCount++] ?? { raw: '' };
    if (r.throw) throw r.throw;
    if (req.onContentDelta && r.deltas) {
      for (const d of r.deltas) req.onContentDelta(d);
    }
    return {
      content: r.raw ?? '',
      provider: 'deepseek',
      model: 'mock',
      usage: { promptTokens: 5, completionTokens: 5, totalTokens: 10 },
    };
  }
}

// ===== 测试夹具 =====
const CONFIG: ApiConfig = {
  id: 't', name: 't', provider: 'deepseek',
  baseUrl: 'https://api.deepseek.com/v1', apiKey: 'sk', model: 'deepseek-chat',
};
const ROUTE: TaskRoute = { configId: 'default', temperature: 0.8, stream: true };

const RAW_WITH_PATCH = `黄巾贼众如潮水般涌向广宗城，张角立于阵前，挥旗作法。你率军坚守城门，箭矢如雨。

<UpdateVariable>
<analysis>
1. 城门告急，危机加深
2. 新增部下赵云
</analysis>
<JSONPatch>
[
  {"op":"replace","path":"/基础信息/当前危机","value":"黄巾猛攻城门，守军告急"},
  {"op":"add","path":"/人际/部下/赵云","value":{"姓名":"赵云","年龄":35,"官职":"白耳兵统领","职务":"前锋","武将能力":{"主义":"王道","五维":{"统率":85,"武力":96,"智力":75,"政治":65,"魅力":88},"阵型":{"鱼鳞":"A"}},"忠诚":70,"好感":0,"评价":"沉毅果敢"}}
]
</JSONPatch>
</UpdateVariable>`;

const RAW_PURE_NARRATIVE = `你于帐中筹划军机，夜风穿堂，烛火摇曳。未做变量更新。`;

export async function runTurnSelfTest(): Promise<{ ok: boolean; results: string[] }> {
  const results: string[] = [];
  let ok = true;
  const pass = (name: string, cond: boolean, extra = '') => {
    results.push(`${cond ? 'PASS' : 'FAIL'} ${name}${extra ? ' ' + extra : ''}`);
    if (!cond) ok = false;
  };

  const state0 = createInitialState();
  const emptyHistory: LlmMessage[] = [];

  // ===== 模式A =====
  // 1-3. 有 UpdateVariable 块
  const r1 = await runTurn({
    state: state0, history: emptyHistory, playerInput: '坚守城门',
    gateway: new MockGateway({ raw: RAW_WITH_PATCH }),
    config: CONFIG, route: ROUTE,
  });
  pass('1. narrative 剥离 UpdateVariable 块', !r1.narrative.includes('<UpdateVariable>') && !r1.narrative.includes('JSONPatch'), `-> "${r1.narrative.slice(0, 20)}..."`);
  pass('2. patches 解析出2条', r1.patches.length === 2, `-> ${r1.patches.length}条`);
  pass('3. applied=2 危机写回', r1.applied === 2 && r1.newState.基础信息.当前危机 === '黄巾猛攻城门，守军告急', `-> applied=${r1.applied} 危机=${r1.newState.基础信息.当前危机}`);

  // 4. 部下赵云新增
  const subs1 = (r1.newState.人际 as { 部下?: Record<string, unknown> })?.部下;
  pass('4. 部下赵云已新增', Boolean(subs1 && subs1.赵云), `-> ${subs1 ? Object.keys(subs1).join(',') : '空'}`);

  // 5. assistantMessage 只含正文
  pass('5. assistantMessage.content=narrative', r1.assistantMessage.content === r1.narrative && r1.assistantMessage.role === 'assistant');

  // 6. usage 透传
  pass('6. usage 透传', r1.usage?.totalTokens === 13, `-> ${r1.usage?.totalTokens}`);

  // 7. 原 state 不可变
  pass('7. 原 state 危机不变（不可变）', state0.基础信息.当前危机 === '暂无', `-> ${state0.基础信息.当前危机}`);

  // 8-9. 无 UpdateVariable 块
  const r2 = await runTurn({
    state: state0, history: emptyHistory, playerInput: '筹划军机',
    gateway: new MockGateway({ raw: RAW_PURE_NARRATIVE }),
    config: CONFIG, route: ROUTE,
  });
  pass('8. 无patch时 patches空 applied=0', r2.patches.length === 0 && r2.applied === 0, `-> ${r2.patches.length}/${r2.applied}`);
  pass('9. 无patch时 narrative=原文', r2.narrative === RAW_PURE_NARRATIVE, `-> "${r2.narrative.slice(0, 15)}..."`);

  // 10-11. 流式 onDelta 透传
  const deltas: string[] = [];
  await runTurn({
    state: state0, history: emptyHistory, playerInput: 'test',
    gateway: new MockGateway({ raw: '你好主公', deltas: ['你', '好', '主公'] }),
    config: CONFIG, route: ROUTE,
    onDelta: (d) => deltas.push(d),
  });
  pass('10. 流式 onDelta 回调3次', deltas.length === 3, `-> ${deltas.length}次`);
  pass('11. 流式分段拼接正确', deltas.join('') === '你好主公', `-> "${deltas.join('')}"`);

  // 12. 空内容异常
  let threwEmpty = false;
  try {
    await runTurn({
      state: state0, history: emptyHistory, playerInput: 'x',
      gateway: new MockGateway({ throw: new LlmEmptyContentError('空', { totalTokens: 1 }) }),
      config: CONFIG, route: ROUTE,
    });
  } catch (e) {
    threwEmpty = e instanceof LlmEmptyContentError;
  }
  pass('12. 空内容异常向上抛', threwEmpty);

  // 13. 坏 patch 让整批回滚，但叙事仍保留
  const RAW_BAD_PATCH = `正文ok

<UpdateVariable>
<analysis>坏patch</analysis>
<JSONPatch>
[
  {"op":"replace","path":"/不存在的容器/x","value":1},
  {"op":"replace","path":"/基础信息/当前危机","value":"不应半提交"}
]
</JSONPatch>
</UpdateVariable>`;
  const r3 = await runTurn({
    state: state0, history: emptyHistory, playerInput: 'x',
    gateway: new MockGateway({ raw: RAW_BAD_PATCH }),
    config: CONFIG, route: ROUTE,
  });
  pass('13. 坏patch整批回滚且正文保留', r3.errors.length >= 1 && r3.applied === 0 && r3.newState === state0 && r3.narrative === '正文ok', `-> errors=${r3.errors.length} applied=${r3.applied}`);

  // 14-15. history 不被修改
  const hist: LlmMessage[] = [{ role: 'user', content: '前情' }, { role: 'assistant', content: '前答' }];
  const r4 = await runTurn({
    state: state0, history: hist, playerInput: '继续',
    gateway: new MockGateway({ raw: '继续叙述' }),
    config: CONFIG, route: ROUTE,
  });
  pass('14. history 不被修改（纯函数）', hist.length === 2, `-> len=${hist.length}`);
  pass('15. assistantMessage 可追加进历史', r4.assistantMessage.content === '继续叙述', `-> "${r4.assistantMessage.content}"`);

  // ===== 模式B（Day5）=====
  // 16-19. 叙述器+解析器两次调用
  const gwB = new SeqMockGateway([
    { raw: '黄巾贼攻城，你坚守不出，城门岿然。' },
    { raw: '<UpdateVariable><JSONPatch>[{"op":"replace","path":"/势力/阵营动态","value":"整军固守"}]</JSONPatch></UpdateVariable>' },
  ]);
  const rB = await runTurn({
    state: state0, history: emptyHistory, playerInput: '坚守',
    gateway: gwB, config: CONFIG, route: ROUTE, mode: 'B',
  });
  pass('16. 模式B narrative=叙述器正文', rB.narrative === '黄巾贼攻城，你坚守不出，城门岿然。', `-> "${rB.narrative.slice(0, 12)}"`);
  pass('17. 模式B patches=1 势力动态写回', rB.patches.length === 1 && rB.newState.势力.阵营动态 === '整军固守', `-> ${rB.patches.length}/${rB.newState.势力.阵营动态}`);
  pass('18. 模式B usage合并两次(10+10=20)', rB.usage?.totalTokens === 20, `-> ${rB.usage?.totalTokens}`);
  pass('19. 模式B gateway调用2次', gwB.callCount === 2, `-> ${gwB.callCount}次`);

  // 20. 模式B 解析器返回空（无变化）-> patches 空，正文保留
  const gwB2 = new SeqMockGateway([
    { raw: '你于帐中读书，无事发生。' },
    { raw: '<UpdateVariable><JSONPatch>[]</JSONPatch></UpdateVariable>' },
  ]);
  const rB2 = await runTurn({
    state: state0, history: emptyHistory, playerInput: '读书',
    gateway: gwB2, config: CONFIG, route: ROUTE, mode: 'B',
  });
  pass('20. 模式B 解析器空数组 patches=0', rB2.patches.length === 0 && rB2.narrative === '你于帐中读书，无事发生。', `-> ${rB2.patches.length}patches`);

  // 21. 模式B 叙述器流式回调（第一次调用）
  const bDeltas: string[] = [];
  const gwB3 = new SeqMockGateway([
    { raw: '流式正文', deltas: ['流', '式', '正文'] },
    { raw: '<UpdateVariable><JSONPatch>[]</JSONPatch></UpdateVariable>' },
  ]);
  await runTurn({
    state: state0, history: emptyHistory, playerInput: 'x',
    gateway: gwB3, config: CONFIG, route: ROUTE, mode: 'B',
    onDelta: (d) => bDeltas.push(d),
  });
  pass('21. 模式B 流式仅叙述器段回调', bDeltas.length === 3 && bDeltas.join('') === '流式正文', `-> ${bDeltas.length}次 "${bDeltas.join('')}"`);

  // 22. RAG 召回上下文必须进入实际发给模型的 system message。
  const ragGateway = new RecordingGateway();
  const ragMarker = '[RAG_TEST] 洛阳粮道曾在上月中断';
  await runTurn({
    state: state0, history: emptyHistory, playerInput: '回忆粮道',
    gateway: ragGateway, config: CONFIG, route: ROUTE, memoryContext: ragMarker,
  });
  const ragSystemMessage = ragGateway.lastRequest?.messages.find((message) => message.role === 'system')?.content ?? '';
  pass('22. RAG 记忆进入模型 system message', ragSystemMessage.includes(ragMarker));

  // 23. 世界书上下文与记忆分块注入，并把选择 Trace 原样交还诊断层。
  const loreGateway = new RecordingGateway();
  const loreMarker = '【世界书命中】\n洛阳为汉廷中枢。';
  const loreTrace = [{ entryId: 'luoyang', entryName: '洛阳', status: 'selected' as const, matchedKeywords: ['洛阳'], estimatedChars: 9, reason: '命中：洛阳' }];
  const loreResult = await runTurn({
    state: state0, history: emptyHistory, playerInput: '去洛阳',
    gateway: loreGateway, config: CONFIG, route: ROUTE, loreContext: loreMarker, loreTrace,
  });
  const loreSystemMessage = loreGateway.lastRequest?.messages.find((message) => message.role === 'system')?.content ?? '';
  pass('23. Lore 进入模型且返回 Trace', loreSystemMessage.includes(loreMarker) && loreResult.loreTrace === loreTrace);

  results.push(`\n=== runTurn 自测: ${ok ? 'ALL PASS' : 'SOME FAIL'} ===`);
  return { ok, results };
}

const isMain = typeof process !== 'undefined' && process.argv[1]?.includes('runTurn.test');
if (isMain) {
  (async () => {
    const t = await runTurnSelfTest();
    t.results.forEach((r) => console.log(r));
    process.exit(t.ok ? 0 : 1);
  })();
}
