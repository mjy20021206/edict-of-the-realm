import { createNewGameState, type CharacterSetup } from './newGame';

const setup: CharacterSetup = {
  剧本ID: '184',
  姓名: '张角',
  性别: '男',
  年龄: 44,
  身份类型: '君主',
  阵营: '张角',
  所在地域: '南皮',
  据点: ['南皮', '许昌'],
  武将数: 21,
  主义: '我道',
  五维: { 统率: 86, 武力: 25, 智力: 88, 政治: 80, 魅力: 98 },
  初始危机: '黄巾起事，八州响应。',
};

const state = createNewGameState(setup);
const officerState = createNewGameState({
  ...setup,
  姓名: '卢植',
  身份类型: '武将',
  阵营: '何进',
  势力领袖: '何进',
  官职: '中郎将',
  所在地域: '洛阳',
  据点: ['洛阳', '邺'],
  武将数: 42,
  主义: '王道',
  五维: { 统率: 86, 武力: 63, 智力: 82, 政治: 85, 魅力: 85 },
});
const checks: Array<[string, boolean]> = [
  ['剧本年月', state.基础信息.剧本ID === '184' && state.基础信息.年份 === 184 && state.基础信息.月份 === 2],
  ['君主身份', state.主角.姓名 === '张角' && state.主角.官职 === '主公'],
  ['阵营与所在地', state.主角.阵营 === '张角' && state.主角.所在地域 === '南皮'],
  ['只初始化玩家属地', Object.keys(state.属地).join(',') === '南皮,许昌'],
  ['不混入敌方属地', !('洛阳' in state.属地)],
  ['属地归属正确', state.属地.南皮.归属阵营 === '张角'],
  ['规模派生资源', state.经济.储备_金 === 1000 && state.经济.储备_石 === 2000],
  ['本部兵马', state.军事.兵马.本部?.数量 === 6300 && state.军事.兵马.本部.驻地 === '南皮'],
  ['五维写入', state.武将能力.五维.魅力 === 98 && state.武将能力.主义 === '我道'],
  ['主线任务初始化', state.任务.主线_立足?.状态 === '待接受' && state.任务.主线_立足._规则.目标 === 2 && state.任务.主线_立足._规则.推进钩子.includes('dev:develop') && state.任务.主线_立足._规则.推进钩子.includes('military:prepare')],
  ['军务任务初始化', state.任务.军务_整军待发?.状态 === '待接受' && state.任务.军务_整军待发._规则.目标 === 3 && state.任务.军务_整军待发._规则.期限月数 === 4],
  ['真实开局部下', state.人际.部下.张宝?.武将能力.五维.统率 === 83 && state.人际.部下.张梁?.年龄 === 31],
  ['编制任务消费领域钩子', state.任务.军务_编制先锋?._规则.推进钩子.join(',') === 'army:create,army:appoint'],
  ['外交关系按剧本初始化', state.势力.外交关系.何进?.状态 === '中立' && !state.势力.外交关系.张角],
  ['武将身份不冒充君主', officerState.主角.身份类型 === '武将' && officerState.主角.官职 === '中郎将' && officerState.势力.阵营领袖 === '何进'],
  ['武将不提前占有势力城池', Object.keys(officerState.属地).length === 0],
  ['武将不把同僚初始化为部下', Object.keys(officerState.人际.部下).length === 0],
  ['武将拥有个人初始部队与资源', officerState.军事.兵马.本部?.数量 === 1200 && officerState.经济.储备_金 === 300],
];

let failures = 0;
for (const [name, passed] of checks) {
  console.log(passed ? 'PASS' : 'FAIL', name);
  if (!passed) failures += 1;
}

console.log(`\n${checks.length - failures} pass, ${failures} fail`);
process.exit(failures === 0 ? 0 : 1);
