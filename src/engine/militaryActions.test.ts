/// <reference types="node" />

import { createNewGameState, type CharacterSetup } from './state/newGame';
import {
  getArmyReadiness,
  getMilitaryActionAvailability,
  resolveMilitaryAction,
} from './militaryActions';
import { advanceMissionsForHook, resolveMissionAction } from './missionActions';

const setup: CharacterSetup = {
  剧本ID: '184', 姓名: '张角', 性别: '男', 年龄: 44, 身份类型: '君主', 阵营: '张角',
  所在地域: '南皮', 据点: ['南皮'], 武将数: 21, 主义: '我道',
  五维: { 统率: 86, 武力: 25, 智力: 88, 政治: 80, 魅力: 98 }, 初始危机: '黄巾起事',
};

const checks: Array<[string, boolean, string?]> = [];
let state = createNewGameState(setup);

const beforeReadiness = getArmyReadiness(state.军事.兵马.本部);
checks.push(['初始战备可计算', beforeReadiness.value > 0 && beforeReadiness.value <= 100]);

const reorganized = resolveMilitaryAction(state, 'reorganize');
checks.push(['整编成功并扣金', reorganized.ok && reorganized.newState.经济.储备_金 === state.经济.储备_金 - 40]);
checks.push(['整编写入军械与动态', reorganized.newState.军事.兵马.本部.装备 === '军械齐备' && reorganized.newState.军事.兵马.本部.兵马动态 === '整编完成']);
checks.push(['整编返回任务钩子', reorganized.hook === 'military:reorganize']);
state = reorganized.newState;

state.军事.兵马.本部.补给状态 = '尚可';
const supplyCost = Math.max(100, Math.ceil(state.军事.兵马.本部.数量 / 30));
const supplied = resolveMilitaryAction(state, 'resupply');
checks.push(['补给按一旬兵力基线扣粮', supplied.ok && supplied.newState.经济.储备_石 === state.经济.储备_石 - supplyCost]);
checks.push(['补给升档', supplied.newState.军事.兵马.本部.补给状态 === '充足']);
state = supplied.newState;

const drilled = resolveMilitaryAction(state, 'drill');
checks.push(['训练提升训练与士气', drilled.ok && drilled.newState.军事.兵马.本部.训练 === '齐整' && drilled.newState.军事.兵马.本部.士气 === '高昂']);
state = drilled.newState;

const prepared = resolveMilitaryAction(state, 'prepare');
checks.push(['战备满足后可以出征准备', prepared.ok && prepared.newState.军事.兵马.本部.兵马动态 === '出征待命']);
checks.push(['出征准备返回任务钩子', prepared.hook === 'military:prepare']);
checks.push(['准备后战备提升', getArmyReadiness(prepared.newState.军事.兵马.本部).value >= beforeReadiness.value]);

const accepted = resolveMissionAction(createNewGameState(setup), '军务_整军待发', 'accept');
const missionAdvanced = advanceMissionsForHook(accepted.newState, reorganized.hook);
checks.push(['军务钩子推进已接受任务', missionAdvanced.ok && missionAdvanced.newState.任务.军务_整军待发.进度 === '1/3']);

const repeatPrepare = resolveMilitaryAction(prepared.newState, 'prepare');
checks.push(['出征待命不可重复扣费', !repeatPrepare.ok && repeatPrepare.newState === prepared.newState]);

const weak = createNewGameState(setup);
weak.军事.兵马.本部.训练 = '初集';
weak.军事.兵马.本部.装备 = '';
checks.push(['未整训不可准备出征', !getMilitaryActionAvailability(weak, 'prepare').enabled]);

const poor = createNewGameState(setup);
poor.经济.储备_石 = 0;
const failedSupply = resolveMilitaryAction(poor, 'resupply');
checks.push(['资源不足整批不变', !failedSupply.ok && failedSupply.newState === poor && failedSupply.applied === 0]);

let failures = 0;
for (const [name, passed, detail] of checks) {
  console.log(passed ? 'PASS' : 'FAIL', name, passed ? '' : detail ?? '');
  if (!passed) failures += 1;
}
console.log(`\n${checks.length - failures} pass, ${failures} fail`);
process.exit(failures === 0 ? 0 : 1);
