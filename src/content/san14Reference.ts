// 三国志14PK 参考说明。名称以角色档案中的政策/阵型字段为准，等级后缀由调用方归一化。

import { findSan14Formation, SAN14_REFERENCE } from './san14Data';

export interface PolicyReference {
  category: string;
  description: string;
  levelValues?: string[];
}

export interface FormationReference {
  description: string;
  type: string;
}

export interface RulerRelation {
  name: string;
  relation: string;
}

export interface TacticReference {
  system: string;
  attribute: string;
  effects: string[];
  damageFactors: string[];
  radius: string;
  cooldown: string;
  notes: string[];
}

const POLICY_ROWS: Record<string, PolicyReference> = {
  强化鱼鳞: { category: '战斗', description: '鱼鳞阵效果＋', levelValues: ['2%', '4%', '6%', '8%', '10%', '12%', '14%', '16%', '18%', '20%'] },
  强化锋矢: { category: '战斗', description: '锋矢阵效果＋', levelValues: ['2%', '4%', '6%', '8%', '10%', '12%', '14%', '16%', '18%', '20%'] },
  强化雁行: { category: '战斗', description: '雁行阵效果＋', levelValues: ['2%', '4%', '6%', '8%', '10%', '12%', '14%', '16%', '18%', '20%'] },
  强化方圆: { category: '战斗', description: '方圆阵效果＋', levelValues: ['2%', '4%', '6%', '8%', '10%', '12%', '14%', '16%', '18%', '20%'] },
  强化鹤翼: { category: '战斗', description: '鹤翼阵效果＋', levelValues: ['2%', '4%', '6%', '8%', '10%', '12%', '14%', '16%', '18%', '20%'] },
  强化长蛇: { category: '战斗', description: '长蛇阵效果＋', levelValues: ['2%', '4%', '6%', '8%', '10%', '12%', '14%', '16%', '18%', '20%'] },
  强化锥行: { category: '战斗', description: '锥行阵效果＋', levelValues: ['2%', '4%', '6%', '8%', '10%', '12%', '14%', '16%', '18%', '20%'] },
  强化兵器: { category: '战斗', description: '井阑、冲车、投石效果＋', levelValues: ['2%', '4%', '6%', '8%', '10%', '12%', '14%', '16%', '18%', '20%'] },
  强化三军: { category: '战斗', description: '战斗全政策效果发挥' },
  改革军制: { category: '支援', description: '部队与都市士气上限＋', levelValues: ['1', '3', '5', '7', '10', '14', '18', '22', '25', '30'] },
  改革兵站: { category: '支援', description: '部队军粮消费量－', levelValues: ['2%', '4%', '6%', '8%', '11%', '14%', '17%', '20%', '23%', '26%'] },
  开发搬运: { category: '支援', description: '输送队的机动、吞吐量＋', levelValues: ['2%', '4%', '9%', '14%', '19%', '24%', '29%', '34%', '39%', '44%'] },
  开发设施: { category: '支援', description: '根据等级解锁设施：Lv2石墙、Lv4军乐台、Lv7城寨、Lv10投石台' },
  改革工法: { category: '支援', description: '都市耐久回复量与建设速度＋', levelValues: ['3%', '5%', '7%', '10%', '15%', '20%', '25%', '30%', '40%', '50%'] },
  文事武备: { category: '支援', description: '发挥支持系全政策效果' },
  研究火计: { category: '谋略', description: '火计效果＋；Lv5解锁火船，Lv10解锁猛火陷阱' },
  研究地势: { category: '谋略', description: '落穴、投石台、箭楼伤害＋；Lv2铁索、Lv5落石、Lv10射台', levelValues: ['3%', '5%', '7%', '10%', '15%', '20%', '25%', '30%', '40%', '50%'] },
  研究墨守: { category: '谋略', description: '都市及建筑造成的反击伤害＋', levelValues: ['3%', '5%', '7%', '10%', '15%', '20%', '25%', '30%', '40%', '50%'] },
  侵略荒废: { category: '谋略', description: '影响经过的敌势力土地开发＋', levelValues: ['3%', '5%', '7%', '10%', '15%', '20%', '25%', '30%', '40%', '50%'] },
  纵横术: { category: '谋略', description: '外交所需金粮－', levelValues: ['3%', '5%', '7%', '10%', '15%', '20%', '25%', '30%', '40%', '50%'] },
  上兵伐谋: { category: '谋略', description: '谋略全政策效果发挥' },
  整备户籍: { category: '内政', description: '已任命募兵担当官的都市士兵数＋', levelValues: ['10%', '13%', '15%', '17%', '20%', '24%', '28%', '32%', '35%', '40%'] },
  振兴区域: { category: '内政', description: '已任命地区担当官的地区开发度＋', levelValues: ['10%', '13%', '15%', '17%', '20%', '24%', '28%', '32%', '35%', '40%'] },
  巡回区域: { category: '内政', description: '已任命地区担当官的地区治安＋', levelValues: ['10%', '13%', '15%', '17%', '20%', '24%', '28%', '32%', '35%', '40%'] },
  三令五申: { category: '内政', description: '已任命训练担当官的都市士气＋', levelValues: ['10%', '13%', '15%', '17%', '20%', '24%', '28%', '32%', '35%', '40%'] },
  扩张城墙: { category: '内政', description: '都市耐久上限＋', levelValues: ['100', '150', '200', '250', '300', '400', '500', '650', '800', '1000'] },
  经世济民: { category: '内政', description: '内政全政策效果发挥' },
  贯彻政令: { category: '人事', description: '命令书数量＋', levelValues: ['1', '3', '5', '7', '10', '14', '18', '22', '25', '30'] },
  改善岁出: { category: '人事', description: '地区、训练、募兵担当官的费用－', levelValues: ['1%', '3%', '5%', '7%', '10%', '14%', '18%', '22%', '25%', '30%'] },
  培育水军: { category: '人事', description: '根据等级解锁船舰：Lv5蒙冲、Lv10楼船' },
  太学: { category: '人事', description: '麾下武将经验获得量＋', levelValues: ['3%', '5%', '7%', '10%', '15%', '20%', '25%', '30%', '40%', '50%'] },
  本草学: { category: '人事', description: '伤病武将的回复概率＋', levelValues: ['2%', '3%', '4%', '5%', '6%', '7%', '9%', '11%', '13%', '15%'] },
  先从隗始: { category: '人事', description: '人事全政策效果发挥' },
};

const FORMATION_ROWS: Record<string, FormationReference> = {
  鱼鳞: { type: '野战', description: '平衡的阵形，重视攻军与防御。' },
  锋矢: { type: '游击', description: '机动与攻军较高，容易发动战法。' },
  雁行: { type: '远攻', description: '可远距攻击，但防御低、无法捕获武将。' },
  方圆: { type: '防御', description: '防御高但机动低，不会卷入单挑，适合持久战。' },
  鹤翼: { type: '压制', description: '地区压制专用阵形。' },
  长蛇: { type: '山岳', description: '于山岳和森林上时能力提升（破城除外）。' },
  锥行: { type: '机动', description: '机动最高，但不能使用战法。' },
  井阑: { type: '攻城', description: '攻击守军专用。' },
  冲车: { type: '攻城', description: '攻击耐久专用。' },
  投石: { type: '攻城', description: '兼顾攻击守军与耐久。' },
  走舸: { type: '水上', description: '基本船，无法于奔流中进军。' },
  蒙冲: { type: '水上', description: '强化船，可于奔流中进军。' },
  楼船: { type: '水上', description: '能远距的最强船，可于奔流中进军。' },
  四夷: { type: '猛击', description: '容易发动战法，于山或森林时能力提升（破城除外）。' },
  输送: { type: '运送', description: '输送队用的阵形。' },
  输船: { type: '运送', description: '输送队用的阵形。' },
};

const RULER_RELATIONS: Record<string, RulerRelation[]> = {
  何进: [{ name: '袁绍', relation: '亲爱' }, { name: '韩遂', relation: '亲爱' }],
  张角: [{ name: '张宝', relation: '亲爱' }, { name: '张梁', relation: '亲爱' }],
  孙坚: [{ name: '韩当', relation: '亲爱' }, { name: '黄盖', relation: '亲爱' }, { name: '吴国太', relation: '配偶' }, { name: '祖茂', relation: '亲爱' }, { name: '程普', relation: '亲爱' }],
  公孙瓒: [{ name: '关靖', relation: '亲爱' }, { name: '侯氏', relation: '配偶' }, { name: '刘备', relation: '亲爱' }, { name: '卢植', relation: '亲爱' }, { name: '丘力居', relation: '厌恶' }, { name: '刘虞', relation: '厌恶' }],
  董卓: [{ name: '王允', relation: '亲爱' }, { name: '蔡邕', relation: '亲爱' }, { name: '貂蝉', relation: '亲爱' }, { name: '董白', relation: '亲爱' }, { name: '李儒', relation: '亲爱' }, { name: '皇甫嵩', relation: '厌恶' }, { name: '朱儁', relation: '厌恶' }, { name: '卢植', relation: '厌恶' }],
  丁原: [{ name: '董卓', relation: '厌恶' }],
  刘焉: [{ name: '董扶', relation: '亲爱' }, { name: '庞羲', relation: '亲爱' }, { name: '刘备', relation: '亲爱' }],
  士燮: [{ name: '许靖', relation: '亲爱' }, { name: '程秉', relation: '亲爱' }],
  马腾: [{ name: '董承', relation: '亲爱' }, { name: '马云騄', relation: '亲爱' }, { name: '马休', relation: '亲爱' }, { name: '马岱', relation: '亲爱' }, { name: '马超', relation: '亲爱' }, { name: '马铁', relation: '亲爱' }, { name: '刘备', relation: '亲爱' }, { name: '韩遂', relation: '义兄弟' }],
};

export function normalizePolicyName(name: string): string {
  return name.replace(/\s*Lv?\d+$/i, '').trim();
}

export function getPolicyReference(name: string): PolicyReference | undefined {
  const normalized = normalizePolicyName(name);
  const generated = SAN14_REFERENCE.policies.find((policy) => policy.name === normalized);
  if (generated) {
    const levels = Array.isArray(generated.levels)
      ? generated.levels.filter((value): value is string | number => typeof value === 'string' || typeof value === 'number').map((value) => typeof value === 'number' ? `${value}` : value)
      : undefined;
    return {
      category: String(generated.category ?? '政策'),
      description: String(generated.description ?? '暂无政策说明'),
      levelValues: levels?.length ? levels : undefined,
    };
  }
  return POLICY_ROWS[normalized];
}

export function getFormationReference(name: string): FormationReference | undefined {
  const generated = findSan14Formation(name);
  if (generated) return { type: String(generated.type ?? '未分类'), description: String(generated.description ?? '暂无阵型说明') };
  return FORMATION_ROWS[name.replace(/（.*）$/, '')] ?? FORMATION_ROWS[name];
}

export function getTacticReference(name: string): TacticReference | undefined {
  const rows = SAN14_REFERENCE.tactics.filter((row) => String(row.name ?? '').trim() === name.trim());
  if (!rows.length) return undefined;
  const unique = (values: unknown[]) => Array.from(new Set(values.map((value) => String(value ?? '').trim()).filter(Boolean)));
  const radius = unique(rows.map((row) => row.radius)).join(' / ');
  const cooldown = unique(rows.map((row) => row.cooldown)).join(' / ');
  return {
    system: unique(rows.map((row) => row.system)).join(' / ') || '战法',
    attribute: unique(rows.map((row) => row.attribute)).join(' / ') || '—',
    effects: unique(rows.map((row) => row.effect)),
    damageFactors: unique(rows.map((row) => row.damageFactor)),
    radius: radius || '单体',
    cooldown: cooldown ? `${cooldown}日` : '—',
    notes: unique(rows.map((row) => row.notes)),
  };
}

export function getRulerRelations(name: string): RulerRelation[] {
  return RULER_RELATIONS[name] ?? [];
}
