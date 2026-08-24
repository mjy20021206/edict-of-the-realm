/// <reference types="node" />

import { createNewGameState, type CharacterSetup } from './state/newGame';
import { resolveArmyManagement } from './armyManagement';
import { advanceMissionsForHook, resolveMissionAction } from './missionActions';

const setup: CharacterSetup = {
  剧本ID: '184', 姓名: '张角', 性别: '男', 年龄: 44, 身份类型: '君主', 阵营: '张角', 所在地域: '南皮', 据点: ['南皮'], 武将数: 21,
  主义: '我道', 五维: { 统率: 86, 武力: 25, 智力: 88, 政治: 80, 魅力: 98 }, 初始危机: '黄巾起事',
};
const state = createNewGameState(setup);
state.人际.部下.张宝 = { 姓名: '张宝', 性别: '男', 年龄: 40, 官职: '将军', 职务: '', 武将能力: { 主义: '我道', 五维: { 统率: 60, 武力: 70, 智力: 50, 政治: 30, 魅力: 60 }, 个性: [], 战法: [], 阵型: {}, 政策: { 名: '', Lv: 1 }, 成长: { 经验: 0, 等级: 1 }, 健康: { 健康: 100 }, 相性: 75 }, 忠诚: 95, 好感: 80, 连携适性: '◎', 特殊关系: [], 评价: '黄巾骨干' };
const checks: Array<[string, boolean]> = [];

const split = resolveArmyManagement(state, { type: 'create', sourceArmy: '本部', armyName: '先锋营', amount: 1000 });
checks.push(['分编兵力守恒', split.ok && split.newState.军事.兵马.本部.数量 + split.newState.军事.兵马.先锋营.数量 === state.军事.兵马.本部.数量]);
checks.push(['分编扣除军籍费', split.newState.经济.储备_金 === state.经济.储备_金 - 20]);

const appointed = resolveArmyManagement(split.newState, { type: 'appoint', armyName: '先锋营', commander: '张宝' });
checks.push(['任命部下为主将', appointed.ok && appointed.newState.军事.兵马.先锋营.主将 === '张宝' && appointed.newState.人际.部下.张宝.职务 === '主将·先锋营']);
const conflict = resolveArmyManagement(appointed.newState, { type: 'appoint', armyName: '本部', commander: '张宝' });
checks.push(['同一将领不可兼任', !conflict.ok && conflict.newState === appointed.newState]);

const renamed = resolveArmyManagement(appointed.newState, { type: 'rename', armyName: '先锋营', nextName: '虎牙营' });
checks.push(['改名使用 move 且保留部队', renamed.ok && !!renamed.newState.军事.兵马.虎牙营 && !renamed.newState.军事.兵马.先锋营]);
checks.push(['改名同步主将职务', renamed.newState.人际.部下.张宝.职务 === '主将·虎牙营']);
const disbanded = resolveArmyManagement(renamed.newState, { type: 'disband', armyName: '虎牙营' });
checks.push(['解散兵力回本部', disbanded.ok && disbanded.newState.军事.兵马.本部.数量 === state.军事.兵马.本部.数量]);
checks.push(['解散清理主将职务', disbanded.newState.人际.部下.张宝.职务 === '']);
const invalid = resolveArmyManagement(state, { type: 'create', sourceArmy: '本部', armyName: '坏/名', amount: 1000 });
checks.push(['非法名称不改状态', !invalid.ok && invalid.newState === state]);
const accepted = resolveMissionAction(state, '军务_编制先锋', 'accept');
const afterCreate = advanceMissionsForHook(split.newState.任务.军务_编制先锋.状态 === '进行中' ? split.newState : accepted.newState, 'army:create');
const acceptedSplit = resolveArmyManagement(accepted.newState, { type: 'create', sourceArmy: '本部', armyName: '先锋营', amount: 1000 });
const progressedCreate = advanceMissionsForHook(acceptedSplit.newState, acceptedSplit.hook);
const acceptedAppoint = resolveArmyManagement(progressedCreate.newState, { type: 'appoint', armyName: '先锋营', commander: '张宝' });
const progressedAppoint = advanceMissionsForHook(acceptedAppoint.newState, acceptedAppoint.hook);
checks.push(['分编与任命闭合任务', afterCreate.ok && progressedAppoint.newState.任务.军务_编制先锋.状态 === '可结算' && progressedAppoint.newState.任务.军务_编制先锋.进度 === '2/2']);

let failures = 0;
for (const [name, passed] of checks) { console.log(passed ? 'PASS' : 'FAIL', name); if (!passed) failures += 1; }
console.log(`\n${checks.length - failures} pass, ${failures} fail`);
process.exit(failures === 0 ? 0 : 1);
