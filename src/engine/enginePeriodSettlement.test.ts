import assert from 'node:assert/strict';
import { createNewGameState, type CharacterSetup } from './state/newGame';
import { resolveEnginePeriod } from './enginePeriodSettlement';

const setup: CharacterSetup = {
  剧本ID: '184', 姓名: '张角', 性别: '男', 年龄: 44, 身份类型: '君主', 阵营: '张角', 所在地域: '南皮', 据点: ['南皮'], 武将数: 21,
  主义: '我道', 五维: { 统率: 86, 武力: 25, 智力: 88, 政治: 80, 魅力: 98 }, 初始危机: '黄巾起事',
};

const initial = createNewGameState(setup);
const middle = resolveEnginePeriod(initial);
assert.equal(middle.log.previousClock.period, '上旬');
assert.equal(middle.log.nextClock.period, '中旬');
assert.equal(middle.newState.基础信息.日期, 11);
assert.equal(middle.log.monthlySettlement, null);
assert.ok(Object.values(middle.newState.事件).some((event) => event.时间.includes('中旬')));

const late = structuredClone(middle.newState);
late.基础信息.日期 = 21;
const nextMonth = resolveEnginePeriod(late);
assert.equal(nextMonth.log.nextClock.period, '上旬');
assert.equal(nextMonth.log.monthlySettlement?.月, 3);
assert.equal(nextMonth.newState.基础信息.月份, 3);
assert.equal(nextMonth.newState.基础信息.日期, 1);
assert.ok(nextMonth.log.summary.includes('月末入库') || nextMonth.log.summary.includes('月度'));

console.log('enginePeriodSettlement: all pass', { middle: middle.log.summary, nextMonth: nextMonth.log.summary });
