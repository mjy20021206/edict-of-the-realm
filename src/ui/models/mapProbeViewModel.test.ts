import { createNewGameState, type CharacterSetup } from '@/engine/state/newGame';
import { buildMapProbeCityViews, MAP_PROBE_CITY_NAMES } from './mapProbeViewModel';

const setup: CharacterSetup = {
  剧本ID: '184', 姓名: '何进', 性别: '男', 年龄: 49, 身份类型: '君主',
  阵营: '何进', 所在地域: '洛阳', 据点: ['洛阳', '邺', '陈留'], 武将数: 36,
  主义: '礼教', 五维: { 统率: 74, 武力: 68, 智力: 71, 政治: 76, 魅力: 82 },
  初始危机: '黄巾军席卷诸州。',
};

const state = createNewGameState(setup);
const views = buildMapProbeCityViews(state);
const checks: Array<[string, boolean]> = [
  ['Probe 只包含约定三城', views.length === 3 && views.every((city, index) => city.名称 === MAP_PROBE_CITY_NAMES[index])],
  ['三城读取正式地图 Projection', views.every((city) => city.owner === '何进' && city.isOwned)],
  ['当前驻地沿用正式状态', views[0]?.名称 === '洛阳' && views[0].isCurrent && views.filter((city) => city.isCurrent).length === 1],
  ['属地数据进入只读信息面板', views.every((city) => city.stats?.population === 20000)],
];

let failures = 0;
for (const [name, passed] of checks) {
  console.log(passed ? 'PASS' : 'FAIL', name);
  if (!passed) failures += 1;
}
console.log(`\n${checks.length - failures} pass, ${failures} fail`);
process.exit(failures === 0 ? 0 : 1);
