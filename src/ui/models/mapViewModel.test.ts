import { createNewGameState, type CharacterSetup } from '@/engine/state/newGame';
import { buildMapCityViews } from './mapViewModel';

const setup: CharacterSetup = {
  剧本ID: '184', 姓名: '张角', 性别: '男', 年龄: 44, 身份类型: '君主',
  阵营: '张角', 所在地域: '南皮', 据点: ['南皮', '许昌'], 武将数: 21,
  主义: '我道', 五维: { 统率: 86, 武力: 25, 智力: 88, 政治: 80, 魅力: 98 },
  初始危机: '黄巾起事。',
};

const views = buildMapCityViews(createNewGameState(setup));
const byName = (name: string) => views.find((city) => city.名称 === name)!;
const checks: Array<[string, boolean]> = [
  ['地图包含完整城池数据', views.length >= 50],
  ['玩家属地覆盖剧本归属', byName('南皮').owner === '张角' && byName('南皮').isOwned],
  ['当前所在地唯一标记', byName('南皮').isCurrent && views.filter((city) => city.isCurrent).length === 1],
  ['敌城读取剧本归属', byName('洛阳').owner === '何进' && !byName('洛阳').isOwned],
  ['属地数值进入展示模型', byName('许昌').stats?.population === 20000 && byName('许昌').stats?.development === 0.5],
  ['无主城市保持无主', byName('襄平').owner === ''],
];

let failures = 0;
for (const [name, passed] of checks) {
  console.log(passed ? 'PASS' : 'FAIL', name);
  if (!passed) failures += 1;
}
console.log(`\n${checks.length - failures} pass, ${failures} fail`);
process.exit(failures === 0 ? 0 : 1);
