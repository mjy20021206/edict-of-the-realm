import { createPeopleViewModel, filterAndSortPeople, peopleFactionOptions } from './peopleViewModel';
import { createNewGameState } from '@/engine/state/newGame';

const state = createNewGameState({
  剧本ID: '184', 姓名: '张角', 性别: '男', 年龄: 44, 身份类型: '君主', 阵营: '张角', 所在地域: '南皮', 据点: ['南皮'],
  武将数: 21, 主义: '我道', 五维: { 统率: 86, 武力: 25, 智力: 88, 政治: 80, 魅力: 98 }, 初始危机: '黄巾起事',
});
state.人际.关系网.貂蝉 = {
  姓名: '貂蝉', 性别: '女', 年龄: 18, 所在: '洛阳', 招募状态: '在野', 阶段: '初识', 评价: '谨慎观望', 好感: 0, 连携适性: 'X', 特殊关系: [],
  武将能力: { 主义: '名利', 政策: { 名: '', Lv: 1 }, 五维: { 统率: 20, 武力: 30, 智力: 84, 政治: 70, 魅力: 100 }, 个性: [], 战法: [], 阵型: {}, 成长: { 经验: 0, 等级: 1 }, 健康: { 健康: 100 }, 相性: 75 },
};

const people = createPeopleViewModel(state);
const onScene = filterAndSortPeople(people, { presence: 'onScene', query: '', factionLeader: '张角', sortKey: '统率' });
const offScene = filterAndSortPeople(people, { presence: 'offScene', query: '貂', factionLeader: '全部', sortKey: '魅力' });
const factions = peopleFactionOptions(people);

const checks: Array<[string, boolean]> = [
  ['主角与已招募部下归入在场', onScene.map((person) => person.name).join(',') === '张角,张宝,张梁'],
  ['关系网人物归入离场且可搜索', offScene.length === 1 && offScene[0].name === '貂蝉'],
  ['势力选项不虚构离场人物归属', factions.includes('张角') && factions.includes('未记录')],
];

let failures = 0;
for (const [label, passed] of checks) {
  console.log(`${passed ? 'PASS' : 'FAIL'} ${label}`);
  if (!passed) failures += 1;
}
if (failures) process.exit(1);
