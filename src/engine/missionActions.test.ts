import { createNewGameState, type CharacterSetup } from './state/newGame';
import { advanceMissionsForHook, resolveMissionAction, resolveMissionDeadlines } from './missionActions';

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

let pass = 0;
let fail = 0;
function check(name: string, condition: boolean) {
  if (condition) { pass += 1; console.log('PASS', name); }
  else { fail += 1; console.log('FAIL', name); }
}

const original = createNewGameState(setup);
check('新周目包含真实主线任务', original.任务.主线_立足?.状态 === '待接受' && original.任务.主线_立足._规则.目标 === 2);

const accepted = resolveMissionAction(original, '主线_立足', 'accept');
check('接受后进入进行中', accepted.ok && accepted.newState.任务.主线_立足.状态 === '进行中');
check('接受后进度归零', accepted.newState.任务.主线_立足.进度 === '0/2' && accepted.newState.任务.主线_立足._规则.当前 === 0);
check('接受动作写入事件', Object.values(accepted.newState.事件).some((event) => event.类型 === '任务' && event.后续钩子 === '主线_立足'));
check('纯函数不修改原状态', original.任务.主线_立足.状态 === '待接受' && Object.keys(original.事件).length === 0);

const advancedOnce = resolveMissionAction(accepted.newState, '主线_立足', 'advance');
check('首次推进更新进度', advancedOnce.ok && advancedOnce.newState.任务.主线_立足.进度 === '1/2');
const earlyComplete = resolveMissionAction(advancedOnce.newState, '主线_立足', 'complete');
check('未达目标禁止结算', !earlyComplete.ok && earlyComplete.applied === 0 && earlyComplete.newState === advancedOnce.newState);

const forgedReady = structuredClone(advancedOnce.newState);
forgedReady.任务.主线_立足.状态 = '可结算';
const forgedComplete = resolveMissionAction(forgedReady, '主线_立足', 'complete');
check('公开状态不能绕过私有进度', !forgedComplete.ok && forgedComplete.newState.经济.储备_金 === original.经济.储备_金);

const ready = resolveMissionAction(advancedOnce.newState, '主线_立足', 'advance');
check('第二次推进进入可结算', ready.ok && ready.newState.任务.主线_立足.状态 === '可结算' && ready.newState.任务.主线_立足._规则.当前 === 2);

const goldBefore = ready.newState.经济.储备_金;
const stoneBefore = ready.newState.经济.储备_石;
const completed = resolveMissionAction(ready.newState, '主线_立足', 'complete');
check('完成任务只发约定奖励', completed.ok && completed.newState.经济.储备_金 === goldBefore + 100 && completed.newState.经济.储备_石 === stoneBefore + 200);
check('完成后记录已结算', completed.newState.任务.主线_立足.状态 === '已完成' && completed.newState.任务.主线_立足._规则.已结算);
check('完成动作生成终局事件', Object.values(completed.newState.事件).some((event) => event.类型 === '任务' && event.重要度 === '重要' && event.后续钩子 === ''));

const duplicate = resolveMissionAction(completed.newState, '主线_立足', 'complete');
check('重复结算不重复领奖', !duplicate.ok && duplicate.applied === 0 && duplicate.newState.经济.储备_金 === completed.newState.经济.储备_金);

const abandonBase = resolveMissionAction(createNewGameState(setup), '主线_立足', 'accept').newState;
const abandonGold = abandonBase.经济.储备_金;
const abandoned = resolveMissionAction(abandonBase, '主线_立足', 'fail');
check('放弃任务不发奖励', abandoned.ok && abandoned.newState.任务.主线_立足.状态 === '已失败' && abandoned.newState.经济.储备_金 === abandonGold);
check('放弃动作写入事件', Object.values(abandoned.newState.事件).some((event) => event.摘要.includes('已放弃')));

const unknown = resolveMissionAction(original, '不存在任务', 'accept');
check('非法任务 ID 被拒绝', !unknown.ok && unknown.applied === 0 && unknown.newState === original);
const invalidAmount = resolveMissionAction(accepted.newState, '主线_立足', 'advance', 0);
check('非法推进量被拒绝', !invalidAmount.ok && invalidAmount.applied === 0 && invalidAmount.newState === accepted.newState);

const legacy = createNewGameState(setup);
delete (legacy.任务.主线_立足 as Partial<typeof legacy.任务.主线_立足>)._规则;
const migrated = resolveMissionAction(legacy, '主线_立足', 'accept');
check('旧档缺少私有规则时可迁移', migrated.ok && migrated.newState.任务.主线_立足._规则.目标 === 2);

const waitingHook = advanceMissionsForHook(createNewGameState(setup), 'dev:develop');
check('未接受任务不会被事件推进', waitingHook.ok && waitingHook.advancedTaskIds.length === 0 && waitingHook.newState.任务.主线_立足.进度 === '0/2');
const activeForHook = resolveMissionAction(createNewGameState(setup), '主线_立足', 'accept').newState;
const unrelatedHook = advanceMissionsForHook(activeForHook, 'turn:end');
check('无关事件钩子不推进任务', unrelatedHook.ok && unrelatedHook.advancedTaskIds.length === 0 && unrelatedHook.newState === activeForHook);
const hookedOnce = advanceMissionsForHook(activeForHook, 'dev:develop');
check('匹配军令自动推进任务', hookedOnce.ok && hookedOnce.advancedTaskIds[0] === '主线_立足' && hookedOnce.newState.任务.主线_立足.进度 === '1/2');
const hookedReady = advanceMissionsForHook(hookedOnce.newState, 'dev:train');
check('第二项军令自动达成目标', hookedReady.ok && hookedReady.newState.任务.主线_立足.状态 === '可结算');
const terminalHook = advanceMissionsForHook(completed.newState, 'dev:develop');
check('终局任务不再响应事件', terminalHook.ok && terminalHook.advancedTaskIds.length === 0 && terminalHook.newState === completed.newState);

const timedBase = resolveMissionAction(createNewGameState(setup), '主线_立足', 'accept').newState;
const timedOne = resolveMissionDeadlines(timedBase);
check('月结扣除剩余期限', timedOne.ok && timedOne.expiredTaskIds.length === 0 && timedOne.newState.任务.主线_立足._规则.剩余月数 === 2 && timedOne.newState.任务.主线_立足.截止时间 === '2个月内');
const timedTwo = resolveMissionDeadlines(timedOne.newState);
const timedExpired = resolveMissionDeadlines(timedTwo.newState);
check('期限归零自动失败', timedExpired.ok && timedExpired.expiredTaskIds.includes('主线_立足') && timedExpired.newState.任务.主线_立足.状态 === '已失败');
check('逾期不发奖励', timedExpired.newState.经济.储备_金 === timedBase.经济.储备_金 && Object.values(timedExpired.newState.事件).some((event) => event.摘要.includes('逾期失败')));
const readyBeforeDeadline = resolveMissionAction(timedBase, '主线_立足', 'advance', 2).newState;
const readyDeadline = resolveMissionDeadlines(readyBeforeDeadline);
check('已达成任务不被期限误杀', readyDeadline.ok && readyDeadline.newState.任务.主线_立足.状态 === '可结算' && readyDeadline.expiredTaskIds.length === 0);

console.log(`\n${pass} pass, ${fail} fail`);
process.exit(fail > 0 ? 1 : 0);
