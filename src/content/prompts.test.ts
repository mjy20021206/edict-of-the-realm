import assert from 'node:assert/strict';
import { buildOpeningNarrative, compileIdentityPrompt, compileMessages } from './prompts';
import { createInitialState } from '@/engine/state/initialState';
import type { GameState } from '@/engine/state/schema';

function stateWith(patch: {
  标题?: string; 年份?: number; 月份?: number; 当前危机?: string;
  姓名?: string; 所在地域?: string; 主义?: GameState['武将能力']['主义'];
  身份类型?: GameState['主角']['身份类型'];
}): GameState {
  const state = createInitialState();
  if (patch.标题 !== undefined) state.基础信息.标题 = patch.标题;
  if (patch.年份 !== undefined) state.基础信息.年份 = patch.年份;
  if (patch.月份 !== undefined) state.基础信息.月份 = patch.月份;
  if (patch.当前危机 !== undefined) state.基础信息.当前危机 = patch.当前危机;
  if (patch.姓名 !== undefined) state.主角.姓名 = patch.姓名;
  if (patch.所在地域 !== undefined) state.主角.所在地域 = patch.所在地域;
  if (patch.主义 !== undefined) state.武将能力.主义 = patch.主义;
  if (patch.身份类型 !== undefined) state.主角.身份类型 = patch.身份类型;
  return state;
}

const scenarioOpening = buildOpeningNarrative(stateWith({
  标题: '200年 官渡决战', 年份: 200, 月份: 1,
  当前危机: '曹袁两强对峙官渡，粮道与谋略的较量，将决定中原归属。',
  姓名: '曹操', 所在地域: '许昌', 主义: '霸道',
}));

assert.ok(!scenarioOpening.includes('中平元年'), '非 184 剧本不得出现写死的“中平元年”');
assert.ok(scenarioOpening.startsWith('时维200年1月，官渡决战。'), '开头随剧本年份与名称动态生成');
assert.ok(scenarioOpening.includes('曹操身在许昌'), '开场应点明主角所在地');
assert.ok(scenarioOpening.includes('曹袁两强对峙官渡'), '剧本特有危机文案应织入开场');
assert.ok(scenarioOpening.includes('落子定夺'), '开场应以行动钩子收束，留出玩家行动空间');

const legacyOpening = buildOpeningNarrative(stateWith({
  标题: '184年 黄巾之乱', 年份: 184, 月份: 2, 当前危机: '黄巾围城',
  姓名: '刘备', 所在地域: '涿郡',
}));
assert.ok(legacyOpening.includes('据城死守'), '旧档通用危机（黄巾围城）保留兼容文案');
assert.ok(legacyOpening.includes('时维184年2月，黄巾之乱。'), '旧档路径同样使用动态开头');

const fallbackName = buildOpeningNarrative(stateWith({ 姓名: '吕布', 所在地域: '晋阳' }));
assert.ok(fallbackName.startsWith('时维'), '标题缺失时仍能生成确定性开头');

// 身份段按主角身份类型分版（card-writing §1：身份锚点运行时装配，不写死君主视角）
assert.ok(compileIdentityPrompt('君主').includes('一方主公'), '君主身份段');
assert.ok(compileIdentityPrompt('武将').includes('一员武将'), '武将身份段');
assert.ok(compileIdentityPrompt('自定义').includes('自闯前程'), '自定义身份段');
assert.ok(compileIdentityPrompt('未知类型').includes('自闯前程'), '未识别类型回退自定义版');

const lordSystem = compileMessages(stateWith({ 姓名: '曹操', 身份类型: '君主' }), [], '进兵', 'A')[0].content;
assert.ok(lordSystem.includes('一方主公') && lordSystem.includes('【变量更新协议】'), '模式A 默认装配君主身份+变量协议');
const officerSystem = compileMessages(stateWith({ 姓名: '赵云', 身份类型: '武将' }), [], '领命', 'A')[0].content;
assert.ok(officerSystem.includes('一员武将') && !officerSystem.includes('一方主公'), '武将周目不得按君主身份叙述');
const customNarrator = compileMessages(stateWith({ 姓名: '陈默', 身份类型: '自定义' }), [], '上路', 'B')[0].content;
assert.ok(customNarrator.includes('自闯前程') && customNarrator.includes('【输出要求】'), '模式B 默认装配自定义身份+输出要求');

// 装配顺序与总预算守卫（runtime-prompt-assembly 基线：输出协议末置、超预算按优先序整条裁剪）
const tailSystem = compileMessages(stateWith({ 姓名: '曹操', 身份类型: '君主' }), [], '进兵', 'A')[0].content;
assert.ok(tailSystem.trimEnd().endsWith('禁止把剧情正文写入 patch。'), '模式A 变量协议应末置（离生成最近）');
assert.ok(tailSystem.indexOf('【叙事口吻】') < tailSystem.indexOf('【当前状态'), '身份先于状态摘要');

const guardState = stateWith({ 姓名: '曹操', 身份类型: '君主' });
const fixedLen = compileMessages(guardState, [], '进', 'A', '', undefined, '', 1)[0].content.length;
const guardLore = `【世界书命中】\n${'甲'.repeat(200)}\n\n${'乙'.repeat(200)}`;
const guardContext = Math.ceil((fixedLen + 8 + 300) / 2); // 剩余额度恰好容纳一条
const guarded = compileMessages(guardState, [], '进', 'A', '', undefined, guardLore, guardContext);
assert.ok(guarded[0].content.includes('甲甲甲'), '预算内的高优先条目保留');
assert.ok(!guarded[0].content.includes('乙乙乙'), '超预算条目按优先序从尾部整条裁剪');
assert.ok(guarded[0].content.trimEnd().endsWith('禁止把剧情正文写入 patch。'), '裁剪不得碰输出协议不变量');

console.log('prompts: opening narrative tests passed');
