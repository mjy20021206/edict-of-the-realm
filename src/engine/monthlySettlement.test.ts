/// <reference types="node" />

import { createNewGameState, type CharacterSetup } from './state/newGame';
import { resolveMonthlySettlement } from './monthlySettlement';

const setup: CharacterSetup = {
  剧本ID: '184', 姓名: '张角', 性别: '男', 年龄: 44, 身份类型: '君主', 阵营: '张角',
  所在地域: '南皮', 据点: ['南皮'], 武将数: 21, 主义: '我道',
  五维: { 统率: 86, 武力: 25, 智力: 88, 政治: 80, 魅力: 98 }, 初始危机: '黄巾起事',
};

const checks: Array<[string, boolean]> = [];
const state = createNewGameState(setup);
const result = resolveMonthlySettlement(state);
checks.push(['推进一个月', result.newState.基础信息.年份 === 184 && result.newState.基础信息.月份 === 3]);
checks.push(['原状态不变', state.基础信息.月份 === 2]);
checks.push(['属地月收入', result.log.金收入 === 25 && result.log.石收入 === 300]);
checks.push(['三旬军粮维护', result.log.石维护 === 630]);
checks.push(['粮足时正确净结算', !result.log.粮秣不足 && result.newState.经济.储备_石 === 1670]);

const poor = createNewGameState(setup);
poor.经济.储备_石 = 0;
poor.军事.兵马.本部.士气 = '平稳';
const shortage = resolveMonthlySettlement(poor);
checks.push(['粮不足时府库归零', shortage.log.粮秣不足 && shortage.newState.经济.储备_石 === 0]);
checks.push(['断粮损害补给和士气', shortage.newState.军事.兵马.本部.补给状态 === '匮乏' && shortage.newState.军事.兵马.本部.士气 === '可用']);
checks.push(['断粮记录受影响部队', shortage.log.affectedArmies.join(',') === '本部']);

const yearEnd = createNewGameState(setup);
yearEnd.基础信息.年份 = 199;
yearEnd.基础信息.月份 = 12;
const nextYear = resolveMonthlySettlement(yearEnd);
checks.push(['跨年正确', nextYear.log.年 === 200 && nextYear.log.月 === 1]);

const allied = createNewGameState(setup);
allied.势力.外交关系.何进 = { 关系值: 60, 状态: '同盟', 盟约剩余月数: 1, 最近往来: '缔结盟约' };
const expiredAlliance = resolveMonthlySettlement(allied);
checks.push(['月结推进并结束盟约', expiredAlliance.newState.势力.外交关系.何进.盟约剩余月数 === 0 && expiredAlliance.newState.势力.外交关系.何进.状态 === '友好' && expiredAlliance.newState.势力.外交关系.何进.最近往来 === '盟约期满']);

let failures = 0;
for (const [name, passed] of checks) {
  console.log(passed ? 'PASS' : 'FAIL', name);
  if (!passed) failures += 1;
}
console.log(`\n${checks.length - failures} pass, ${failures} fail`);
process.exit(failures === 0 ? 0 : 1);
