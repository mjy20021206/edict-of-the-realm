import type { GameState } from '@/engine/state/schema';

type Subordinate = GameState['人际']['部下'][string];
type OfficerSeed = {
  name: string;
  born: number;
  ideology: Subordinate['武将能力']['主义'];
  policy: { 名: string; Lv: number };
  stats: Subordinate['武将能力']['五维'];
};

// Demo 开局只携带常用势力的核心幕僚，数值抄自 characters.json（SAN14PK 全资料）。
// 完整 1104 人档案继续 lazy load，避免把人物大表塞进首屏主包。
const ROSTERS: Record<string, OfficerSeed[]> = {
  张角: [
    { name: '张宝', born: 148, ideology: '我道', policy: { 名: '研究地势', Lv: 5 }, stats: { 统率: 83, 武力: 71, 智力: 81, 政治: 66, 魅力: 86 } },
    { name: '张梁', born: 153, ideology: '霸道', policy: { 名: '开发设施', Lv: 4 }, stats: { 统率: 78, 武力: 80, 智力: 70, 政治: 53, 魅力: 82 } },
  ],
  何进: [
    { name: '卢植', born: 139, ideology: '王道', policy: { 名: '经世济民', Lv: 2 }, stats: { 统率: 86, 武力: 63, 智力: 82, 政治: 85, 魅力: 85 } },
    { name: '皇甫嵩', born: 132, ideology: '霸道', policy: { 名: '开发设施', Lv: 5 }, stats: { 统率: 90, 武力: 61, 智力: 73, 政治: 51, 魅力: 75 } },
    { name: '朱儁', born: 149, ideology: '割据', policy: { 名: '研究火计', Lv: 4 }, stats: { 统率: 84, 武力: 63, 智力: 70, 政治: 71, 魅力: 75 } },
  ],
  孙坚: [
    { name: '程普', born: 151, ideology: '王道', policy: { 名: '改革军制', Lv: 4 }, stats: { 统率: 85, 武力: 79, 智力: 79, 政治: 74, 魅力: 86 } },
    { name: '黄盖', born: 154, ideology: '霸道', policy: { 名: '研究火计', Lv: 4 }, stats: { 统率: 80, 武力: 83, 智力: 68, 政治: 65, 魅力: 81 } },
  ],
  公孙瓒: [
    { name: '公孙越', born: 160, ideology: '割据', policy: { 名: '开发设施', Lv: 3 }, stats: { 统率: 73, 武力: 71, 智力: 48, 政治: 53, 魅力: 66 } },
    { name: '严纲', born: 163, ideology: '割据', policy: { 名: '强化雁行', Lv: 3 }, stats: { 统率: 68, 武力: 71, 智力: 40, 政治: 51, 魅力: 50 } },
  ],
  董卓: [
    { name: '吕布', born: 156, ideology: '我道', policy: { 名: '强化三军', Lv: 3 }, stats: { 统率: 95, 武力: 100, 智力: 26, 政治: 13, 魅力: 36 } },
    { name: '张辽', born: 169, ideology: '霸道', policy: { 名: '强化鱼鳞', Lv: 5 }, stats: { 统率: 95, 武力: 92, 智力: 78, 政治: 58, 魅力: 77 } },
    { name: '李儒', born: 150, ideology: '名利', policy: { 名: '研究地势', Lv: 5 }, stats: { 统率: 61, 武力: 26, 智力: 93, 政治: 75, 魅力: 35 } },
  ],
  马腾: [
    { name: '韩遂', born: 142, ideology: '我道', policy: { 名: '研究火计', Lv: 4 }, stats: { 统率: 82, 武力: 72, 智力: 77, 政治: 63, 魅力: 78 } },
  ],
};

export function buildStartingRoster(forceName: string, year: number): Record<string, Subordinate> {
  return Object.fromEntries((ROSTERS[forceName] ?? []).map((seed) => [seed.name, {
    姓名: seed.name, 性别: '男', 年龄: Math.max(16, year - seed.born), 官职: '部将', 职务: '',
    武将能力: {
      主义: seed.ideology, 政策: seed.policy, 五维: seed.stats, 个性: [], 战法: [], 阵型: {},
      成长: { 经验: 0, 等级: 1 }, 健康: { 健康: 100 }, 相性: 75,
    },
    忠诚: 85, 好感: 45, 连携适性: 'O', 特殊关系: [], 评价: '开局核心部将',
  }]));
}
